// The Plan tab: the workspace for the whole house. It shows the plan or the
// 3D view of one scope (every floor, a floor or a room) and adds the scope
// bar, the tool rail, the rulers, the overlay with handles and measurements,
// and the inspector. Both views share the draft, the selection, the scope,
// the palette and the inspector.
//
// The workspace has two tasks. `floorplan` draws rooms, doors and windows.
// `area` fits a room out with devices, furniture, strips and zones. Each
// task has its own tools, and picks only what it edits.
//
// The tools read `task`, `mode`, `layer` and `scope` from here. `routeFor` decides
// which view and layer a kind is placed in.

import { button, debounce, h, iconButton, icon, replace } from "../lib/dom.js";
import { clashes, floorWarnings } from "../lib/checks.js";
import * as geo from "../lib/geometry.js";
import { keyPlace, mayUse } from "../lib/keys.js";
import * as model from "../lib/model.js";
import { rulerUnit } from "../lib/ruler.js";
import { SYSTEMS, SYSTEM_NAMES } from "../lib/units.js";
import { loadPref, removePref, savePref } from "../lib/prefs.js";
import { RENDER_STYLES, drawFloor, drawHouse, floorBounds, houseBounds, updateItems } from "../lib/render2d.js";
import { itemInRoom, layerOf, placeOf, routeOf, stopsIn, validScope } from "../lib/scope.js";
import { itemEntities } from "../lib/state.js";
import { Canvas } from "./canvas.js";
import { GapField } from "./gapfield.js";
import { Inspector } from "./inspector.js";
import * as overlay from "./overlay.js";
import { Palette } from "./palette.js";
import { Rulers } from "./rulers.js";
import { ScopeBar } from "./scopebar.js";
import { SpaceView } from "./space.js";
import { CORNER_HINT, Interaction, PLACING, SHORTCUTS, TOOLS, toolsFor } from "./tools.js";

// Pixels kept free for the zoom buttons when the floor is fitted to the view.

const CONTROLS_INSET = 52;
// The tools that work in the 3D view.

const SPACE_TOOLS = ["select", ...PLACING];
const SPACE_HINT = "Drag to turn the house and scroll to zoom. Click something to select it, then drag it or its handles.";

// The names a gap field takes.

export const GAP_LABELS = { left: "Left gap", right: "Right gap", back: "Back gap", front: "Front gap", floor: "Height above the floor", ceiling: "Gap to the ceiling" };

export default class PlanView {
  constructor(ctx) {
    this.ctx = ctx;
    this.tool = "select";
    this.selection = null;
    this.draft = null;
    this.snap = null;
    this.armedKind = null;
    this.armedLink = null;
    this.activeHandle = null;
    this.keyboardFocus = false;
    this.labels = true;
    this.dimensions = loadPref("plan.dimensions", false);
    this.rulersOn = loadPref("plan.rulers", true);
    this.underlayId = loadPref("plan.underlay", null);
    this.sheetOpen = false;
    this.startedBlank = false;
    this.frame = 0;

    // Labels and small symbols are sized for the zoom, so the floor is
    // drawn again shortly after the zoom settles.

    this.drawnScale = 0;
    const redraw = debounce(() => this.drawScene(), 120);
    this.rulers = new Rulers(this);
    this.canvas = new Canvas(() => {
      this.rulers.draw();
      this.drawOverlay();
      if (this.canvas.scale !== this.drawnScale) redraw();
    });
    this.interaction = new Interaction(this);
    this.interaction.attach(this.canvas.el);
    this.inspector = new Inspector(this);
    this.palette = new Palette(this);
    this.space = new SpaceView(ctx, this);
    this.scopeBar = new ScopeBar(this);
    this.gapField = new GapField(ctx, { apply: (side, mm) => this.applyGap(side, mm), done: () => this.focusStage() });

    this.styleEl = h("style", null, RENDER_STYLES);
    this.rail = h("div", { class: "rail", role: "toolbar", "aria-label": "Drawing tools", onscroll: () => this.updateRailCue() });
    this.railBack = iconButton("mdi:chevron-left", "Earlier tools", () => this.scrollRail(-1), { class: "rail-cue start", hidden: true, tabindex: "-1" });
    this.railMore = iconButton("mdi:chevron-right", "More tools", () => this.scrollRail(1), { class: "rail-cue end", hidden: true, tabindex: "-1" });
    this.railWrap = h("div", { class: "rail-wrap" }, this.rail, this.railBack, this.railMore);
    this.hintEl = h("div", { class: "stage-hint", role: "status" });
    this.warnEl = h("div", { class: "stage-warning", role: "status", hidden: true });
    this.spokenEl = h("div", { class: "sr-only", role: "status", "aria-live": "polite" });
    this.emptyEl = h("div", { class: "empty-state", hidden: true });
    this.viewButtons = h("div", { class: "view-buttons", role: "group", "aria-label": "View" });
    this.stage = h(
      "div",
      { class: "stage" },
      this.canvas.el,
      this.rulers.el,
      this.space.stage,
      this.viewButtons,
      this.space.options,
      this.warnEl,
      this.hintEl,
      this.gapField.el,
      this.spokenEl,
      this.emptyEl,
    );
    this.sideTitle = h("h2", { class: "side-title", id: "side-title" });
    this.sideName = h("span", { class: "side-name" });
    this.sideBody = h("div", { class: "side-body" });
    this.sheetToggle = iconButton("mdi:chevron-up", "Show details", (ev) => (ev.stopPropagation(), this.toggleSheet()), { class: "sheet-toggle" });
    const tapHead = () => this.ctx.narrow() && this.toggleSheet();
    this.sideHead = h("header", { class: "side-head", onclick: tapHead }, this.sideTitle, this.sideName, this.sheetToggle);
    this.side = h("aside", { class: "side", "aria-labelledby": "side-title" }, this.sideHead, this.sideBody);
    this.el = h(
      "div",
      { class: "editor", onkeyup: (ev) => this.interaction.keyUp(ev) },
      this.styleEl,
      this.scopeBar.el,
      h("div", { class: "workspace" }, this.railWrap, this.stage, this.side),
    );
  }

  // --- State the tools and the inspector read ---

  get plan() {
    return this.ctx.store.plan;
  }

  get catalogue() {
    return this.ctx.catalogue();
  }

  get units() {
    return this.ctx.units();
  }

  // `floorplan` or `area`.

  get task() {
    return this.ctx.state.task;
  }

  // True while live device states are drawn.

  get live() {
    return this.ctx.state.live;
  }

  // True while a tool places something picked from the list.

  get placing() {
    return PLACING.includes(this.tool);
  }

  // `plan` or `3d`.

  get mode() {
    return this.ctx.state.mode;
  }

  // The plan's layer, `floor` or `ceiling`.

  get layer() {
    return this.ctx.state.layer;
  }

  // `{ floor, room }`, with null for all of them.

  get scope() {
    return validScope(this.plan, this.ctx.state.scope);
  }

  // The floor that edits go to: the one in scope, else the selection's.

  get floorId() {
    const { floor } = this.scope;
    if (floor || !this.selection) return floor;
    return model.locate(this.plan, this.selection.id)?.floor.id ?? null;
  }

  get floor() {
    return model.findFloor(this.plan, this.floorId);
  }

  // What takes the pointer in the current view. Both answer `preview` and `place`.

  get surface() {
    return this.mode === "3d" ? this.space.edit : this.interaction;
  }

  get drawingEl() {
    return this.mode === "3d" ? this.space.stage : this.canvas.el;
  }

  // True in the Plan view of the whole house, which shows floors to choose from.

  get choosing() {
    return this.mode === "plan" && !this.scope.floor && this.plan.floors.length > 0;
  }

  // The current floor's id inside an edit; makes a ground floor in a blank plan.

  ensureFloor(plan) {
    if (!plan.floors.length) this.ctx.setWorkspace({ scope: { floor: model.addFloor(plan, { level: 0 }).id, room: null } });
    return this.ctx.state.scope.floor;
  }

  // The selected item, its floor, the gaps around it and the heights under
  // and over it, or null. A strip has no box to measure from.

  measured() {
    const found = this.selection?.type === "item" ? model.locate(this.plan, this.selection.id) : null;
    if (!found || found.object.path) return null;
    return { item: found.object, floor: found.floor, ...this.measure(found.floor, found.object) };
  }

  measure(floor, item) {
    const room = model.findRoom(floor, this.scope.room) || geo.roomAt(floor, item.position);
    const inside = room && itemInRoom(floor, room.id, item);
    const ceiling = model.ceilingAt(this.plan, floor, item.position);
    const [base, top] = [item.position[2], item.position[2] + item.size[2]];
    const gaps = inside ? geo.clearances(item, room) : geo.clearances(item, null, geo.roomEdges(floor));
    return { gaps, heights: { floor: base, ceiling: ceiling - top, base, top } };
  }

  // --- View contract ---

  // `params.select` is the id of something to open the tab on: it is
  // brought into scope, selected and given the keyboard, in the Plan view.

  async show(params = {}) {
    await this.ctx.pickers();
    const found = params.select ? model.locate(this.plan, params.select) : null;
    if (found) this.bringIntoScope(found);
    this.renderAll();
    const place = () => {
      this.canvas.measure();
      if (found?.type === "item") {
        this.fit();
        this.canvas.centreOn(found.object.position);
        this.canvas.zoomBy(Math.max(1, 0.12 / this.canvas.scale));
      } else if (this.fittedTo !== this.scopeKey || params.fit) this.fitPlan();
      this.updateRailCue();
      if (found) this.canvas.el.focus({ preventScroll: true });
    };

    // The first frame shows the fitted floor when the canvas already has a size.

    if (this.mode === "3d") this.updateRailCue();
    else if (this.canvas.el.getBoundingClientRect().width) place();
    else requestAnimationFrame(place);
  }

  bringIntoScope({ type, floor, object }) {
    const { room } = this.scope;
    const inside = room && (type === "item" ? itemInRoom(floor, room, object) : object.id === room);
    const layer = type === "item" && this.layer === "ceiling" ? layerOf(this.catalogue.byId[object.kind]) : "floor";
    const task = type === "room" ? "floorplan" : type === "opening" ? this.task : "area";
    this.ctx.setWorkspace({ task, mode: "plan", layer, scope: { floor: floor.id, room: inside && task === "area" ? room : null } });
    this.tool = "select";
    this.selection = { type, id: object.id };
    this.activeHandle = null;
  }

  // The inspector and the floor bar are left alone while a drag runs; the
  // commit at its end redraws them.

  storeChanged() {
    if (this.selection && !model.locate(this.plan, this.selection.id)) this.selection = null;
    this.space.measure();
    this.invalidate(!this.interaction.drag && !this.space.edit.active);
  }

  // Live mode redraws what a changed entity belongs to.

  hassChanged(hass, last) {
    if (this.placing && ["devices", "entities", "areas"].some((key) => hass[key] !== last?.[key])) this.renderSide();
    if (this.mode === "3d") return this.space.hassChanged(hass);
    if (hass.themes?.darkMode !== last?.themes?.darkMode) this.invalidate();
    if (!this.live || !last || hass.states === last.states) return;
    const changed = (id) => id && hass.states[id] !== last.states[id];
    const ids = this.shownFloors().flatMap((floor) => [
      ...floor.items.filter((i) => itemEntities(i).some(changed)).map((i) => i.id),
      ...floor.openings.filter((o) => changed(o.entity_id)).map((o) => o.id),
    ]);
    if (!ids.length) return;
    if (this.frame) this.invalidate(false);
    else this.drawStates(ids);
  }

  shownFloors() {
    return this.choosing ? this.plan.floors : [this.floor].filter(Boolean);
  }

  narrowChanged() {
    this.renderAll();
    requestAnimationFrame(() => {
      this.canvas.measure();
      this.fit();
      this.updateRailCue();
    });
  }

  // --- Drawing ---

  // Redraws on the next frame. `chrome` false keeps the inspector as it is.

  invalidate(chrome = true) {
    this.pendingChrome ||= chrome;
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      const withChrome = this.pendingChrome;
      this.pendingChrome = false;
      this.drawScene();
      this.rulers.draw();
      this.drawOverlay();
      this.renderWarning();
      if (withChrome) {
        this.scopeBar.render();
        this.renderSide();
        this.renderEmpty();
      }
    });
  }

  renderAll() {
    this.scopeBar.render();
    this.renderViewButtons();
    this.renderRail();
    this.renderSide();
    this.renderEmpty();
    this.renderWarning();
    this.renderMode();
    this.drawScene();
    this.drawOverlay();
  }

  // Puts the drawing of the current view on the stage.

  renderMode() {
    const space = this.mode === "3d";
    this.canvas.el.toggleAttribute("hidden", space);
    this.space.stage.hidden = !space;
    this.space.options.hidden = !space || !this.optionsOpen;
    this.stage.classList.toggle("in-3d", space);
    this.stage.classList.toggle("ruled", this.rulersOn && !space);
    this.rulers.draw();
    if (space) this.space.show();
  }

  drawScene() {
    if (this.mode === "3d") return this.space.draw();
    const floor = this.floor;
    this.drawn = [];
    if (!floor && !this.choosing) return replace(this.canvas.scene);
    this.drawnScale = this.canvas.scale;
    let root;
    try {
      root = this.choosing ? drawHouse(this.plan, this.drawOptions()) : drawFloor(this.plan, floor, this.drawOptions());
    } catch (err) {
      console.error("House Plan: drawing the floor failed", err);
      return;
    }
    this.drawn = this.choosing ? [...root.querySelectorAll("[data-floor]")] : [root];
    replace(this.canvas.scene, root);
  }

  drawOptions() {
    const hass = this.ctx.hass();
    return {
      states: this.live ? hass.states : {},
      catalogue: this.catalogue,
      live: this.live,
      labels: this.labels,
      dimensions: this.dimensions,
      scale: this.drawnScale,
      dark: Boolean(hass.themes?.darkMode),
      selection: new Set(this.selection ? [this.selection.id] : []),
      room: this.scope.room,
      context: true,
      layer: this.layer,
      down: this.canvas.size[1] > this.canvas.size[0],
      units: this.units,
    };
  }

  // Redraws only the items and openings whose entities changed state.

  drawStates(ids) {
    let done = false;
    try {
      const floorOf = (node) => model.findFloor(this.plan, node.getAttribute("data-floor"));
      done = this.drawn.length > 0 && this.drawn.every((node) => updateItems(node, this.plan, floorOf(node), ids, this.drawOptions()));
    } catch (err) {
      console.error("House Plan: updating the floor failed", err);
    }
    if (!done) this.drawScene();
  }

  // Pairs of rooms on this floor that overlap, worked out once per change.

  overlaps() {
    const key = `${this.ctx.store.version}:${this.floorId}`;
    if (this.overlapKey !== key) {
      this.overlapKey = key;
      this.overlapPairs = this.floor ? geo.overlappingRooms(this.floor) : [];
    }
    const { room } = this.scope;
    return room ? this.overlapPairs.filter((pair) => pair.some((r) => r.id === room)) : this.overlapPairs;
  }

  // Names the overlapping rooms above the plan. The edit is not stopped.

  // What is wrong on this floor, worked out once per change and kept to the room in scope.

  warnings() {
    const key = `${this.ctx.store.version}:${this.floorId}`;
    if (this.warnKey !== key) {
      this.warnKey = key;
      this.warnAll = this.floor ? floorWarnings(this.floor, (id) => this.catalogue.byId[id]) : [];
    }
    const { room } = this.scope;
    if (!room) return this.warnAll;
    const inScope = (w) => (w.type === "room" ? w.id === room : itemInRoom(this.floor, room, model.findItem(this.floor, w.id) || { position: [NaN, NaN] }));
    return this.warnAll.filter(inScope);
  }

  // What is wrong with where the selected item stands.

  selectionClashes() {
    const sel = this.selection;
    const item = sel?.type === "item" && this.floor ? model.findItem(this.floor, sel.id) : null;
    return item ? clashes(this.floor, item, (id) => this.catalogue.byId[id]) : [];
  }

  // Shows a warning's subject in the middle of the plan and selects it.

  goTo(warning) {
    this.select({ type: warning.type, id: warning.id });
    const found = warning.type === "item" ? model.findItem(this.floor, warning.id) : null;
    if (found && this.mode === "plan") this.canvas.centreOn(found.position);
  }

  // Moves an item to the nearest place where nothing is wrong.

  repair(id) {
    let moved = false;
    this.ctx.store.edit((plan) => {
      moved = model.moveToFree(model.findFloor(plan, this.floorId), id, (kind) => this.catalogue.byId[kind]);
    });
    if (!moved) this.ctx.toast("No free place nearby. Move it by hand.");
  }

  // Lists what is wrong above the plan. No edit is stopped.

  renderWarning() {
    const found = this.warnings();
    this.warnEl.hidden = !found.length;
    if (!found.length) return replace(this.warnEl);
    const row = (w) =>
      h(
        "li",
        { class: "warn-row" },
        h("span", null, h("strong", null, `${w.name}: `), w.message),
        button("Go to", () => this.goTo(w), "small", { icon: "mdi:crosshairs-gps" }),
        w.repair ? button("Repair", () => this.repair(w.id), "small", { icon: "mdi:auto-fix" }) : null,
      );
    const list = h("details", { open: this.warnOpen === true, ontoggle: (ev) => (this.warnOpen = ev.target.open) }, h("summary", null, `${found.length} ${found.length === 1 ? "warning" : "warnings"}`), h("ul", { class: "warn-list" }, found.map(row)));
    replace(this.warnEl, list);
  }

  // The picture this floor is traced from, or null. It stays in this browser.

  traceFor(floorId = this.floorId) {
    if (!floorId) return null;
    if (!this.traces) this.traces = new Map();
    if (!this.traces.has(floorId)) this.traces.set(floorId, loadPref(`trace.${floorId}`, null));
    return this.traces.get(floorId);
  }

  setTrace(trace, floorId = this.floorId) {
    if (!this.traces) this.traces = new Map();
    this.traces.set(floorId, trace);
    if (trace) savePref(`trace.${floorId}`, trace);
    else removePref(`trace.${floorId}`);
    this.renderAll();
  }

  // Red around a selected item that does not fit, and green while a drag finds a place that does.

  fitOverlay() {
    const sel = this.selection;
    const item = sel?.type === "item" && this.floor ? model.findItem(this.floor, sel.id) : null;
    if (!item || item.path) return null;
    const fits = !this.selectionClashes().length;
    return fits && this.interaction?.drag?.kind !== "move" ? null : overlay.fitMark(item, fits);
  }

  drawOverlay() {
    if (this.mode === "3d") return this.space.drawOverlay();
    this.canvas.el.dataset.tool = this.tool;
    this.canvas.el.dataset.task = this.task;
    this.canvas.el.classList.toggle("choosing", this.choosing);
    this.rulers.marks();
    if (this.choosing) return replace(this.canvas.overlay);
    const px = this.canvas.px;
    const units = this.units;
    const draft = this.draft;
    const under = this.floor && this.underlayId !== this.floor.id ? model.findFloor(this.plan, this.underlayId) : null;
    const trace = this.traceFor();
    const marks = [trace ? overlay.traceImage(trace) : null, under ? overlay.underlay(under) : null, overlay.overlapMarks(this.overlaps()), this.fitOverlay(), this.measureOverlay(px, units)];
    const grips = { active: this.activeHandle, shape: this.task === "floorplan" };
    if (!this.placing && this.tool !== "strip") marks.push(overlay.selectionMarks(this.floor, this.selection, px, units, grips));
    if (this.keyboardFocus) marks.push(overlay.focusRing(this.floor, this.selection, px));
    if (this.cueFor()) marks.push(overlay.pill(geo.add(this.cue.at, [0, 26 * px]), "Click again for Area plan", px, { cls: "cue" }));
    if (draft?.kind === "room") {
      if (draft.rect) marks.push(overlay.rectPreview(draft.rect[0], draft.rect[1], px, units));
      else marks.push(overlay.pathPreview(draft.points, draft.cursor, px, units, true));
    } else if (draft?.kind === "zone") marks.push(overlay.rectPreview(draft.rect[0], draft.rect[1], px, units, "ov-draft zone"));
    else if (draft?.kind === "shape") marks.push(overlay.rectPreview(draft.rect[0], draft.rect[1], px, units, `ov-draft ${draft.how}`));
    else if (draft?.kind === "opening") marks.push(overlay.line(draft.a, draft.b, "ov-draft thick"), overlay.dimension(draft.a, draft.b, px, units));
    else if (draft?.kind === "strip") marks.push(overlay.pathPreview(draft.points, draft.cursor, px, units));
    else if (draft?.kind === "ghost") marks.push(overlay.ghost(draft.at, draft.size, draft.rotation));
    else if (draft?.kind === "measure") marks.push(overlay.measureMarks(draft.a, draft.b, px, units));
    else if (draft?.kind === "size") marks.push(overlay.label(draft.at, `${this.format(draft.size[0])} × ${this.format(draft.size[1])}`, px));
    else if (draft?.kind === "angle") marks.push(overlay.angleMark(draft.at, draft.angle, px));
    marks.push(overlay.snapMarks(this.snap, px));
    replace(this.canvas.overlay, marks);
  }

  // The gaps around the selected item, or around the one about to be placed.
  // The ceiling layer adds the heights.

  measureOverlay(px, units) {
    const draft = this.draft;
    const [w, h] = [this.canvas.size[0] * px, this.canvas.size[1] * px];
    const bounds = { x: this.canvas.centre[0] - w / 2, y: this.canvas.centre[1] - h / 2, w, h };
    if (draft?.kind === "ghost" && this.floor) {
      const z = model.mountZ(draft.item, draft.size[2], model.ceilingAt(this.plan, this.floor, draft.at));
      const item = { position: [...draft.at, z], size: [...draft.size], rotation: draft.rotation };
      const { gaps, heights } = this.measure(this.floor, item);
      return [overlay.gapMarks(gaps, px, units, { bounds }), this.layer === "ceiling" ? overlay.heightNotes(item, heights, px, units) : null];
    }
    const measured = this.tool === "select" ? this.measured() : null;
    if (!measured) return null;
    return [overlay.gapMarks(measured.gaps, px, units, { bounds }), this.layer === "ceiling" ? overlay.heightNotes(measured.item, measured.heights, px, units) : null];
  }

  // Opens a field on one measurement of the selected item.

  openGap(side, clientX, clientY) {
    const measured = this.measured();
    if (!measured) return;
    if (measured.item.locked) return this.ctx.toast("This item is locked in place. Unlock it to move it.");
    if (model.lockState(measured.item, side).fixed) return this.ctx.toast(model.lockMessage(measured.item, side));
    const value = side in measured.heights ? measured.heights[side] : measured.gaps[side]?.gap;
    if (value !== undefined) this.gapField.open(this.stage, { side, label: GAP_LABELS[side], value }, clientX, clientY);
  }

  // Moves the selected item so that one gap or height equals `mm`.

  applyGap(side, mm) {
    return this.applyMeasure(side, mm);
  }

  // Sets a gap, a height or a size of the selected item. The item's locks
  // decide which other measurement gives way.

  applyMeasure(key, mm) {
    const measured = this.measured();
    if (!measured) return;
    const { item, floor, gaps, heights } = measured;
    const state = model.lockState(item, key);
    if (state.fixed) return this.ctx.toast(model.lockMessage(item, key));
    const values = { floor: heights.floor, ceiling: heights.ceiling };
    for (const side of Object.keys(geo.SIDES)) values[side] = gaps[side]?.gap;
    const upright = [key, state.absorb].some((k) => k === "floor" || k === "ceiling");
    this.ctx.store.edit((plan) => {
      const target = model.findFloor(plan, floor.id);
      const set = () => model.setMeasure(target, item.id, key, mm, values, state.absorb);
      if (upright) set();
      else model.keepHung(plan, target, (id) => this.catalogue.byId[id], set);
    });
  }

  // Draws another floor's outline under this one, to line the two up.

  setUnderlay(floorId) {
    this.underlayId = floorId || null;
    savePref("plan.underlay", this.underlayId);
    this.renderAll();
  }

  format(mm) {
    return this.ctx.format(mm);
  }

  // Shows everything in scope.

  fit() {
    if (this.mode === "3d") this.space.fit();
    else this.fitPlan();
  }

  get scopeKey() {
    const { floor, room } = this.scope;
    return `${floor}/${room}`;
  }

  // Fits the plan clear of the zoom buttons.

  fitPlan() {
    const floor = this.floor;
    const inset = this.ctx.narrow() ? { bottom: CONTROLS_INSET } : { top: CONTROLS_INSET };
    const empty = !this.choosing && (!floor || (!floor.rooms.length && !floor.items.length));
    const options = { ...this.drawOptions(), scale: this.canvas.scale };
    const box = () => (this.choosing ? houseBounds(this.plan, options) : floorBounds(this.plan, floor, this.scope.room, options));
    this.canvas.fit(empty ? { x: -3000, y: -2500, w: 6000, h: 5000 } : box(), inset);
    this.fittedTo = this.scopeKey;

    // The names over the tiles take room that depends on the scale.

    if (this.choosing) this.canvas.fit(houseBounds(this.plan, { ...options, scale: this.canvas.scale }), inset);

    // Labels and symbols are sized for the scale, so a fit redraws at once.

    if (this.canvas.scale !== this.drawnScale) this.drawScene();
  }

  zoomBy(factor) {
    if (this.mode === "3d") this.space.zoomBy(factor);
    else this.canvas.zoomBy(factor);
  }

  // --- Chrome ---

  renderViewButtons() {
    const zoom = [
      iconButton("mdi:minus", "Zoom out (-)", () => this.zoomBy(0.8)),
      iconButton("mdi:fit-to-screen-outline", "Fit to view (0)", () => this.fit()),
      iconButton("mdi:plus", "Zoom in (+)", () => this.zoomBy(1.25)),
    ];
    const lengths = { class: "toggle-button", "aria-pressed": String(this.dimensions) };
    const unitsLabel = `Units: ${SYSTEM_NAMES[this.units].toLowerCase()}. Click to change`;
    const units = h("button", { class: "icon-button unit-button", type: "button", "aria-label": unitsLabel, title: unitsLabel, onclick: () => this.nextUnits() }, rulerUnit(this.units));
    const options = { class: "toggle-button", "aria-expanded": String(Boolean(this.optionsOpen)), "aria-pressed": String(Boolean(this.optionsOpen)) };
    const ceiling = this.layer === "ceiling";
    const layer = iconButton("mdi:ceiling-light-outline", "Ceiling layer", () => this.setLayer(ceiling ? "floor" : "ceiling"), { class: "toggle-button", "aria-pressed": String(ceiling) });
    const own =
      this.mode === "3d"
        ? [
            iconButton("mdi:rotate-left", "Turn left", () => this.space.turn(-1)),
            iconButton("mdi:rotate-right", "Turn right", () => this.space.turn(1)),
            iconButton("mdi:tune-variant", "3D options", () => this.toggleOptions(), options),
          ]
        : [
            iconButton("mdi:ruler", "Rulers (L)", () => this.setRulers(!this.rulersOn), { class: "toggle-button", "aria-pressed": String(this.rulersOn) }),
            iconButton("mdi:ruler-square", "Wall lengths", () => this.setDimensions(!this.dimensions), lengths),
            units,
            this.task === "area" && this.ctx.narrow() ? layer : null,
          ];
    replace(this.viewButtons, own, zoom);
  }

  toggleOptions() {
    this.optionsOpen = !this.optionsOpen;
    this.space.options.hidden = !this.optionsOpen;
    this.renderViewButtons();
  }

  renderRail() {
    this.rail.setAttribute("aria-orientation", this.ctx.narrow() ? "horizontal" : "vertical");
    const props = (t) => ({
      class: "tool",
      type: "button",
      "data-tool": t.id,
      "aria-pressed": String(t.id === this.tool),
      "aria-label": t.label,
      "aria-keyshortcuts": t.key.toUpperCase(),
      title: `${t.label} (${t.key.toUpperCase()})`,
      onclick: () => this.setTool(t.id),
    });
    const keys = { class: "tool keys", type: "button", "aria-label": "Keyboard shortcuts", title: "Keyboard shortcuts (?)", onclick: () => this.showKeys() };
    const tools = toolsFor(this.task);
    const divided = (t, i) => (i && tools[i - 1].group !== t.group ? h("span", { class: "rail-rule", role: "separator" }) : null);
    replace(
      this.rail,
      tools.map((t, i) => [divided(t, i), h("button", props(t), icon(t.icon), h("span", { class: "tool-name" }, t.label))]),
      h("button", keys, icon("mdi:keyboard-outline"), h("span", { class: "tool-name" }, "Keys")),
    );
    this.renderHint();
    this.updateRailCue();
  }

  // On a narrow screen the rail scrolls sideways. An arrow at either end
  // shows that there are more tools that way.

  updateRailCue() {
    const rail = this.rail;
    const sideways = this.ctx.narrow();
    this.railBack.hidden = !sideways || rail.scrollLeft < 4;
    this.railMore.hidden = !sideways || rail.scrollLeft + rail.clientWidth > rail.scrollWidth - 4;
  }

  scrollRail(direction) {
    this.rail.scrollBy({ left: direction * this.rail.clientWidth * 0.7, behavior: "smooth" });
  }

  // The room a second click would open in the area plan, or null.

  cueFor() {
    const sel = this.selection;
    const waits = this.tool === "select" && this.task === "floorplan" && this.mode === "plan" && sel?.type === "room";
    return waits && this.cue?.room === sel.id ? model.findRoom(this.floor, sel.id) : null;
  }

  // Shows beside the click that a second click opens the room.

  setCue(cue) {
    this.cue = cue;
    this.renderHint();
    this.drawOverlay();
  }

  // Opens one room in the area plan, to fit it out.

  openArea(roomId) {
    this.cue = null;
    this.selection = null;
    this.setTask("area");
    this.setScope({ floor: this.floorId, room: roomId });
  }

  unitsChanged() {
    this.renderAll();
    this.invalidate();
  }

  // Steps through metres, feet and inches, and inches.

  nextUnits() {
    this.ctx.setUnits(SYSTEMS[(SYSTEMS.indexOf(this.units) + 1) % SYSTEMS.length]);
  }

  renderHint() {
    const select = this.tool === "select";
    const room = this.cueFor();
    if (room) return void (this.hintEl.textContent = `Click ${room.name || "the room"} again to open it in Area plan. Drag to move it.`);
    if (this.placing && this.armedKind) this.hintEl.textContent = this.placeHint();
    else if (this.tool === "room" && this.draft?.points) this.hintEl.textContent = CORNER_HINT;
    else if (select && this.mode === "3d") this.hintEl.textContent = SPACE_HINT;
    else if (select && this.choosing) this.hintEl.textContent = "Click a floor to work on it.";
    else this.hintEl.textContent = TOOLS.find((t) => t.id === this.tool).hint;
  }

  // Says where a click puts the armed item in the current view.

  placeHint() {
    const what = this.armedLink?.name || `the ${this.armedKind.label.toLowerCase()}`;
    const press = this.ctx.narrow() ? "Tap" : "Click";
    if (this.mode === "plan") return `${press} the plan to place ${what}.`;
    const where = { floor: "the floor", ceiling: "the ceiling", free: "a wall, the floor or the top of furniture" }[placeOf(this.armedKind)];
    return `${press} ${where} to place ${what}. Drag to turn the house.`;
  }

  showKeys() {
    this.ctx.dialog(
      "Keyboard",
      h("p", { class: "muted" }, "These work whenever the Plan tab is open, except while you type in a field."),
      h("dl", { class: "keys-list" }, SHORTCUTS.map(([keys, does]) => [h("dt", null, keys), h("dd", null, does)])),
      h("div", { class: "row dialog-actions" }, button("Close", () => this.ctx.closeDialog(), "primary")),
    );
  }

  // The side panel shows the list to pick from for a placing tool, else the selection.

  renderSide() {
    const narrow = this.ctx.narrow();
    const open = !narrow || this.sheetOpen;
    this.side.classList.toggle("closed", !open);
    this.sheetToggle.hidden = !narrow;
    this.sheetToggle.setAttribute("aria-label", open ? "Hide details" : "Show details");
    this.sheetToggle.setAttribute("aria-expanded", String(open));
    this.sheetToggle.firstChild.setAttribute("icon", open ? "mdi:chevron-down" : "mdi:chevron-up");
    if (this.placing) {
      this.sideTitle.textContent = this.tool === "device" ? "Add a device" : "Add furniture";
      this.sideName.textContent = this.armedLink?.name || this.armedKind?.label || "";
      this.palette.render(this.sideBody);
    } else {
      this.sideTitle.textContent = this.inspector.title();
      this.sideName.textContent = this.inspector.name();
      this.inspector.render(this.sideBody);
    }
  }

  // Opens or closes the details sheet of a narrow screen.

  toggleSheet(open = !this.sheetOpen) {
    this.setSheet(open);
    this.renderSide();
  }

  // The plan is fitted again to the space the sheet leaves, clear of the zoom buttons.

  setSheet(open) {
    if (this.sheetOpen === open) return;
    this.sheetOpen = open;
    requestAnimationFrame(() => {
      this.canvas.measure();
      this.fit();
    });
  }

  renderEmpty() {
    const blank = !this.plan.floors.some((f) => f.rooms.length || f.items.length) && !this.startedBlank;
    this.emptyEl.hidden = !blank;
    if (!blank) return;
    const hass = this.ctx.hass();
    const areas = model.starterCount(this.plan, { floors: Object.values(hass.floors || {}), areas: Object.values(hass.areas || {}) });
    const rooms = areas === 1 ? "one room for your indoor area" : `${areas} rooms, one for each of your indoor areas`;
    const promise = areas
      ? `The first option adds ${rooms}, laid out in a grid for you to move and resize.`
      : "Home Assistant has no indoor areas yet, so start by drawing a room.";
    replace(
      this.emptyEl,
      h(
        "div",
        { class: "card empty-card" },
        h("h2", null, "Draw your home"),
        h("p", null, "A plan is a set of rooms on each floor. Rough sizes are fine, because the plan only needs to show where rooms and devices are."),
        h(
          "div",
          { class: "row" },
          button("Start from my Home Assistant areas", () => this.runStarter(), "primary", { disabled: !areas }),
          button("Draw a room", () => this.drawFirstRoom()),
        ),
        h("p", { class: "muted" }, promise),
      ),
    );
  }

  runStarter() {
    const hass = this.ctx.hass();
    const ha = { floors: Object.values(hass.floors || {}), areas: Object.values(hass.areas || {}) };
    const made = this.ctx.store.edit((plan) => model.starter(plan, ha));
    const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
    const floors = this.plan.floors.filter((f) => f.rooms.length).length;
    this.ctx.toast(made.rooms ? `Added ${count(made.rooms, "room")} on ${count(floors, "floor")}. Drag them into place.` : "Every area already has a room.");
    this.renderAll();
    this.fit();
  }

  drawFirstRoom() {
    this.startedBlank = true;
    this.setTool("room");
    this.renderEmpty();
    this.canvas.el.focus();
  }

  // --- Actions ---

  setTool(id) {
    if (this.tool === id) return;
    if (id !== "select" && !this.scope.floor && this.plan.floors.length) {
      this.ctx.toast("Choose a floor first. Editing works on one floor at a time.");
      return;
    }
    this.dropTool();
    this.tool = id;

    // A tool of the other task brings its task with it.

    const spec = TOOLS.find((t) => t.id === id);
    if (!spec.tasks.includes(this.task)) this.setTask(spec.tasks[0]);
    if (this.mode === "3d" && !SPACE_TOOLS.includes(id)) this.setMode("plan");
    if (this.ctx.narrow()) this.setSheet(this.placing);
    for (const btn of this.rail.querySelectorAll("[data-tool]")) btn.setAttribute("aria-pressed", String(btn.dataset.tool === id));
    this.renderHint();
    this.renderSide();
    this.drawOverlay();
  }

  // Forgets what the current tool had begun or armed.

  dropTool() {
    if (this.placing || this.tool === "strip") {
      this.armedKind = null;
      this.armedLink = null;
      this.palette.reset();
    }
    this.draft = null;
    this.snap = null;
  }

  // Switches between drawing the rooms and fitting them out. The floor plan
  // shows the whole floor; a tool or a selection the new task lacks is dropped.

  setTask(task) {
    if (this.task === task) return;
    const whole = task === "floorplan" ? { layer: "floor", scope: { floor: this.scope.floor, room: null } } : {};
    this.ctx.setWorkspace({ task, ...whole });
    this.activeHandle = null;
    if (!toolsFor(task).some((t) => t.id === this.tool)) {
      this.dropTool();
      this.tool = "select";
    }
    if (this.selection && !this.pickable(this.selection.id)) this.selection = null;
    this.renderAll();
    if (this.fittedTo !== this.scopeKey) this.fit();
  }

  // Switches between the plan and the 3D view. The scope, the selection and
  // an armed item stay.

  setMode(mode) {
    if (this.mode === mode) return;
    this.ctx.setWorkspace({ mode });
    this.draft = null;
    this.snap = null;
    if (mode === "3d" && !SPACE_TOOLS.includes(this.tool)) this.tool = "select";
    this.renderAll();
    if (mode === "3d") return;
    this.canvas.measure();
    if (this.fittedTo !== this.scopeKey) this.fitPlan();
  }

  // Shows what stands on the floor, or what hangs from the ceiling.

  setLayer(layer) {
    if (this.layer === layer) return;
    this.ctx.setWorkspace({ layer });
    this.draft = null;
    if (this.selection && !this.pickable(this.selection.id)) this.selection = null;
    this.renderAll();
  }

  pickable(id) {
    return this.stops().some((stop) => stop.id === id);
  }

  // Narrows or widens what is shown. A selection outside the new scope is dropped.

  setScope(scope) {
    this.ctx.setScope(scope);
    this.activeHandle = null;
    this.draft = null;
    this.snap = null;
    if (!this.scope.floor && this.tool !== "select") this.setTool("select");
    if (this.selection && !this.pickable(this.selection.id)) this.selection = null;
    this.renderAll();
    this.fit();
  }

  addFloor() {
    const floor = this.ctx.store.edit((plan) => model.addFloor(plan));
    this.selection = null;
    this.setScope({ floor: floor.id, room: null });
    this.ctx.toast(`Added ${floor.name}. Rename it in the panel beside the plan.`);
  }

  // Arms the room tool, which opens the floor plan of the whole floor.

  startRoom() {
    this.setMode("plan");
    this.setTool("room");
    this.scopeBar.render();
    this.focusStage();
  }

  // The panel's Live edit switch changed.

  liveChanged() {
    this.invalidate(false);
  }

  setRulers(on) {
    this.rulersOn = on;
    savePref("plan.rulers", on);
    this.stage.classList.toggle("ruled", on && this.mode === "plan");
    this.renderViewButtons();
    this.rulers.draw();
  }

  // The plan point under the pointer, or null when it has left the plan.

  trackPointer(point) {
    this.rulers.cursor(point);
  }

  // Opens the floor plan on a room, with the handles that change its shape.

  reshape(roomId) {
    this.setTask("floorplan");
    if (this.tool !== "select") this.setTool("select");
    this.select({ type: "room", id: roomId });
    this.focusStage();
  }

  setDimensions(on) {
    this.dimensions = on;
    savePref("plan.dimensions", on);
    this.renderViewButtons();
    this.drawScene();
  }

  select(selection) {
    const same = selection?.id === this.selection?.id;
    this.selection = selection;
    if (same) return;
    this.activeHandle = null;
    if (this.cue) this.setCue(null);
    this.drawScene();
    this.drawOverlay();
    this.renderSide();
    this.spokenEl.textContent = selection ? `Selected ${this.inspector.title().toLowerCase()}: ${this.inspector.name()}` : "Nothing selected";
  }

  // Selects a room, by default the one in scope, which opens its details.

  editRoom(id = this.scope.room) {
    if (this.tool !== "select") this.setTool("select");
    if (id) this.select({ type: "room", id });
    if (this.ctx.narrow() && !this.sheetOpen) this.toggleSheet(true);
  }

  // The corner or edge handle picked last on the selected room. The room's
  // details add and remove corners there.

  setActiveHandle(active) {
    this.activeHandle = active;
    this.drawOverlay();
    this.renderSide();
  }

  // Everything in scope that the keyboard can step through, in order.

  stops() {
    const { floor, room } = this.scope;
    const space = this.mode === "3d";
    const options = { layer: space ? "floor" : this.layer, kindOf: (id) => this.catalogue.byId[id], task: this.task };
    if (!floor && !space) return [];
    return this.plan.floors.filter((f) => !floor || f.id === floor).flatMap((f) => stopsIn(f, room, options));
  }

  // Selects the next (`step` 1) or previous (-1) thing on the floor and brings it into view.

  cycle(step) {
    const stops = this.stops();
    if (!stops.length) return;
    const at = stops.findIndex((s) => s.id === this.selection?.id);
    const next = stops[at < 0 ? (step > 0 ? 0 : stops.length - 1) : (at + step + stops.length) % stops.length];
    if (this.tool !== "select") this.setTool("select");
    this.keyboardFocus = true;
    this.select(next);
    this.reveal();
    this.drawOverlay();
  }

  // Pans so the selection is in view.

  reveal() {
    const found = this.mode === "plan" && this.selection && model.locate(this.plan, this.selection.id);
    if (!found) return;
    const object = found.object;
    const pts = object.polygon || (object.a ? [object.a, object.b] : [object.position]);
    const box = geo.bbox(pts);
    const middle = [box.x + box.w / 2, box.y + box.h / 2];
    const [w, d] = [this.canvas.size[0] / this.canvas.scale, this.canvas.size[1] / this.canvas.scale];
    const edge = 40 * this.canvas.px;
    const off = geo.sub(middle, this.canvas.centre);
    if (Math.abs(off[0]) > w / 2 - edge || Math.abs(off[1]) > d / 2 - edge) this.canvas.centreOn(middle);
  }

  // Moves the keyboard to the first field of the selection's details.

  focusDetails() {
    if (this.ctx.narrow() && !this.sheetOpen) this.toggleSheet(true);
    this.sideBody.querySelector("input, select, textarea, button")?.focus();
  }

  // Tells the user about openings that a move left on no wall. `lead` is said first.

  reportLost(lost, lead = "") {
    if (!lost?.length) return;
    const names = lost.map((o) => o.name || { door: "a door", window: "a window", archway: "an archway" }[o.kind]).join(", ");
    this.ctx.toast(`${lead} Removed ${names}: no wall was left under it.`.trim(), { label: "Undo", run: () => this.ctx.store.undo() });
  }

  // Arms a palette kind; the next click on the plan places it. `link` names
  // the Home Assistant device the item stands for.

  arm(kind, link = null) {
    this.armedKind = kind;
    this.armedLink = kind ? link : null;
    if (kind) this.palette.waiting = null;
    this.draft = null;
    if (kind) this.routeFor(kind);
    if (kind?.linear) return this.armStrip(kind, link);
    if (kind && this.ctx.narrow()) this.setSheet(false);
    this.renderSide();
    this.renderHint();
    if (kind && this.ctx.narrow()) this.ctx.toast(this.placeHint());
  }

  // A strip is drawn along its route instead of dropped on a spot.

  armStrip(kind, link) {
    this.setTool("strip");
    this.armedKind = kind;
    this.armedLink = link;
    if (link) this.ctx.toast(`Hold and drag each straight run of ${link.name}, starting at LED 0. Press Enter to finish.`);
  }

  // Opens the view and the layer a kind is placed in. The user may switch
  // both afterwards and still place it.

  routeFor(kind) {
    const { mode, layer } = routeOf(kind, this.floor);
    this.setMode(mode);
    this.setLayer(layer);
  }

  // Gives the keyboard to the drawing.

  focusStage() {
    (this.mode === "3d" ? this.space.stage : this.canvas.el).focus({ preventScroll: true });
  }

  // The area plan leaves the rooms themselves alone.

  roomHeld(sel) {
    const held = sel?.type === "room" && this.task !== "floorplan";
    if (held) this.ctx.toast("Rooms are moved, copied and deleted in Floor plan.");
    return held;
  }

  deleteSelection() {
    const sel = this.selection;
    if (!sel || this.roomHeld(sel)) return;
    this.ctx.store.edit((plan) => {
      const floor = model.findFloor(plan, this.floorId);
      if (sel.type === "room") model.deleteRoom(floor, sel.id);
      else if (sel.type === "opening") model.deleteOpening(floor, sel.id);
      else if (sel.type === "item") model.deleteItem(floor, sel.id);
      else if (sel.type === "zone") model.deleteZone(floor, model.locate(plan, sel.id).room.id, sel.id);
    });
    this.select(null);
  }

  duplicateSelection() {
    const sel = this.selection;
    if (!sel || (sel.type !== "item" && sel.type !== "room") || this.roomHeld(sel)) return;
    const copy = this.ctx.store.edit((plan) => model.duplicate(plan, this.floorId, sel.id));
    if (copy) this.select({ type: sel.type, id: copy.id });
  }

  // Moves the selection by a step, as one undo step per key press.

  nudge(dx, dy) {
    const sel = this.selection;
    if (this.roomHeld(sel)) return;
    const lost = this.ctx.store.edit((plan) => {
      const floor = model.findFloor(plan, this.floorId);
      if (sel.type === "room") return model.moveRoom(floor, sel.id, dx, dy);
      if (sel.type === "zone") model.moveZone(floor, model.locate(plan, sel.id).room.id, sel.id, dx, dy);
      else if (sel.type === "item" && !model.findItem(floor, sel.id).locked) {
        model.keepHung(plan, floor, (id) => this.catalogue.byId[id], () => model.moveItem(floor, sel.id, dx, dy));
      }
      else if (sel.type === "opening") {
        const o = model.findOpening(floor, sel.id);
        model.moveOpening(floor, sel.id, geo.add(geo.midpoint(o.a, o.b), [dx, dy]));
      }
      return [];
    });
    this.reportLost(lost);
  }

  // A key press from anywhere on the page. True when the workspace used it.

  keyDown(ev) {
    const place = keyPlace(ev, (el) => el === this.canvas.el || el === this.space.stage);
    return mayUse(ev, place) && this.interaction.key(ev, place);
  }
}
