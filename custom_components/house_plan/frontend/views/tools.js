// Pointer and keyboard handling for the plan editor. One `Interaction`
// turns events on the canvas into edits on the draft, according to the
// active tool.
//
// A drag is one undo step: every pointer move re-applies the whole change
// from the plan as it was at pointer down.

import * as geo from "../lib/geometry.js";
import { facing } from "../lib/layout.js";
import * as model from "../lib/model.js";
import { itemInRoom, layerOf, roomFloor } from "../lib/scope.js";
import { snapAngle, snapDelta, snapPoint, snapSquare, snapToGrid } from "../lib/snap.js";

const DRAG_START = 4;
const SNAP_PIXELS = 10;
const WALL_PIXELS = 28;

// How near the first point a strip's run must end to close the loop.

const CLOSE_PIXELS = 14;

// How near a click must come to a door, a window or an item to pick it.

const OPENING_PIXELS = 12;
const ITEM_PIXELS = 10;

// How near a wall face an item's side must come to sit flush on it.

const FLUSH_PIXELS = 16;
const MIN_ROOM = 300;
const MIN_ITEM = 50;
const MIN_SHAPE = 50;
const TURN_STEP = 15;

// Two taps on the same thing within this time and distance are a double tap.

const DOUBLE_MS = 350;
const DOUBLE_PIXELS = 6;

// Each tool belongs to the tasks it is offered in: `floorplan` draws the
// rooms, `area` fits them out. `group` sets the dividers on the rail.

const FLOORPLAN = ["floorplan"];
const AREA = ["area"];
const BOTH = ["floorplan", "area"];
const spec = (id, key, icon, label, hint, tasks, group) => ({ id, key, icon, label, hint, tasks, group });

export const TOOLS = [
  spec("select", "v", "mdi:cursor-default-outline", "Select", "Click something to select it and drag to move it. Drag empty space to pan.", BOTH, "pick"),
  spec("room", "r", "mdi:vector-square", "Room", "Drag a rectangle to make a room. For any other shape, click each corner in turn.", FLOORPLAN, "shape"),
  spec("add", "u", "mdi:vector-union", "Add part", "Drag a rectangle out of the selected room to join it on. Floor it covers in the next room moves over. Shift cuts instead.", FLOORPLAN, "shape"),
  spec("cut", "x", "mdi:vector-difference-ab", "Cut part", "Drag a rectangle over a part of the selected room to remove it, such as a staircase. Hold Shift to add it instead.", FLOORPLAN, "shape"),
  spec("device", "i", "mdi:devices", "Device", "Pick a Home Assistant device from the list, then click the plan to place it.", AREA, "place"),
  spec("item", "f", "mdi:sofa-outline", "Furniture", "Pick furniture, or anything else that is not in Home Assistant, then click the plan to place it.", AREA, "place"),
  spec("strip", "s", "mdi:led-strip-variant", "LED strip", "Hold and drag each straight run, starting at LED 0. Let go on the first point to close the loop, or press Enter to finish.", AREA, "place"),
  spec("zone", "z", "mdi:select-drag", "Zone", "Drag a rectangle inside a room to mark a zone.", AREA, "place"),
  spec("door", "d", "mdi:door", "Door", "Hold on a wall and drag along it to draw a door.", BOTH, "opening"),
  spec("window", "w", "mdi:window-closed-variant", "Window", "Hold on a wall and drag along it to draw a window.", BOTH, "opening"),
  spec("measure", "m", "mdi:tape-measure", "Measure", "Click two points, or drag, to measure a distance.", BOTH, "measure"),
];

export const toolsFor = (task) => TOOLS.filter((t) => t.tasks.includes(task));

// The tools that place something picked from the list beside the plan.

export const PLACING = ["device", "item"];

// Shown while a room is clicked out corner by corner.

export const CORNER_HINT = "Click the next corner. Click the first corner, or press Enter, to close the room. Backspace takes back a corner.";

// The editor's keys, as shown in the Keyboard list.

export const SHORTCUTS = [
  ["[ and ]", "Step through the rooms, doors, windows and items of the floor"],
  ["Arrow keys", "Move the selection by one grid step; with Shift, by ten. With nothing selected, pan"],
  ["Enter", "Go to the first field of the selection's details"],
  ["Escape", "Stop drawing or placing, go back to Select, or clear the selection"],
  ["Delete", "Delete the selection, or the picked corner of a room"],
  ["3", "Switch between Plan and 3D"],
  ["L", "Show or hide the rulers"],
  ["Arrow keys in 3D", "Move the selected item along its wall or the floor. With nothing selected, turn the house"],
  ["Page Up, Page Down in 3D", "Raise or lower the selected item or window by one grid step; with Shift, by ten"],
  ["Ctrl + D", "Duplicate the selected room or item"],
  ["Ctrl + Z, Ctrl + Shift + Z", "Undo and redo"],
  ["Ctrl + S", "Save"],
  ["+, - and 0", "Zoom in, zoom out and fit the floor"],
  ["Space + drag", "Pan"],
  ["Shift while turning", "Turn in steps of 15°"],
  ["Shift while adding or cutting a part", "Swap adding and cutting"],
  ["Alt while dragging", "No snapping; move a wall without its neighbour"],
  ...TOOLS.map((t) => [t.key.toUpperCase(), `${t.label} tool`]),
  ["?", "Show this list"],
];

let dragSerial = 0;

export class Interaction {
  constructor(view) {
    this.view = view;
    this.pointers = new Map();
    this.drag = null;
    this.pinch = null;
    this.space = false;
    this.lastTap = null;
  }

  get store() {
    return this.view.ctx.store;
  }

  get canvas() {
    return this.view.canvas;
  }

  attach(svg) {
    svg.addEventListener("pointerdown", (ev) => this.down(ev));
    svg.addEventListener("pointermove", (ev) => this.move(ev));
    svg.addEventListener("pointerup", (ev) => this.up(ev));
    svg.addEventListener("pointercancel", (ev) => this.up(ev, true));
    svg.addEventListener("pointerleave", () => this.leave());
    svg.addEventListener("contextmenu", (ev) => ev.preventDefault());
  }

  // --- Snapping ---

  // Corners and edges on the floor, without the room `skipRoom` and without
  // anything touching a point in `skipAt` (corners that move with the drag).

  snapContext(ev, { skipRoom = null, skipAt = [], floor = this.view.floor, edges = true } = {}) {
    const tolerance = SNAP_PIXELS * this.canvas.px;
    const ctx = { grid: this.view.plan.settings.grid, corners: [], edges: [], tolerance, off: ev.altKey };
    const moving = (p) => skipAt.some((q) => geo.samePoint(p, q));
    for (const room of floor?.rooms || []) {
      if (room.id === skipRoom) continue;
      for (const p of room.polygon) if (!moving(p)) ctx.corners.push(p);
      if (edges) for (const [a, b] of geo.edges(room.polygon)) if (!moving(a) && !moving(b)) ctx.edges.push([a, b]);
    }
    return ctx;
  }

  point(ev) {
    return this.canvas.toPlan(ev.clientX, ev.clientY);
  }

  snapped(ev, options) {
    const snap = snapPoint(this.point(ev), this.snapContext(ev, options));
    this.view.snap = snap;
    return snap.point;
  }

  // --- Pointer events ---

  hit(ev) {
    const tile = ev.target.closest?.("[data-tile]");
    if (tile) return { type: "floor", id: tile.dataset.tile };
    const grip = ev.target.closest?.("[data-handle]");
    if (grip) return { handle: grip.dataset.handle, data: grip.dataset };
    const el = ev.target.closest?.("[data-type]");
    return el ? { type: el.dataset.type, id: el.dataset.id } : null;
  }

  down(ev) {
    this.canvas.el.focus({ preventScroll: true });
    this.canvas.locate();
    this.view.keyboardFocus = false;
    this.pointers.set(ev.pointerId, [ev.clientX, ev.clientY]);
    this.canvas.el.setPointerCapture(ev.pointerId);
    if (this.pointers.size === 2) return this.startPinch();
    if (this.pointers.size > 2) return;
    const client = [ev.clientX, ev.clientY];
    const start = { client, last: client, at: this.point(ev), moved: false, key: `drag-${++dragSerial}` };
    if (ev.button === 1 || ev.button === 2 || this.space) {
      this.drag = { ...start, kind: "pan" };
      return;
    }
    const begin = {
      select: this.selectDown,
      room: this.roomDown,
      add: this.shapeDown,
      cut: this.shapeDown,
      door: this.openingDown,
      window: this.openingDown,
      zone: this.zoneDown,
      device: this.itemDown,
      item: this.itemDown,
      strip: this.stripDown,
      measure: this.measureDown,
    }[this.view.tool];
    this.drag = begin.call(this, ev, start) || null;
    this.view.drawOverlay();
  }

  // The rulers follow the pointer once the tool has snapped it.

  move(ev) {
    this.moved(ev);
    if (!this.pinch && this.drag?.kind !== "pan") this.view.trackPointer(this.view.snap?.point || this.point(ev));
  }

  moved(ev) {
    if (this.pointers.has(ev.pointerId)) this.pointers.set(ev.pointerId, [ev.clientX, ev.clientY]);
    if (this.pinch) return this.movePinch();
    const drag = this.drag;
    if (!drag) return this.hover(ev);
    if (!drag.moved && Math.hypot(ev.clientX - drag.client[0], ev.clientY - drag.client[1]) < DRAG_START) return;
    drag.moved = true;
    if (drag.kind === "pan") {
      this.canvas.panBy(ev.clientX - drag.last[0], ev.clientY - drag.last[1]);
      drag.last = [ev.clientX, ev.clientY];
      return;
    }
    drag.step?.(ev);
    this.view.drawOverlay();
  }

  up(ev, cancelled = false) {
    this.pointers.delete(ev.pointerId);
    if (this.pinch) {
      if (this.pointers.size < 2) this.pinch = null;
      return;
    }
    const drag = this.drag;
    this.drag = null;
    if (!drag) return;
    if (!cancelled) {
      if (drag.moved) drag.end?.(ev);
      else if (drag.double && this.doubleTap(ev, drag.tap)) drag.double(ev);
      else drag.click?.(ev);
    }
    this.store.commit();
    this.view.snap = null;
    this.dropReadout();
    this.view.drawOverlay();
  }

  // Clears the size or angle shown while a handle was dragged.

  dropReadout() {
    if (["size", "angle"].includes(this.view.draft?.kind)) this.view.draft = null;
  }

  leave() {
    if (this.drag) return;
    this.view.trackPointer(null);
    this.view.snap = null;
    if (this.view.draft?.hover) this.view.draft = null;
    this.view.drawOverlay();
  }

  // Two fingers pan and zoom, and end whatever one finger had begun.

  startPinch() {
    if (this.drag) {
      this.drag = null;
      this.dropReadout();
      this.store.commit();
    }
    const [a, b] = [...this.pointers.values()];
    this.pinch = { gap: Math.hypot(a[0] - b[0], a[1] - b[1]), mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] };
  }

  movePinch() {
    if (this.pointers.size < 2) return;
    const [a, b] = [...this.pointers.values()];
    const gap = Math.hypot(a[0] - b[0], a[1] - b[1]);
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    this.canvas.panBy(mid[0] - this.pinch.mid[0], mid[1] - this.pinch.mid[1]);
    if (this.pinch.gap > 0 && gap > 0) this.canvas.zoomBy(gap / this.pinch.gap, mid[0], mid[1]);
    this.pinch = { gap, mid };
  }

  // What follows the pointer while no button is down.

  hover(ev) {
    const view = this.view;
    const tool = view.tool;
    if (tool === "door" || tool === "window") {
      const wall = this.target(ev)?.type === "opening" ? null : this.openingWall(this.point(ev));
      view.draft = null;
      view.snap = wall ? { guides: [{ a: wall.a, b: wall.b }], kind: "edge", point: null } : null;
    } else if (tool === "room" && view.draft?.points) view.draft.cursor = this.cornerPoint(ev);
    else if (tool === "room" || tool === "add" || tool === "cut") this.snapped(ev);
    else if (tool === "strip") {
      const at = this.snapped(ev);
      if (view.draft?.kind === "strip" && view.draft.points.length > 1) view.draft.cursor = at;
    } else if (PLACING.includes(tool) && view.armedKind) {
      this.preview(ev, view.armedKind, view.armedLink);
    } else if (tool === "measure") {
      const at = this.snapped(ev);
      if (view.draft?.kind === "measure" && view.draft.open) view.draft.b = at;
    } else if (tool === "zone") this.snapped(ev, { edges: false });
    else return;
    view.drawOverlay();
  }

  // True on the second of two quick taps on the same thing. `tap` names the thing.

  doubleTap(ev, tap) {
    const last = this.lastTap;
    const again = last && last.tap === tap && ev.timeStamp - last.time <= DOUBLE_MS && Math.hypot(ev.clientX - last.x, ev.clientY - last.y) <= DOUBLE_PIXELS;
    this.lastTap = again ? null : { tap, time: ev.timeStamp, x: ev.clientX, y: ev.clientY };
    return Boolean(again);
  }

  // Adds a corner on an edge of the selected room, at `pt` or in the middle, and picks it.

  addCorner(index, pt = null) {
    const view = this.view;
    const roomId = view.selection.id;
    const at = this.store.edit((plan) => model.insertPoint(model.findFloor(plan, view.floorId), roomId, index, pt));
    if (at < 0) return view.ctx.toast("A corner does not fit on that edge.");
    view.setActiveHandle({ handle: "vertex", index: at });
  }

  removeCorner(index) {
    const view = this.view;
    const ok = this.store.edit((plan) => model.removePoint(model.findFloor(plan, view.floorId), view.selection.id, index));
    if (!ok) view.ctx.toast("That corner cannot go: a room needs at least three corners and edges that do not cross.");
    view.setActiveHandle(null);
  }

  // The door, window or item a click means when it lands beside one rather
  // than on it. Doors and windows are thin and items can be small, so they
  // win over the room around them. The floor plan leaves the items alone.

  near(ev) {
    const view = this.view;
    const floor = view.floor;
    if (!floor) return null;
    const at = this.point(ev);
    const opening = model.openingNear(floor, at, OPENING_PIXELS * this.canvas.px, view.scope.room);
    if (opening) return { type: "opening", id: opening.id };
    if (view.task !== "area") return null;
    const shown = roomFloor(floor, view.scope.room).items.filter((i) => view.pickable(i.id));
    const item = model.itemNear(shown, at, ITEM_PIXELS * this.canvas.px);
    return item ? { type: "item", id: item.id } : null;
  }

  // What is under the pointer, with a door, window or item beside it put
  // ahead of a room, a zone and the walls of the selected room.

  target(ev) {
    const hit = this.hit(ev);
    const direct = hit?.type === "floor" || hit?.type === "item" || hit?.type === "opening" || (hit?.handle && hit.handle !== "edge");
    return direct ? hit : this.near(ev) || hit;
  }

  // --- Select tool ---

  selectDown(ev, start) {
    const view = this.view;
    const hit = this.target(ev);
    if (hit?.type === "floor") return { ...start, kind: "pan", click: () => view.setScope({ floor: hit.id, room: null }) };
    if (hit?.handle) return this.handleDrag(hit, start);
    if (!hit) return { ...start, kind: "pan", click: () => view.select(null) };

    // With one room in scope, or while a room is fitted out, the room's
    // floor is the background, so a drag on it pans.

    if (hit.type === "room" && (view.scope.room || view.task === "area")) {
      return { ...start, kind: "pan", click: () => view.select(view.selection?.id === hit.id ? null : hit) };
    }
    const selection = { type: hit.type, id: hit.id };

    // A click on the room that is already selected opens it in the area plan.

    const again = hit.type === "room" && view.task === "floorplan" && view.selection?.type === "room" && view.selection.id === hit.id;
    view.select(selection);
    const drag = this.moveDrag(selection, start);
    if (hit.type !== "room" || view.task !== "floorplan") return drag;
    return { ...drag, click: () => (again ? view.openArea(hit.id) : view.setCue({ room: hit.id, at: start.at })) };
  }

  // Where an item's centre goes once its box is flush on the walls near it.
  // Alt leaves it where it is.

  flush(ev, item, floor = this.view.floor) {
    if (ev.altKey || !floor || item.path) return [item.position[0], item.position[1]];
    const view = this.view;
    const room = model.findRoom(floor, view.scope.room) || geo.roomAt(floor, item.position);
    const inside = room && itemInRoom(floor, room.id, item);
    const options = { reach: Math.max(view.plan.settings.grid, FLUSH_PIXELS * this.canvas.px) };
    return inside ? geo.flushTo(item, room, [], options) : geo.flushTo(item, null, geo.roomEdges(floor), options);
  }

  moveDrag(selection, start) {
    const view = this.view;
    const floor = view.floor;
    const { type, id } = selection;
    const edit = (change) => this.store.edit((plan) => change(model.findFloor(plan, view.floorId), plan), { coalesce: start.key });
    const delta = (ev) => geo.sub(this.point(ev), start.at);

    if (type === "room") {
      const room = model.findRoom(floor, id);
      const base = room.polygon.map((p) => [...p]);
      let lost = [];
      return {
        ...start,
        kind: "move",
        step: (ev) => {
          const snap = snapDelta(base, delta(ev), this.snapContext(ev, { skipRoom: id, floor }));
          view.snap = snap;
          lost = edit((f) => model.moveRoom(f, id, snap.delta[0], snap.delta[1]));
        },
        end: () => view.reportLost(lost),
      };
    }
    if (type === "zone") {
      const found = model.locate(view.plan, id);
      const base = found.object.polygon.map((p) => [...p]);
      return {
        ...start,
        kind: "move",
        step: (ev) => {
          const snap = snapDelta(base, delta(ev), this.snapContext(ev, { floor, edges: false }));
          view.snap = snap;
          edit((f) => model.moveZone(f, found.room.id, id, snap.delta[0], snap.delta[1]));
        },
      };
    }
    if (type === "opening") {
      return { ...start, kind: "move", step: (ev) => edit((f) => model.moveOpening(f, id, this.point(ev))) };
    }
    const item = model.findItem(floor, id);
    if (!item || item.locked) return { ...start, kind: "none" };
    const base = [item.position[0], item.position[1]];
    const kind = view.catalogue.byId[item.kind];
    const kindOf = (kindId) => view.catalogue.byId[kindId];

    // Only what is on show pulls the item into line.

    const shown = roomFloor(floor, view.scope.room).items.filter((i) => i.id !== id && (view.layer !== "ceiling" || layerOf(kindOf(i.kind)) === "ceiling"));
    const others = shown.map((i) => [i.position[0], i.position[1]]);
    return {
      ...start,
      kind: "move",
      step: (ev) => {
        const ctx = { grid: view.plan.settings.grid, corners: others, tolerance: SNAP_PIXELS * this.canvas.px, off: ev.altKey };
        const snap = snapDelta([base], delta(ev), ctx);
        const seat = item.path ? null : this.wallSeat(ev, kind, geo.add(base, snap.delta), item.size, floor);
        const at = seat ? seat.position : this.flush(ev, { ...item, position: geo.add(base, snap.delta) }, floor);
        view.snap = seat ? { guides: [seat.guide], kind: "edge", point: seat.position } : snap;
        edit((f, plan) =>
          model.keepHung(plan, f, kindOf, () => {
            model.setItemPosition(f, id, at);
            if (seat) model.rotateItem(f, id, seat.rotation);
          }),
        );
      },
    };
  }

  // Wall-mounted kinds seat themselves against a nearby wall, facing the room.

  wallSeat(ev, kind, at, size, floor = this.view.floor) {
    if (ev.altKey || kind?.mount !== "wall") return null;
    const scoped = this.view.scope.room;
    const wall = model.wallUnder(roomFloor(floor, scoped), at, Math.max(WALL_PIXELS * this.canvas.px, size[1]));
    if (!wall) return null;
    const on = geo.closestOnSegment(at, wall.a, wall.b);
    let normal = geo.normal(wall.a, wall.b);
    const side = geo.dot(normal, geo.sub(at, on));
    const room = geo.roomAt(floor, at);
    const inward = room ? geo.dot(normal, geo.sub(geo.centroid(room.polygon), on)) : side;
    if ((Math.abs(side) > 1 ? side : inward) < 0) normal = geo.scale(normal, -1);

    // A room in scope takes the item on its own side of the wall.

    const own = scoped && model.findRoom(floor, scoped);
    if (own && !geo.pointInPolygon(geo.add(on, geo.scale(normal, 20)), own.polygon)) normal = geo.scale(normal, -1);
    const off = size[1] / 2;
    const position = geo.roundPoint(geo.add(on, geo.scale(normal, off)));
    return { position, rotation: facing(normal), guide: { a: wall.a, b: wall.b } };
  }

  handleDrag(hit, start) {
    const view = this.view;
    const floor = view.floor;
    const id = view.selection?.id;
    const edit = (change) => this.store.edit((plan) => change(model.findFloor(plan, view.floorId), plan), { coalesce: start.key });
    const index = Number(hit.data.index);

    const tap = `${hit.handle}:${index}`;

    if (hit.handle === "gap") return { ...start, kind: "none", click: (up) => view.openGap(hit.data.side, up.clientX, up.clientY) };
    if (hit.handle === "vertex") {
      const from = [...model.findRoom(floor, id).polygon[index]];
      return {
        ...start,
        kind: "handle",
        tap,
        step: (ev) => {
          const to = this.snapped(ev, { floor, skipAt: [from] });
          edit((f) => model.moveVertex(f, id, index, to, { shared: !ev.altKey }));
        },
        click: () => view.setActiveHandle({ handle: "vertex", index }),
        double: () => this.removeCorner(index),
      };
    }
    if (hit.handle === "add") {
      let added = -1;
      return {
        ...start,
        kind: "handle",
        tap,
        step: (ev) => {
          const to = this.snapped(ev, { floor });
          added = edit((f) => {
            const at = model.insertPoint(f, id, index);
            if (at >= 0) model.moveVertex(f, id, at, to, { shared: false });
            return at;
          });
        },
        end: () => view.setActiveHandle(added >= 0 ? { handle: "vertex", index: added } : null),
        click: () => this.addCorner(index),
      };
    }
    if (hit.handle === "edge") {
      const polygon = model.findRoom(floor, id).polygon;
      const [a, b] = [polygon[index], polygon[(index + 1) % polygon.length]];
      const normal = geo.normal(a, b);
      const mid = geo.midpoint(a, b);
      return {
        ...start,
        kind: "handle",
        tap,
        click: () => view.setActiveHandle({ handle: "edge", index }),
        double: (ev) => this.addCorner(index, geo.closestOnSegment(this.snapped(ev, { floor, edges: false }), a, b)),
        step: (ev) => {
          const raw = geo.add(mid, geo.scale(normal, geo.dot(geo.sub(this.point(ev), start.at), normal)));
          const snap = snapPoint(raw, this.snapContext(ev, { floor, skipAt: [a, b], edges: false }));
          view.snap = { ...snap, point: null };
          const by = geo.scale(normal, geo.dot(geo.sub(snap.point, mid), normal));
          edit((f) => model.moveEdge(f, id, index, by, { shared: !ev.altKey }));
        },
      };
    }
    if (hit.handle === "zone-vertex") {
      const found = model.locate(view.plan, id);
      return {
        ...start,
        kind: "handle",
        step: (ev) => {
          const to = this.snapped(ev, { floor });
          edit((f) => model.moveZoneVertex(f, found.room.id, id, index, to));
        },
      };
    }
    if (hit.handle === "opening-end") {
      const step = (ev) => edit((f) => model.setOpeningEnd(f, id, hit.data.end, this.point(ev)));
      return { ...start, kind: "handle", step };
    }
    if (hit.handle === "path") {
      const base = model.findItem(floor, id).path.map((p) => [...p]);
      return {
        ...start,
        kind: "handle",
        step: (ev) => {
          const to = this.snapped(ev, { floor });
          // The two ends of a closed loop move as one.
          const last = base.length - 1;
          const joined = last > 2 && geo.samePoint(base[0], base[last], 0) && (index === 0 || index === last);
          const moves = (i) => i === index || (joined && (i === 0 || i === last));
          const path = base.map((p, i) => (moves(i) ? [to[0], to[1], p[2]] : p));
          edit((f) => model.setStripPath(model.findItem(f, id), path));
        },
      };
    }
    const item = model.findItem(floor, id);
    const centre = [item.position[0], item.position[1]];
    if (hit.handle === "rotate") {
      const angle = (pt) => (Math.atan2(pt[1] - centre[1], pt[0] - centre[0]) * 180) / Math.PI;
      const from = angle(start.at);
      return {
        ...start,
        kind: "handle",
        step: (ev) => {
          const raw = item.rotation + angle(this.point(ev)) - from;
          const turn = ev.shiftKey ? snapAngle(raw, { step: TURN_STEP, within: TURN_STEP }) : snapAngle(raw, { off: ev.altKey });
          view.draft = { kind: "angle", at: centre, angle: turn };
          edit((f) => model.rotateItem(f, id, turn));
        },
      };
    }
    if (hit.handle === "resize") {
      const [sx, sy] = [Number(hit.data.sx), Number(hit.data.sy)];
      const [w, d] = item.size;
      const anchor = [(-sx * w) / 2, (-sy * d) / 2];
      const grid = view.plan.settings.grid;
      return {
        ...start,
        kind: "handle",
        step: (ev) => {
          const local = geo.rotate(geo.sub(this.point(ev), centre), -item.rotation);
          const fit = (v) => Math.max(MIN_ITEM, ev.altKey ? Math.round(v) : snapToGrid(v, grid));
          const size = [fit(Math.abs(local[0] - anchor[0])), fit(Math.abs(local[1] - anchor[1]))];
          const local2 = [anchor[0] + (sx * size[0]) / 2, anchor[1] + (sy * size[1]) / 2];
          const middle = geo.add(centre, geo.rotate(local2, item.rotation));
          view.draft = { kind: "size", at: middle, size };
          edit((f) => {
            model.resizeItem(f, id, [size[0], size[1], null]);
            model.setItemPosition(f, id, middle);
          });
        },
      };
    }
    return null;
  }

  // --- Drawing tools ---

  // A drag makes a rectangle. A click puts the first corner of an outline,
  // and each click after it the next one.

  roomDown(ev, start) {
    const view = this.view;
    if (view.draft?.points) return this.cornerDown(ev, start);
    const a = this.snapped(ev);
    return {
      ...start,
      kind: "draw",
      tap: "draw",
      click: () => {
        view.draft = { kind: "room", points: [a], cursor: a };
        view.renderHint();
      },
      step: (move) => (view.draft = { kind: "room", rect: [a, this.snapped(move)] }),
      end: () => {
        const rect = view.draft?.rect;
        view.draft = null;
        const small = !rect || Math.abs(rect[0][0] - rect[1][0]) < MIN_ROOM || Math.abs(rect[0][1] - rect[1][1]) < MIN_ROOM;
        if (small) return view.ctx.toast("That room is too small. Drag a larger rectangle.");
        this.addRoom(model.rectPolygon(rect[0], rect[1]));
      },
    };
  }

  // The next corner of an outline: the first corner to close it, else a snap
  // to the plan, else a point square to the last edge, else the grid.

  cornerPoint(ev) {
    const view = this.view;
    const points = view.draft?.kind === "room" ? view.draft.points : [];
    const raw = this.point(ev);
    const reach = SNAP_PIXELS * this.canvas.px;
    if (points.length >= 3 && geo.distance(raw, points[0]) <= reach) {
      view.snap = { point: points[0], kind: "corner", guides: [] };
      return points[0];
    }
    const at = this.snapped(ev);
    if (ev.altKey || !points.length || ["corner", "edge"].includes(view.snap.kind)) return at;
    const square = snapSquare(raw, points[points.length - 1], points[points.length - 2], { grid: view.plan.settings.grid });
    if (!square) return at;

    // A corner level with the first one lets the outline close square.

    const first = points[0];
    for (const axis of [0, 1]) {
      const last = points[points.length - 1];
      if (points.length >= 2 && square[1 - axis] === last[1 - axis] && Math.abs(square[axis] - first[axis]) <= reach) square[axis] = first[axis];
    }
    view.snap = { point: square, kind: "align", guides: [{ a: points[points.length - 1], b: square }] };
    return square;
  }

  cornerDown(ev, start) {
    const view = this.view;
    const at = this.cornerPoint(ev);
    const points = view.draft.points;
    const put = () => {
      if (points.length >= 3 && geo.samePoint(at, points[0])) return this.finish();
      if (points.length && geo.samePoint(at, points[points.length - 1])) return;
      view.draft = { kind: "room", points: [...points, at], cursor: at };
    };
    return { ...start, kind: "draw", tap: "draw", double: () => this.finish(), click: put, end: put };
  }

  // Joins a dragged rectangle to a room, or cuts it out. The room is the
  // selected one, the one in scope, or the one the drag starts in.

  shapeDown(ev, start) {
    const view = this.view;
    const picked = view.selection?.type === "room" ? view.selection.id : view.scope.room;
    const roomId = picked || geo.roomAt(view.floor, start.at)?.id;
    if (!roomId) {
      view.ctx.toast("Select a room first, or start the rectangle inside one.");
      return null;
    }
    view.select({ type: "room", id: roomId });
    const a = this.snapped(ev);
    const swap = { add: "cut", cut: "add" };
    const how = (move) => (move.shiftKey ? swap[view.tool] : view.tool);
    return {
      ...start,
      kind: "draw",
      click: () => view.ctx.toast("Drag a rectangle over the part to add or cut."),
      step: (move) => (view.draft = { kind: "shape", how: how(move), rect: [a, this.snapped(move)] }),
      end: () => {
        const draft = view.draft;
        view.draft = null;
        const [p, q] = draft.rect;
        if (Math.abs(p[0] - q[0]) < MIN_SHAPE || Math.abs(p[1] - q[1]) < MIN_SHAPE) return;
        this.reshape(roomId, model.rectPolygon(p, q), draft.how);
      },
    };
  }

  // Tries the change on a copy, so a refused one leaves no undo step.

  reshape(roomId, rect, how) {
    const view = this.view;
    const { problem } = model.reshapeRoom(model.clone(view.floor), roomId, rect, how);
    if (problem) return view.ctx.toast(problem);
    const { lost, taken } = this.store.edit((plan) => model.reshapeRoom(model.findFloor(plan, view.floorId), roomId, rect, how));
    view.setTool("select");
    view.select({ type: "room", id: roomId });
    const from = taken.map((r) => r.name || "a room").join(" and ");
    const note = taken.length ? `The part came out of ${from}.` : "";
    if (note && !lost.length) view.ctx.toast(note, { label: "Undo", run: () => this.store.undo() });
    view.reportLost(lost, note);
  }

  addRoom(polygon) {
    const view = this.view;
    const clean = model.cleanPolygon(polygon);
    const bad = model.polygonProblem(clean) || geo.polygonArea(clean) < MIN_ROOM * MIN_ROOM;
    if (bad) return view.ctx.toast("That shape does not make a room. Its edges must not cross.");
    const room = this.store.edit((plan) => model.addRoom(plan, view.ensureFloor(plan), clean));
    view.setTool("select");
    view.select({ type: "room", id: room.id });
  }

  // Closes the room polygon or ends the strip path that is being clicked out.

  finish() {
    const view = this.view;
    const draft = view.draft;
    view.draft = null;
    view.renderHint();
    if (draft?.kind === "room") {
      if (model.cleanPolygon(draft.points).length < 3) view.ctx.toast("Click at least three corners to make a room.");
      else this.addRoom(draft.points);
    } else if (draft?.kind === "strip") {
      const path = model.cleanPath(draft.points);
      if (path.length < 2) view.ctx.toast("Hold and drag to draw the strip's first run.");
      else {
        const kind = (view.armedKind?.linear && view.armedKind) || view.catalogue.byId["light.strip"] || view.catalogue.kinds.find((k) => k.linear);
        const points = path.map((p) => [p[0], p[1], kind.z ?? 0]);
        const link = view.armedLink || {};
        const item = this.store.edit((plan) => model.addItem(plan, view.ensureFloor(plan), kind, path[0], { path: points, ...link }));
        view.setTool("select");
        view.select({ type: "item", id: item.id });
      }
    }
    view.drawOverlay();
  }

  // The wall a door or window would sit on at this point, or null.

  openingWall(at) {
    const floor = this.view.floor;
    return floor ? model.wallUnder(floor, at, WALL_PIXELS * this.canvas.px) : null;
  }

  // A door or window is drawn by holding on a wall and dragging along it. A
  // click on one that is already there selects it.

  openingDown(ev, start) {
    const view = this.view;
    const kind = view.tool;
    const wall = this.openingWall(start.at);
    const grid = (move) => (move.altKey ? 0 : view.plan.settings.grid);
    const span = (move) => wall && model.spanOnWall(wall, start.at, this.point(move), grid(move));
    return {
      ...start,
      kind: "draw",
      step: (move) => {
        const drawn = span(move);
        view.draft = drawn ? { kind: "opening", ...drawn } : null;
        view.snap = wall ? { guides: [{ a: wall.a, b: wall.b }], kind: "edge", point: null } : null;
      },
      end: (up) => {
        const drawn = span(up);
        view.draft = null;
        if (!wall) return view.ctx.toast(view.floor?.rooms.length ? "Start on a wall." : "Draw a room first; doors and windows sit on walls.");
        if (!drawn) return view.ctx.toast(`Drag further along the wall. A ${kind} is at least ${view.format(model.MIN_OPENING)} wide.`);
        const opening = this.store.edit((plan) => model.addOpening(plan, view.floorId, kind, drawn.a, { span: drawn }));
        view.setTool("select");
        view.select({ type: "opening", id: opening.id });
      },
      click: (up) => {
        const there = this.target(up);
        if (there?.type === "opening") return this.pick(there);
        view.ctx.toast(`Hold on a wall and drag along it to draw a ${kind}.`);
      },
    };
  }

  zoneDown(ev, start) {
    const view = this.view;
    const room = view.floor && geo.roomAt(view.floor, start.at);
    if (!room) {
      view.ctx.toast("Start the zone inside a room.");
      return null;
    }
    const a = this.snapped(ev, { edges: false });
    return {
      ...start,
      kind: "draw",
      step: (move) => (view.draft = { kind: "zone", rect: [a, this.snapped(move, { edges: false })] }),
      end: () => {
        const rect = view.draft?.rect;
        view.draft = null;
        if (!rect || Math.abs(rect[0][0] - rect[1][0]) < 100 || Math.abs(rect[0][1] - rect[1][1]) < 100) return;
        const polygon = model.rectPolygon(rect[0], rect[1]);
        const zone = this.store.edit((plan) => model.addZone(plan, model.findFloor(plan, view.floorId), room.id, polygon));
        view.setTool("select");
        view.select({ type: "zone", id: zone.id });
      },
    };
  }

  // Where an item of this kind would land under the pointer.

  itemSpot(ev, kind, size = null) {
    const box = size || kind.size;
    const view = this.view;
    const grid = view.plan.settings.grid;
    const raw = this.point(ev);
    const at = ev.altKey ? geo.roundPoint(raw) : [snapToGrid(raw[0], grid), snapToGrid(raw[1], grid)];
    const seat = view.floor ? this.wallSeat(ev, kind, at, box) : null;
    view.snap = seat ? { guides: [seat.guide], kind: "edge", point: null } : null;
    if (seat) return { at: seat.position, rotation: seat.rotation, size: box };
    return { at: kind.linear ? at : this.flush(ev, { position: at, size: box, rotation: 0 }), rotation: 0, size: box };
  }

  // Shows the item under the pointer before it is placed.

  preview(ev, kind, link) {
    this.view.draft = { kind: "ghost", hover: true, item: kind, ...this.itemSpot(ev, kind, link?.size) };
  }

  // With nothing picked from the list, a click on a door, a window or an
  // item selects it.

  itemDown(ev, start) {
    const view = this.view;
    if (!view.armedKind) {
      const there = this.target(ev);
      const click = () => (["item", "opening"].includes(there?.type) ? this.pick(there) : view.ctx.toast("Pick something from the list first."));
      return { ...start, kind: "draw", click };
    }
    return { ...start, kind: "draw", click: (up) => this.place(view.armedKind, up) };
  }

  // Adds an item of `kind` under the pointer and selects it. `link` names the
  // Home Assistant device it stands for: `{ name, entity_id, device_id }`.

  place(kind, ev, link = this.view.armedLink) {
    return this.add(kind, this.itemSpot(ev, kind, link?.size), link);
  }

  // Adds an item at `{ at, rotation, z }` and selects it. Without a `z` the
  // kind's own height is used.

  add(kind, spot, link) {
    const view = this.view;
    const room = view.scope.room;
    if (room && !itemInRoom(view.floor, room, { position: spot.at })) {
      view.ctx.toast(`That spot is outside ${model.findRoom(view.floor, room).name || "the room"}. Show the whole floor to place it there.`);
      return null;
    }
    const item = this.store.edit((plan) => {
      return model.addItem(plan, view.ensureFloor(plan), kind, spot.at, { rotation: spot.rotation, z: spot.z, ...(link || {}) });
    });
    view.draft = null;
    view.snap = null;
    view.setTool("select");
    view.select({ type: "item", id: item.id });
    return item;
  }

  // Selects something with the Select tool, from another tool.

  pick(selection) {
    const view = this.view;
    view.draft = null;
    view.setTool("select");
    view.select({ type: selection.type, id: selection.id });
  }

  // A strip is drawn one straight run at a time: hold, drag, let go. The
  // first run starts where the pointer went down, and each later one carries
  // on from the end of the last. Letting go on the first point closes the
  // loop and ends the strip.

  stripDown(ev, start) {
    const view = this.view;
    const drawn = view.draft?.kind === "strip" ? view.draft.points : [];
    const points = drawn.length ? drawn : [this.snapped(ev)];
    const first = points[0];
    const reach = CLOSE_PIXELS * this.canvas.px;
    const end = (move) => {
      const at = this.snapped(move);
      const closes = points.length > 2 && geo.distance(at, first) <= reach;
      return { at: closes ? first : at, closes };
    };
    return {
      ...start,
      kind: "draw",
      tap: "draw",
      double: () => this.finish(),
      step: (move) => {
        const { at, closes } = end(move);
        view.draft = { kind: "strip", points, cursor: at, closes };
      },
      end: (up) => {
        const { at, closes } = end(up);
        if (geo.distance(at, points[points.length - 1]) < 1) return;
        view.draft = { kind: "strip", points: [...points, at], cursor: null };
        if (closes) this.finish();
        else view.renderHint();
      },
      click: () => view.ctx.toast(drawn.length > 1 ? "Hold and drag the next run, or press Enter to finish." : "Hold and drag to draw the strip's first run."),
    };
  }

  measureDown(ev, start) {
    const view = this.view;
    const at = this.snapped(ev);
    if (view.draft?.kind === "measure" && view.draft.open) {
      view.draft = { ...view.draft, b: at, open: false };
      return null;
    }
    view.draft = { kind: "measure", a: at, b: at, open: true };
    const step = (move) => (view.draft = { kind: "measure", a: at, b: this.snapped(move), open: true });
    return { ...start, kind: "draw", step, end: () => (view.draft.open = false) };
  }

  // --- Keyboard ---

  // True when the key was used. `place` says where the focus is, as `keyPlace` names it.

  key(ev, place = "canvas") {
    const view = this.view;
    const space = view.mode === "3d";
    const mod = ev.ctrlKey || ev.metaKey;
    const key = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
    const loose = place === "canvas" || place === "page";
    if (mod && key === "d") {
      view.duplicateSelection();
      return true;
    }
    if (mod || ev.altKey) return false;
    if (key === " ") {
      if (loose && !space) this.space = true;
      return loose && !space;
    }
    const picked = TOOLS.find((t) => t.key === key);
    if (picked) {
      view.setTool(picked.id);
      return true;
    }
    if (key === "3") {
      view.setMode(space ? "plan" : "3d");
      return true;
    }
    if (key === "l") {
      view.setRulers(!view.rulersOn);
      return true;
    }
    if (key === "[" || key === "]") {
      view.cycle(key === "]" ? 1 : -1);
      return true;
    }
    if (key === "?") {
      view.showKeys();
      return true;
    }
    if (key === "Escape") {
      if (view.draft && !view.draft.hover) view.draft = null;
      else if (view.tool !== "select") view.setTool("select");
      else view.select(null);
      view.keyboardFocus = false;
      view.drawOverlay();
      return true;
    }
    if (key === "Enter" && loose) {
      if ((view.tool === "room" && view.draft?.points) || view.tool === "strip") this.finish();
      else if (view.tool === "select" && view.selection) view.focusDetails();
      else return false;
      return true;
    }
    if (key === "Delete" || key === "Backspace") {
      this.remove();
      return true;
    }
    if (key === "+" || key === "=") return view.zoomBy(1.25), true;
    if (key === "-") return view.zoomBy(0.8), true;
    if (key === "0") return view.fit(), true;
    const lift = { PageUp: 1, PageDown: -1 }[key];
    const step = view.plan.settings.grid * (ev.shiftKey ? 10 : 1);
    if (lift) return space && view.space.edit.nudge([0, 0], lift * step);
    const arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key];
    if (!arrow || !loose) return false;
    if (space) return view.space.edit.nudge(arrow, step) || view.space.key(ev);
    if (view.selection && view.floor) view.nudge(arrow[0] * step, arrow[1] * step);
    else this.canvas.panBy(-arrow[0] * 60, -arrow[1] * 60);
    return true;
  }

  // Takes back the last corner while drawing, removes a picked room corner,
  // or deletes the selection.

  remove() {
    const view = this.view;
    const draft = view.draft;
    if (draft?.points) {
      const points = draft.points.slice(0, -1);
      view.draft = points.length ? { ...draft, points } : null;
      view.renderHint();
      return view.drawOverlay();
    }
    const active = view.activeHandle;
    if (view.selection?.type === "room" && active?.handle === "vertex") return this.removeCorner(active.index);
    return view.deleteSelection();
  }

  keyUp(ev) {
    if (ev.key === " ") this.space = false;
  }
}
