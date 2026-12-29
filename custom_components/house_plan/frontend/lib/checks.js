// What is wrong with where things stand: an item in no room, through a wall,
// inside another item or in a door's swing. Pure functions over one floor.
//
// `kindOf` maps a kind's id to its catalogue entry.

import * as geo from "./geometry.js";

const SKIN = 10;
const FLAT = 60;
const MIN_SHARED = 2500;
const WALL_REACH = 150;
const DOOR_HEIGHT = 2000;
const RIDE_REACH = 30;
const TUCKS = /chair|stool|bench/;
const TABLES = /table|desk/;

const base = (item) => item.position[2] || 0;
const top = (item) => base(item) + item.size[2];

// The item's outline in the plan, drawn in by `SKIN` so that touching is not a clash.

function footprint(item) {
  const size = [Math.max(1, item.size[0] - SKIN * 2), Math.max(1, item.size[1] - SKIN * 2), item.size[2]];
  return geo.itemCorners({ ...item, size });
}

// True when `item` stands on `other` or is set into its top.

export function standsOn(item, other) {
  return !item.path && !other.path && base(item) > base(other) + 1 && base(item) <= top(other) + RIDE_REACH && geo.itemOver(item, other);
}

// Everything that stands on `item`, and what stands on those.

export function ridersOf(floor, item) {
  const found = [];
  const seen = new Set([item.id]);
  const visit = (under) => {
    for (const other of floor.items || []) {
      if (seen.has(other.id) || !standsOn(other, under)) continue;
      seen.add(other.id);
      found.push(other);
      visit(other);
    }
  };
  if (!item.path) visit(item);
  return found;
}

// The room an item belongs to: the one that holds its middle, else the
// nearest one whose wall it is set into.

function roomOf(floor, item) {
  const at = [item.position[0], item.position[1]];
  const holder = geo.roomAt(floor, at);
  if (holder) return holder;
  let best = null;
  for (const room of floor.rooms || []) {
    const d = Math.min(...geo.edges(room.polygon).map(([a, b]) => geo.distanceToSegment(at, a, b)));
    if (d <= WALL_REACH && (!best || d < best.d)) best = { room, d };
  }
  return best?.room || null;
}

// The quarter circle a door's leaf sweeps, as a polygon.

export function doorSweep(opening) {
  const [hinge, tip] = opening.hinge === "b" ? [opening.b, opening.a] : [opening.a, opening.b];
  const len = geo.distance(hinge, tip);
  if (!len) return null;
  const along = geo.scale(geo.sub(tip, hinge), 1 / len);
  const n = geo.normal(opening.a, opening.b);
  const side = geo.scale(n, (opening.swing === -1 ? 1 : -1) / (geo.length(n) || 1));
  const arc = [0, 30, 60, 90].map((deg) => {
    const turn = (deg * Math.PI) / 180;
    return geo.add(hinge, geo.add(geo.scale(along, Math.cos(turn) * len), geo.scale(side, Math.sin(turn) * len)));
  });
  return [hinge, ...arc];
}

function tucked(one, other) {
  return (TUCKS.test(one.kind) && TABLES.test(other.kind)) || (TUCKS.test(other.kind) && TABLES.test(one.kind));
}

// What is wrong with where `item` stands, as `[{ code, message, other }]`.
// `code` is `outside`, `wall`, `overlap` or `door`.

export function clashes(floor, item, kindOf = () => null) {
  if (!floor || item.path || !(floor.rooms || []).length) return [];
  const kind = kindOf(item.kind);
  const out = [];
  const shape = footprint(item);
  const room = roomOf(floor, item);
  if (!room) out.push({ code: "outside", message: "It stands in no room." });
  else if (kind?.mount !== "wall" && shape.some((corner) => !geo.roomAt(floor, corner))) out.push({ code: "wall", message: "It reaches through a wall." });

  const structure = (thing) => kindOf(thing.kind)?.category === "structure";
  const flat = (thing) => thing.size[2] <= FLAT;
  if (!structure(item) && !flat(item)) {
    for (const other of floor.items || []) {
      if (other.id === item.id || other.path || structure(other) || flat(other)) continue;
      if (standsOn(item, other) || standsOn(other, item) || tucked(item, other)) continue;
      if (Math.min(top(item), top(other)) - Math.max(base(item), base(other)) <= SKIN) continue;
      if (geo.overlapArea(shape, footprint(other)) > MIN_SHARED) out.push({ code: "overlap", message: `It stands in ${other.name || "another item"}.`, other: other.id });
    }
    if (base(item) < DOOR_HEIGHT) {
      for (const opening of floor.openings || []) {
        const sweep = opening.kind === "door" ? doorSweep(opening) : null;
        if (sweep && geo.overlapArea(shape, sweep) > MIN_SHARED) out.push({ code: "door", message: `It blocks ${opening.name || "a door"}.`, other: opening.id });
      }
    }
  }
  return out;
}

// The nearest place in the item's room where nothing is wrong, as `[x, y]`, or
// null when there is none within `reach`.

export function nearestFree(floor, item, kindOf = () => null, { step = 100, reach = 2500 } = {}) {
  const home = roomOf(floor, item);
  const [x, y, z] = item.position;
  for (let r = step; r <= reach; r += step) {
    const count = Math.max(8, Math.round((2 * Math.PI * r) / step));
    for (let k = 0; k < count; k++) {
      const turn = (k / count) * Math.PI * 2;
      const moved = { ...item, position: [Math.round(x + Math.cos(turn) * r), Math.round(y + Math.sin(turn) * r), z] };
      if (home && roomOf(floor, moved) !== home) continue;
      if (!clashes(floor, moved, kindOf).length) return [moved.position[0], moved.position[1]];
    }
  }
  return null;
}

// Every warning on a floor, as `[{ type, id, name, code, message, repair }]`.
// Two items in each other give one line, and `repair` says that a free place
// may put it right.

export function floorWarnings(floor, kindOf = () => null) {
  const out = [];
  for (const [one, two] of geo.overlappingRooms(floor)) {
    out.push({ type: "room", id: one.id, name: one.name || "A room", code: "rooms", message: `It overlaps ${two.name || "a room"}.`, repair: false });
  }
  for (const item of floor.items || []) {
    for (const clash of clashes(floor, item, kindOf)) {
      if (clash.code === "overlap" && clash.other < item.id) continue;
      out.push({ type: "item", id: item.id, name: item.name || "An item", code: clash.code, message: clash.message, repair: clash.code !== "outside" });
    }
  }
  return out;
}
