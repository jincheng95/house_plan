// The item palette: every catalogue kind, grouped by category, with a search
// box. Click a kind and then the plan, or drag a kind onto the plan.
//
// With one room in scope the list opens on the devices of the room's Home
// Assistant area that are not on the plan yet, and the categories fold away.

import { button, h, icon, replace } from "../lib/dom.js";
import { deviceProps, domainIcon, waitingInArea } from "../lib/devices.js";
import * as model from "../lib/model.js";
import { addTexture, makeContext, rootClass } from "../lib/render2d.js";
import { CATEGORY_LOOKS, categoryClass } from "../lib/render_styles.js";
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
    this.openGroups = new Set();

    // A device whose kind is unknown waits here until the user picks a tile for it.

    this.waiting = null;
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
    this.waiting = null;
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
      const scale = TILE_PIXELS / side;
      const env = { scale, live: false, selected: false, catalogue: this.view.catalogue, rotation: 0 };
      const symbol = symbolFor(kind.id, this.view.catalogue).thumb(item, itemState(item, null, false), env);
      const ctx = makeContext(this.view.plan, { catalogue: this.view.catalogue, scale });
      const dressed = s("g", { class: categoryClass(kind.category) }, symbol);
      addTexture(ctx, dressed, kind.category, scale);
      picture.append(ctx.defs, dressed);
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
      "data-key": `kind:${kind.id}`,
      "aria-pressed": String(armed),
      "aria-label": kind.label,
      title: `${kind.label}, ${size}`,
      onpointerdown: (ev) => this.press(ev, kind),
      onclick: () => view.arm(armed && !this.waiting ? null : kind, this.waiting),
    };
    return h("button", props, this.drawing(kind), h("span", { class: "tile-name" }, kind.label));
  }

  // --- Devices of the room ---

  // The room in scope, or null.

  get room() {
    const { floor, scope } = this.view;
    return scope.room ? model.findRoom(floor, scope.room) : null;
  }

  areaSection(room, words) {
    const ctx = this.view.ctx;
    if (!room.area_id) {
      const link = button("Link the room", () => this.view.editRoom(), "small outline", { icon: "mdi:link-variant" });
      return h("section", { class: "area-list" }, h("p", { class: "muted" }, `${room.name || "This room"} is not linked to a Home Assistant area. Link it to see its devices here.`), link);
    }
    const all = waitingInArea(ctx.hass(), this.view.plan, room.area_id);
    const rows = all.filter((row) => words.every((w) => `${row.name} ${row.entity}`.toLowerCase().includes(w)));
    this.askKinds(all);
    const none = all.length ? "No device in this area matches." : "Every device in this area is on the plan.";
    return h(
      "section",
      { class: "area-list", "aria-label": "In this area" },
      h("h3", { class: "group-title" }, `In this area (${all.length})`),
      rows.length ? h("ul", { class: "list" }, rows.map((row) => h("li", null, this.deviceRow(row)))) : h("p", { class: "muted" }, none),
    );
  }

  // Draws the list again when suggested kinds arrive.

  async askKinds(rows) {
    const ctx = this.view.ctx;
    try {
      if ((await ctx.kinds.ask(rows)) && this.listEl.isConnected) this.renderList();
    } catch (err) {
      ctx.toast(`Kinds could not be suggested: ${ctx.errorText(err)}`);
    }
  }

  deviceRow(row) {
    const view = this.view;
    const kind = view.ctx.kinds.kindFor(row);
    const link = deviceProps(row, kind, view.catalogue);
    const chosen = (view.armedLink || this.waiting)?.entity_id === row.entity;
    const pick = () => {
      if (chosen) return this.drop();
      this.waiting = kind ? null : link;
      if (kind) return view.arm(kind, link);
      view.arm(null);
      return view.ctx.toast(`Pick a shape for ${row.name} from the list below.`);
    };
    const note = kind ? kind.label : view.ctx.kinds.pending(row) ? "Finding a shape…" : "Pick a shape";
    const props = {
      class: "list-item device-pick",
      type: "button",
      "data-key": `device:${row.id}`,
      "aria-pressed": String(chosen),
      title: row.entity,
      onpointerdown: (ev) => kind && this.press(ev, kind, link),
      onclick: pick,
    };
    const drawing = kind ? this.drawing(kind) : h("span", { class: "icon-box" }, icon(domainIcon(row.domain)));
    return h("button", props, drawing, h("span", { class: "grow device-name" }, h("span", { class: "name" }, row.name), h("span", { class: "sub" }, note)));
  }

  drop() {
    this.waiting = null;
    this.view.arm(null);
  }

  // --- The catalogue ---

  // The category's colour and pattern, which its items carry on the plan.

  swatch(category) {
    const id = `swatch-${category.id}`;
    const pattern = s("pattern", { id, patternUnits: "userSpaceOnUse", width: 8, height: 8 }, s("path", { d: CATEGORY_LOOKS[category.id].pattern, class: "hp-tex-ink" }));
    const box = { x: 0.75, y: 0.75, width: 18.5, height: 18.5, rx: 4 };
    return s(
      "svg",
      { class: `swatch ${categoryClass(category.id)}`, viewBox: "0 0 20 20", "aria-hidden": "true" },
      s("defs", null, pattern),
      s("rect", { ...box, class: "swatch-fill" }),
      s("rect", { ...box, class: "hp-tex", fill: `url(#${id})` }),
    );
  }

  group(category, folded, searching) {
    const head = [CATEGORY_LOOKS[category.id] ? this.swatch(category) : null, category.label];
    const tiles = h("div", { class: "palette-tiles" }, category.kinds.map((k) => this.tile(k)));
    if (!folded) return h("section", { class: "palette-group" }, h("h3", { class: "group-title with-swatch" }, head), tiles);
    const open = searching || Boolean(this.waiting) || this.openGroups.has(category.id);
    const toggle = (ev) => {
      if (searching || this.waiting) return;
      this.openGroups[ev.target.open ? "add" : "delete"](category.id);
    };
    const summary = h("summary", { class: "group-title with-swatch", "data-key": `group:${category.id}` }, head, h("span", { class: "group-count" }, String(category.kinds.length)));
    return h("details", { class: "palette-group folded", open, ontoggle: toggle }, summary, tiles);
  }

  // Strips are drawn with their own tool, so they have no tile here.

  renderList() {
    const active = this.listEl.getRootNode().activeElement;
    const key = active && this.listEl.contains(active) ? active.getAttribute("data-key") : null;
    const words = this.query.toLowerCase().split(/\s+/).filter(Boolean);
    const room = this.room;
    const groups = this.view.catalogue.categories
      .map((c) => ({ ...c, kinds: c.kinds.filter((k) => !k.linear && this.matches(k, c, words)) }))
      .filter((c) => c.kinds.length);
    replace(
      this.listEl,
      room ? this.areaSection(room, words) : null,
      room ? h("h3", { class: "group-title" }, "Everything else") : null,
      groups.length ? null : h("p", { class: "muted" }, "Nothing matches. Try another word, or use Furniture or Appliance as a stand-in."),
      groups.map((c) => this.group(c, Boolean(room), words.length > 0)),
    );
    if (key) this.listEl.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
  }

  // A mouse or pen press that leaves the tile becomes a drag onto the plan.
  // Touch keeps to tapping, so the list still scrolls under a finger.

  press(ev, kind, link = this.waiting) {
    if (ev.pointerType === "touch" || ev.button !== 0) return;
    const view = this.view;
    const start = [ev.clientX, ev.clientY];
    const over = (e) => {
      const rect = view.drawingEl.getBoundingClientRect();
      return e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom;
    };
    let dragging = false;
    const move = (e) => {
      if (!dragging && Math.hypot(e.clientX - start[0], e.clientY - start[1]) < DRAG_START) return;
      if (!dragging) view.routeFor(kind);
      dragging = true;
      if (over(e)) view.surface.preview(e, kind, link);
      else view.draft = null;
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
      if (over(e)) view.surface.place(kind, e, link);
      else view.drawOverlay();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }
}
