// What the workspace shows: a floor, a room, a view and a layer. Pure
// functions over the plan; the panel keeps the state.
//
// Scope is `{ floor: id | null, room: id | null }`. A null floor means every
// floor and a null room means the whole floor.

import { distanceToSegment, edges, openingRooms, pointInPolygon } from "./geometry.js";

export const MODES = ["plan", "3d"];
export const LAYERS = ["floor", "ceiling"];

// What the workspace is used for: drawing the rooms, or fitting a room out.

export const TASKS = ["floorplan", "area"];

const same = (value, want) => String(value ?? "").toLowerCase() === String(want).toLowerCase();

// The floors from the top of the house down.

export const floorsFromTop = (plan) => [...(plan?.floors || [])].sort((a, b) => b.level - a.level);

export function groundFloor(plan) {
  const floors = plan?.floors || [];
  return floors.find((f) => f.level === 0) || floors[0] || null;
}

// A scope the plan can show. Ids that are gone fall back to the level above
// them, and a house with one floor always has that floor in scope.

export function validScope(plan, scope) {
  const floors = plan?.floors || [];
  const floor = floors.find((f) => f.id === scope?.floor) || (floors.length === 1 ? floors[0] : null);
  const room = floor?.rooms.find((r) => r.id === scope?.room) || null;
  return { floor: floor?.id ?? null, room: room?.id ?? null };
}

// Reads `?view=3d&layer=ceiling&floor=...&room=...`. Each key is present in
// the answer only when the address names it.

export function readAddress(search) {
  const query = new URLSearchParams(search || "");
  const out = {};
  const view = (query.get("view") || "").toLowerCase();
  if (view === "3d" || view === "space") out.mode = "3d";
  else if (view === "plan" || view === "2d") out.mode = "plan";
  if (LAYERS.includes(query.get("layer"))) out.layer = query.get("layer");
  if (query.has("floor")) out.floor = query.get("floor");
  if (query.has("room")) out.room = query.get("room");
  return out;
}

// The scope an address asks for, or null when it names none. A floor may be
// given by id, Home Assistant floor, name or level, and a room by id, area or name.

export function scopeFromAddress(plan, address) {
  if (address.floor === undefined && address.room === undefined) return null;
  const floors = plan?.floors || [];
  const want = address.floor;
  const floor = want && !same("all", want) ? floors.find((f) => [f.id, f.ha_floor_id, f.name, f.level].some((v) => same(v, want))) : null;
  if (address.room && !same("all", address.room)) {
    for (const f of floor ? [floor] : floors) {
      const room = f.rooms.find((r) => [r.id, r.area_id, r.name].some((v) => same(v, address.room)));
      if (room) return { floor: f.id, room: room.id };
    }
  }
  return validScope(plan, { floor: floor?.id ?? null, room: null });
}

// How far outside a room's outline an item may sit and still belong to it.

const WALL_REACH = 150;

// True for an item inside the room, and for every item when no room is named.
// An item set into one of the room's walls belongs to it, unless it stands in
// another room.

export function itemInRoom(floor, roomId, item) {
  if (!roomId) return true;
  const room = floor?.rooms.find((r) => r.id === roomId);
  if (!room) return false;
  const at = [item.position[0], item.position[1]];
  if (pointInPolygon(at, room.polygon)) return true;
  if (floor.rooms.some((r) => r.id !== roomId && pointInPolygon(at, r.polygon))) return false;
  return edges(room.polygon).some(([a, b]) => distanceToSegment(at, a, b) <= WALL_REACH);
}

// A copy of the floor that holds one room and what belongs to it. Items named
// in `keep` stay wherever they are, so a dragged item does not vanish.

export function roomFloor(floor, roomId, keep = null) {
  const room = roomId && floor.rooms.find((r) => r.id === roomId);
  if (!room) return floor;
  return {
    ...floor,
    rooms: [room],
    openings: (floor.openings || []).filter((o) => openingRooms(floor, o).includes(roomId)),
    items: (floor.items || []).filter((i) => itemInRoom(floor, roomId, i) || keep?.has(i.id)),
  };
}

// How a kind is placed: `floor` or `ceiling` in the plan, `free` in 3D. The
// catalogue's `place` wins over its mount.

export function placeOf(kind) {
  if (kind?.place) return kind.place;
  return { ceiling: "ceiling", wall: "free", surface: "free" }[kind?.mount] || "floor";
}

// The Plan layer a kind is placed on.

export const layerOf = (kind) => (placeOf(kind) === "ceiling" ? "ceiling" : "floor");

// The view and the layer that placing a kind starts in. A strip is drawn
// along its path in the plan, and a floor without rooms has nothing to show
// in 3D.

export function routeOf(kind, floor) {
  const free = placeOf(kind) === "free" && !kind.linear && floor?.rooms.length > 0;
  return { mode: free ? "3d" : "plan", layer: layerOf(kind) };
}

// Everything in scope that can be picked, in keyboard order: `[{ type, id }]`.
// The ceiling layer offers only what hangs from the ceiling. A `task` leaves
// out what it does not edit: the floor plan has no items or zones, and the
// area plan has no rooms.

export function stopsIn(floor, roomId = null, { layer = "floor", kindOf = () => null, task = null } = {}) {
  if (!floor) return [];
  const shown = roomFloor(floor, roomId);
  const ceiling = layer === "ceiling";
  const items = task === "floorplan" ? [] : shown.items.filter((i) => !ceiling || layerOf(kindOf(i.kind)) === "ceiling");
  const zones = (r) => (task === "floorplan" ? [] : (r.zones || []).map((z) => ({ type: "zone", id: z.id })));
  const rooms = (r) => (task === "area" ? [] : [{ type: "room", id: r.id }]);
  return [
    ...(ceiling ? [] : shown.rooms.flatMap((r) => [...rooms(r), ...zones(r)])),
    ...(ceiling ? [] : shown.openings.map((o) => ({ type: "opening", id: o.id }))),
    ...items.map((i) => ({ type: "item", id: i.id })),
  ];
}
