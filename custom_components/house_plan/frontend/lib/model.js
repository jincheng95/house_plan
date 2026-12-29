// Edits to the plan document. No DOM here: each function changes the plan it
// is given. `history.js` wraps those changes with undo and redo, and
// `validate.js` holds the limits and the checks.

import * as geo from "./geometry.js";
import { layerOf } from "./scope.js";
import { LIMITS, OPENING_DEFAULTS, SETTINGS, clamp, polygonProblem } from "./validate.js";
import { nearestFree, ridersOf } from "./checks.js";

export { PlanStore } from "./history.js";
export { arrange, freeSpot, starter, starterCount } from "./layout.js";
export { LIMITS, OPENING_DEFAULTS, SETTINGS, normalisePlan, polygonProblem, validatePlan } from "./validate.js";

export const MIN_OPENING = 200;
const MIN_WINDOW = 100;
const MIN_ROOM_SIDE = 10;
const FLOOR_GAP = 300;
const COPY_SHIFT = 300;

export const clone = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));

// --- Ids ---

function* everyId(plan) {
  for (const floor of plan.floors || []) {
    yield floor.id;
    for (const room of floor.rooms || []) {
      yield room.id;
      for (const zone of room.zones || []) yield zone.id;
    }
    for (const opening of floor.openings || []) yield opening.id;
    for (const item of floor.items || []) yield item.id;
  }
}

// A short random id with the type's prefix (`f_`, `r_`, `z_`, `o_`, `i_`), unused in the plan.

export function newId(prefix, plan, random = Math.random) {
  const used = new Set(plan ? everyId(plan) : []);
  for (;;) {
    const id = `${prefix}_${Math.floor(random() * 36 ** 8).toString(36).padStart(8, "0")}`;
    if (!used.has(id)) return id;
  }
}

// --- Lookups ---

export function emptyPlan() {
  return { schema: 1, revision: 0, settings: { ...SETTINGS }, floors: [] };
}

export const findFloor = (plan, floorId) => plan.floors.find((f) => f.id === floorId) || null;
export const findRoom = (floor, roomId) => floor?.rooms.find((r) => r.id === roomId) || null;
export const findItem = (floor, itemId) => floor?.items.find((i) => i.id === itemId) || null;
export const findOpening = (floor, openingId) => floor?.openings.find((o) => o.id === openingId) || null;

// Where an id lives: `{ type, floor, room?, object }`, or null.

export function locate(plan, id) {
  for (const floor of plan.floors) {
    if (floor.id === id) return { type: "floor", floor, object: floor };
    for (const room of floor.rooms) {
      if (room.id === id) return { type: "room", floor, room, object: room };
      const zone = (room.zones || []).find((z) => z.id === id);
      if (zone) return { type: "zone", floor, room, object: zone };
    }
    const opening = findOpening(floor, id);
    if (opening) return { type: "opening", floor, object: opening };
    const item = findItem(floor, id);
    if (item) return { type: "item", floor, object: item };
  }
  return null;
}

export function ceilingAt(plan, floor, pt) {
  const room = pt ? geo.roomAt(floor, pt) : null;
  return room?.ceiling_height ?? floor?.ceiling_height ?? plan.settings.ceiling_height;
}

// --- Floors ---

export function addFloor(plan, props = {}) {
  const levels = plan.floors.map((f) => f.level);
  const level = props.level ?? (levels.length ? Math.max(...levels) + 1 : 0);
  const ceiling = props.ceiling_height ?? plan.settings.ceiling_height;
  const floor = {
    id: newId("f", plan),
    name: props.name || (level === 0 ? "Ground floor" : level < 0 ? "Basement" : `Floor ${level + 1}`),
    ha_floor_id: props.ha_floor_id ?? null,
    level,
    elevation: props.elevation ?? level * (plan.settings.ceiling_height + FLOOR_GAP),
    ceiling_height: ceiling,
    rooms: [],
    openings: [],
    items: [],
  };
  plan.floors.push(floor);
  sortFloors(plan);
  return floor;
}

export function sortFloors(plan) {
  plan.floors.sort((a, b) => a.level - b.level);
}

export function updateFloor(plan, floorId, patch) {
  const floor = findFloor(plan, floorId);
  if (!floor) return null;
  Object.assign(floor, patch);
  sortFloors(plan);
  return floor;
}

// Removes the floor and clears stairs that led to it.

export function removeFloor(plan, floorId) {
  plan.floors = plan.floors.filter((f) => f.id !== floorId);
  for (const floor of plan.floors) {
    for (const item of floor.items) if (item.links_floor === floorId) item.links_floor = null;
  }
}

// The box around a floor's rooms, or null for a floor without rooms.

export function floorBox(floor) {
  const points = floor.rooms.flatMap((room) => room.polygon);
  return points.length ? geo.bbox(points) : null;
}

// Moves everything on the floor.

export function moveFloor(floor, dx, dy) {
  [dx, dy] = [Math.round(dx), Math.round(dy)];
  if (!dx && !dy) return;
  mapFloor(floor, (p) => [p[0] + dx, p[1] + dy], 0);
}

// Turns everything on the floor a quarter clockwise about the middle of its rooms.

export function turnFloor(floor) {
  const box = floorBox(floor);
  if (!box) return;
  const [cx, cy] = [Math.round(box.x + box.w / 2), Math.round(box.y + box.h / 2)];
  mapFloor(floor, (p) => [cx - (p[1] - cy), cy + (p[0] - cx)], 90);
}

// Moves the floor so that the top left corner of its box sits on the other floor's.

export function alignFloor(floor, other) {
  const [box, target] = [floorBox(floor), other ? floorBox(other) : null];
  if (box && target) moveFloor(floor, target.x - box.x, target.y - box.y);
}

function mapFloor(floor, to, turn) {
  const spot = (p) => [...to(p), ...p.slice(2)];
  for (const room of floor.rooms) {
    room.polygon = room.polygon.map(spot);
    for (const zone of room.zones || []) zone.polygon = zone.polygon.map(spot);
  }
  for (const opening of floor.openings) [opening.a, opening.b] = [spot(opening.a), spot(opening.b)];
  for (const item of floor.items) {
    item.position = spot(item.position);
    if (item.path) item.path = item.path.map(spot);
    else item.rotation = (((item.rotation || 0) + turn) % 360 + 360) % 360;
  }
}

// Swaps level and elevation with the floor above (`step` 1) or below (-1).

export function reorderFloor(plan, floorId, step) {
  sortFloors(plan);
  const at = plan.floors.findIndex((f) => f.id === floorId);
  const other = plan.floors[at + step];
  if (at < 0 || !other) return false;
  const floor = plan.floors[at];
  [floor.level, other.level] = [other.level, floor.level];
  [floor.elevation, other.elevation] = [other.elevation, floor.elevation];
  sortFloors(plan);
  return true;
}

// --- Rooms ---

export function rectPolygon(a, b) {
  const [x0, x1] = [Math.min(a[0], b[0]), Math.max(a[0], b[0])];
  const [y0, y1] = [Math.min(a[1], b[1]), Math.max(a[1], b[1])];
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
}

// Four corners that sit on the corners of their own bounding box.

export function isRectangle(polygon) {
  if (polygon?.length !== 4) return false;
  const box = geo.bbox(polygon);
  const near = (value, low, size) => Math.abs(value - low) < 1 || Math.abs(value - low - size) < 1;
  const onCorner = (p) => near(p[0], box.x, box.w) && near(p[1], box.y, box.h);
  return box.w > 0 && box.h > 0 && polygon.every(onCorner) && geo.polygonArea(polygon) > box.w * box.h - 1;
}

// Rounds the points and drops a point that repeats its neighbour.

export function cleanPolygon(polygon) {
  const out = [];
  for (const p of polygon.map(geo.roundPoint)) {
    if (!out.length || !geo.samePoint(out[out.length - 1], p, 0)) out.push(p);
  }
  if (out.length > 1 && geo.samePoint(out[0], out[out.length - 1], 0)) out.pop();
  return out;
}

// Rounds a strip's points and drops a point that repeats its neighbour. A
// path that ends where it began stays closed.

export function cleanPath(points) {
  const out = [];
  for (const p of points.map(geo.roundPoint)) {
    if (!out.length || !geo.samePoint(out[out.length - 1], p, 0)) out.push(p);
  }
  return out;
}

export function addRoom(plan, floorId, polygon, props = {}) {
  const floor = findFloor(plan, floorId);
  const room = {
    id: newId("r", plan),
    name: props.name || `Room ${floor.rooms.length + 1}`,
    area_id: props.area_id ?? null,
    polygon: cleanPolygon(polygon),
    ceiling_height: props.ceiling_height ?? null,
    zones: [],
  };
  floor.rooms.push(room);
  return room;
}

export function updateRoom(floor, roomId, patch) {
  const room = findRoom(floor, roomId);
  if (room) Object.assign(room, patch);
  return room;
}

const shiftPoints = (points, dx, dy) => points.map((p) => [Math.round(p[0] + dx), Math.round(p[1] + dy), ...p.slice(2)]);

function shiftItem(item, dx, dy) {
  item.position = [Math.round(item.position[0] + dx), Math.round(item.position[1] + dy), item.position[2]];
  if (item.path) item.path = shiftPoints(item.path, dx, dy);
}

// Moves a room with its zones, the items inside it and the openings on its
// own walls. An opening on a wall shared with a room that stays keeps its
// place on that room's wall. The answer lists openings left on no wall, which
// are removed.

export function moveRoom(floor, roomId, dx, dy) {
  return moveRooms(floor, [roomId], dx, dy);
}

// Moves several rooms together. An opening moves when every room it sits on moves.

export function moveRooms(floor, roomIds, dx, dy) {
  const moving = floor.rooms.filter((room) => roomIds.includes(room.id));
  if (!moving.length || (!dx && !dy)) return [];
  const ids = new Set(moving.map((room) => room.id));
  const inside = floor.items.filter((item) => ids.has(geo.roomAt(floor, item.position)?.id));
  const riding = [];
  const staying = [];
  for (const opening of floor.openings) {
    const rooms = geo.openingRooms(floor, opening);
    if (!rooms.some((id) => ids.has(id))) continue;
    (rooms.every((id) => ids.has(id)) ? riding : staying).push(opening);
  }
  for (const room of moving) {
    room.polygon = shiftPoints(room.polygon, dx, dy);
    for (const zone of room.zones) zone.polygon = shiftPoints(zone.polygon, dx, dy);
  }
  for (const opening of riding) [opening.a, opening.b] = [geo.add(opening.a, [dx, dy]), geo.add(opening.b, [dx, dy])];
  for (const item of inside) shiftItem(item, dx, dy);
  const lost = staying.filter((opening) => !reclamp(floor, opening));
  floor.openings = floor.openings.filter((opening) => !lost.includes(opening));
  return lost;
}

// Fits an opening to the wall still under it. False when no wall is left there.

function reclamp(floor, opening) {
  const mid = geo.midpoint(opening.a, opening.b);
  const walls = geo.roomEdges(floor).filter((wall) => geo.onEdge(opening, mid, wall.a, wall.b));
  const under = geo.nearestWall(mid, walls);
  const span = under && seatOpening(under.wall, mid, geo.distance(opening.a, opening.b));
  if (!span) return false;
  setSpan(opening, span);
  return true;
}

// Puts an opening on a span, keeping the direction it ran in.

function setSpan(opening, span) {
  const forward = geo.dot(geo.sub(span.b, span.a), geo.sub(opening.b, opening.a)) >= 0;
  [opening.a, opening.b] = forward ? [span.a, span.b] : [span.b, span.a];
}

// Each opening's seat: the room edges it lies on, and how far along.

function seats(floor) {
  const out = new Map();
  for (const opening of floor.openings) {
    const mid = geo.midpoint(opening.a, opening.b);
    const list = [];
    for (const room of floor.rooms) {
      room.polygon.forEach((a, index) => {
        const b = room.polygon[(index + 1) % room.polygon.length];
        if (!geo.onEdge(opening, mid, a, b)) return;
        const along = geo.sub(b, a);
        list.push({
          room: room.id,
          index,
          offset: geo.projectParam(mid, a, b) * geo.length(along),
          forward: geo.dot(along, geo.sub(opening.b, opening.a)) >= 0,
          was: [a, b],
        });
      });
    }
    out.set(opening.id, list);
  }
  return out;
}

// Puts each opening back on an edge that moved, at the same distance from the edge's start.

function reseat(floor, before) {
  for (const opening of floor.openings) {
    for (const seat of before.get(opening.id) || []) {
      const polygon = findRoom(floor, seat.room)?.polygon;
      if (!polygon || seat.index >= polygon.length) continue;
      const [a, b] = [polygon[seat.index], polygon[(seat.index + 1) % polygon.length]];
      if (geo.samePoint(a, seat.was[0], 0) && geo.samePoint(b, seat.was[1], 0)) continue;
      const width = geo.distance(opening.a, opening.b);
      const len = geo.distance(a, b);
      const at = geo.add(a, geo.scale(geo.sub(b, a), len ? seat.offset / len : 0));
      const placed = seatOpening({ a, b }, at, width);
      if (!placed) continue;
      [opening.a, opening.b] = seat.forward ? [placed.a, placed.b] : [placed.b, placed.a];
      break;
    }
  }
}

// Runs a reshaping change. When it leaves any room with a shape the backend
// would refuse, every room and opening goes back and the answer is false.

function guarded(floor, change) {
  const rooms = floor.rooms.map((r) => r.polygon.map((p) => [...p]));
  const openings = floor.openings.map((o) => [o.a, o.b]);
  change();
  if (floor.rooms.every((r) => !polygonProblem(r.polygon))) return true;
  floor.rooms.forEach((r, i) => (r.polygon = rooms[i]));
  floor.openings.forEach((o, i) => ([o.a, o.b] = openings[i]));
  return false;
}

// Moves one corner. With `shared`, corners of other rooms at the same spot follow.

export function moveVertex(floor, roomId, index, to, options) {
  return guarded(floor, () => shiftVertex(floor, roomId, index, to, options));
}

function shiftVertex(floor, roomId, index, to, { shared = true } = {}) {
  const room = findRoom(floor, roomId);
  if (!room?.polygon[index]) return;
  const before = seats(floor);
  const from = room.polygon[index];
  const target = geo.roundPoint(to);
  room.polygon[index] = target;
  if (shared) {
    for (const other of floor.rooms) {
      if (other === room) continue;
      other.polygon = other.polygon.map((p) => (geo.samePoint(p, from) ? [...target] : p));
    }
  }
  reseat(floor, before);
}

// Moves one edge by a delta. With `shared`, edges of other rooms that lie on
// it and overlap it follow.

export function moveEdge(floor, roomId, index, delta, options) {
  return guarded(floor, () => shiftEdge(floor, roomId, index, delta, options));
}

function shiftEdge(floor, roomId, index, delta, { shared = true } = {}) {
  const room = findRoom(floor, roomId);
  const n = room?.polygon.length;
  if (!n || index >= n) return;
  const before = seats(floor);
  const [a, b] = [room.polygon[index], room.polygon[(index + 1) % n]];
  const len = geo.distance(a, b);
  const moves = [];
  if (shared && len > 0) {
    for (const other of floor.rooms) {
      if (other === room) continue;
      other.polygon.forEach((p, i) => {
        const q = other.polygon[(i + 1) % other.polygon.length];
        const onLine = (pt) => Math.abs(geo.cross(geo.sub(b, a), geo.sub(pt, a))) / len <= geo.EPS;
        if (!onLine(p) || !onLine(q)) return;
        const [t0, t1] = [geo.projectParam(p, a, b), geo.projectParam(q, a, b)].sort((x, y) => x - y);
        const shares = (Math.min(t1, 1) - Math.max(t0, 0)) * len > geo.EPS;
        if (shares) moves.push([other, i], [other, (i + 1) % other.polygon.length]);
      });
    }
  }
  moves.push([room, index], [room, (index + 1) % n]);
  const done = new Set();
  for (const [target, i] of moves) {
    const key = `${target.id}:${i}`;
    if (done.has(key)) continue;
    done.add(key);
    target.polygon[i] = geo.roundPoint(geo.add(target.polygon[i], delta));
  }
  reseat(floor, before);
}

// Adds a corner on an edge and answers with its index, or -1 when the shape
// would break. Without a point the corner lands on the edge's middle.
// Openings keep their place.

export function insertPoint(floor, roomId, edgeIndex, pt = null) {
  const room = findRoom(floor, roomId);
  const n = room?.polygon.length;
  if (!n || !(edgeIndex >= 0 && edgeIndex < n)) return -1;
  const at = geo.roundPoint(pt || geo.midpoint(room.polygon[edgeIndex], room.polygon[(edgeIndex + 1) % n]));
  const next = [...room.polygon.slice(0, edgeIndex + 1), at, ...room.polygon.slice(edgeIndex + 1)];
  if (polygonProblem(next)) return -1;
  room.polygon = next;
  return edgeIndex + 1;
}

// The index of the room's longest edge.

export function longestEdge(room) {
  let best = 0;
  let bestLen = -1;
  geo.edges(room.polygon).forEach(([a, b], index) => {
    const len = geo.distance(a, b);
    if (len > bestLen) [best, bestLen] = [index, len];
  });
  return best;
}

// Removes a corner. A room keeps at least three.

export function removePoint(floor, roomId, index) {
  const room = findRoom(floor, roomId);
  if (!room || room.polygon.length <= 3) return false;
  const kept = room.polygon.filter((_, i) => i !== index);
  if (polygonProblem(kept)) return false;
  room.polygon = kept;
  dropLooseOpenings(floor);
  return true;
}

// Sets a rectangle's width and depth, holding its top-left corner.

export function setRectSize(floor, roomId, width, depth) {
  const room = findRoom(floor, roomId);
  if (!room || !isRectangle(room.polygon)) return false;
  const before = seats(floor);
  const box = geo.bbox(room.polygon);
  const [w, d] = [Math.max(MIN_ROOM_SIDE, Math.round(width)), Math.max(MIN_ROOM_SIDE, Math.round(depth))];
  const left = (x) => Math.abs(x - box.x) < 1;
  const top = (y) => Math.abs(y - box.y) < 1;
  room.polygon = room.polygon.map(([x, y]) => [left(x) ? box.x : box.x + w, top(y) ? box.y : box.y + d]);
  reseat(floor, before);
  return true;
}

// Joins a shape to a room (`add`) or cuts it out (`cut`). A joined shape
// takes its floor from the rooms it covers. The answer is
// `{ problem, lost, taken }`: why the room was left as it was, or null, the
// openings removed because no wall is left under them, and the rooms that
// gave up floor.

export function reshapeRoom(floor, roomId, shape, how) {
  const room = findRoom(floor, roomId);
  const refuse = (problem) => ({ problem, lost: [], taken: [] });
  if (!room) return refuse("Select a room first.");
  const adding = how === "add";
  const { outers, holes } = (adding ? geo.polygonUnion : geo.polygonDifference)(room.polygon, shape);
  if (!outers.length) return refuse("That would remove the whole room.");
  if (outers.length > 1) return refuse(adding ? "That rectangle does not touch the room. Draw it so that it overlaps." : "That would split the room in two. Draw the second part as its own room.");
  if (holes.length) return refuse(adding ? "That would leave a hole in the room." : "A room cannot have a hole in the middle. Start the cut at a wall.");
  const polygon = cleanPolygon(outers[0]);
  const bad = polygonProblem(polygon);
  if (bad) return refuse(`The room ${bad}.`);
  const same = Math.abs(geo.polygonArea(polygon) - geo.polygonArea(room.polygon)) < 1;
  if (same) return refuse(adding ? "That part is already in the room." : "That rectangle does not overlap the room.");
  const given = adding ? yieldTo(floor, room, shape) : { problem: null, cuts: [] };
  if (given.problem) return refuse(given.problem);
  room.polygon = polygon;
  for (const [other, left] of given.cuts) other.polygon = left;
  const lost = floor.openings.filter((o) => !geo.openingRooms(floor, o).length);
  floor.openings = floor.openings.filter((o) => !lost.includes(o));
  return { problem: null, lost, taken: given.cuts.map(([other]) => other) };
}

// What each neighbour keeps when `shape` joins `room`: the part of the
// neighbour under the shape goes to the room. `{ problem, cuts }`, with one
// `[neighbour, polygon]` pair per neighbour that gives something up.

function yieldTo(floor, room, shape) {
  const cuts = [];
  for (const other of floor.rooms) {
    if (other.id === room.id || geo.overlapArea(other.polygon, shape) < 1) continue;
    const name = other.name || "the room next to it";
    const { outers, holes } = geo.polygonDifference(other.polygon, shape);
    if (!outers.length) return { problem: `That part covers all of ${name}. Delete ${name} first.`, cuts: [] };
    if (outers.length > 1) return { problem: `That part would split ${name} in two.`, cuts: [] };
    if (holes.length) return { problem: `That part would leave a hole in ${name}.`, cuts: [] };
    const left = cleanPolygon(outers[0]);
    if (polygonProblem(left)) return { problem: `That part would leave ${name} with a shape that does not work.`, cuts: [] };
    cuts.push([other, left]);
  }
  return { problem: null, cuts };
}

function dropLooseOpenings(floor) {
  floor.openings = floor.openings.filter((o) => geo.openingRooms(floor, o).length > 0);
}

// Removes the room and openings left on no wall. Its items stay on the floor.

export function deleteRoom(floor, roomId) {
  floor.rooms = floor.rooms.filter((r) => r.id !== roomId);
  dropLooseOpenings(floor);
}

// --- Zones ---

export function addZone(plan, floor, roomId, polygon, name) {
  const room = findRoom(floor, roomId);
  if (!room) return null;
  const zone = { id: newId("z", plan), name: name || `Zone ${room.zones.length + 1}`, polygon: cleanPolygon(polygon) };
  room.zones.push(zone);
  return zone;
}

export function moveZone(floor, roomId, zoneId, dx, dy) {
  const zone = findRoom(floor, roomId)?.zones.find((z) => z.id === zoneId);
  if (zone) zone.polygon = shiftPoints(zone.polygon, dx, dy);
}

// Moves one corner of a zone, unless the zone's shape would break.

export function moveZoneVertex(floor, roomId, zoneId, index, to) {
  const zone = findRoom(floor, roomId)?.zones.find((z) => z.id === zoneId);
  if (!zone?.polygon[index]) return false;
  const next = zone.polygon.map((p, i) => (i === index ? geo.roundPoint(to) : p));
  if (polygonProblem(next)) return false;
  zone.polygon = next;
  return true;
}

export function deleteZone(floor, roomId, zoneId) {
  const room = findRoom(floor, roomId);
  if (room) room.zones = room.zones.filter((z) => z.id !== zoneId);
}

// --- Openings ---

// A span of `width` on the wall, centred as near `at` as its ends allow.
// Null when the wall is too short for any opening.

export function seatOpening(wall, at, width) {
  const len = geo.distance(wall.a, wall.b);
  if (len < MIN_OPENING) return null;
  const w = Math.min(Math.max(MIN_OPENING, width), len);
  const centre = Math.min(len - w / 2, Math.max(w / 2, geo.projectParam(at, wall.a, wall.b) * len));
  const unit = geo.scale(geo.sub(wall.b, wall.a), 1 / len);
  return {
    a: geo.roundPoint(geo.add(wall.a, geo.scale(unit, centre - w / 2))),
    b: geo.roundPoint(geo.add(wall.a, geo.scale(unit, centre + w / 2))),
  };
}

// The span on the wall between the points nearest `from` and `to`, with its
// ends `grid` apart from the wall's start. Null for a span too short for an
// opening.

export function spanOnWall(wall, from, to, grid = 0) {
  const len = geo.distance(wall.a, wall.b);
  const unit = geo.scale(geo.sub(wall.b, wall.a), 1 / len);
  const along = (pt) => {
    const d = Math.min(1, Math.max(0, geo.projectParam(pt, wall.a, wall.b))) * len;
    return grid ? Math.min(len, Math.round(d / grid) * grid) : d;
  };
  const [low, high] = [along(from), along(to)].sort((p, q) => p - q);
  if (high - low < MIN_OPENING) return null;
  return { a: geo.roundPoint(geo.add(wall.a, geo.scale(unit, low))), b: geo.roundPoint(geo.add(wall.a, geo.scale(unit, high))) };
}

// The room edge under a point, as `{ a, b, d }` with its distance. Derived
// walls are cut at shared parts, so this reads whole room edges: an opening
// may slide along all of the edge it sits on.

export function wallUnder(floor, pt, reach = Infinity) {
  const hit = geo.nearestWall(pt, geo.roomEdges(floor), reach);
  return hit ? { a: hit.wall.a, b: hit.wall.b, d: hit.distance } : null;
}

// The door or window within `reach` of a point, or null. A door also counts
// anywhere inside the quarter circle its leaf sweeps. `roomId` keeps the
// search to that room's openings.

export function openingNear(floor, pt, reach, roomId = null) {
  let best = null;
  for (const opening of floor?.openings || []) {
    if (roomId && !geo.openingRooms(floor, opening).includes(roomId)) continue;
    let d = geo.distanceToSegment(pt, opening.a, opening.b);
    if (d > reach && opening.kind === "door") {
      const [hinge, tip] = opening.hinge === "b" ? [opening.b, opening.a] : [opening.a, opening.b];
      const along = geo.sub(tip, hinge);
      const len = geo.length(along);
      const side = geo.scale(geo.normal(opening.a, opening.b), opening.swing === -1 ? 1 : -1);
      const from = geo.sub(pt, hinge);
      if (len && geo.dot(from, along) >= 0 && geo.dot(from, side) >= 0 && geo.length(from) <= len) d = reach;
    }
    if (d <= reach && (!best || d < best.d)) best = { opening, d };
  }
  return best?.opening || null;
}

// The item of `items` whose box or path lies within `reach` of a point, or
// null. The nearest wins, and of two equally near the smaller one.

export function itemNear(items, pt, reach) {
  let best = null;
  for (const item of items || []) {
    let d = Infinity;
    if (item.path) {
      for (let i = 1; i < item.path.length; i += 1) d = Math.min(d, geo.distanceToSegment(pt, item.path[i - 1], item.path[i]));
    } else {
      const local = geo.rotate(geo.sub(pt, item.position), -(item.rotation || 0));
      d = Math.hypot(Math.max(Math.abs(local[0]) - item.size[0] / 2, 0), Math.max(Math.abs(local[1]) - item.size[1] / 2, 0));
    }
    const area = item.size[0] * item.size[1];
    if (d <= reach && (!best || d < best.d - 1e-6 || (d < best.d + 1e-6 && area < best.area))) best = { item, d, area };
  }
  return best?.item || null;
}

export function addOpening(plan, floorId, kind, at, props = {}) {
  const floor = findFloor(plan, floorId);
  const defaults = OPENING_DEFAULTS[kind] || OPENING_DEFAULTS.door;
  const wall = props.span ? null : props.wall || wallUnder(floor, at);
  const span = props.span || (wall && seatOpening(wall, at, props.width ?? defaults.width));
  if (!span) return null;
  const opening = {
    id: newId("o", plan),
    kind,
    name: props.name || "",
    a: span.a,
    b: span.b,
    height: props.height ?? defaults.height,
    sill: props.sill ?? defaults.sill,
    hinge: props.hinge || "a",
    swing: props.swing ?? 1,
    entity_id: props.entity_id ?? null,
  };
  floor.openings.push(opening);
  return opening;
}

// Slides the opening to the wall nearest the point, keeping its width.

export function moveOpening(floor, openingId, at) {
  const opening = findOpening(floor, openingId);
  const wall = opening && wallUnder(floor, at);
  const span = wall && seatOpening(wall, at, geo.distance(opening.a, opening.b));
  if (!span) return false;
  setSpan(opening, span);
  return true;
}

export function setOpeningWidth(floor, openingId, width) {
  const opening = findOpening(floor, openingId);
  if (!opening) return false;
  const mid = geo.midpoint(opening.a, opening.b);
  const loose = { a: opening.a, b: geo.add(opening.a, geo.scale(geo.sub(opening.b, opening.a), 1e3)) };
  const span = seatOpening(wallUnder(floor, mid, geo.OPENING_REACH) || loose, mid, width);
  if (!span) return false;
  setSpan(opening, span);
  return true;
}

// Drags one end (`a` or `b`) along the wall; the other end stays.

export function setOpeningEnd(floor, openingId, end, at) {
  const opening = findOpening(floor, openingId);
  if (!opening) return false;
  const wall = wallUnder(floor, geo.midpoint(opening.a, opening.b), geo.OPENING_REACH);
  if (!wall) return false;
  const len = geo.distance(wall.a, wall.b);
  const fixed = end === "a" ? opening.b : opening.a;
  const t = Math.min(1, Math.max(0, geo.projectParam(at, wall.a, wall.b)));
  const moved = geo.roundPoint(geo.add(wall.a, geo.scale(geo.sub(wall.b, wall.a), t)));
  if (geo.distance(moved, fixed) < MIN_OPENING || len < MIN_OPENING) return false;
  opening[end === "a" ? "a" : "b"] = moved;
  return true;
}

// Swaps the hinge to the other end, or the leaf to the other side of the wall.

export function flipOpening(floor, openingId, what) {
  const opening = findOpening(floor, openingId);
  if (!opening) return;
  if (what === "hinge") opening.hinge = opening.hinge === "a" ? "b" : "a";
  else opening.swing = opening.swing === 1 ? -1 : 1;
}

export function updateOpening(floor, openingId, patch) {
  const opening = findOpening(floor, openingId);
  if (!opening) return null;
  Object.assign(opening, patch);
  if (patch.kind) {
    const defaults = OPENING_DEFAULTS[patch.kind];
    if (patch.kind !== "window") opening.sill = 0;
    else if (!opening.sill) [opening.sill, opening.height] = [defaults.sill, defaults.height];
  }
  return opening;
}

// Drags the lower (`sill`) or upper (`head`) edge of a window to height `z`.
// The other edge stays.

export function setWindowEdge(floor, openingId, edge, z, ceiling) {
  const opening = findOpening(floor, openingId);
  if (!opening) return;
  const head = opening.sill + opening.height;
  if (edge === "sill") {
    opening.sill = Math.round(clamp(z, [0, Math.max(0, head - MIN_WINDOW)]));
    opening.height = head - opening.sill;
  } else {
    opening.height = Math.round(clamp(z, [opening.sill + MIN_WINDOW, Math.max(ceiling, opening.sill + MIN_WINDOW)])) - opening.sill;
  }
}

// Moves a whole window up or down between the floor and the ceiling.

export function raiseWindow(floor, openingId, dz, ceiling) {
  const opening = findOpening(floor, openingId);
  if (opening?.kind === "window") opening.sill = Math.round(clamp(opening.sill + dz, [0, Math.max(0, ceiling - opening.height)]));
}

export function deleteOpening(floor, openingId) {
  floor.openings = floor.openings.filter((o) => o.id !== openingId);
}

// --- Items ---

// The default underside height: floor 0, ceiling hangs from the ceiling,
// wall and surface kinds use their own `z`.

export function mountZ(kind, height, ceiling) {
  if (kind?.mount === "ceiling") return Math.max(0, ceiling - height);
  return kind?.z ?? 0;
}

// Runs `change` and leaves every ceiling item as far below its room's ceiling
// as it was before, whether the item moved or the ceiling did. `kindOf` maps
// a kind's id to its catalogue entry.

export function keepHung(plan, floor, kindOf, change) {
  const gapOf = (item) => ceilingAt(plan, floor, item.position) - item.position[2] - item.size[2];
  const hung = floor.items.filter((i) => !i.path && layerOf(kindOf(i.kind)) === "ceiling").map((item) => [item, gapOf(item)]);
  const out = change();
  for (const [item, gap] of hung) item.position[2] += Math.round(gapOf(item) - gap);
  return out;
}

// How a strip's LEDs meet the room: bare, behind a diffuser, or out of sight in a recess.

export const COVERS = ["bare", "diffuser", "recessed"];

const DEFAULT_STRIP = { led_count: 60, first_led: 0, cover: "diffuser", reversed: false, segments: [] };

// The measurement a new item holds, by how its kind is fixed to the house.

const MOUNT_LOCKS = { wall: ["back"], ceiling: ["ceiling"], floor: ["floor"] };

export function addItem(plan, floorId, kind, at, props = {}) {
  const floor = findFloor(plan, floorId);
  const size = [...(props.size || kind.size || [300, 300, 300])];

  // A kind that fills the room's height stands from the floor to the ceiling.
  if (kind.full_height && !props.size) size[2] = ceilingAt(plan, floor, at);
  const z = props.z ?? mountZ(kind, size[2], ceilingAt(plan, floor, at));
  const [x, y] = geo.roundPoint(at);
  const item = {
    id: newId("i", plan),
    kind: kind.id,
    name: props.name || kind.label || kind.id,
    position: [x, y, Math.round(z)],
    rotation: props.rotation ?? 0,
    size,
    entity_id: props.entity_id ?? null,
    device_id: props.device_id ?? null,
    entities: { ...(props.entities || {}) },
    light: kind.light ? { ...kind.light } : null,
    path: null,
    strip: null,
    links_floor: null,
    shape: props.shape || "",
    model: props.model || "",
    notes: "",
    locked: false,
  };
  const held = kind.linear ? null : MOUNT_LOCKS[kind.mount];
  if (held) item.locks = [...held];
  if (kind.linear) {
    item.strip = clone(DEFAULT_STRIP);
    setStripPath(item, props.path || [[x - size[0] / 2, y, z], [x + size[0] / 2, y, z]]);
  }
  floor.items.push(item);
  return item;
}

export function moveItem(floor, itemId, dx, dy) {
  const item = findItem(floor, itemId);
  if (!item) return;
  for (const thing of [item, ...ridersOf(floor, item)]) shiftItem(thing, Math.round(dx), Math.round(dy));
}

// Sets x, y or z; a strip's path moves with it.

export function setItemPosition(floor, itemId, position) {
  const item = findItem(floor, itemId);
  if (!item) return;
  const [dx, dy, dz] = [0, 1, 2].map((i) => Math.round(position[i] ?? item.position[i]) - item.position[i]);

  // What stands on the item comes with it.

  for (const thing of [item, ...ridersOf(floor, item)]) {
    thing.position = [thing.position[0] + dx, thing.position[1] + dy, thing.position[2] + dz];
    if (thing.path) thing.path = thing.path.map((p) => [p[0] + dx, p[1] + dy, (p[2] || 0) + dz]);
  }
}

export function rotateItem(floor, itemId, rotation) {
  const item = findItem(floor, itemId);
  if (!item) return;
  const next = ((Math.round(rotation) % 360) + 360) % 360;
  const turn = next - item.rotation;
  for (const rider of turn ? ridersOf(floor, item) : []) {
    const [x, y] = geo.roundPoint(geo.rotate([rider.position[0], rider.position[1]], turn, [item.position[0], item.position[1]]));
    rider.position = [x, y, rider.position[2]];
    rider.rotation = (((rider.rotation + turn) % 360) + 360) % 360;
  }
  if (item.path) {
    const c = [item.position[0], item.position[1]];
    item.path = item.path.map((p) => [...geo.roundPoint(geo.rotate(p, next - item.rotation, c)), p[2] || 0]);
  }
  item.rotation = next;
}

// Sets width, depth or height, kept within what the backend accepts.

export function resizeItem(floor, itemId, size) {
  const item = findItem(floor, itemId);
  if (item) item.size = [0, 1, 2].map((i) => clamp(Math.round(size[i] ?? item.size[i]), LIMITS.itemSize));
}

// Moves the item so that the gap on one side equals `value`. `gap` is that
// side's entry from `clearances`.

export function setGap(floor, itemId, gap, value) {
  const item = findItem(floor, itemId);
  if (!item || !gap) return false;
  const away = geo.rotate(geo.SIDES[gap.side], item.rotation || 0);
  const by = geo.scale(away, gap.gap - value);
  setItemPosition(floor, itemId, [item.position[0] + by[0], item.position[1] + by[1], null]);
  return true;
}

// The three measurements along each of an item's axes. They add up to the
// room's span, so two of them fix the third.

const AXES = [
  { index: 0, low: "left", size: "w", high: "right" },
  { index: 1, low: "back", size: "d", high: "front" },
  { index: 2, low: "floor", size: "h", high: "ceiling" },
];

export const LOCK_KEYS = AXES.flatMap((axis) => [axis.low, axis.high]).concat(AXES.map((axis) => axis.size));

export const LOCK_NAMES = {
  left: "Left to wall",
  right: "Right to wall",
  back: "Back to wall",
  front: "Front to wall",
  floor: "Above floor",
  ceiling: "Below ceiling",
  w: "Width",
  d: "Depth",
  h: "Height",
};

const axisOf = (key) => AXES.find((axis) => [axis.low, axis.size, axis.high].includes(key));

// What the item's locks mean for one measurement. `fixed` says it cannot
// change and `by` names the locks that hold it. `absorb` names the one
// measurement left free to take up a change, or null when two are free.

export function lockState(item, key) {
  const axis = axisOf(key);
  const locks = new Set(item.locks || []);
  const others = [axis.low, axis.size, axis.high].filter((k) => k !== key);
  const free = others.filter((k) => !locks.has(k));
  const locked = locks.has(key);
  return { locked, fixed: locked || !free.length, by: locked ? [key] : others, absorb: free.length === 1 ? free[0] : null };
}

// Why a fixed measurement cannot change, and what to unlock.

export function lockMessage(item, key) {
  const state = lockState(item, key);
  if (!state.fixed) return "";
  if (state.locked) return `${LOCK_NAMES[key]} is locked. Unlock it to change it.`;
  const [a, b] = state.by.map((k) => LOCK_NAMES[k]);
  return `${LOCK_NAMES[key]} is fixed while ${a} and ${b} are locked. Unlock either one to change it.`;
}

export function toggleLock(floor, itemId, key) {
  const item = findItem(floor, itemId);
  if (!item || !LOCK_KEYS.includes(key)) return;
  const locks = new Set(item.locks || []);
  if (!locks.delete(key)) locks.add(key);
  item.locks = LOCK_KEYS.filter((k) => locks.has(k));
}

// Sets one gap, height or size of an item. `values` holds the gap on each
// side as measured now. `absorb` names the measurement that takes up the
// change. Without it a gap moves the item and a size grows in place.

export function setMeasure(floor, itemId, key, value, values, absorb = null) {
  const item = findItem(floor, itemId);
  const axis = axisOf(key);
  if (!item || !axis) return false;
  const i = axis.index;

  // Moves the item towards one side. Height counts from the item's underside.

  const slide = (side, by) => {
    if (i === 2) item.position[2] = clamp(Math.round(item.position[2] + (side === "ceiling" ? by : -by)), LIMITS.itemZ);
    else {
      const way = geo.rotate(geo.SIDES[side], item.rotation || 0);
      setItemPosition(floor, itemId, [item.position[0] + way[0] * by, item.position[1] + way[1] * by, null]);
    }
  };
  const grow = (to) => {
    const before = item.size[i];
    item.size[i] = clamp(Math.round(to), LIMITS.itemSize);
    return item.size[i] - before;
  };

  if (key === axis.size) {
    const more = grow(value);
    if (i === 2 && absorb === axis.low) slide(axis.low, more);
    else if (i !== 2 && absorb) slide(absorb, more / 2);
    return true;
  }
  if (values[key] === undefined) return false;
  if (absorb !== axis.size) slide(key, values[key] - value);
  else {
    const more = grow(item.size[i] + values[key] - value);
    if (i !== 2) slide(key, more / 2);
    else if (key === axis.low) slide(key, more);
  }
  return true;
}

export function updateItem(floor, itemId, patch) {
  const item = findItem(floor, itemId);
  if (item) Object.assign(item, patch);
  return item;
}

// Changes the kind and takes the new kind's size, height and light.

export function setItemKind(plan, floor, itemId, kind) {
  const item = findItem(floor, itemId);
  if (!item) return;
  const wasLinear = Boolean(item.path);
  item.kind = kind.id;
  if (!(kind.shapes || []).includes(item.shape)) item.shape = "";
  item.size = [...kind.size];
  item.light = kind.light ? { ...kind.light } : null;
  item.position[2] = Math.round(mountZ(kind, kind.size[2], ceilingAt(plan, floor, item.position)));
  if (kind.linear && !wasLinear) {
    item.strip = clone(DEFAULT_STRIP);
    const [x, y, z] = item.position;
    setStripPath(item, [[x - kind.size[0] / 2, y, z], [x + kind.size[0] / 2, y, z]]);
  } else if (!kind.linear) {
    item.path = null;
    item.strip = null;
  }
}

// The products the catalogue lists for a kind. Each one is a variant of it,
// with its own size and drawing.

export function variantsOf(catalogue, kindId) {
  return ((catalogue && catalogue.models) || []).filter((entry) => entry.kind === kindId);
}

// Makes the item one variant of its kind, or the plain kind when `entry` is
// null. The item takes that variant's size and stands at the height it mounts at.

export function setItemVariant(plan, floor, itemId, kind, entry) {
  const item = findItem(floor, itemId);
  if (!item || !kind) return;
  item.model = entry ? entry.names[0] : "";
  if (item.path) return;
  item.size = [...(entry ? entry.size : kind.size)];
  if (kind.full_height) item.size[2] = ceilingAt(plan, floor, item.position);
  item.position[2] = Math.round(mountZ(kind, item.size[2], ceilingAt(plan, floor, item.position)));
}

// Moves an item to the nearest place in its room where nothing is wrong.
// False when there is none nearby.

export function moveToFree(floor, itemId, kindOf) {
  const item = findItem(floor, itemId);
  const to = item && nearestFree(floor, item, kindOf);
  if (!to) return false;
  setItemPosition(floor, itemId, [to[0], to[1], null]);
  return true;
}

// A picture to trace, stretched so that a length that measures `measured`
// on it comes out as `real`. Its top left corner stays where it is.

export function scaleTrace(trace, measured, real) {
  if (!(measured > 0) || !(real > 0)) return trace;
  return { ...trace, mm: (trace.mm * real) / measured };
}

export function deleteItem(floor, itemId) {
  floor.items = floor.items.filter((i) => i.id !== itemId);
}

// Stores a strip's path and derives its centre, lowest height and length.

export function setStripPath(item, path) {
  item.path = path.map((p) => [Math.round(p[0]), Math.round(p[1]), Math.round(p[2] ?? item.position[2] ?? 0)]);
  const box = geo.bbox(item.path);
  item.position = [Math.round(box.x + box.w / 2), Math.round(box.y + box.h / 2), Math.min(...item.path.map((p) => p[2]))];
  item.size = [clamp(Math.round(geo.pathLength(item.path)), LIMITS.linearLength), item.size[1], item.size[2]];
  item.rotation = 0;
}

// Sets one coordinate of one point of a strip: 0 across, 1 down, 2 height.
// The two ends of a closed loop move as one.

export function setStripPoint(item, index, axis, value) {
  const path = item.path.map((p) => [...p]);
  if (!path[index]) return;
  const last = path.length - 1;
  const twin = stripClosed(item) && (index === 0 || index === last) ? [0, last] : [index];
  for (const i of twin) path[i][axis] = Math.round(value);
  setStripPath(item, path);
}

// Adds a point half a metre past the strip's end, on the line of its last run.

export function addStripPoint(item) {
  const [prev, last] = item.path.slice(-2);
  const run = [0, 1, 2].map((i) => (last[i] || 0) - (prev[i] || 0));
  const len = Math.hypot(...run) || 1;
  setStripPath(item, [...item.path, [0, 1, 2].map((i) => (last[i] || 0) + (run[i] / len) * 500)]);
}

export function removeStripPoint(item, index) {
  if (item.path.length <= 2) return;
  setStripPath(item, item.path.filter((_, i) => i !== index));
}

// True for a strip whose path ends where it began.

export function stripClosed(item) {
  const path = item.path || [];
  return path.length > 3 && geo.samePoint(path[0], path[path.length - 1], 0);
}

// Turns the strip round, so LED 0 sits at the other end. A closed strip keeps
// its start and runs the other way.

export function reverseStrip(item) {
  setStripPath(item, [...item.path].reverse());
}

// Lays the strip around the room as a closed loop, `inset` in from the
// walls. It starts at the corner nearest the strip's first point and leaves
// along the wall its first run follows most closely.

export function loopStrip(item, room, inset = 50) {
  const ring = geo.insetPolygon(room.polygon, inset);
  if (ring.length < 3) return false;
  const z = item.path[0][2] ?? item.position[2] ?? 0;
  const start = item.path[0];
  let first = 0;
  ring.forEach((p, i) => {
    if (geo.distance(p, start) < geo.distance(ring[first], start)) first = i;
  });
  const turned = [...ring.slice(first), ...ring.slice(0, first)];
  const heading = geo.sub(item.path[1], start);
  const ahead = geo.dot(geo.sub(turned[1], turned[0]), heading) / (geo.distance(turned[1], turned[0]) || 1);
  const back = geo.dot(geo.sub(turned[turned.length - 1], turned[0]), heading) / (geo.distance(turned[turned.length - 1], turned[0]) || 1);
  const order = back > ahead ? [turned[0], ...turned.slice(1).reverse()] : turned;
  setStripPath(item, [...order, order[0]].map((p) => [p[0], p[1], z]));
  return true;
}

// --- Duplicate ---

// How far a copy lands from its original. It does not move along a side the
// item has a locked gap on, so a copy of a picture slides along its wall.

function copyShift(item) {
  const locks = new Set(item.locks || []);
  const [across, along] = geo.rotate([COPY_SHIFT, COPY_SHIFT], -item.rotation);
  const kept = [locks.has("left") || locks.has("right") ? 0 : across, locks.has("back") || locks.has("front") ? 0 : along];
  return geo.roundPoint(geo.rotate(kept, item.rotation));
}

// Copies an item or a room on the same floor. A copied item drops its
// entity links; a copied room lands beside the original without an area.

export function duplicate(plan, floorId, id) {
  const found = locate(plan, id);
  const floor = findFloor(plan, floorId);
  if (!found || !floor) return null;
  if (found.type === "item") {
    const copy = { ...clone(found.object), id: newId("i", plan), entity_id: null, device_id: null, entities: {} };
    if (copy.strip) copy.strip.segments = copy.strip.segments.map((s) => ({ ...s, entity_id: null }));
    shiftItem(copy, ...copyShift(copy));
    floor.items.push(copy);
    return copy;
  }
  if (found.type === "room") {
    const box = geo.bbox(found.object.polygon);
    const name = `${found.object.name} copy`;
    const copy = { ...clone(found.object), id: newId("r", plan), name, area_id: null, zones: [] };
    copy.polygon = shiftPoints(copy.polygon, box.w, 0);
    floor.rooms.push(copy);
    for (const zone of found.object.zones) addZone(plan, floor, copy.id, shiftPoints(zone.polygon, box.w, 0), zone.name);
    return copy;
  }
  return null;
}

// --- Before saving ---

// A copy fit to send: the given revision, and no entity role left empty.

export function savable(plan, revision) {
  const out = clone(plan);
  out.revision = revision;
  for (const floor of out.floors) {
    for (const item of floor.items) {
      item.entities = Object.fromEntries(Object.entries(item.entities || {}).filter(([, entity]) => entity));
    }
  }
  return out;
}
