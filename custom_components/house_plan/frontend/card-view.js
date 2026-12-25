// The drawing half of `house-plan-card`. `card.js` loads this module when a
// card is first put on a page and hands it the element. The 3D renderer
// loads only for a card with `view: 3d`.

import { s } from "./lib/svg.js";
import { pointInPolygon, openingRooms } from "./lib/geometry.js";
import { drawFloor, floorBounds, updateItems } from "./lib/render2d.js";
import { RENDER_STYLES } from "./lib/render_styles.js";
import { itemEntities } from "./lib/state.js";
import { Rover } from "./lib/roving.js";

const DOMAIN = "house_plan";
const MARGIN = 0.04;

// Waits between tries while the integration does not answer. The last one repeats.
const RETRY_MS = [2000, 5000, 15000, 30000];

const CARD_STYLES = `
:host { display: block; height: 100%; }
ha-card { height: 100%; overflow: hidden; display: flex; flex-direction: column; }
.title { padding: var(--ha-space-3) var(--ha-space-4) 0; font-size: var(--ha-font-size-l); font-weight: var(--ha-font-weight-medium); color: var(--primary-text-color); }
.stage { flex: 1; min-height: 0; padding: var(--ha-space-2); color: var(--primary-text-color); }
svg { display: block; width: 100%; height: 100%; }
.note { padding: var(--ha-space-4); color: var(--secondary-text-color); font-size: var(--ha-font-size-s); }
`;

const el = (tag, className) => Object.assign(document.createElement(tag), className ? { className } : {});

export class CardView {
  constructor(host) {
    this.host = host;
    this.plan = null;
    this.catalogue = null;
    this.space = null;
    this.off = null;
    this.busy = false;
    this.failed = false;
    this.tries = 0;
    this.frame = 0;
    this.stale = true;
    this.visible = typeof IntersectionObserver === "undefined";
    this.drawn = null;
    this.watched = new Map();
    this.owners = new Map();
    this.onReady = () => this.reconnected();
    this.build();
  }

  // --- What the element calls ---

  connected() {
    if (typeof ResizeObserver !== "undefined") {
      this.resizes = new ResizeObserver(() => this.resized());
      this.resizes.observe(this.host);
    }
    if (typeof IntersectionObserver !== "undefined") {
      this.sights = new IntersectionObserver((entries) => this.seen(entries[entries.length - 1].isIntersecting));
      this.sights.observe(this.host);
    }
    this.load();
  }

  disconnected() {
    this.drop();
    clearTimeout(this.retry);
    this.listen(null);
    if (this.resizes) this.resizes.disconnect();
    if (this.sights) this.sights.disconnect();
  }

  configChanged() {
    const title = this.host.config.title || "";
    this.titleEl.textContent = title;
    this.titleEl.hidden = !title;
    this.invalidate();
  }

  hassChanged(hass) {
    if (!this.off && !this.failed) this.load();
    const drawn = this.drawn;
    if (!drawn || this.frame) return;
    if (Boolean(hass.themes && hass.themes.darkMode) !== drawn.opts.dark) return this.invalidate();
    if (!drawn.opts.live) return;
    const ids = new Set();
    for (const [entity, state] of this.watched) {
      if (hass.states[entity] === state) continue;
      this.watched.set(entity, hass.states[entity]);
      for (const id of this.owners.get(entity)) ids.add(id);
    }
    if (!ids.size) return;
    if (!this.visible) {
      this.stale = true;
      return;
    }
    const opts = { ...drawn.opts, states: hass.states };
    const hadFocus = this.rover.focused();
    const done = drawn.three ? this.space.updateItems(drawn.root, drawn.plan, [...ids], opts) : updateItems(drawn.root, drawn.plan, drawn.floor, [...ids], opts);
    if (done) this.rover.refresh(hadFocus);
    else this.invalidate();
  }

  // --- Data ---

  // Reads the catalogue and subscribes to the plan. A failure, such as the
  // integration not being loaded yet, is tried again after a wait.
  async load() {
    const hass = this.host.hass;
    if (this.busy || this.off || !hass || !this.host.isConnected) return;
    this.busy = true;
    clearTimeout(this.retry);
    this.listen(hass.connection);
    try {
      this.catalogue ||= await hass.callWS({ type: `${DOMAIN}/catalogue/get` }).then((answer) => answer.catalogue || answer);
      const off = await hass.connection.subscribeMessage((message) => this.planChanged(message.plan), { type: `${DOMAIN}/plan/subscribe` }, { resubscribe: false });
      if (this.host.isConnected) this.off = off;
      else off();
      this.failed = false;
      this.tries = 0;
    } catch {
      this.failed = true;
      if (this.host.isConnected) this.retry = setTimeout(() => this.load(), RETRY_MS[Math.min(this.tries, RETRY_MS.length - 1)]);
      this.tries += 1;
    }
    this.busy = false;
    this.invalidate();
  }

  planChanged(plan) {
    this.plan = plan;
    this.invalidate();
  }

  drop() {
    const off = this.off;
    this.off = null;
    if (off) Promise.resolve().then(off).catch(() => null);
  }

  // Follows one connection's `ready` event, which fires after a reconnect.
  listen(connection) {
    const next = connection && connection.addEventListener ? connection : null;
    if (this.connection === next) return;
    if (this.connection) this.connection.removeEventListener("ready", this.onReady);
    this.connection = next;
    if (next) next.addEventListener("ready", this.onReady);
  }

  // The old subscription ended with the old connection.
  reconnected() {
    this.drop();
    this.tries = 0;
    this.failed = false;
    this.load();
  }

  // The floor and room the config names.
  target() {
    const plan = this.plan;
    const { floor: want, area } = this.host.config;
    let floor = null;
    let room = null;
    if (area) {
      for (const f of plan.floors) {
        const hit = f.rooms.find((r) => r.area_id === area || r.id === area);
        if (hit) [floor, room] = [f, hit];
      }
      if (!room) return { problem: `No room on the plan is linked to the area "${area}".` };
    }
    if (!floor && want !== undefined && want !== null) {
      floor = plan.floors.find((f) => f.id === want || f.ha_floor_id === want || f.name === want || String(f.level) === String(want));
      if (!floor) return { problem: `The plan has no floor "${want}".` };
    }
    floor ||= [...plan.floors].sort((a, b) => (a.level || 0) - (b.level || 0)).find((f) => (f.level || 0) >= 0) || plan.floors[0];
    return floor ? { floor, room } : { problem: "The house plan has no floors yet." };
  }

  // --- Drawing ---

  build() {
    const root = this.host.shadowRoot || this.host.attachShadow({ mode: "open" });
    const style = el("style");
    style.textContent = CARD_STYLES + RENDER_STYLES;
    this.card = el("ha-card");
    this.titleEl = el("div", "title");
    this.stage = el("div", "stage");
    this.svg = s("svg");
    this.note = el("div", "note");
    this.note.hidden = true;
    this.stage.append(this.svg);
    this.card.append(this.titleEl, this.stage, this.note);
    root.replaceChildren(style, this.card);
    this.svg.addEventListener("click", (ev) => this.tap(ev.target));
    this.rover = new Rover(this.svg, { order: () => this.stops(), activate: (node) => this.tap(node) });
    this.configChanged();
  }

  // A card out of sight waits, and draws once when it comes back.
  invalidate() {
    this.stale = true;
    if (this.frame || !this.visible) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.draw();
    });
  }

  seen(visible) {
    this.visible = visible;
    this.svg.classList.toggle("hp-paused", !visible);
    if (visible && this.stale) this.invalidate();
  }

  resized() {
    const width = this.stage.clientWidth;
    if (width === this.width) return;
    this.width = width;
    this.invalidate();
  }

  say(text) {
    this.note.textContent = text || "";
    this.note.hidden = !text;
    this.stage.hidden = Boolean(text);
    if (text) this.drawn = null;
  }

  draw() {
    this.stale = false;
    const hass = this.host.hass;
    if (!this.plan || !this.catalogue || !hass) return this.say(this.failed ? "House Plan is not loaded." : "");
    const target = this.target();
    if (target.problem) return this.say(target.problem);
    const config = this.host.config;
    const three = config.view === "3d";
    if (three && !this.space) {
      import("./lib/render3d.js").then((module) => {
        this.space = module;
        this.invalidate();
      });
      return null;
    }
    this.say("");

    const { floor, room } = target;
    const base = { states: hass.states, catalogue: this.catalogue, live: config.live !== false, labels: !room, selection: new Set(), dark: Boolean(hass.themes && hass.themes.darkMode) };
    const width = Math.max(this.stage.clientWidth, 120);
    const shown = room ? roomOnly(floor, room) : floor;
    const plan = three ? { ...this.plan, floors: [shown] } : this.plan;
    const fit = three ? { ...base, yaw: config.yaw ?? 35, pitch: config.pitch ?? 38, floors: [floor.id], cutaway: true, explode: 0 } : { ...base, room: room ? room.id : null, dimensions: false, units: "metric" };
    const box = three ? this.space.spaceBounds(plan, fit) : floorBounds(plan, floor, fit.room);
    const pad = Math.max(box.w, box.h) * MARGIN;
    const view = { x: box.x - pad, y: box.y - pad, w: box.w + pad * 2, h: box.h + pad * 2 };
    const opts = { ...fit, scale: width / view.w };
    const hadFocus = this.rover.focused();
    this.svg.setAttribute("viewBox", `${view.x} ${view.y} ${view.w} ${view.h}`);
    this.svg.style.aspectRatio = `${view.w} / ${view.h}`;

    try {
      const root = three ? this.space.drawSpace(plan, opts) : drawFloor(plan, floor, opts);
      this.svg.replaceChildren(root);
      this.drawn = { root, three, plan, floor, shown, opts };
    } catch (err) {
      console.error("house-plan-card: drawing failed", err);
      return this.say("The plan could not be drawn.");
    }
    this.watch(shown, hass.states);
    this.rover.refresh(hadFocus);
    return null;
  }

  // Remembers the state object of every entity the drawing read, and which
  // items and openings read it.
  watch(shown, states) {
    this.watched.clear();
    this.owners.clear();
    const note = (entity, id) => {
      this.watched.set(entity, states[entity]);
      if (!this.owners.has(entity)) this.owners.set(entity, new Set());
      this.owners.get(entity).add(id);
    };
    for (const item of shown.items || []) for (const entity of itemEntities(item)) note(entity, item.id);
    for (const opening of shown.openings || []) if (opening.entity_id) note(opening.entity_id, opening.id);
  }

  // What the keyboard visits: the drawn things that open a dialog.
  stops() {
    if (!this.drawn || this.host.config.tap === "none") return [];
    const { shown } = this.drawn;
    return [...(shown.items || []), ...(shown.openings || [])].filter((thing) => thing.entity_id).map((thing) => thing.id);
  }

  tap(target) {
    if (this.host.config.tap === "none" || !this.drawn) return;
    const node = target.closest ? target.closest("[data-type='item'], [data-type='opening']") : null;
    if (!node) return;
    const id = node.getAttribute("data-id");
    const { shown } = this.drawn;
    const hit = (shown.items || []).find((i) => i.id === id) || (shown.openings || []).find((o) => o.id === id);
    if (hit && hit.entity_id) this.host.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId: hit.entity_id }, bubbles: true, composed: true }));
  }
}

// A copy of the floor that holds one room and what belongs to it.
function roomOnly(floor, room) {
  return {
    ...floor,
    rooms: [room],
    openings: (floor.openings || []).filter((o) => openingRooms(floor, o).includes(room.id)),
    items: (floor.items || []).filter((i) => pointInPolygon([i.position[0], i.position[1]], room.polygon)),
  };
}
