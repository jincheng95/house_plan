// Automatic layout: the starter plan from Home Assistant's floors and areas,
// and sensible first spots for new items in a room.

import * as geo from "./geometry.js";
import { addFloor, addRoom } from "./model.js";

export const STARTER_ROOM = [3600, 3000];

const OUTDOOR = /\b(outdoors?|outside|garden|yard|patio|deck|balcony|terrace|driveway|exterior|porch|lawn|pool|street)\b/i;
const STEP = 150;
const CORNER = 350;
const GAP = 150;
const WALL_GAP = 10;
const WINDOW_DEPTH = 300;
const BLIND = "control.blind";

const indoor = (name) => !OUTDOOR.test(String(name || ""));

// Home Assistant areas the starter would give a room: indoor, and not yet linked.

function unroomed(plan, ha) {
  const outdoorFloors = new Set((ha.floors || []).filter((f) => !indoor(f.name)).map((f) => f.floor_id));
  const linked = new Set(plan.floors.flatMap((f) => f.rooms.map((r) => r.area_id)).filter(Boolean));
  return [...(ha.areas || [])]
    .sort((a, b) => String(a.name).localeCompare(String(b.name)))
    .filter((area) => !linked.has(area.area_id) && indoor(area.name) && !outdoorFloors.has(area.floor_id));
}

// How many rooms `starter` would add.

export function starterCount(plan, ha) {
  return unroomed(plan, ha).length;
}

// Adds a floor per HA floor and a 3.6 m x 3.0 m room per HA area, in a grid.
// Floors and areas already in the plan, and outdoor ones, are left alone.
// `ha` is `{ floors: [{ floor_id, name, level }], areas: [{ area_id, name, floor_id }] }`.

export function starter(plan, ha) {
  const made = { floors: 0, rooms: 0 };
  const areas = unroomed(plan, ha);
  const haFloors = [...(ha.floors || [])].filter((f) => indoor(f.name)).sort((a, b) => (a.level ?? 0) - (b.level ?? 0));
  for (const haFloor of haFloors) {
    if (plan.floors.some((f) => f.ha_floor_id === haFloor.floor_id)) continue;
    addFloor(plan, { name: haFloor.name, ha_floor_id: haFloor.floor_id, level: haFloor.level ?? 0 });
    made.floors += 1;
  }
  if (!plan.floors.length) {
    addFloor(plan, { level: 0 });
    made.floors += 1;
  }

  // An area without a floor goes to the floor nearest ground level.

  const ground = [...plan.floors].sort((a, b) => Math.abs(a.level) - Math.abs(b.level))[0];
  const perFloor = new Map();
  for (const area of areas) {
    const floor = plan.floors.find((f) => area.floor_id && f.ha_floor_id === area.floor_id) || ground;
    if (!perFloor.has(floor.id)) perFloor.set(floor.id, []);
    perFloor.get(floor.id).push(area);
  }

  const [w, d] = STARTER_ROOM;
  for (const floor of plan.floors) {
    const list = perFloor.get(floor.id) || [];
    if (!list.length) continue;
    const taken = geo.bbox(floor.rooms.flatMap((r) => r.polygon));
    const top = floor.rooms.length ? taken.y + taken.h + 4 * GAP : 0;
    const left = floor.rooms.length ? taken.x : 0;
    const columns = Math.ceil(Math.sqrt(list.length));
    list.forEach((area, i) => {
      const x = left + (i % columns) * w;
      const y = top + Math.floor(i / columns) * d;
      addRoom(plan, floor.id, [[x, y], [x + w, y], [x + w, y + d], [x, y + d]], { name: area.name, area_id: area.area_id });
      made.rooms += 1;
    });
  }
  return made;
}

// --- Spots for new items ---

// The rotation whose front (+y at 0 degrees) points along `normal`.

export function facing(normal) {
  const deg = (Math.atan2(-normal[0], normal[1]) * 180) / Math.PI;
  return ((Math.round(deg) % 360) + 360) % 360;
}

// The space a footprint takes: its upright box on the plan and its height range.

function boxOf(position, size, rotation = 0, z = position[2] || 0) {
  const b = geo.bbox(geo.itemCorners({ position, size, rotation }));
  return { x0: b.x, y0: b.y, x1: b.x + b.w, y1: b.y + b.h, z0: z, z1: z + size[2] };
}

function itemBox(item) {
  if (!item.path) return boxOf(item.position, item.size, item.rotation);
  const b = geo.bbox(item.path);
  const pad = item.size[1] / 2;
  return { x0: b.x - pad, y0: b.y - pad, x1: b.x + b.w + pad, y1: b.y + b.h + pad, z0: item.position[2], z1: item.position[2] + item.size[2] };
}

const hits = (box, others, gap = GAP / 2) =>
  others.some((o) => box.x0 - gap < o.x1 && box.x1 + gap > o.x0 && box.y0 - gap < o.y1 && box.y1 + gap > o.y0 && box.z0 < o.z1 && box.z1 > o.z0);

// The room's edges with the unit vector along each and the normal that points into the room.

function roomWalls(room) {
  return geo.edges(room.polygon).map(([a, b]) => {
    const len = geo.distance(a, b);
    const unit = len ? geo.scale(geo.sub(b, a), 1 / len) : [1, 0];
    let normal = geo.normal(a, b);
    if (!geo.pointInPolygon(geo.add(geo.midpoint(a, b), geo.scale(normal, 20)), room.polygon)) normal = geo.scale(normal, -1);
    return { a, b, len, unit, normal, free: len > 2 * CORNER ? [[CORNER, len - CORNER]] : [] };
  });
}

// Openings as things to keep clear of. A door or archway keeps the floor in
// front of it free on both sides; a window only takes its own part of the wall.

function openingBoxes(floor, walls) {
  const out = [];
  for (const opening of floor.openings) {
    const mid = geo.midpoint(opening.a, opening.b);
    const wall = walls.find((w) => geo.onEdge(opening, mid, w.a, w.b));
    if (!wall) continue;
    const width = geo.distance(opening.a, opening.b);
    const depth = opening.kind === "window" ? WINDOW_DEPTH : 2 * width;
    const box = boxOf(mid, [width, depth, opening.height], facing(wall.normal), opening.sill);
    out.push({ ...box, opening, wall, mid, width });
  }
  return out;
}

// Where a footprint sits when its back is against the wall at `along` millimetres from the wall's start.

function seat(wall, along, size, off) {
  const on = geo.add(wall.a, geo.scale(wall.unit, along));
  return { position: geo.roundPoint(geo.add(on, geo.scale(wall.normal, size[1] / 2 + off + WALL_GAP))), rotation: facing(wall.normal) };
}

const inRoom = (room, position, size, rotation) => geo.itemCorners({ position, size, rotation }).every((p) => geo.pointInPolygon(p, room.polygon));

// Cuts `[lo, hi]` out of a wall's free stretches.

function take(wall, lo, hi) {
  wall.free = wall.free.flatMap(([a, b]) => (hi <= a || lo >= b ? [[a, b]] : [[a, lo], [hi, b]].filter(([p, q]) => q - p > 0)));
}

// A spot against a wall: the middle of the longest free stretch that fits,
// or the clear place nearest that middle. Null when no wall has room.

function wallSpot(ctx, size, z, mustFit) {
  const stretches = ctx.walls.flatMap((wall) => wall.free.map(([lo, hi]) => ({ wall, lo, hi }))).sort((p, q) => q.hi - q.lo - (p.hi - p.lo));
  for (const { wall, lo, hi } of stretches) {
    const half = size[0] / 2;
    if (hi - lo < size[0]) continue;
    const mid = (lo + hi) / 2;
    for (let shift = 0; mid - shift >= lo + half || mid + shift <= hi - half; shift += STEP) {
      for (const along of shift ? [mid - shift, mid + shift] : [mid]) {
        if (along < lo + half || along > hi - half) continue;
        const spot = seat(wall, along, size, ctx.off);
        const box = boxOf(spot.position, size, spot.rotation, z);
        if (hits(box, ctx.taken) || (mustFit && !inRoom(ctx.room, spot.position, size, spot.rotation))) continue;
        take(wall, along - half - GAP, along + half + GAP);
        ctx.taken.push(box);
        return spot;
      }
    }
  }
  return null;
}

// A spot inside the room for a footprint of `size`, clear of other items and
// as near the room's middle as it can be. `taken` holds boxes handed out
// earlier in the same pass.

export function freeSpot(floor, room, size, taken = [], z = 0) {
  const others = [...floor.items.map(itemBox), ...taken];
  const middle = geo.interiorPoint(room.polygon);
  const box = geo.bbox(room.polygon);
  const margin = Math.min(Math.max(size[0], size[1]) / 2 + GAP, Math.min(box.w, box.h) / 2);
  let best = null;
  let bestD = Infinity;
  for (let x = box.x + margin; x <= box.x + box.w - margin; x += STEP) {
    for (let y = box.y + margin; y <= box.y + box.h - margin; y += STEP) {
      const at = [x, y];
      const d = geo.distance(at, middle);
      if (d >= bestD || !geo.pointInPolygon(at, room.polygon) || hits(boxOf(at, size, 0, z), others)) continue;
      [best, bestD] = [at, d];
    }
  }
  return geo.roundPoint(best || middle);
}

// An even grid of `count` points over the room: one in the middle, two or
// three in a row along the long side, then rows.

function ceilingGrid(room, count) {
  const box = geo.bbox(room.polygon);
  const wide = box.w >= box.h;
  const [long, short] = wide ? [box.w, box.h] : [box.h, box.w];
  const rows = count <= 3 ? 1 : Math.max(1, Math.round(Math.sqrt((count * short) / long)));
  const middle = geo.interiorPoint(room.polygon);
  const out = [];
  let left = count;
  for (let r = 0; r < rows; r++) {
    const inRow = Math.ceil(left / (rows - r));
    left -= inRow;
    for (let i = 0; i < inRow; i++) {
      const [u, v] = [(long * (i + 0.5)) / inRow, (short * (r + 0.5)) / rows];
      let at = wide ? [box.x + u, box.y + v] : [box.x + v, box.y + u];

      // A point that falls outside an odd-shaped room moves toward its middle.

      for (let k = 1; k <= 4 && !geo.pointInPolygon(at, room.polygon); k++) at = geo.add(at, geo.scale(geo.sub(middle, at), k / 4));
      out.push(geo.roundPoint(at));
    }
  }
  return out;
}

// Grid points for `count` new ceiling items, keeping away from the ones already up.

function ceilingSpots(floor, room, count, ceiling) {
  if (!count) return [];
  const up = floor.items.filter((i) => !i.path && i.position[2] + i.size[2] >= ceiling - 50 && geo.pointInPolygon(i.position, room.polygon));
  if (!up.length) return ceilingGrid(room, count);
  const cells = ceilingGrid(room, up.length + count);
  const out = [];
  while (out.length < count) {
    const taken = [...up.map((i) => i.position), ...out];
    const gap = (cell) => Math.min(...taken.map((p) => geo.distance(p, cell)));
    const next = cells.reduce((best, cell) => (gap(cell) > gap(best) ? cell : best));
    cells.splice(cells.indexOf(next), 1);
    out.push(next);
  }
  return out;
}

// First spots for new items of the given catalogue kinds in a room, in the
// same order: `[{ position: [x, y], rotation, path? }]`.
//
// - Ceiling kinds spread evenly over the room.
// - Wall kinds sit on a wall and face the room, spaced along its free length
//   and clear of doors and windows. A blind goes on a window.
// - Floor and surface kinds stand with their back to a wall, clear of doors
//   and of anything that shares their height.
// - Strips run along the longest walls.
//
// `ceiling` is the room's ceiling height.

export function arrange(floor, room, kinds, { wallThickness = 115, ceiling = 2440 } = {}) {
  const walls = roomWalls(room);
  const openings = openingBoxes(floor, walls);
  const ctx = { room, walls, off: wallThickness / 2, taken: [...floor.items.map(itemBox), ...openings] };
  const out = new Array(kinds.length).fill(null);
  const pick = (test) => kinds.map((kind, n) => ({ kind, n })).filter(({ kind }) => test(kind));
  const widestFirst = (list) => list.sort((p, q) => q.kind.size[0] - p.kind.size[0]);
  const isWall = (kind) => kind.mount === "wall" && !kind.linear;

  const overhead = pick((kind) => kind.mount === "ceiling" && !kind.linear);
  const cells = ceilingSpots(floor, room, overhead.length, ceiling);
  overhead.forEach(({ n }, i) => (out[n] = { position: cells[i], rotation: 0 }));

  const byLength = [...walls].sort((p, q) => q.len - p.len);
  pick((kind) => kind.linear).forEach(({ kind, n }, i) => {
    const wall = byLength[i % byLength.length];
    const inset = Math.min(CORNER, wall.len / 4);
    const ends = [inset, wall.len - inset].map((along) => seat(wall, along, kind.size, ctx.off).position);
    out[n] = { position: geo.roundPoint(geo.midpoint(ends[0], ends[1])), rotation: 0, path: ends };
  });

  const windows = openings.filter((o) => o.opening.kind === "window");
  const covered = (w) => floor.items.some((i) => i.kind === BLIND && geo.distance(i.position, w.mid) < w.width / 2);
  for (const { kind, n } of widestFirst(pick(isWall))) {
    const z = kind.z ?? 0;
    const window = kind.id === BLIND ? windows.find((w) => !w.used && !covered(w)) : null;
    if (window) {
      window.used = true;
      out[n] = seat(window.wall, geo.projectParam(window.mid, window.wall.a, window.wall.b) * window.wall.len, kind.size, ctx.off);
      ctx.taken.push(boxOf(out[n].position, kind.size, out[n].rotation, z));
      continue;
    }
    out[n] = wallSpot(ctx, kind.size, z, false);
  }

  // Wall kinds leave the wall's free stretches to themselves; furniture may stand below them.

  for (const wall of walls) wall.free = wall.len > 2 * CORNER ? [[CORNER, wall.len - CORNER]] : [];
  for (const { kind, n } of widestFirst(pick((kind) => kind.mount !== "ceiling" && kind.mount !== "wall" && !kind.linear))) {
    out[n] = wallSpot(ctx, kind.size, kind.z ?? 0, true);
  }

  kinds.forEach((kind, n) => {
    if (out[n]) return;
    const z = kind.z ?? 0;
    out[n] = { position: freeSpot(floor, room, kind.size, ctx.taken, z), rotation: 0 };
    ctx.taken.push(boxOf(out[n].position, kind.size, 0, z));
  });
  return out;
}
