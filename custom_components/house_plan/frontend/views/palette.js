// The item palette: every catalogue kind, grouped by category, with a search
// box. Click a kind and then the plan, or drag a kind onto the plan.

import { h, replace } from "../lib/dom.js";
import { rootClass } from "../lib/render2d.js";
import { itemState } from "../lib/state.js";
import { s } from "../lib/svg.js";
import { symbolFor } from "../symbols/index.js";

const DRAG_START = 6;

// Pixels a tile's drawing may take, and the margin around the symbol as a share of its size.

const TILE_PIXELS = 44;
const TILE_MARGIN = 0.12;

// Other words people use for a kind. A search for the first finds the second.

const SYNONYMS = {
  couch: "sofa",
  settee: "sofa",
  lamp: "light",
  bulb: "light",
  downlight: "recessed",
  "pot light": "recessed",
  telly: "tv",
  television: "tv",
  loo: "toilet",
  wc: "toilet",
  cooker: "range",
  stove: "range",
  hob: "cooktop",
  fridge: "refrigerator",
  freezer: "refrigerator",
  basin: "sink",
  tap: "sink",
  cupboard: "cabinet",
  closet: "wardrobe",
  bath: "bathtub",
  tub: "bathtub",
  ac: "air",
  aircon: "air",
  heater: "radiator",
  hoover: "vacuum",
  blinds: "blind",
  shades: "blind",
  curtains: "curtain",
  drapes: "curtain",
  outlet: "socket",
  plug: "socket",
  pc: "computer",
  monitor: "computer",
  wardrobe: "closet",
  speaker: "media",
  stairs: "stair",
  steps: "stair",
};

export class Palette {
  constructor(view) {
    this.view = view;
    this.query = "";
    this.drawn = new Map();
    this.listEl = h("div", { class: "palette-list" });
    this.searchEl = h("input", {
      type: "search",
      class: "palette-search",
      placeholder: "Search devices and furniture",
      "aria-label": "Search devices and furniture",
      oninput: (ev) => {
        this.query = ev.target.value;
        this.renderList();
      },
    });
  }

  render(host) {
    if (this.searchEl.parentNode !== host) replace(host, this.searchEl, this.listEl);
    this.renderList();
  }

  // Clears the search. The view calls this when it leaves the Item tool.

  reset() {
    this.query = "";
    this.searchEl.value = "";
  }

  // The kind's own symbol, seen from above, fitted to the tile.

  drawing(kind) {
    const dark = Boolean(this.view.ctx.hass().themes?.darkMode);
    const key = `${kind.id}:${dark}`;
    if (!this.drawn.has(key)) this.drawn.set(key, this.draw(kind, dark));
    return this.drawn.get(key).cloneNode(true);
  }

  draw(kind, dark) {
    const [w, d] = kind.size;
    const side = Math.max(w, d) * (1 + 2 * TILE_MARGIN);
    const item = {
      id: "tile",
      kind: kind.id,
      name: kind.label,
      position: [0, 0, kind.z ?? 0],
      rotation: 0,
      size: [...kind.size],
      entity_id: null,
      entities: {},
      light: kind.light ? { ...kind.light } : null,
      strip: null,
    };
    const attrs = { class: `${rootClass({ dark })} tile-symbol`, viewBox: `${-side / 2} ${-side / 2} ${side} ${side}`, "aria-hidden": "true" };
    const picture = s("svg", attrs);
    try {
      const env = { scale: TILE_PIXELS / side, live: false, selected: false, catalogue: this.view.catalogue, rotation: 0 };
      picture.append(symbolFor(kind.id, this.view.catalogue).top(item, itemState(item, null, false), env));
    } catch (err) {
      console.error("house-plan: the symbol could not be drawn", kind.id, err);
    }
    return picture;
  }

  // True when every search word is in the kind's text, directly or through a synonym.

  matches(kind, category, words) {
    const hay = `${kind.label} ${category.label} ${kind.id} ${(kind.match?.keywords || []).join(" ")}`.toLowerCase();
    return words.every((w) => hay.includes(w) || (SYNONYMS[w] && hay.includes(SYNONYMS[w])));
  }

  tile(kind) {
    const view = this.view;
    const armed = view.armedKind?.id === kind.id;
    const size = `${view.ctx.format(kind.size[0])} × ${view.ctx.format(kind.size[1])}`;
    const props = {
      class: "tile",
      type: "button",
      "aria-pressed": String(armed),
      "aria-label": kind.label,
      title: `${kind.label}, ${size}`,
      onpointerdown: (ev) => this.press(ev, kind),
      onclick: () => view.arm(armed ? null : kind),
    };
    return h("button", props, this.drawing(kind), h("span", { class: "tile-name" }, kind.label));
  }

  // Strips are drawn with their own tool, so they have no tile here.

  renderList() {
    const words = this.query.toLowerCase().split(/\s+/).filter(Boolean);
    const groups = this.view.catalogue.categories
      .map((c) => ({ ...c, kinds: c.kinds.filter((k) => !k.linear && this.matches(k, c, words)) }))
      .filter((c) => c.kinds.length);
    const tiles = (c) => h("div", { class: "palette-tiles" }, c.kinds.map((k) => this.tile(k)));
    const group = (c) => h("section", { class: "palette-group" }, h("h3", { class: "group-title" }, c.label), tiles(c));
    replace(
      this.listEl,
      groups.length ? null : h("p", { class: "muted" }, "Nothing matches. Try another word, or use Furniture or Appliance as a stand-in."),
      groups.map(group),
    );
  }

  // A mouse or pen press that leaves the tile becomes a drag onto the plan.
  // Touch keeps to tapping, so the list still scrolls under a finger.

  press(ev, kind) {
    if (ev.pointerType === "touch" || ev.button !== 0) return;
    const view = this.view;
    const start = [ev.clientX, ev.clientY];
    const svg = view.canvas.el;
    const over = (e) => {
      const rect = svg.getBoundingClientRect();
      return e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom;
    };
    let dragging = false;
    const move = (e) => {
      if (!dragging && Math.hypot(e.clientX - start[0], e.clientY - start[1]) < DRAG_START) return;
      dragging = true;
      view.draft = over(e) ? { kind: "ghost", hover: true, ...view.interaction.itemSpot(e, kind) } : null;
      view.drawOverlay();
    };
    const up = (e) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      if (!dragging) return;

      // The click that follows a drag must not arm the tile.

      const swallow = (click) => click.stopPropagation();
      window.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0);
      view.draft = null;
      if (over(e)) view.interaction.place(kind, e);
      else view.drawOverlay();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }
}
