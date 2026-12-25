// The inspector beside the plan: a form for the selected room, opening,
// zone or item, and for the floor when nothing is selected. Each field writes
// to the draft when it changes.

import { button, checkbox, errorBox, field, h, iconButton, lengthField, option, replace, select } from "../lib/dom.js";
import * as geo from "../lib/geometry.js";
import { areaPicker, entityName, entityPicker, floorPicker } from "../lib/ha.js";
import * as model from "../lib/model.js";
import { loadPref, savePref } from "../lib/prefs.js";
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
const STAIRS = "structure.stairs";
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

  found() {
    const sel = this.view.selection;
    return sel ? model.locate(this.view.plan, sel.id) : null;
  }

  // What kind of thing is selected, such as "Room" or "Ceiling light".

  title() {
    const found = this.found();
    if (!found) return this.view.floor ? "Floor" : "Plan";
    if (found.type === "opening") return OPENING_TITLES[found.object.kind] || "Opening";
    if (found.type === "item") return this.view.catalogue.byId[found.object.kind]?.label || "Item";
    return { room: "Room", zone: "Zone" }[found.type];
  }

  // The selection's own name, or the floor's when nothing is selected.

  name() {
    const found = this.found();
    return (found ? found.object.name : this.view.floor?.name) || "";
  }

  // Redraws the form and puts the focus back on the field that had it.

  render(host) {
    const active = host.getRootNode().activeElement;
    const key = active && host.contains(active) ? active.closest("[data-key]")?.dataset.key : null;
    const found = this.found();
    const forms = { room: this.roomForm, zone: this.zoneForm, opening: this.openingForm, item: this.itemForm };
    replace(host, found ? forms[found.type].call(this, found) : this.floorForm());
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
        this.length("floor.ceiling", "Ceiling height", floor.ceiling_height, (v) => this.edit((f) => (f.ceiling_height = v)), {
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
      field("Home Assistant area", h("span", { "data-key": "room.area" }, area), "Devices in this area can be placed in the room from the Devices tab."),
      size,
      this.length("room.ceiling", "Ceiling height", room.ceiling_height, (v) => this.edit((f) => model.updateRoom(f, id, { ceiling_height: v })), {
        unit: "m",
        min: LIMITS.ceiling[0],
        max: LIMITS.ceiling[1],
        empty: true,
        placeholder: this.ctx.field(this.view.floor.ceiling_height, "m").text,
        help: "Leave empty to use the floor's height.",
      }),
      this.readout("Floor area", formatArea(geo.polygonArea(room.polygon), this.view.units)),
      this.cornersSection(room),
      room.zones.length ? this.zonesSection(room) : null,
      this.actions(
        button("Duplicate", () => this.view.duplicateSelection(), "", { icon: "mdi:content-copy" }),
        button("Delete room", () => this.view.deleteSelection(), "danger", { icon: "mdi:delete-outline" }),
      ),
    ];
  }

  // Adds a corner on the picked edge, or the longest one, and removes the picked corner.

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
        "Drag a + on the plan to pull a new corner out of a wall, then drag corners to shape the room. ",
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
      passive && !item.entity_id ? null : entity,
      this.readout("Location", room ? `${room.name}${zone ? `, ${zone.name}` : ""}` : "Outside every room"),
      this.positionSection(item, room),
      this.sizeSection(item),
      item.strip ? this.stripSection(item, change) : null,
      item.kind === STAIRS
        ? field(
            "Leads to",
            select(leads, item.links_floor || "", (v) => patch({ links_floor: v || null }), { "data-key": "item.links" }),
            "The floor these stairs reach.",
          )
        : null,
      this.text("item.model", "Model", item.model, (v) => patch({ model: v }), { placeholder: "Optional" }),
      checkbox(item.locked, (locked) => patch({ locked }), "Lock in place", { "data-key": "item.locked" }),
      this.advancedSection(
        passive && !item.entity_id ? entity : null,
        item.light ? this.lightSection(item, change) : null,
        item.strip ? this.segmentsSection(item, change, hass) : null,
        this.rolesSection(item, change, hass),
        this.absoluteSection(item),
        this.notesField(item, patch),
      ),
      this.actions(
        button("Duplicate", () => this.view.duplicateSelection(), "", { icon: "mdi:content-copy" }),
        button("Delete", () => this.view.deleteSelection(), "danger", { icon: "mdi:delete-outline" }),
      ),
    ];
  }

  notesField(item, patch) {
    const props = { class: "notes", rows: 2, "data-key": "item.notes", value: item.notes || "", onchange: (ev) => patch({ notes: ev.target.value }) };
    return field("Notes", h("textarea", props));
  }

  // X and Y count from the top-left corner of the item's room, so they read as distances along its walls.

  positionSection(item, room) {
    const id = item.id;
    const [x, y, z] = item.position;
    const box = room ? geo.bbox(room.polygon) : { x: 0, y: 0 };
    const move = (axis, origin) => (v) => this.edit((f) => model.setItemPosition(f, id, axis === 0 ? [v + origin, null, null] : [null, v + origin, null]));
    const coord = { min: LIMITS.coord[0], max: LIMITS.coord[1] };
    return this.section(
      room ? `Position, from the top-left corner of ${room.name || "the room"}` : "Position on the plan",
      h(
        "div",
        { class: "triple" },
        this.length("item.x", "Across (X)", x - box.x, move(0, box.x), coord),
        this.length("item.y", "Down (Y)", y - box.y, move(1, box.y), coord),
        this.length("item.z", "Above floor", z, (v) => this.edit((f) => model.setItemPosition(f, id, [null, null, v])), {
          min: LIMITS.itemZ[0],
          max: LIMITS.itemZ[1],
        }),
      ),
      item.path
        ? null
        : h(
            "div",
            { class: "row tight bottom" },
            this.number("item.rotation", "Rotation", item.rotation, (v) => this.edit((f) => model.rotateItem(f, id, v)), { max: 359, unit: "°" }),
            iconButton("mdi:rotate-right", "Turn a quarter clockwise", () => this.edit((f) => model.rotateItem(f, id, item.rotation + 90))),
          ),
    );
  }

  sizeSection(item) {
    const id = item.id;
    const [w, d, height] = item.size;
    const size = { min: LIMITS.itemSize[0], max: LIMITS.itemSize[1] };
    const resize = (axis) => (v) => this.edit((f) => model.resizeItem(f, id, [0, 1, 2].map((n) => (n === axis ? v : null))));
    return this.section(
      "Size",
      h(
        "div",
        { class: "triple" },
        item.path ? this.readout("Length", Object.values(this.ctx.field(w, "mm")).join(" ")) : this.length("item.w", "Width", w, resize(0), size),
        this.length("item.d", "Depth", d, resize(1), size),
        this.length("item.h", "Height", height, resize(2), size),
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
        this.length("item.ax", "X", item.position[0], (v) => this.edit((f) => model.setItemPosition(f, id, [v, null, null])), coord),
        this.length("item.ay", "Y", item.position[1], (v) => this.edit((f) => model.setItemPosition(f, id, [null, v, null])), coord),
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
    return this.section(
      "LED strip",
      h(
        "div",
        { class: "row tight bottom" },
        this.number("strip.count", "LED count", strip.led_count, (v) => change((target) => (target.strip.led_count = Math.round(v))), { min, max }),
        checkbox(strip.reversed, (v) => change((target) => (target.strip.reversed = v)), "LED 0 at the far end", { "data-key": "strip.reversed" }),
      ),
    );
  }

  // Runs of LEDs that have their own entity.

  segmentsSection(item, change, hass) {
    const strip = item.strip;
    const segment = (index, key) => (value) => change((target) => (target.strip.segments[index][key] = value));
    const count = (key, label, value, commit) => {
      const onchange = (ev) => ev.target.value !== "" && commit(Math.min(strip.led_count, Math.max(0, Math.round(Number(ev.target.value)))));
      const props = { type: "number", class: "count", "data-key": key, "aria-label": label, title: label, value, min: 0, max: strip.led_count, step: 1 };
      return h("input", { ...props, onchange });
    };
    const nextId = strip.segments.reduce((top, seg) => Math.max(top, seg.id + 1), 0);
    const add = () => change((target) => target.strip.segments.push({ id: nextId, start: 0, stop: target.strip.led_count, entity_id: null }));
    const picker = (seg, index) =>
      entityPicker({ hass, value: seg.entity_id, domains: ["light"], label: "Segment entity", onChange: segment(index, "entity_id") });
    return this.section(
      "Strip segments",
      strip.segments.length
        ? h("div", { class: "segment-head muted" }, h("span", null, "Id"), h("span", null, "From"), h("span", null, "Up to"), h("span", null, "Entity"))
        : h("p", { class: "muted" }, "Add a segment for each run of LEDs that has its own light entity."),
      strip.segments.map((seg, index) =>
        h(
          "div",
          { class: "segment-row" },
          count(`seg.${index}.id`, "Segment id", seg.id, segment(index, "id")),
          count(`seg.${index}.start`, "First LED", seg.start, segment(index, "start")),
          count(`seg.${index}.stop`, "Up to, not including, this LED", seg.stop, segment(index, "stop")),
          h("span", { class: "grow", "data-key": `seg.${index}.entity` }, picker(seg, index)),
          iconButton("mdi:close", `Remove segment ${seg.id}`, () => change((target) => target.strip.segments.splice(index, 1))),
        ),
      ),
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
