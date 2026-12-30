// The inspector beside the plan: a form for the selected room, opening,
// zone or item, and for the floor when nothing is selected. Each field writes
// to the draft when it changes.

import { button, checkbox, errorBox, field, h, iconButton, lengthField, option, replace, select } from "../lib/dom.js";
import { waitingInArea } from "../lib/devices.js";
import * as geo from "../lib/geometry.js";
import { areaPicker, entityName, entityPicker, floorPicker } from "../lib/ha.js";
import * as model from "../lib/model.js";
import { loadPref, savePref } from "../lib/prefs.js";
import { floorsFromTop, itemInRoom } from "../lib/scope.js";
import { modelFor } from "../symbols/index.js";
import { bulbCount } from "../symbols/lighting.js";
import { formatArea } from "../lib/units.js";

const LIMITS = model.LIMITS;

const PATTERNS = [
  { value: "omni", text: "All round" },
  { value: "spot", text: "Spot" },
  { value: "flood", text: "Flood" },
  { value: "strip", text: "Strip" },
  { value: "glow", text: "Glow" },
];

const OPENING_KINDS = [
  { value: "door", text: "Door" },
  { value: "window", text: "Window" },
  { value: "archway", text: "Archway" },
];

const OPENING_TITLES = { door: "Door", window: "Window", archway: "Archway" };
const SHAPES = {
  rect: "Rectangle",
  round: "Round",
  oval: "Oval",
  arch: "Arched",
  back: "Head on the back wall",
  left: "Head on the left end",
  right: "Head on the right end",
  two: "Two bulbs",
  three: "Three bulbs",
  four: "Four bulbs",
  five: "Five bulbs",
};
const STAIRS = "structure.stairs";
const TRACE_PIXELS = 1600;
const MIN_ROOM_SIDE = 300;
const MIN_OPENING = 200;
const MAX_ROOM_SIDE = 100_000;

// Kinds in these categories are not devices, so their entity field sits under Advanced.

const PASSIVE = new Set(["furniture", "fixture", "structure"]);

export class Inspector {
  constructor(view) {
    this.view = view;
    this.advanced = loadPref("inspector.advanced", false);
  }

  get ctx() {
    return this.view.ctx;
  }

  // Runs a change on the current floor of the draft.

  edit(change) {
    return this.ctx.store.edit((plan) => change(model.findFloor(plan, this.view.floorId), plan));
  }

  // The same for a change that moves an item or a ceiling. Ceiling items keep
  // their distance to the ceiling.

  hang(change) {
    return this.edit((f, plan) => model.keepHung(plan, f, (id) => this.view.catalogue.byId[id], () => change(f, plan)));
  }

  found() {
    const sel = this.view.selection;
    return sel ? model.locate(this.view.plan, sel.id) : null;
  }

  // What kind of thing is selected, such as "Room" or "Ceiling light".

  title() {
    const found = this.found();
    if (!found && this.scopedRoom()) return "Room";
    if (!found) return this.view.floor ? "Floor" : "House";
    if (found.type === "opening") return OPENING_TITLES[found.object.kind] || "Opening";
    if (found.type === "item") return this.view.catalogue.byId[found.object.kind]?.label || "Item";
    return { room: "Room", zone: "Zone" }[found.type];
  }

  // The selection's own name, or the floor's when nothing is selected.

  name() {
    const found = this.found();
    return (found ? found.object.name : (this.scopedRoom() || this.view.floor)?.name) || "";
  }

  scopedRoom() {
    const { floor, scope } = this.view;
    return scope.room ? model.findRoom(floor, scope.room) : null;
  }

  // The form for when nothing is selected: the room, the floor or the house in scope.

  overview() {
    if (this.scopedRoom()) return this.roomOverview(this.scopedRoom());
    return this.view.floor || !this.view.plan.floors.length ? this.floorForm() : this.houseForm();
  }

  // Redraws the form and puts the focus back on the field that had it.

  render(host) {
    const active = host.getRootNode().activeElement;
    const key = active && host.contains(active) ? active.closest("[data-key]")?.dataset.key : null;
    const found = this.found();
    const forms = { room: this.roomForm, zone: this.zoneForm, opening: this.openingForm, item: this.itemForm };
    replace(host, found ? forms[found.type].call(this, found) : this.overview());
    if (key) host.querySelector(`[data-key="${key}"]`)?.focus({ preventScroll: true });
  }

  // --- Field builders ---

  text(key, label, value, commit, props = {}) {
    const input = h("input", { type: "text", "data-key": key, value: value ?? "", onchange: (ev) => commit(ev.target.value.trim()), ...props });
    return field(label, input);
  }

  // A length in the user's units. `options.unit` is `mm` for small sizes and `m` for room sizes.

  length(key, label, mm, commit, options) {
    return lengthField(this.ctx, key, label, mm, commit, options);
  }

  number(key, label, value, commit, { min = 0, max = 360, step = 1, unit = "" } = {}) {
    const onchange = (ev) => {
      const n = Number(ev.target.value);
      if (ev.target.value !== "" && Number.isFinite(n)) commit(Math.min(max, Math.max(min, n)));
    };
    return field(unit ? `${label} (${unit})` : label, h("input", { type: "number", "data-key": key, value: value ?? 0, min, max, step, onchange }));
  }

  section(title, ...children) {
    return h("section", { class: "side-section" }, h("h3", { class: "group-title" }, title), children);
  }

  actions(...buttons) {
    return h("div", { class: "row side-actions" }, buttons);
  }

  readout(label, value) {
    return h("p", { class: "readout" }, h("span", { class: "field-label" }, label), value);
  }

  // Rarely used fields, folded away. The open state is remembered.

  advancedSection(...children) {
    const toggle = (ev) => {
      this.advanced = ev.target.open;
      savePref("inspector.advanced", this.advanced);
    };
    return h("details", { class: "advanced", open: this.advanced, ontoggle: toggle }, h("summary", { "data-key": "advanced" }, "Advanced"), children);
  }

  // Rooms on this floor that overlap, as a warning. `roomId` keeps only pairs with that room.

  overlapWarning(roomId = null) {
    const pairs = this.view.overlaps().filter((pair) => !roomId || pair.some((r) => r.id === roomId));
    const lines = pairs.map(([a, b]) => `${a.name || "A room"} and ${b.name || "a room"} overlap. Move or resize one of them.`);
    return errorBox(lines, "warning");
  }

  list(rows) {
    return h("ul", { class: "list" }, rows.map(([type, id, name, note]) => {
      const pick = () => this.view.select({ type, id });
      const aside = note ? h("span", { class: "muted" }, note) : null;
      return h("li", null, h("button", { class: "list-item", type: "button", onclick: pick }, h("span", { class: "grow" }, name), aside));
    }));
  }

  // --- Forms ---

  houseForm() {
    const { view } = this;
    const row = (floor) => {
      const note = `${floor.rooms.length} rooms, ${floor.items.length} items`;
      const pick = () => view.setScope({ floor: floor.id, room: null });
      return h("li", null, h("button", { class: "list-item", type: "button", onclick: pick }, h("span", { class: "grow" }, floor.name), h("span", { class: "muted" }, note)));
    };
    return [
      h("p", { class: "muted" }, "The whole house is shown. Choose a floor to edit it."),
      h("ul", { class: "list" }, floorsFromTop(view.plan).map(row)),
    ];
  }

  // What is in the one room in scope, and the way to add more.

  roomOverview(room) {
    const { view } = this;
    const items = view.floor.items.filter((i) => itemInRoom(view.floor, room.id, i));
    const waiting = waitingInArea(this.ctx.hass(), view.plan, room.area_id).length;
    const note = !room.area_id
      ? "Link the room to a Home Assistant area to see its devices."
      : waiting
        ? `${waiting} ${waiting === 1 ? "device" : "devices"} in this area ${waiting === 1 ? "is" : "are"} not on the plan yet.`
        : "Every device in this area is on the plan.";
    return [
      h("p", { class: "muted" }, note),
      this.actions(
        button("Add devices", () => view.setTool("device"), "primary", { icon: "mdi:plus" }),
        button("Add furniture", () => view.setTool("item"), "", { icon: "mdi:sofa-outline", "data-key": "room.furniture" }),
        button("Room details", () => view.editRoom(), "", { icon: "mdi:pencil-outline" }),
      ),
      items.length
        ? this.section(`Items (${items.length})`, this.list(items.map((i) => ["item", i.id, i.name, i.entity_id ? "" : "No entity"])))
        : h("p", { class: "muted" }, "Nothing is placed in this room yet."),
    ];
  }

  floorForm() {
    const floor = this.view.floor;
    if (!floor) return h("p", { class: "muted" }, "The plan has no floors yet. Draw a room to add the first one.");
    const hass = this.ctx.hass();
    const units = this.view.units;
    const haFloor = floorPicker({ hass, value: floor.ha_floor_id, label: "Home Assistant floor", onChange: (id) => this.edit((f) => (f.ha_floor_id = id)) });
    return [
      this.overlapWarning(),
      this.text("floor.name", "Name", floor.name, (name) => name && this.edit((f) => (f.name = name))),
      field("Home Assistant floor", h("span", { "data-key": "floor.ha" }, haFloor)),
      h(
        "div",
        { class: "pair" },
        this.length("floor.ceiling", "Ceiling height", floor.ceiling_height, (v) => this.hang((f) => (f.ceiling_height = v)), {
          unit: "m",
          min: LIMITS.ceiling[0],
          max: LIMITS.ceiling[1],
        }),
        this.length("floor.elevation", "Elevation", floor.elevation, (v) => this.edit((f) => (f.elevation = v)), {
          unit: "m",
          min: LIMITS.elevation[0],
          max: LIMITS.elevation[1],
        }),
      ),
      h("p", { class: "help" }, "Elevation is how high this floor's surface is above the ground floor's. A basement is below zero."),
      this.placeSection(floor),
      this.traceSection(floor),
      this.section(
        `Rooms (${floor.rooms.length})`,
        floor.rooms.length
          ? this.list(floor.rooms.map((r) => ["room", r.id, r.name, formatArea(geo.polygonArea(r.polygon), units)]))
          : h("p", { class: "muted" }, "No rooms on this floor yet. Choose the Room tool and drag a rectangle."),
      ),
      floor.items.length
        ? this.section(`Items (${floor.items.length})`, this.list(floor.items.map((i) => ["item", i.id, i.name, i.entity_id ? "" : "No entity"])))
        : null,
    ];
  }

  // What is wrong with where the item stands, and a way out.

  fitNote(item) {
    const found = this.view.selectionClashes();
    if (!found.length) return null;
    return h(
      "div",
      { class: "fit-note" },
      errorBox(found.map((clash) => clash.message), "warning"),
      found.some((clash) => clash.code !== "outside") ? this.actions(button("Nearest free place", () => this.view.repair(item.id), "small", { icon: "mdi:auto-fix", "data-key": "item.free" })) : null,
    );
  }

  // A picture of a floor plan to draw over. It is kept in this browser, not in the plan.

  traceSection(floor) {
    const view = this.view;
    const trace = view.traceFor(floor.id);
    const coord = { min: LIMITS.coord[0], max: LIMITS.coord[1] };
    const pick = h("input", { type: "file", accept: "image/*", "aria-label": "Picture of a floor plan", "data-key": "trace.file", onchange: (ev) => this.readTrace(floor, ev.target.files[0]) });
    if (!trace) {
      return this.section("Trace a picture", pick, h("p", { class: "help" }, "Pick a photo or scan of a floor plan. It shows under the plan so that rooms can be drawn over it. The picture stays in this browser."));
    }
    const set = (patch) => view.setTrace({ ...trace, ...patch }, floor.id);
    this.traceScale ||= { measured: 0, real: 0 };
    const scale = this.traceScale;
    const apply = () => {
      view.setTrace(model.scaleTrace(trace, scale.measured, scale.real), floor.id);
      this.traceScale = { measured: 0, real: 0 };
    };
    return this.section(
      "Trace a picture",
      h(
        "div",
        { class: "pair" },
        this.length("trace.x", "Left edge (X)", trace.x, (v) => set({ x: v }), coord),
        this.length("trace.y", "Top edge (Y)", trace.y, (v) => set({ y: v }), coord),
      ),
      this.number("trace.opacity", "Strength", Math.round((trace.opacity ?? 0.5) * 100), (v) => set({ opacity: v / 100 }), { min: 10, max: 100, unit: "%" }),
      h("p", { class: "help" }, "To set the scale, measure a wall on the picture with the Measure tool. Enter what it measures and what it should be."),
      h(
        "div",
        { class: "pair" },
        this.length("trace.measured", "It measures", scale.measured, (v) => (scale.measured = v), { min: 0, max: LIMITS.coord[1] }),
        this.length("trace.real", "It should be", scale.real, (v) => (scale.real = v), { min: 0, max: LIMITS.coord[1] }),
      ),
      this.actions(
        button("Set the scale", apply, "small", { icon: "mdi:ruler", "data-key": "trace.scale" }),
        button("Remove the picture", () => view.setTrace(null, floor.id), "small", { icon: "mdi:image-off-outline", "data-key": "trace.remove" }),
      ),
    );
  }

  // Reads a picture, shrinks it to fit the browser's storage and lays it
  // over the floor, ten metres wide until its scale is set.

  readTrace(floor, file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const image = new Image();
      image.onload = () => {
        const shrink = Math.min(1, TRACE_PIXELS / Math.max(image.width, image.height));
        const [w, h2] = [Math.round(image.width * shrink), Math.round(image.height * shrink)];
        const sheet = document.createElement("canvas");
        [sheet.width, sheet.height] = [w, h2];
        sheet.getContext("2d").drawImage(image, 0, 0, w, h2);
        const box = model.floorBox(floor);
        this.view.setTrace({ src: sheet.toDataURL("image/jpeg", 0.7), w, h: h2, x: box ? box.x : 0, y: box ? box.y : 0, mm: (box ? box.w : 10_000) / w, opacity: 0.5 }, floor.id);
      };
      image.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  // Where the floor sits in the frame that every floor shares.

  placeSection(floor) {
    const box = model.floorBox(floor);
    if (!box) return null;
    const view = this.view;
    const others = view.plan.floors.filter((f) => f.id !== floor.id && model.floorBox(f));
    const under = others.find((f) => f.id === view.underlayId);
    const coord = { min: LIMITS.coord[0], max: LIMITS.coord[1] };
    const traced = [{ value: "", text: "No other floor" }, ...others.map((f) => ({ value: f.id, text: f.name }))];
    return this.section(
      "Place on the plan",
      h(
        "div",
        { class: "pair" },
        this.length("floor.x", "Left edge (X)", box.x, (v) => this.edit((f) => model.moveFloor(f, v - box.x, 0)), coord),
        this.length("floor.y", "Top edge (Y)", box.y, (v) => this.edit((f) => model.moveFloor(f, 0, v - box.y)), coord),
      ),
      this.actions(button("Turn a quarter", () => this.edit((f) => model.turnFloor(f)), "small", { icon: "mdi:rotate-right", "data-key": "floor.turn" })),
      others.length
        ? field(
            "Trace over",
            select(traced, under?.id || "", (v) => view.setUnderlay(v), { "data-key": "floor.under" }),
            "Draws that floor's outline under this one, so walls and corners can be lined up.",
          )
        : null,
      under
        ? this.actions(
            button(`Line up with ${under.name}`, () => this.edit((f, plan) => model.alignFloor(f, model.findFloor(plan, under.id))), "small", {
              icon: "mdi:arrow-top-left",
              "data-key": "floor.align",
            }),
          )
        : null,
      h("p", { class: "help" }, "Every floor shares one frame. A wall at the same X and Y on two floors stands one above the other."),
    );
  }

  roomForm({ object: room }) {
    const hass = this.ctx.hass();
    const id = room.id;
    const box = geo.bbox(room.polygon);
    const rect = model.isRectangle(room.polygon);
    const side = { unit: "m", min: MIN_ROOM_SIDE, max: MAX_ROOM_SIDE };
    const setArea = (areaId) =>
      this.edit((f) => {
        const target = model.findRoom(f, id);
        target.area_id = areaId;
        const name = hass.areas?.[areaId]?.name;
        if (name && /^Room \d+$/.test(target.name)) target.name = name;
      });
    const size = rect
      ? h(
          "div",
          { class: "pair" },
          this.length("room.width", "Width", box.w, (v) => this.edit((f) => model.setRectSize(f, id, v, box.h)), side),
          this.length("room.depth", "Depth", box.h, (v) => this.edit((f) => model.setRectSize(f, id, box.w, v)), side),
        )
      : this.readout("Size", `${this.ctx.format(box.w)} × ${this.ctx.format(box.h)} overall`);
    const area = areaPicker({ hass, value: room.area_id, label: "Home Assistant area", onChange: setArea });
    return [
      this.overlapWarning(id),
      this.text("room.name", "Name", room.name, (name) => name && this.edit((f) => model.updateRoom(f, id, { name }))),
      field("Home Assistant area", h("span", { "data-key": "room.area" }, area), "The Device tool lists this area's devices to place in the room."),
      size,
      this.length("room.ceiling", "Ceiling height", room.ceiling_height, (v) => this.hang((f) => model.updateRoom(f, id, { ceiling_height: v })), {
        unit: "m",
        min: LIMITS.ceiling[0],
        max: LIMITS.ceiling[1],
        empty: true,
        placeholder: this.ctx.field(this.view.floor.ceiling_height, "m").text,
        help: "Leave empty to use the floor's height.",
      }),
      this.readout("Floor area", formatArea(geo.polygonArea(room.polygon), this.view.units)),
      this.view.task === "floorplan"
        ? this.cornersSection(room)
        : this.actions(button("Change the shape", () => this.view.reshape(id), "outline", { icon: "mdi:vector-square-edit" })),
      this.view.scope.room || this.view.task === "floorplan" ? null : this.actions(button("Show only this room", () => this.view.setScope({ floor: this.view.floorId, room: id }), "outline", { icon: "mdi:image-filter-center-focus" })),
      room.zones.length ? this.zonesSection(room) : null,
      this.view.task === "floorplan"
        ? this.actions(
            button("Duplicate", () => this.view.duplicateSelection(), "", { icon: "mdi:content-copy" }),
            button("Delete room", () => this.view.deleteSelection(), "danger", { icon: "mdi:delete-outline" }),
          )
        : null,
    ];
  }

  // Tools that change the room's outline.

  cornersSection(room) {
    const active = this.view.activeHandle;
    const corner = active?.handle === "vertex" && active.index < room.polygon.length ? active.index : null;
    const edge = active?.handle === "edge" && active.index < room.polygon.length ? active.index : null;
    const tools = this.view.interaction;
    const canRemove = corner !== null && room.polygon.length > 3;
    const why = room.polygon.length <= 3 ? "A room needs at least three corners." : "Click a corner on the plan first.";
    return this.section(
      `Shape (${room.polygon.length} corners)`,
      h(
        "div",
        { class: "row" },
        button("Add part", () => this.view.setTool("add"), "small", { icon: "mdi:vector-union", title: "Drag a rectangle to join it to the room (U)" }),
        button("Cut part", () => this.view.setTool("cut"), "small", { icon: "mdi:vector-difference-ab", title: "Drag a rectangle to cut it out of the room (X)" }),
        button("Add corner", () => tools.addCorner(edge ?? model.longestEdge(room)), "small", {
          icon: "mdi:plus",
          "data-key": "room.add-corner",
          title: edge === null ? "Adds a corner in the middle of the longest wall" : "Adds a corner in the middle of the picked wall",
        }),
        button("Remove corner", () => tools.removeCorner(corner), "small", {
          icon: "mdi:minus",
          "data-key": "room.remove-corner",
          disabled: !canRemove,
          title: canRemove ? "Removes the picked corner" : why,
        }),
      ),
      h(
        "p",
        { class: "help" },
        "Add or cut a part to make an L or a U. Double-click a wall for a new corner, then drag corners and walls. ",
        canRemove ? "" : `${why} `,
        "Hold Alt while dragging to move a wall without its neighbour.",
      ),
    );
  }

  zonesSection(room) {
    const rename = (zoneId) => (ev) => {
      const name = ev.target.value.trim();
      if (name) this.edit((f) => (model.findRoom(f, room.id).zones.find((z) => z.id === zoneId).name = name));
    };
    return this.section(
      "Zones",
      room.zones.map((z) =>
        h(
          "div",
          { class: "row tight" },
          h("input", { type: "text", class: "grow", "data-key": `zone.${z.id}`, "aria-label": "Zone name", value: z.name, onchange: rename(z.id) }),
          iconButton("mdi:delete-outline", `Delete zone ${z.name}`, () => this.edit((f) => model.deleteZone(f, room.id, z.id))),
        ),
      ),
    );
  }

  zoneForm({ object: zone, room }) {
    const rename = (name) => name && this.edit((f) => (model.findRoom(f, room.id).zones.find((z) => z.id === zone.id).name = name));
    return [
      this.text("zone.name", "Name", zone.name, rename),
      this.readout("In room", room.name),
      this.readout("Area", formatArea(geo.polygonArea(zone.polygon), this.view.units)),
      this.actions(button("Delete zone", () => this.view.deleteSelection(), "danger", { icon: "mdi:delete-outline" })),
    ];
  }

  openingForm({ object: opening, floor }) {
    const hass = this.ctx.hass();
    const id = opening.id;
    const patch = (values) => this.edit((f) => model.updateOpening(f, id, values));
    const flip = (what) => () => this.edit((f) => model.flipOpening(f, id, what));
    const rooms = geo.openingRooms(floor, opening).map((roomId) => model.findRoom(floor, roomId)?.name).filter(Boolean);
    const size = { min: MIN_OPENING, max: LIMITS.openingSize[1] };
    const entity = entityPicker({
      hass,
      value: opening.entity_id,
      domains: ["binary_sensor", "cover", "lock"],
      label: "Entity",
      onChange: (entityId) => patch({ entity_id: entityId }),
    });
    return [
      field("Kind", select(OPENING_KINDS, opening.kind, (kind) => patch({ kind }), { "data-key": "opening.kind" })),
      this.text("opening.name", "Name", opening.name, (name) => patch({ name }), { placeholder: "Optional" }),
      h(
        "div",
        { class: "pair" },
        this.length("opening.width", "Width", geo.distance(opening.a, opening.b), (v) => this.edit((f) => model.setOpeningWidth(f, id, v)), size),
        this.length("opening.height", "Height", opening.height, (v) => patch({ height: v }), { min: 100, max: LIMITS.openingSize[1] }),
      ),
      opening.kind === "window"
        ? this.length("opening.sill", "Sill height", opening.sill, (v) => patch({ sill: v }), {
            min: 0,
            max: LIMITS.openingSize[1],
            help: "Height of the window's lower edge above the floor.",
          })
        : null,
      opening.kind === "door"
        ? h(
            "div",
            { class: "row" },
            button("Flip hinge side", flip("hinge"), "small", { icon: "mdi:swap-horizontal", "data-key": "opening.hinge" }),
            button("Flip opening direction", flip("swing"), "small", { icon: "mdi:swap-vertical", "data-key": "opening.swing" }),
          )
        : null,
      field("Entity", h("span", { "data-key": "opening.entity" }, entity), "A contact sensor, cover or lock that shows whether this is open."),
      rooms.length ? this.readout(rooms.length > 1 ? "Between" : "On the wall of", rooms.join(" and ")) : null,
      this.actions(button("Delete", () => this.view.deleteSelection(), "danger", { icon: "mdi:delete-outline" })),
    ];
  }

  itemForm({ object: item, floor }) {
    const hass = this.ctx.hass();
    const catalogue = this.view.catalogue;
    const id = item.id;
    const patch = (values) => this.edit((f) => model.updateItem(f, id, values));
    const change = (fn) => this.edit((f, plan) => fn(model.findItem(f, id), f, plan));
    const kind = catalogue.byId[item.kind];
    const room = geo.roomAt(floor, item.position);
    const zone = geo.zoneAt(room, item.position);
    const passive = PASSIVE.has(kind?.category);

    const kindSelect = h(
      "select",
      { "data-key": "item.kind", onchange: (ev) => this.edit((f, plan) => model.setItemKind(plan, f, id, catalogue.byId[ev.target.value])) },
      kind ? null : option(item.kind, item.kind, true),
      catalogue.categories.map((c) => h("optgroup", { label: c.label }, c.kinds.map((k) => option(k.id, k.label, k.id === item.kind)))),
    );
    const setEntity = (entity) =>
      change((target) => {
        target.entity_id = entity;
        target.device_id = entity ? hass.entities?.[entity]?.device_id || null : null;
        if (entity && target.name === kind?.label) target.name = entityName(hass, entity);
      });
    const picker = entityPicker({ hass, value: item.entity_id, domains: kind?.match?.domains, label: "Entity", onChange: setEntity });
    const entity = [
      field("Entity", h("span", { "data-key": "item.entity" }, picker), item.entity_id ? null : "Link an entity to show its state on the plan."),
      item.entity_id
        ? this.actions(button("Open in Home Assistant", () => this.ctx.moreInfo(item.entity_id), "small", { icon: "mdi:open-in-new" }))
        : null,
    ];
    const leads = [{ value: "", text: "No floor" }, ...this.view.plan.floors.filter((f) => f.id !== floor.id).map((f) => ({ value: f.id, text: f.name }))];

    return [
      this.text("item.name", "Name", item.name, (name) => name && patch({ name })),
      field("Kind", kindSelect),
      this.variantField(item, kind),
      kind?.shapes ? this.shapeField(item, kind, patch) : null,
      passive && !item.entity_id ? null : entity,
      kind?.bulbs ? this.bulbsSection(item, change, hass) : null,
      this.readout("Location", room ? `${room.name}${zone ? `, ${zone.name}` : ""}` : "Outside every room"),
      this.fitNote(item),
      this.sizeSection(item),
      this.distanceSection(item),
      this.lockNotes(item),
      item.path ? this.positionSection(item, room) : null,
      item.strip ? this.stripSection(item, change) : null,
      item.path ? this.routeSection(item, change, room) : null,
      item.strip ? this.segmentsSection(item, change, hass) : null,
      item.kind === STAIRS
        ? field(
            "Leads to",
            select(leads, item.links_floor || "", (v) => patch({ links_floor: v || null }), { "data-key": "item.links" }),
            "The floor these stairs reach.",
          )
        : null,
      checkbox(item.locked, (locked) => patch({ locked }), "Lock in place", { "data-key": "item.locked" }),
      this.advancedSection(
        passive && !item.entity_id ? entity : null,
        item.light ? this.lightSection(item, change) : null,
        this.text("item.model", "Model", item.model, (v) => patch({ model: v }), { placeholder: "Optional" }),
        this.rolesSection(item, change, hass),
        item.path ? null : this.positionSection(item, room),
        this.absoluteSection(item),
        this.notesField(item, patch),
      ),
      this.actions(
        button("Duplicate", () => this.view.duplicateSelection(), "", { icon: "mdi:content-copy" }),
        button("Delete", () => this.view.deleteSelection(), "danger", { icon: "mdi:delete-outline" }),
      ),
    ];
  }

  // The products the catalogue lists for this kind, each with its own size
  // and drawing. Generic is the kind's own.

  variantField(item, kind) {
    const catalogue = this.view.catalogue;
    const variants = kind ? model.variantsOf(catalogue, kind.id) : [];
    if (!variants.length) return null;
    const label = (entry) => entry.names[entry.names.length - 1];
    const current = modelFor(kind.id, item.model, catalogue);
    const byLabel = [...variants].sort((a, b) => (a.pack || "").localeCompare(b.pack || "") || label(a).localeCompare(label(b)));
    const options = [{ value: "", text: "Generic" }, ...byLabel.map((entry) => ({ value: entry.names[0], text: label(entry) }))];
    const set = (value) => this.edit((f, plan) => model.setItemVariant(plan, f, item.id, kind, variants.find((entry) => entry.names[0] === value) || null));
    return field("Variant", select(options, current ? current.names[0] : "", set, { "data-key": "item.variant" }), "A variant has its own size and drawing.");
  }

  // One light entity for each bulb of a fixture that holds several.

  bulbsSection(item, change, hass) {
    const set = (role) => (value) =>
      change((target) => {
        if (value) target.entities[role] = value;
        else delete target.entities[role];
      });
    const bulbs = [...Array(bulbCount(item))].map((_, i) => `bulb_${i + 1}`);
    return this.section(
      "Bulbs",
      bulbs.map((role, i) =>
        field(
          `Bulb ${i + 1}`,
          h("span", { "data-key": `item.${role}` }, entityPicker({ hass, value: item.entities?.[role] || null, domains: ["light"], label: `Bulb ${i + 1}`, onChange: set(role) })),
        ),
      ),
      h("p", { class: "help" }, "Each bulb shows its own state. Bulb 1 is at the top of the drawing and the rest follow clockwise. Entity can hold a group of them all."),
    );
  }

  // Every point of a strip's route, with its height. Two points at the same
  // place with different heights make a run that climbs the wall.

  routeSection(item, change, room) {
    const box = room ? geo.bbox(room.polygon) : { x: 0, y: 0 };
    const origin = [box.x, box.y, 0];
    const names = ["Across (X)", "Down (Y)", "Height"];
    const limits = [0, 1, 2].map((axis) => (axis === 2 ? { min: LIMITS.itemZ[0], max: LIMITS.itemZ[1] } : { min: LIMITS.coord[0], max: LIMITS.coord[1] }));
    const cell = (p, index, axis) =>
      this.length(`route.${index}.${axis}`, index ? `${names[axis]}` : names[axis], (p[axis] || 0) - origin[axis], (v) => change((target) => model.setStripPoint(target, index, axis, v + origin[axis])), limits[axis]);
    const closed = model.stripClosed(item);
    const shown = closed ? item.path.slice(0, -1) : item.path;
    return this.section(
      "Route",
      shown.map((p, index) =>
        h(
          "div",
          { class: "route-row" },
          h("span", { class: "route-index" }, String(index + 1)),
          [0, 1, 2].map((axis) => cell(p, index, axis)),
          item.path.length > 2 && !closed
            ? iconButton("mdi:close", `Remove point ${index + 1}`, () => change((target) => model.removeStripPoint(target, index)))
            : h("span", null),
        ),
      ),
      closed ? null : this.actions(button("Add a point", () => change((target) => model.addStripPoint(target)), "small", { icon: "mdi:plus", "data-key": "route.add" })),
      h("p", { class: "help" }, "Point 1 is the strip's first LED. Give two points the same place and different heights for a run that climbs the wall."),
    );
  }

  // The outline of a kind that comes in several. The plan stores nothing for the default.

  shapeField(item, kind, patch) {
    const [normal] = kind.shapes;
    const shapes = kind.shapes.map((value) => ({ value, text: SHAPES[value] || value }));
    const set = (value) => patch({ shape: value === normal ? "" : value });
    return field("Shape", select(shapes, item.shape || normal, set, { "data-key": "item.shape" }));
  }

  notesField(item, patch) {
    const props = { class: "notes", rows: 2, "data-key": "item.notes", value: item.notes || "", onchange: (ev) => patch({ notes: ev.target.value }) };
    return field("Notes", h("textarea", props));
  }

  // The gaps and heights drawn around the item. Typing one moves the item.

  distanceSection(item) {
    const measured = this.view.measured();
    if (!measured || measured.item.id !== item.id) return null;
    const { gaps, heights } = measured;
    const gap = (side, label) => {
      const value = gaps[side]?.gap;
      if (value === undefined) return this.readout(label, "No wall");
      return this.lockable(item, side, this.length(`gap.${side}`, label, value, (v) => this.view.applyMeasure(side, v), { min: 0, max: LIMITS.coord[1] }));
    };
    const height = (side, label, limits) =>
      this.lockable(item, side, this.length(side === "floor" ? "item.z" : "gap.ceiling", label, heights[side], (v) => this.view.applyMeasure(side, v), limits));
    return this.section(
      "Distances",
      h("div", { class: "pair measure gap" }, gap("left", "Left to wall"), gap("right", "Right to wall")),
      h("div", { class: "pair measure gap" }, gap("back", "Back to wall"), gap("front", "Front to wall")),
      h(
        "div",
        { class: "pair measure height" },
        height("floor", "Above floor", { min: LIMITS.itemZ[0], max: LIMITS.itemZ[1] }),
        height("ceiling", "Below ceiling", { min: 0, max: LIMITS.itemZ[1] }),
      ),
      h("p", { class: "help" }, "Left, right, back and front are the item's own sides, so they turn with it. Gaps run to the wall."),
      h("p", { class: "help" }, "A locked measurement keeps its value. A change to another one on the same line is taken up by the one left unlocked."),
    );
  }

  // A measurement with its lock button. A fixed one cannot be typed into.

  lockable(item, key, control) {
    const state = model.lockState(item, key);
    const name = model.LOCK_NAMES[key];
    if (state.fixed) {
      for (const input of control.querySelectorAll("input")) {
        input.disabled = true;
        input.title = model.lockMessage(item, key);
      }
    }
    const toggle = () => this.edit((f) => model.toggleLock(f, item.id, key));
    const props = { class: state.locked ? "lock-toggle on" : "lock-toggle", "aria-pressed": String(state.locked), "data-key": `lock.${key}` };
    const lock = iconButton(state.locked ? "mdi:lock" : "mdi:lock-open-variant-outline", `${state.locked ? "Unlock" : "Lock"} ${name}`, toggle, props);
    const label = control.querySelector(".field-label");
    if (!label) return h("div", { class: "lockable" }, control, lock);
    label.setAttribute("class", "field-label with-lock");
    label.append(lock);
    return h("div", { class: "lock-field" }, control);
  }

  // One line for each measurement that two locks hold fixed.

  lockNotes(item) {
    if (item.path) return null;
    const held = model.LOCK_KEYS.filter((key) => !model.lockState(item, key).locked && model.lockState(item, key).fixed);
    return held.length ? h("div", { class: "lock-notes", role: "note" }, held.map((key) => h("p", { class: "help" }, model.lockMessage(item, key)))) : null;
  }

  // X and Y count from the top-left corner of the item's room, so they read as distances along its walls.

  positionSection(item, room) {
    const id = item.id;
    const [x, y, z] = item.position;
    const box = room ? geo.bbox(room.polygon) : { x: 0, y: 0 };
    const move = (axis, origin) => (v) => this.hang((f) => model.setItemPosition(f, id, axis === 0 ? [v + origin, null, null] : [null, v + origin, null]));
    const coord = { min: LIMITS.coord[0], max: LIMITS.coord[1] };
    return this.section(
      room ? `Position, from the top-left corner of ${room.name || "the room"}` : "Position on the plan",
      h(
        "div",
        { class: item.path ? "triple" : "pair" },
        this.length("item.x", "Across (X)", x - box.x, move(0, box.x), coord),
        this.length("item.y", "Down (Y)", y - box.y, move(1, box.y), coord),
        item.path
          ? this.length("item.z", "Above floor", z, (v) => this.edit((f) => model.setItemPosition(f, id, [null, null, v])), { min: LIMITS.itemZ[0], max: LIMITS.itemZ[1] })
          : null,
      ),
    );
  }

  sizeSection(item) {
    const id = item.id;
    const [w, d, height] = item.size;
    const size = { min: LIMITS.itemSize[0], max: LIMITS.itemSize[1] };
    const resize = (axis) => (v) => this.hang((f) => model.resizeItem(f, id, [0, 1, 2].map((n) => (n === axis ? v : null))));
    if (item.path) {
      return this.section(
        "Size",
        h(
          "div",
          { class: "triple" },
          this.readout("Length", Object.values(this.ctx.field(w, "mm")).join(" ")),
          this.length("item.d", "Depth", d, resize(1), size),
          this.length("item.h", "Height", height, resize(2), size),
        ),
      );
    }
    const set = (key) => (v) => this.view.applyMeasure(key, v);
    return this.section(
      "Size",
      h(
        "div",
        { class: "pair" },
        this.lockable(item, "w", this.length("item.w", "Width", w, set("w"), size)),
        this.lockable(item, "d", this.length("item.d", "Depth", d, set("d"), size)),
      ),
      h(
        "div",
        { class: "pair" },
        this.lockable(item, "h", this.length("item.h", "Height", height, set("h"), size)),
        h(
          "div",
          { class: "beside" },
          this.number("item.rotation", "Rotation", item.rotation, (v) => this.edit((f) => model.rotateItem(f, id, v)), { max: 359, unit: "°" }),
          iconButton("mdi:rotate-right", "Turn a quarter clockwise", () => this.edit((f) => model.rotateItem(f, id, item.rotation + 90))),
        ),
      ),
    );
  }

  // The item's place in the plan's own frame, which other integrations read.

  absoluteSection(item) {
    const id = item.id;
    const coord = { min: LIMITS.coord[0], max: LIMITS.coord[1] };
    return this.section(
      "Position on the plan",
      h(
        "div",
        { class: "pair" },
        this.length("item.ax", "X", item.position[0], (v) => this.hang((f) => model.setItemPosition(f, id, [v, null, null])), coord),
        this.length("item.ay", "Y", item.position[1], (v) => this.hang((f) => model.setItemPosition(f, id, [null, v, null])), coord),
      ),
    );
  }

  lightSection(item, change) {
    const light = item.light;
    const set = (key) => (value) => change((target) => (target.light[key] = value));
    const [beam, tilt, reach] = [LIMITS.beamDegrees, LIMITS.tiltDegrees, LIMITS.reach];
    return this.section(
      "Light",
      field("Pattern", select(PATTERNS, light.pattern, set("pattern"), { "data-key": "light.pattern" })),
      h(
        "div",
        { class: "triple" },
        this.number("light.beam", "Beam", light.beam, set("beam"), { min: beam[0], max: beam[1], unit: "°" }),
        this.number("light.tilt", "Tilt", light.tilt, set("tilt"), { min: tilt[0], max: tilt[1], unit: "°" }),
        this.length("light.reach", "Reach", light.reach, set("reach"), { min: reach[0], max: reach[1] }),
      ),
      h("p", { class: "help" }, "Tilt 0° points straight down, 90° is level and 180° points up. Rotation sets which way a tilted beam points."),
    );
  }

  stripSection(item, change) {
    const strip = item.strip;
    const [min, max] = LIMITS.ledCount;
    const floor = this.view.floor;
    const start = [item.path[0][0], item.path[0][1]];
    const room = floor && (geo.roomAt(floor, start) || model.findRoom(floor, this.view.scope.room));

    // The loop keeps the strip's own distance from the wall.
    const near = room && geo.nearestWall(start, geo.edges(room.polygon).map(([a, b]) => ({ a, b })));
    const inset = near && near.distance <= 400 ? Math.round(near.distance) : 50;
    return this.section(
      "LED strip",
      h(
        "div",
        { class: "row tight bottom" },
        this.number("strip.count", "LED count", strip.led_count, (v) => change((target) => (target.strip.led_count = Math.round(v))), { min, max }),
        this.number("strip.first", "First LED", strip.first_led || 0, (v) => change((target) => (target.strip.first_led = Math.round(v))), { min: 0, max }),
      ),
      field(
        "Cover",
        select(
          [{ value: "bare", text: "Bare LEDs" }, { value: "diffuser", text: "Diffuser cover" }, { value: "recessed", text: "Recessed, out of sight" }],
          strip.cover || "bare",
          (v) => change((target) => (target.strip.cover = v)),
          { "data-key": "strip.cover" },
        ),
        "Bare shows each LED. A diffuser shows one even line. A recessed strip, as in a drop ceiling, shows only its glow.",
      ),
      checkbox(strip.reversed, (v) => change((target) => (target.strip.reversed = v)), "First LED at the far end", { "data-key": "strip.reversed" }),
      h("p", { class: "help" }, "First LED is the number the controller gives this strip's first LED. A second strip on the same controller starts where the first one ends."),
      this.actions(
        room ? button("Run around the room", () => change((target) => model.loopStrip(target, room, inset)), "outline", { icon: "mdi:vector-square", title: `Lays the strip around ${room.name || "the room"} as a closed loop, starting at the corner nearest LED 0` }) : null,
        button("Turn it round", () => change((target) => model.reverseStrip(target)), "outline", { icon: "mdi:swap-horizontal", title: "Runs the strip the other way from the same start" }),
      ),
      h("p", { class: "help" }, model.stripClosed(item) ? "The strip is a closed loop: it ends where it starts." : "Each straight run is one drag. End a run on LED 0 to close the loop."),
    );
  }

  // Runs of LEDs that have their own entity.

  segmentsSection(item, change, hass) {
    const strip = item.strip;
    const segment = (index, key) => (value) => change((target) => (target.strip.segments[index][key] = value));
    const count = (key, label, value, commit) => {
      const [low, high] = [strip.first_led || 0, (strip.first_led || 0) + strip.led_count];
      const onchange = (ev) => ev.target.value !== "" && commit(Math.min(high, Math.max(low, Math.round(Number(ev.target.value)))));
      const props = { type: "number", class: "count", "data-key": key, "aria-label": label, title: label, value, min: low, max: high, step: 1 };
      return h("input", { ...props, onchange });
    };
    const nextId = strip.segments.reduce((top, seg) => Math.max(top, seg.id + 1), 0);
    const add = () => change((target) => target.strip.segments.push({ id: nextId, name: "", start: target.strip.first_led || 0, stop: (target.strip.first_led || 0) + target.strip.led_count, entity_id: null }));
    const name = (seg, index) =>
      h("input", { type: "text", "data-key": `seg.${index}.name`, "aria-label": "Segment name", placeholder: `Segment ${seg.id}`, value: seg.name || "", maxlength: 60, onchange: (ev) => segment(index, "name")(ev.target.value.trim()) });
    const picker = (seg, index) =>
      entityPicker({ hass, value: seg.entity_id, domains: ["light"], label: "Segment entity", onChange: segment(index, "entity_id") });
    return this.section(
      "Strip segments",
      strip.segments.length
        ? h("div", { class: "segment-head muted" }, h("span", null, "Id"), h("span", null, "First LED"), h("span", null, "Up to"))
        : h("p", { class: "muted" }, "Add a segment for each run of LEDs that has its own light entity."),
      strip.segments.map((seg, index) =>
        h(
          "div",
          { class: "strip-segment" },
          h("div", { class: "segment-name" }, name(seg, index), iconButton("mdi:close", `Remove ${seg.name || `segment ${seg.id}`}`, () => change((target) => target.strip.segments.splice(index, 1)))),
          h(
            "div",
            { class: "segment-row" },
            count(`seg.${index}.id`, "Segment id", seg.id, segment(index, "id")),
            count(`seg.${index}.start`, "First LED", seg.start, segment(index, "start")),
            count(`seg.${index}.stop`, "Up to, not including, this LED", seg.stop, segment(index, "stop")),
          ),
          h("div", { "data-key": `seg.${index}.entity` }, picker(seg, index)),
        ),
      ),
      strip.segments.length ? h("p", { class: "help" }, "Select the strip to see each segment's name and LEDs on the plan.") : null,
      button("Add a segment", add, "small", { icon: "mdi:plus" }),
    );
  }

  // Extra entities beside the main one, each under a role name.

  rolesSection(item, change, hass) {
    const roles = Object.entries(item.entities || {});
    const rename = (from) => (ev) => {
      const to = ev.target.value.trim().toLowerCase().replace(/[^a-z0-9_]+/g, "_");
      if (!to || to === from || to in item.entities) return (ev.target.value = from);
      change((target) => (target.entities = Object.fromEntries(Object.entries(target.entities).map(([k, v]) => [k === from ? to : k, v]))));
    };
    const free = ["door", "power", "lock", "extra"].find((r) => !(r in (item.entities || {}))) || `role_${roles.length + 1}`;
    const picker = (role, entity) =>
      entityPicker({ hass, value: entity, label: `Entity for ${role}`, onChange: (v) => change((target) => (target.entities[role] = v || "")) });
    return this.section(
      "Other entities",
      roles.length ? null : h("p", { class: "muted" }, "Add entities that belong to this item under a role, such as door, power or lock."),
      roles.map(([role, entity]) =>
        h(
          "div",
          { class: "role-row" },
          h("input", { type: "text", class: "role", "data-key": `role.${role}`, "aria-label": "Role", value: role, onchange: rename(role) }),
          h("span", { class: "grow", "data-key": `role.${role}.entity` }, picker(role, entity)),
          iconButton("mdi:close", `Remove ${role}`, () => change((target) => delete target.entities[role])),
        ),
      ),
      button("Add an entity", () => change((target) => (target.entities = { ...target.entities, [free]: "" })), "small", { icon: "mdi:plus" }),
    );
  }
}
