// The Plan tab: a 2D editor for one floor at a time. The renderer draws the
// floor; this view adds the floor switcher, the tool rail, the overlay with
// handles and guides, and the inspector.

import { button, checkbox, debounce, h, iconButton, icon, option, replace, typing } from "../lib/dom.js";
import * as geo from "../lib/geometry.js";
import * as model from "../lib/model.js";
import { loadPref, savePref } from "../lib/prefs.js";
import { RENDER_STYLES, drawFloor, floorBounds, updateItems } from "../lib/render2d.js";
import { itemEntities } from "../lib/state.js";
import { Canvas } from "./canvas.js";
import { Inspector } from "./inspector.js";
import * as overlay from "./overlay.js";
import { Palette } from "./palette.js";
import { Interaction, SHORTCUTS, TOOLS } from "./tools.js";

// Pixels kept free for the zoom buttons when the floor is fitted to the view.

const CONTROLS_INSET = 52;
const ADD_FLOOR = "+";

export default class PlanView {
  constructor(ctx) {
    this.ctx = ctx;
    this.tool = "select";
    this.selection = null;
    this.draft = null;
    this.snap = null;
    this.armedKind = null;
    this.activeHandle = null;
    this.keyboardFocus = false;
    this.live = loadPref("plan.live", false);
    this.labels = true;
    this.dimensions = loadPref("plan.dimensions", false);
    this.sheetOpen = false;
    this.startedBlank = false;
    this.frame = 0;

    // Labels and small symbols are sized for the zoom, so the floor is
    // drawn again shortly after the zoom settles.

    this.drawnScale = 0;
    const redraw = debounce(() => this.drawScene(), 120);
    this.canvas = new Canvas(() => {
      this.drawOverlay();
      if (this.canvas.scale !== this.drawnScale) redraw();
    });
    this.interaction = new Interaction(this);
    this.interaction.attach(this.canvas.el);
    this.inspector = new Inspector(this);
    this.palette = new Palette(this);

    this.styleEl = h("style", null, RENDER_STYLES);
    this.floorBar = h("div", { class: "floorbar" });
    this.rail = h("div", { class: "rail", role: "toolbar", "aria-label": "Drawing tools", onscroll: () => this.updateRailCue() });
    this.railBack = iconButton("mdi:chevron-left", "Earlier tools", () => this.scrollRail(-1), { class: "rail-cue start", hidden: true, tabindex: "-1" });
    this.railMore = iconButton("mdi:chevron-right", "More tools", () => this.scrollRail(1), { class: "rail-cue end", hidden: true, tabindex: "-1" });
    this.railWrap = h("div", { class: "rail-wrap" }, this.rail, this.railBack, this.railMore);
    this.hintEl = h("div", { class: "stage-hint", role: "status" });
    this.warnEl = h("div", { class: "stage-warning", role: "status", hidden: true });
    this.spokenEl = h("div", { class: "sr-only", role: "status", "aria-live": "polite" });
    this.emptyEl = h("div", { class: "empty-state", hidden: true });
    this.viewButtons = h("div", { class: "view-buttons", role: "group", "aria-label": "View" });
    this.stage = h("div", { class: "stage" }, this.canvas.el, this.viewButtons, this.warnEl, this.hintEl, this.spokenEl, this.emptyEl);
    this.sideTitle = h("h2", { class: "side-title", id: "side-title" });
    this.sideName = h("span", { class: "side-name" });
    this.sideBody = h("div", { class: "side-body" });
    this.sheetToggle = iconButton("mdi:chevron-up", "Show details", (ev) => (ev.stopPropagation(), this.toggleSheet()), { class: "sheet-toggle" });
    const tapHead = () => this.ctx.narrow() && this.toggleSheet();
    this.sideHead = h("header", { class: "side-head", onclick: tapHead }, this.sideTitle, this.sideName, this.sheetToggle);
    this.side = h("aside", { class: "side", "aria-labelledby": "side-title" }, this.sideHead, this.sideBody);
    this.el = h(
      "div",
      { class: "editor", onkeydown: (ev) => this.keyDown(ev), onkeyup: (ev) => this.interaction.keyUp(ev) },
      this.styleEl,
      this.floorBar,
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

  get floorId() {
    const plan = this.plan;
    if (!plan.floors.some((f) => f.id === this.ctx.state.floorId)) {
      this.ctx.state.floorId = (plan.floors.find((f) => f.level === 0) || plan.floors[0])?.id || null;
    }
    return this.ctx.state.floorId;
  }

  get floor() {
    return model.findFloor(this.plan, this.floorId);
  }

  // The current floor's id inside an edit; makes a ground floor in a blank plan.

  ensureFloor(plan) {
    if (!plan.floors.length) this.ctx.state.floorId = model.addFloor(plan, { level: 0 }).id;
    return this.floorId;
  }

  // --- View contract ---

  // `params.select` is the id of something to open the tab on: it is
  // selected, brought to the middle and takes the keyboard.

  async show(params = {}) {
    await this.ctx.pickers();
    const found = params.select ? model.locate(this.plan, params.select) : null;
    if (found) {
      this.ctx.state.floorId = found.floor.id;
      this.tool = "select";
      this.selection = { type: found.type, id: found.object.id };
      this.activeHandle = null;
    }
    this.renderAll();
    const place = () => {
      this.canvas.measure();
      if (found?.type === "item") {
        this.fit();
        this.canvas.centreOn(found.object.position);
        this.canvas.zoomBy(Math.max(1, 0.12 / this.canvas.scale));
      } else if (!this.canvas.fitted || params.fit) this.fit();
      this.updateRailCue();
      if (found) this.canvas.el.focus({ preventScroll: true });
    };

    // The first frame shows the fitted floor when the canvas already has a size.

    if (this.canvas.el.getBoundingClientRect().width) place();
    else requestAnimationFrame(place);
  }

  // The inspector and the floor bar are left alone while a drag runs; the
  // commit at its end redraws them.

  storeChanged() {
    if (this.selection && !model.locate(this.plan, this.selection.id)) this.selection = null;
    this.invalidate(!this.interaction.drag);
  }

  // Live mode redraws the floor when a placed entity changes state.

  hassChanged(hass, last) {
    if (!this.live || !last || hass.states === last.states) return;
    const floor = this.floor;
    const changed = (id) => id && hass.states[id] !== last.states[id];
    if (!floor) return;
    const ids = [
      ...floor.items.filter((i) => itemEntities(i).some(changed)).map((i) => i.id),
      ...floor.openings.filter((o) => changed(o.entity_id)).map((o) => o.id),
    ];
    if (!ids.length) return;
    if (this.frame) this.invalidate(false);
    else this.drawStates(ids);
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
      this.drawOverlay();
      this.renderWarning();
      if (withChrome) {
        this.renderFloorBar();
        this.renderSide();
        this.renderEmpty();
      }
    });
  }

  renderAll() {
    this.renderFloorBar();
    this.renderRail();
    this.renderSide();
    this.renderEmpty();
    this.renderWarning();
    this.drawScene();
    this.drawOverlay();
  }

  drawScene() {
    const floor = this.floor;
    if (!floor) return replace(this.canvas.scene);
    this.drawnScale = this.canvas.scale;
    this.drawn = null;
    let drawn;
    try {
      drawn = drawFloor(this.plan, floor, this.drawOptions());
    } catch (err) {
      console.error("House Plan: drawing the floor failed", err);
      return;
    }
    this.drawn = drawn;
    replace(this.canvas.scene, drawn);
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
      room: null,
      units: this.units,
    };
  }

  // Redraws only the items and openings whose entities changed state.

  drawStates(ids) {
    let done = false;
    try {
      done = Boolean(this.drawn) && updateItems(this.drawn, this.plan, this.floor, ids, this.drawOptions());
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
      this.overlapPairs = geo.overlappingRooms(this.floor);
    }
    return this.overlapPairs;
  }

  // Names the overlapping rooms above the plan. The edit is not stopped.

  renderWarning() {
    const pairs = this.overlaps();
    this.warnEl.hidden = !pairs.length;
    this.warnEl.textContent = pairs.map(([a, b]) => `${a.name || "A room"} and ${b.name || "a room"} overlap.`).join(" ");
  }

  drawOverlay() {
    const px = this.canvas.px;
    const units = this.units;
    const draft = this.draft;
    const marks = [overlay.overlapMarks(this.overlaps())];
    if (this.tool === "select" || this.selection) marks.push(overlay.selectionMarks(this.floor, this.selection, px, units, this.activeHandle));
    if (this.keyboardFocus) marks.push(overlay.focusRing(this.floor, this.selection, px));
    if (draft?.kind === "room") {
      if (draft.rect) marks.push(overlay.rectPreview(draft.rect[0], draft.rect[1], px, units));
      else marks.push(overlay.pathPreview(draft.points, draft.cursor, px, units, true));
    } else if (draft?.kind === "zone") marks.push(overlay.rectPreview(draft.rect[0], draft.rect[1], px, units, "ov-draft zone"));
    else if (draft?.kind === "opening") marks.push(overlay.line(draft.a, draft.b, "ov-draft thick"), overlay.dimension(draft.a, draft.b, px, units));
    else if (draft?.kind === "strip") marks.push(overlay.pathPreview(draft.points, draft.cursor, px, units));
    else if (draft?.kind === "ghost") marks.push(overlay.ghost(draft.at, draft.size, draft.rotation));
    else if (draft?.kind === "measure") marks.push(overlay.measureMarks(draft.a, draft.b, px, units));
    else if (draft?.kind === "size") marks.push(overlay.label(draft.at, `${this.format(draft.size[0])} × ${this.format(draft.size[1])}`, px));
    marks.push(overlay.snapMarks(this.snap, px));
    replace(this.canvas.overlay, marks);
    this.canvas.el.dataset.tool = this.tool;
  }

  format(mm) {
    return this.ctx.format(mm);
  }

  // Shows the whole floor, clear of the zoom buttons.

  fit() {
    const floor = this.floor;
    const inset = this.ctx.narrow() ? { bottom: CONTROLS_INSET } : { top: CONTROLS_INSET };
    const empty = !floor || (!floor.rooms.length && !floor.items.length);
    const options = { dimensions: this.dimensions, scale: this.canvas.scale };
    this.canvas.fit(empty ? { x: -3000, y: -2500, w: 6000, h: 5000 } : floorBounds(this.plan, floor, null, options), inset);

    // Labels and symbols are sized for the scale, so a fit redraws at once.

    if (this.canvas.scale !== this.drawnScale) this.drawScene();
  }

  // --- Chrome ---

  // The floor switcher: buttons, or one dropdown on a narrow screen.

  floorSwitch(floors, current) {
    if (!floors.length) return button("Add floor", () => this.addFloor(), "small", { icon: "mdi:plus" });
    if (this.ctx.narrow()) {
      const pick = (ev) => (ev.target.value === ADD_FLOOR ? this.addFloor() : this.setFloor(ev.target.value));
      return h(
        "select",
        { class: "floor-select", "aria-label": "Floor", onchange: pick },
        floors.map((f) => option(f.id, f.name, f.id === current)),
        option(ADD_FLOOR, "Add floor…"),
      );
    }
    const press = (f) => ({ class: "segment", type: "button", "aria-pressed": String(f.id === current), onclick: () => this.setFloor(f.id) });
    return h(
      "div",
      { class: "segments flush", role: "group", "aria-label": "Floor" },
      floors.map((f) => h("button", press(f), f.name)),
      iconButton("mdi:plus", "Add floor", () => this.addFloor(), { class: "small" }),
    );
  }

  renderFloorBar() {
    const floors = [...this.plan.floors].sort((a, b) => b.level - a.level);
    replace(
      this.floorBar,
      this.floorSwitch(floors, this.floorId),
      h("span", { class: "grow" }),
      checkbox(this.live, (v) => this.setLive(v), "Live", { "aria-label": "Show live device states", title: "Show live device states on the plan" }),
    );
    const lengths = { class: "toggle-button", "aria-pressed": String(this.dimensions) };
    replace(
      this.viewButtons,
      iconButton("mdi:ruler-square", "Show wall lengths", () => this.setDimensions(!this.dimensions), lengths),
      iconButton("mdi:minus", "Zoom out (-)", () => this.canvas.zoomBy(0.8)),
      iconButton("mdi:fit-to-screen-outline", "Fit the floor (0)", () => this.fit()),
      iconButton("mdi:plus", "Zoom in (+)", () => this.canvas.zoomBy(1.25)),
    );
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
    replace(
      this.rail,
      TOOLS.map((t) => h("button", props(t), icon(t.icon), h("span", { class: "tool-name" }, t.label))),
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

  renderHint() {
    this.hintEl.textContent = TOOLS.find((t) => t.id === this.tool).hint;
  }

  showKeys() {
    this.ctx.dialog(
      "Keyboard",
      h("p", { class: "muted" }, "These work while the plan has the focus. Tab reaches the plan; Tab again leaves it."),
      h("dl", { class: "keys-list" }, SHORTCUTS.map(([keys, does]) => [h("dt", null, keys), h("dd", null, does)])),
      h("div", { class: "row dialog-actions" }, button("Close", () => this.ctx.closeDialog(), "primary")),
    );
  }

  // The side panel shows the palette for the Item tool, else the selection.

  renderSide() {
    const narrow = this.ctx.narrow();
    const open = !narrow || this.sheetOpen;
    this.side.classList.toggle("closed", !open);
    this.sheetToggle.hidden = !narrow;
    this.sheetToggle.setAttribute("aria-label", open ? "Hide details" : "Show details");
    this.sheetToggle.setAttribute("aria-expanded", String(open));
    this.sheetToggle.firstChild.setAttribute("icon", open ? "mdi:chevron-down" : "mdi:chevron-up");
    if (this.tool === "item") {
      this.sideTitle.textContent = "Add an item";
      this.sideName.textContent = this.armedKind?.label || "";
      this.palette.render(this.sideBody);
    } else {
      this.sideTitle.textContent = this.inspector.title();
      this.sideName.textContent = this.inspector.name();
      this.inspector.render(this.sideBody);
    }
  }

  // Opens or closes the details sheet of a narrow screen.

  toggleSheet(open = !this.sheetOpen) {
    this.sheetOpen = open;
    this.renderSide();

    // The plan is fitted again to the space the sheet leaves, clear of the zoom buttons.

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
    if (this.tool === "item") {
      this.armedKind = null;
      this.palette.reset();
    }
    this.tool = id;
    this.draft = null;
    this.snap = null;
    if (this.ctx.narrow()) this.sheetOpen = id === "item";
    for (const btn of this.rail.children) btn.setAttribute("aria-pressed", String(btn.dataset.tool === id));
    this.renderHint();
    this.renderSide();
    this.drawOverlay();
  }

  setFloor(id) {
    this.ctx.state.floorId = id;
    this.selection = null;
    this.activeHandle = null;
    this.draft = null;
    this.renderAll();
    this.fit();
  }

  addFloor() {
    const floor = this.ctx.store.edit((plan) => model.addFloor(plan));
    this.setFloor(floor.id);
    this.ctx.toast(`Added ${floor.name}. Rename it in the panel beside the plan.`);
  }

  setLive(on) {
    this.live = on;
    savePref("plan.live", on);
    this.drawScene();
  }

  setDimensions(on) {
    this.dimensions = on;
    savePref("plan.dimensions", on);
    this.renderFloorBar();
    this.drawScene();
  }

  select(selection) {
    const same = selection?.id === this.selection?.id;
    this.selection = selection;
    if (same) return;
    this.activeHandle = null;
    this.drawScene();
    this.drawOverlay();
    this.renderSide();
    this.spokenEl.textContent = selection ? `Selected ${this.inspector.title().toLowerCase()}: ${this.inspector.name()}` : "Nothing selected";
  }

  // The corner or edge handle picked last on the selected room. The room's
  // details add and remove corners there.

  setActiveHandle(active) {
    this.activeHandle = active;
    this.drawOverlay();
    this.renderSide();
  }

  // Everything on the floor that the keyboard can step through, in order.

  stops() {
    const floor = this.floor;
    if (!floor) return [];
    return [
      ...floor.rooms.flatMap((r) => [{ type: "room", id: r.id }, ...r.zones.map((z) => ({ type: "zone", id: z.id }))]),
      ...floor.openings.map((o) => ({ type: "opening", id: o.id })),
      ...floor.items.map((i) => ({ type: "item", id: i.id })),
    ];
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
    const found = this.selection && model.locate(this.plan, this.selection.id);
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

  // Tells the user about openings that a move left on no wall.

  reportLost(lost) {
    if (!lost?.length) return;
    const names = lost.map((o) => o.name || { door: "a door", window: "a window", archway: "an archway" }[o.kind]).join(", ");
    this.ctx.toast(`Removed ${names}: no wall was left under it.`, { label: "Undo", run: () => this.ctx.store.undo() });
  }

  // Arms a palette kind; the next click on the plan places it.

  arm(kind) {
    this.armedKind = kind;
    this.draft = null;
    if (kind && this.ctx.narrow()) this.sheetOpen = false;
    this.renderSide();
    if (kind) this.hintEl.textContent = `Click the plan to place the ${kind.label.toLowerCase()}.`;
    else this.renderHint();
    if (kind && this.ctx.narrow()) this.ctx.toast(`Tap the plan to place the ${kind.label.toLowerCase()}.`);
  }

  deleteSelection() {
    const sel = this.selection;
    if (!sel) return;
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
    if (!sel || (sel.type !== "item" && sel.type !== "room")) return;
    const copy = this.ctx.store.edit((plan) => model.duplicate(plan, this.floorId, sel.id));
    if (copy) this.select({ type: sel.type, id: copy.id });
  }

  // Moves the selection by a step, as one undo step per key press.

  nudge(dx, dy) {
    const sel = this.selection;
    const lost = this.ctx.store.edit((plan) => {
      const floor = model.findFloor(plan, this.floorId);
      if (sel.type === "room") return model.moveRoom(floor, sel.id, dx, dy);
      if (sel.type === "zone") model.moveZone(floor, model.locate(plan, sel.id).room.id, sel.id, dx, dy);
      else if (sel.type === "item" && !model.findItem(floor, sel.id).locked) model.moveItem(floor, sel.id, dx, dy);
      else if (sel.type === "opening") {
        const o = model.findOpening(floor, sel.id);
        model.moveOpening(floor, sel.id, geo.add(geo.midpoint(o.a, o.b), [dx, dy]));
      }
      return [];
    });
    this.reportLost(lost);
  }

  keyDown(ev) {
    if (typing(ev)) return;
    if (this.interaction.key(ev)) {
      ev.preventDefault();
      ev.stopPropagation();
    }
  }
}
