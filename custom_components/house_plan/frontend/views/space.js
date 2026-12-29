// The 3D view of the workspace. It draws the plan's scope from an angle.
// Drag turns the view, the wheel or a pinch zooms, and a tap selects. The
// workspace (`host`) owns the scope, the selection and the live switch.
// `SpaceEdit` places items here and moves the selected one.

import { h, replace, button, checkbox } from "../lib/dom.js";
import { s } from "../lib/svg.js";
import { bbox } from "../lib/geometry.js";
import { makeProjection } from "../lib/project.js";
import { drawSpace, updateItems, floorStack, spreadToShow } from "../lib/render3d.js";
import { itemEntities } from "../lib/state.js";
import { loadPref, savePref } from "../lib/prefs.js";
import { layerOf } from "../lib/scope.js";
import { Rover } from "../lib/roving.js";
import { SpaceEdit } from "./space_edit.js";

// `explode` stays null until the user moves the Spread floors slider.
const DEFAULTS = { yaw: 35, pitch: 38, explode: null, cutaway: true, labels: true, ceiling: false };
const SAVED = Object.keys(DEFAULTS);
const TURN_STEP = 45;
const TAP_SLOP = 6;
const SPREAD_MAX = 6000;
const SETTLE_MS = 200;
const FIT_MARGIN = 1.08;

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const pick = (from, keys) => Object.fromEntries(keys.filter((key) => key in from).map((key) => [key, from[key]]));

export class SpaceView {
  constructor(ctx, host) {
    this.ctx = ctx;
    this.host = host;
    this.view = { ...DEFAULTS, ...pick(loadPref("space", {}), SAVED), zoom: 1 };
    this.watched = new Map();
    this.owners = new Map();
    this.pointers = new Map();
    this.frame = 0;
    this.root = null;
    this.fast = false;
    this.visible = true;
    this.stale = false;
    this.spread = 0;
    this.edit = new SpaceEdit(this, host);

    this.scene = s("g");
    this.overlay = s("g", { class: "overlay" });
    this.svg = s("svg", null, this.scene, this.overlay);
    this.empty = h("div", { class: "sp-empty", hidden: true });
    const label = "The house in 3D. Arrow keys turn it or move the selected item, Tab reaches the devices, and ? lists all shortcuts.";
    this.stage = h("div", { class: "sp-stage", tabindex: "0", role: "group", "aria-label": label }, this.svg, this.empty);
    this.options = h("div", { class: "view-options", role: "group", "aria-label": "3D options", hidden: true });

    this.rover = new Rover(this.svg, { order: () => this.stops(), activate: (node) => this.tap(node), leave: () => this.stage.focus() });
    this.stage.addEventListener("mousedown", (ev) => ev.preventDefault());
    this.stage.addEventListener("pointerdown", (ev) => this.pointerDown(ev));
    this.stage.addEventListener("pointermove", (ev) => this.pointerMove(ev));
    this.stage.addEventListener("pointerup", (ev) => this.pointerUp(ev));
    this.stage.addEventListener("pointercancel", (ev) => this.pointerUp(ev));
    this.stage.addEventListener("pointerleave", () => this.edit.leave());
    this.stage.addEventListener("wheel", (ev) => this.wheel(ev), { passive: false });
    if (typeof ResizeObserver !== "undefined") new ResizeObserver(() => this.invalidate()).observe(this.stage);
    if (typeof IntersectionObserver !== "undefined") new IntersectionObserver((entries) => this.seen(entries[entries.length - 1].isIntersecting)).observe(this.stage);
  }

  // --- What the workspace calls ---

  show() {
    this.measure();
    this.renderOptions();
    this.draw();
  }

  // A changed entity redraws only the items that read it.
  hassChanged(hass) {
    if (!this.root || this.frame) return;
    if (Boolean(hass.themes?.darkMode) !== this.dark) return this.invalidate();
    if (!this.host.live) return;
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

  // Turns the view by a key. True when the key was used.
  key(ev) {
    const v = this.view;
    const turns = { ArrowLeft: { yaw: v.yaw - 15 }, ArrowRight: { yaw: v.yaw + 15 }, ArrowUp: { pitch: Math.min(80, v.pitch + 5) }, ArrowDown: { pitch: Math.max(15, v.pitch - 5) } };
    if (!turns[ev.key]) return false;
    this.set(turns[ev.key]);
    return true;
  }

  turn(direction) {
    this.set({ yaw: this.view.yaw + direction * TURN_STEP });
  }

  zoomBy(factor) {
    this.zoom(this.view.zoom * factor);
    this.settle();
  }

  fit() {
    this.set({ zoom: 1 });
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
    savePref("space", pick(this.view, SAVED));
  }

  // A choice made in one step: saved and drawn in full.
  set(patch) {
    Object.assign(this.view, patch);
    this.save();
    this.renderOptions();
    this.invalidate();
  }

  // --- Options ---

  slider(label, value, min, max, step, name) {
    const input = h("input", {
      type: "range", min, max, step, value, "data-key": name,
      oninput: (ev) => this.drag({ [name]: Number(ev.target.value) }),
      onchange: () => this.settle(),
    });
    return h("label", { class: "sp-slider" }, h("span", null, label), input);
  }

  // True while the selection hangs from the ceiling, which then shows itself.

  ceilingPicked() {
    const picked = this.host.selection;
    if (!picked || picked.type !== "item") return false;
    const item = (this.host.plan?.floors || []).flatMap((f) => f.items || []).find((i) => i.id === picked.id);
    const kind = item && (this.ctx.catalogue()?.kinds || []).find((k) => k.id === item.kind);
    return Boolean(kind) && layerOf(kind) === "ceiling";
  }

  renderOptions() {
    const v = this.view;
    const many = !this.host.scope.floor;
    const key = this.options.getRootNode().activeElement?.getAttribute?.("data-key");
    const had = key && this.options.contains(this.options.getRootNode().activeElement);
    replace(
      this.options,
      this.slider("Tilt", v.pitch, 15, 80, 1, "pitch"),
      many ? this.slider("Spread floors", this.explode, 0, Math.max(SPREAD_MAX, this.spread), 100, "explode") : null,
      checkbox(v.cutaway, (cutaway) => this.set({ cutaway }), "Hide front walls", { "data-key": "cutaway" }),
      checkbox(v.labels, (labels) => this.set({ labels }), "Room names", { "data-key": "labels" }),
      checkbox(v.ceiling, (ceiling) => this.set({ ceiling }), "Show the ceiling", { "data-key": "ceiling" }),
    );
    if (had) this.options.querySelector(`[data-key="${key}"]`)?.focus();
  }

  // --- Drawing ---

  // One step of a gesture that turns or reshapes the house. The drawing
  // drops lights and animation until `settle`, and runs once per frame.
  drag(patch) {
    Object.assign(this.view, patch);
    this.fast = true;
    this.invalidate();
  }

  // One step of a zoom. Only the viewBox and the overlay move until `settle`.
  zoom(value) {
    this.view.zoom = clamp(value, 0.4, 8);
    const frame = this.plan ? this.frameFor(this.plan, this.drawOptions(1)) : null;
    if (frame) {
      this.svg.setAttribute("viewBox", `${frame.x} ${frame.y} ${frame.w} ${frame.h}`);
      this.scale = frame.scale;
      this.box = frame;
      this.drawOverlay();
    }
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
    const { floor, room } = this.host.scope;
    const hass = this.ctx.hass() || {};
    return {
      states: hass.states || {},
      catalogue: this.ctx.catalogue() || { kinds: [] },
      live: this.host.live,
      yaw: v.yaw,
      pitch: v.pitch,
      floors: floor ? [floor] : null,
      room,
      explode: floor ? 0 : this.explode,
      cutaway: v.cutaway,
      labels: v.labels,
      ceiling: v.ceiling || this.ceilingPicked(),
      selection: new Set(this.host.selection ? [this.host.selection.id] : []),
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
    if (!this.stage.isConnected || this.stage.hidden) {
      this.stale = true;
      return;
    }
    const plan = this.plan;
    const frame = plan ? this.frameFor(plan, this.drawOptions(1)) : null;
    this.empty.hidden = Boolean(frame);
    if (!frame) {
      this.root = null;
      this.scene.replaceChildren();
      this.overlay.replaceChildren();
      replace(this.empty, "No rooms here yet. Draw them in the Plan view.", button("Open Plan view", () => this.host.setMode("plan")));
      return;
    }
    const opts = this.drawOptions(frame.scale);
    const hadFocus = this.rover.focused();
    this.svg.setAttribute("viewBox", `${frame.x} ${frame.y} ${frame.w} ${frame.h}`);
    try {
      this.root = drawSpace(plan, opts);
      this.scene.replaceChildren(this.root);
    } catch (err) {
      console.error("House Plan: drawing the 3D view failed", err);
      return;
    }
    this.scale = frame.scale;
    this.box = frame;
    this.dark = opts.dark;
    this.drawOverlay();
    if (this.fast) return;
    this.stale = false;
    this.watch(plan, opts);
    this.rover.refresh(hadFocus);
  }

  // How one floor meets the screen, or null when it is out of scope. Heights
  // count from that floor.
  //   place(x, y, z)   the point of the drawing where a plan point lands
  //   ray(ev)          the plan points under the pointer, for `lib/placement.js`
  lens(floorId) {
    const opts = this.drawOptions(1);
    const entry = floorStack(this.plan, opts).find(({ floor }) => floor.id === floorId);
    if (!entry || !this.box) return null;
    const projection = makeProjection(opts);
    const [, drop] = projection.point(0, 0, entry.base);
    return {
      projection,
      place: (x, y, z = 0) => projection.point(x, y, entry.base + z),
      ray: ({ clientX, clientY }) => {
        const rect = this.stage.getBoundingClientRect();
        return projection.ray(this.box.x + (clientX - rect.left) / this.scale, this.box.y + (clientY - rect.top) / this.scale - drop);
      },
    };
  }

  drawOverlay() {
    this.stage.classList.toggle("sp-place", this.host.placing && Boolean(this.host.armedKind));
    replace(this.overlay, this.scale ? this.edit.marks() : null);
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
    this.stage.focus({ preventScroll: true });
    this.stage.setPointerCapture(ev.pointerId);
    this.pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (this.pointers.size === 1 && this.edit.down(ev)) return;
    if (this.edit.active) this.edit.up();
    this.gesture = { x: ev.clientX, y: ev.clientY, yaw: this.view.yaw, pitch: this.view.pitch, zoom: this.view.zoom, moved: false, target: ev.target, spread: this.fingers() };
  }

  // The distance between two fingers, or 0 with fewer.
  fingers() {
    const pts = [...this.pointers.values()];
    return pts.length < 2 ? 0 : Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  }

  pointerMove(ev) {
    if (!this.pointers.has(ev.pointerId)) return this.edit.hover(ev);
    this.pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (this.edit.active) return this.edit.move(ev);
    if (!this.gesture) return;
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
    if (this.edit.active) return this.edit.up(ev);
    const start = this.gesture;
    if (this.pointers.size) return;
    this.gesture = null;
    if (!start) return;
    if (start.moved) {
      this.settle();
      this.renderOptions();
    } else if (ev.type === "pointerup") this.tap(start.target, ev);
  }

  wheel(ev) {
    ev.preventDefault();
    this.zoom(this.view.zoom * Math.exp(-ev.deltaY * 0.0015));
    clearTimeout(this.settleTimer);
    this.settleTimer = setTimeout(() => this.settle(), SETTLE_MS);
  }

  // Selects what was tapped, or opens the field of a tapped measurement.
  tap(target, ev = null) {
    if (ev && this.edit.tap(ev)) return;
    const gap = target?.closest?.("[data-handle='gap']");
    if (gap && ev) return this.host.openGap(gap.dataset.side, ev.clientX, ev.clientY);
    const node = target?.closest?.("[data-type]");
    this.host.select(node ? { type: node.getAttribute("data-type"), id: node.getAttribute("data-id") } : null);
  }
}
