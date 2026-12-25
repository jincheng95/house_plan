// The 3D tab. Shows the house from an angle with live device states. Drag
// turns the view, the wheel or a pinch zooms, and a tap on a device opens it.
// From the keyboard the arrow keys turn the view and Tab reaches the devices.

import { h, replace, button, checkbox, iconButton } from "../lib/dom.js";
import { s } from "../lib/svg.js";
import { bbox } from "../lib/geometry.js";
import { makeProjection } from "../lib/project.js";
import { drawSpace, updateItems, floorStack, spreadToShow } from "../lib/render3d.js";
import { RENDER_STYLES } from "../lib/render_styles.js";
import { itemEntities } from "../lib/state.js";
import { loadPref, savePref } from "../lib/prefs.js";
import { Rover } from "../lib/roving.js";

// `explode` stays null until the user moves the Spread floors slider.
const DEFAULTS = { yaw: 35, pitch: 38, explode: null, cutaway: true, live: true, labels: true, floor: null };
const SAVED = Object.keys(DEFAULTS);
const TURN_STEP = 45;
const TAP_SLOP = 6;
const SPREAD_MAX = 6000;
const SETTLE_MS = 200;
const FIT_MARGIN = 1.08;

const SPACE_STYLES = `
.sp { display: flex; flex-direction: column; height: 100%; min-height: 0; }
.sp-bar { row-gap: var(--ha-space-1); column-gap: var(--ha-space-3); }
.sp-group { display: flex; align-items: center; }
.sp-slider { display: inline-flex; align-items: center; gap: var(--ha-space-2); min-height: var(--hp-target, var(--ha-space-10)); font-size: var(--ha-font-size-s); color: var(--secondary-text-color); white-space: nowrap; cursor: pointer; }
.sp-slider input { accent-color: var(--primary-color); width: calc(var(--ha-space-10) * 2.5); height: var(--hp-target, var(--ha-space-10)); margin: 0; cursor: pointer; }
.sp-stage {
  position: relative; flex: 1; min-height: calc(var(--ha-space-10) * 6); overflow: hidden; touch-action: none; cursor: grab;
  background: var(--primary-background-color); color: var(--primary-text-color);
  font-family: var(--ha-font-family-body, inherit);
}
.sp-stage:focus-visible { outline: 2px solid var(--primary-color); outline-offset: -2px; }
.sp-stage.sp-drag { cursor: grabbing; }
.sp-stage svg { position: absolute; inset: 0; width: 100%; height: 100%; display: block; user-select: none; -webkit-user-select: none; }
.sp-empty { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--ha-space-3); color: var(--secondary-text-color); padding: var(--ha-space-4); text-align: center; }
`;

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

export default class SpaceView {
  constructor(ctx) {
    this.ctx = ctx;
    this.view = { ...DEFAULTS, ...loadPref("space", {}), zoom: 1 };
    this.watched = new Map();
    this.owners = new Map();
    this.pointers = new Map();
    this.frame = 0;
    this.root = null;
    this.fast = false;
    this.visible = true;
    this.stale = false;
    this.spread = 0;

    this.svg = s("svg");
    this.empty = h("div", { class: "sp-empty", hidden: true });
    this.stage = h("div", { class: "sp-stage", tabindex: "0", role: "group", "aria-label": "The house in 3D. Arrow keys turn it, Tab reaches the devices." }, this.svg, this.empty);
    this.bar = h("div", { class: "floorbar sp-bar", role: "toolbar", "aria-label": "3D view" });
    this.el = h("div", { class: "sp" }, h("style", null, SPACE_STYLES + RENDER_STYLES), this.bar, this.stage);

    this.rover = new Rover(this.svg, { order: () => this.stops(), activate: (node) => this.tap(node), leave: () => this.stage.focus() });
    this.stage.addEventListener("pointerdown", (ev) => this.pointerDown(ev));
    this.stage.addEventListener("pointermove", (ev) => this.pointerMove(ev));
    this.stage.addEventListener("pointerup", (ev) => this.pointerUp(ev));
    this.stage.addEventListener("pointercancel", (ev) => this.pointerUp(ev));
    this.stage.addEventListener("wheel", (ev) => this.wheel(ev), { passive: false });
    this.stage.addEventListener("keydown", (ev) => this.key(ev));
    if (typeof ResizeObserver !== "undefined") new ResizeObserver(() => this.invalidate()).observe(this.stage);
    if (typeof IntersectionObserver !== "undefined") new IntersectionObserver((entries) => this.seen(entries[entries.length - 1].isIntersecting)).observe(this.stage);
  }

  // --- What the shell calls ---

  async show() {
    this.measure();
    this.renderBar();
    this.draw();
  }

  // A changed entity redraws only the items that read it.
  hassChanged(hass) {
    if (!this.root || this.frame) return;
    if (Boolean(hass.themes?.darkMode) !== this.dark) return this.invalidate();
    if (!this.view.live) return;
    const ids = new Set();
    for (const [entity, state] of this.watched) {
      if (hass.states[entity] === state) continue;
      this.watched.set(entity, hass.states[entity]);
      for (const id of this.owners.get(entity)) ids.add(id);
    }
    if (!ids.size) return;
    if (this.fast || !this.visible) {
      this.stale = true;
      return;
    }
    const hadFocus = this.rover.focused();
    if (updateItems(this.root, this.plan, [...ids], this.drawOptions(this.scale))) this.rover.refresh(hadFocus);
    else this.invalidate();
  }

  storeChanged() {
    this.measure();
    this.renderBar();
    this.invalidate();
  }

  // --- Data ---

  get plan() {
    return this.ctx.store.plan;
  }

  // Works out how far apart the floors start, for the plan as it is now.
  measure() {
    const plan = this.plan;
    this.spread = plan ? spreadToShow(plan, { yaw: this.view.yaw, pitch: this.view.pitch }) : 0;
  }

  get explode() {
    return this.view.explode ?? this.spread;
  }

  save() {
    savePref("space", Object.fromEntries(SAVED.map((key) => [key, this.view[key]])));
  }

  // A choice made in one step: saved and drawn in full.
  set(patch) {
    Object.assign(this.view, patch);
    this.save();
    this.renderBar();
    this.invalidate();
  }

  // --- Toolbar ---

  slider(label, value, min, max, step, name) {
    const input = h("input", {
      type: "range", min, max, step, value, "data-key": label,
      oninput: (ev) => this.drag({ [name]: Number(ev.target.value) }),
      onchange: () => this.settle(),
    });
    return h("label", { class: "sp-slider" }, label, input);
  }

  renderBar() {
    const plan = this.plan;
    const floors = plan ? floorStack(plan).map((f) => f.floor) : [];
    const v = this.view;
    if (v.floor && !floors.some((f) => f.id === v.floor)) v.floor = null;
    const root = this.bar.getRootNode();
    const focused = root.activeElement && this.bar.contains(root.activeElement) ? root.activeElement.getAttribute("data-key") : null;
    const segment = (label, floor) => h("button", { class: "segment", type: "button", "data-key": `floor ${floor}`, "aria-pressed": String(v.floor === floor || floors.length === 1), onclick: () => this.set({ floor }) }, label);
    replace(
      this.bar,
      h("div", { class: "segments flush", role: "group", "aria-label": "Floors" }, floors.length > 1 ? segment("All", null) : null, floors.map((f) => segment(f.name || "Floor", f.id))),
      h(
        "div",
        { class: "sp-group" },
        iconButton("mdi:rotate-left", "Turn left", () => this.set({ yaw: v.yaw - TURN_STEP }), { "data-key": "left" }),
        iconButton("mdi:rotate-right", "Turn right", () => this.set({ yaw: v.yaw + TURN_STEP }), { "data-key": "right" }),
        iconButton("mdi:fit-to-screen-outline", "Fit to view", () => this.set({ zoom: 1 }), { "data-key": "fit" }),
      ),
      this.slider("Tilt", v.pitch, 15, 80, 1, "pitch"),
      floors.length > 1 && v.floor === null ? this.slider("Spread floors", this.explode, 0, Math.max(SPREAD_MAX, this.spread), 100, "explode") : null,
      checkbox(v.cutaway, (cutaway) => this.set({ cutaway }), "Hide front walls", { "data-key": "cutaway" }),
      checkbox(v.live, (live) => this.set({ live }), "Live", { "data-key": "live", "aria-label": "Show live device states" }),
      checkbox(v.labels, (labels) => this.set({ labels }), "Labels", { "data-key": "labels", "aria-label": "Show room names" }),
    );

    // The bar is rebuilt on every change, so hand the focus back.
    if (focused) for (const el of this.bar.querySelectorAll("[data-key]")) if (el.getAttribute("data-key") === focused) el.focus();
  }

  // --- Drawing ---

  // One step of a gesture that turns or reshapes the house. The drawing
  // drops lights and animation until `settle`, and runs once per frame.
  drag(patch) {
    Object.assign(this.view, patch);
    this.fast = true;
    this.invalidate();
  }

  // One step of a zoom. Only the viewBox moves until `settle`.
  zoom(value) {
    this.view.zoom = clamp(value, 0.4, 8);
    const frame = this.plan ? this.frameFor(this.plan, this.drawOptions(1)) : null;
    if (frame) this.svg.setAttribute("viewBox", `${frame.x} ${frame.y} ${frame.w} ${frame.h}`);
    this.stale = true;
  }

  // The end of a gesture: save the view and draw it in full.
  settle() {
    clearTimeout(this.settleTimer);
    if (!this.fast && !this.stale) return;
    this.fast = false;
    this.save();
    this.invalidate();
  }

  invalidate() {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.draw();
    });
  }

  // Holds the animations and skips drawing while the view is out of sight.
  seen(visible) {
    this.visible = visible;
    this.svg.classList.toggle("hp-paused", !visible);
    if (visible && this.stale) this.invalidate();
  }

  drawOptions(scale) {
    const v = this.view;
    const hass = this.ctx.hass() || {};
    return {
      states: hass.states || {},
      catalogue: this.ctx.catalogue() || { kinds: [] },
      live: v.live,
      yaw: v.yaw,
      pitch: v.pitch,
      floors: v.floor ? [v.floor] : null,
      explode: v.floor ? 0 : this.explode,
      cutaway: v.cutaway,
      labels: v.labels,
      selection: new Set(),
      dark: Boolean(hass.themes?.darkMode),
      fast: this.fast,
      scale,
    };
  }

  // A viewBox that holds the house at any yaw, so turning does not make it
  // jump. Across, the house needs its footprint's diagonal. Down, it needs
  // that diagonal seen at the pitch, plus its height.
  frameFor(plan, opts) {
    const stack = floorStack(plan, opts);
    const points = stack.flatMap(({ floor }) => floor.rooms.flatMap((r) => r.polygon));
    if (!points.length) return null;
    const box = bbox(points);
    const low = Math.min(...stack.map((f) => f.base));
    const high = Math.max(...stack.map((f) => f.base + (f.floor.ceiling_height || plan.settings.ceiling_height || 2440)));
    const projection = makeProjection(opts);
    const centre = projection.point(box.x + box.w / 2, box.y + box.h / 2, (low + high) / 2);
    const pitch = (projection.pitch * Math.PI) / 180;
    const across = Math.hypot(box.w, box.h) * FIT_MARGIN;
    const down = (Math.hypot(box.w, box.h) * Math.sin(pitch) + (high - low) * Math.cos(pitch)) * FIT_MARGIN;
    const rect = this.stage.getBoundingClientRect();
    const [w, hgt] = [Math.max(rect.width, 50), Math.max(rect.height, 50)];
    const scale = Math.min(w / across, hgt / down) * this.view.zoom;
    return { x: centre[0] - w / scale / 2, y: centre[1] - hgt / scale / 2, w: w / scale, h: hgt / scale, scale };
  }

  draw() {
    if (!this.el.isConnected) {
      this.stale = true;
      return;
    }
    const plan = this.plan;
    const frame = plan ? this.frameFor(plan, this.drawOptions(1)) : null;
    this.empty.hidden = Boolean(frame);
    if (!frame) {
      this.root = null;
      this.svg.replaceChildren();
      replace(this.empty, "No rooms yet. Draw the house in the Plan tab, then come back here.", button("Open Plan", () => this.ctx.open("plan", {})));
      return;
    }
    const opts = this.drawOptions(frame.scale);
    const hadFocus = this.rover.focused();
    this.svg.setAttribute("viewBox", `${frame.x} ${frame.y} ${frame.w} ${frame.h}`);
    try {
      this.root = drawSpace(plan, opts);
      this.svg.replaceChildren(this.root);
    } catch (err) {
      console.error("House Plan: drawing the 3D view failed", err);
      return;
    }
    this.scale = frame.scale;
    this.dark = opts.dark;
    if (this.fast) return;
    this.stale = false;
    this.watch(plan, opts);
    this.rover.refresh(hadFocus);
  }

  // Remembers the state object of every entity the drawing read, and which
  // items and openings read it.
  watch(plan, opts) {
    this.watched.clear();
    this.owners.clear();
    const note = (entity, id) => {
      this.watched.set(entity, opts.states[entity]);
      if (!this.owners.has(entity)) this.owners.set(entity, new Set());
      this.owners.get(entity).add(id);
    };
    for (const { floor } of floorStack(plan, opts)) {
      for (const item of floor.items || []) for (const entity of itemEntities(item)) note(entity, item.id);
      for (const opening of floor.openings || []) if (opening.entity_id) note(opening.entity_id, opening.id);
    }
  }

  // The devices the keyboard visits: floor by floor, in plan order.
  stops() {
    const plan = this.plan;
    if (!plan) return [];
    return floorStack(plan, this.drawOptions(1)).flatMap(({ floor }) => [...(floor.items || []), ...(floor.openings || [])].map((thing) => thing.id));
  }

  // --- Input ---

  pointerDown(ev) {
    if (ev.target.closest && ev.target.closest(".sp-empty")) return;
    this.stage.setPointerCapture(ev.pointerId);
    this.pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    this.gesture = { x: ev.clientX, y: ev.clientY, yaw: this.view.yaw, pitch: this.view.pitch, zoom: this.view.zoom, moved: false, target: ev.target, spread: this.fingers() };
  }

  // The distance between two fingers, or 0 with fewer.
  fingers() {
    const pts = [...this.pointers.values()];
    return pts.length < 2 ? 0 : Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  }

  pointerMove(ev) {
    if (!this.pointers.has(ev.pointerId) || !this.gesture) return;
    this.pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    const start = this.gesture;
    if (this.pointers.size >= 2) {
      start.moved = true;
      if (start.spread > 0) this.zoom((start.zoom * this.fingers()) / start.spread);
      return;
    }
    const [dx, dy] = [ev.clientX - start.x, ev.clientY - start.y];
    if (!start.moved && Math.hypot(dx, dy) < TAP_SLOP) return;
    start.moved = true;
    this.stage.classList.add("sp-drag");
    this.drag({ yaw: start.yaw - dx * 0.4, pitch: clamp(start.pitch + dy * 0.25, 15, 80) });
  }

  pointerUp(ev) {
    if (!this.pointers.has(ev.pointerId)) return;
    this.pointers.delete(ev.pointerId);
    this.stage.classList.remove("sp-drag");
    const start = this.gesture;
    if (this.pointers.size) return;
    this.gesture = null;
    if (!start) return;
    if (start.moved) {
      this.settle();
      this.renderBar();
    } else if (ev.type === "pointerup") this.tap(start.target);
  }

  wheel(ev) {
    ev.preventDefault();
    this.zoom(this.view.zoom * Math.exp(-ev.deltaY * 0.0015));
    clearTimeout(this.settleTimer);
    this.settleTimer = setTimeout(() => this.settle(), SETTLE_MS);
  }

  key(ev) {
    const v = this.view;
    const turns = { ArrowLeft: { yaw: v.yaw - 15 }, ArrowRight: { yaw: v.yaw + 15 }, ArrowUp: { pitch: Math.min(80, v.pitch + 5) }, ArrowDown: { pitch: Math.max(15, v.pitch - 5) } };
    if (ev.target !== this.stage || !turns[ev.key]) return;
    ev.preventDefault();
    this.set(turns[ev.key]);
  }

  // Opens what was tapped: its entity when live, its place on the plan otherwise.
  tap(target) {
    const node = target && target.closest ? target.closest("[data-type='item'], [data-type='opening']") : null;
    if (!node) return;
    const id = node.getAttribute("data-id");
    let found = null;
    for (const floor of this.plan.floors) found ||= (floor.items || []).find((i) => i.id === id) || (floor.openings || []).find((o) => o.id === id);
    if (!found) return;
    if (this.view.live && found.entity_id) this.ctx.moreInfo(found.entity_id);
    else this.ctx.open("plan", { select: id });
  }
}

export { SpaceView };
