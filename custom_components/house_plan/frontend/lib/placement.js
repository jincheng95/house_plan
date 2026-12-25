// Placing and moving things in the 3D view. Pure geometry: which planes the
// pointer can land on, which of them it hits first, and where an item sits
// on the one it hits.
//
// Heights are above the floor in question. A ray comes from `projection.ray`
// and carries `origin` and `toward`, the way to the viewer.
//
// A plane is one of:
//   wall     { kind, room, a, dir, normal, length, height, offset }
//            `normal` points into the room, and the face stands `offset`
//            from the wall's centre line `a` + `dir`
//   floor    { kind, room, z, polygon }
//   ceiling  { kind, room, z, polygon }
//   top      { kind, z, item }

import * as geo from "./geometry.js";
import { facing } from "./layout.js";
import { ceilingAt, mountZ } from "./model.js";
import { STUB } from "./project.js";
import { itemInRoom, placeOf } from "./scope.js";
import { snapToGrid } from "./snap.js";
import { clamp } from "./validate.js";

const EPS = 1e-6;

// A wall seen flatter than this gives no steady height, so a drag on it
// slides along the ground.

const EDGE_ON = 0.15;

// How far an item's back may be from a wall face, and how many degrees its
// front may be off, for the item to count as mounted on that wall.

const SEAT_REACH = 40;
const SEAT_DEGREES = 5;

const REST_REACH = 5;

// Kinds that hang inside a worktop with their rim level with it.

const SUNK = new Set(["fixture.sink", "fixture.kitchen_sink"]);

// The categories whose items carry other things, and the kinds in them that
// have no flat top.

const CARRIERS = new Set(["furniture", "appliance", "fixture"]);
const NO_TOP = new Set([
  "furniture.sofa", "furniture.sectional", "furniture.armchair", "furniture.chair", "furniture.bed", "furniture.rug", "furniture.plant",
  "appliance.vacuum", "fixture.toilet", "fixture.sink", "fixture.kitchen_sink", "fixture.bathtub", "fixture.shower", "fixture.mirror",
]);

const flat = (p) => [p[0], p[1]];
const at = (ray, t) => [0, 1, 2].map((i) => ray.origin[i] + t * ray.toward[i]);

// --- Planes ---

// Where a ray meets the plane through `point`, as `{ point, near }`, or null
// when the ray runs along it. A larger `near` is nearer to the viewer.

export function meet(ray, point, normal) {
  const slope = [0, 1, 2].reduce((sum, i) => sum + ray.toward[i] * normal[i], 0);
  if (Math.abs(slope) < EPS) return null;
  const near = [0, 1, 2].reduce((sum, i) => sum + (point[i] - ray.origin[i]) * normal[i], 0) / slope;
  return { point: at(ray, near), near };
}

export const meetLevel = (ray, z) => meet(ray, [0, 0, z], [0, 0, 1]);

// The wall faces of a room, one per edge, seen from inside.

export function roomFaces(room, height, thickness) {
  return geo.edges(room.polygon).map(([a, b]) => {
    const length = geo.distance(a, b);
    let normal = geo.normal(a, b);
    if (!geo.pointInPolygon(geo.add(geo.midpoint(a, b), geo.scale(normal, 20)), room.polygon)) normal = geo.scale(normal, -1);
    return { kind: "wall", room: room.id, a, dir: geo.scale(geo.sub(b, a), 1 / length), normal, length, height, offset: thickness / 2 };
  });
}

// The faces as a cutaway view draws them: a wall between two rooms is a low stub.

function drawnFaces(floor, rooms, heightOf, thickness) {
  return geo.deriveWalls(floor).flatMap((wall) =>
    rooms.filter((room) => wall.rooms.includes(room.id)).map((room) => {
      const face = roomFaces(room, heightOf(room), thickness).find((f) => {
        const mid = geo.midpoint(wall.a, wall.b);
        return Math.abs(geo.dot(geo.sub(mid, f.a), f.normal)) < 1 && geo.distanceToSegment(mid, f.a, geo.add(f.a, geo.scale(f.dir, f.length))) < 1;
      });
      if (!face) return null;
      return { ...face, a: wall.a, dir: geo.scale(geo.sub(wall.b, wall.a), 1 / geo.distance(wall.a, wall.b)), length: geo.distance(wall.a, wall.b), height: wall.exterior || rooms.length === 1 ? face.height : STUB };
    }),
  ).filter(Boolean);
}

// True for an item that other things can stand on.

export function hasTop(item, kind) {
  return !item.path && CARRIERS.has(kind?.category) && !NO_TOP.has(item.kind);
}

// The planes an item of `kind` may be placed on. A ceiling kind takes the
// ceiling and a floor kind the floor. The rest take the floor, the tops of
// furniture and the wall faces that the viewer sees.
//
// A kind that mounts on walls reaches the whole height of every wall. For the
// others a wall counts as high as it is drawn, so a lowered one does not
// stand in front of the table behind it.

export function targetPlanes(plan, floor, kind, { room = null, projection, cutaway = false, kindOf = () => null } = {}) {
  const rooms = floor.rooms.filter((r) => !room || r.id === room);
  const heightOf = (r) => r.ceiling_height ?? floor.ceiling_height ?? plan.settings.ceiling_height;
  const place = placeOf(kind);
  if (place === "ceiling") return rooms.map((r) => ({ kind: "ceiling", room: r.id, z: heightOf(r), polygon: r.polygon }));
  const ground = rooms.map((r) => ({ kind: "floor", room: r.id, z: 0, polygon: r.polygon }));
  if (place === "floor") return ground;

  const tops = floor.items
    .filter((item) => hasTop(item, kindOf(item.kind)) && itemInRoom(floor, room, item))
    .map((item) => ({ kind: "top", z: item.position[2] + item.size[2], item }));
  const thickness = plan.settings.wall_thickness;
  const whole = kind?.mount === "wall" || !cutaway;
  const faces = whole ? rooms.flatMap((r) => roomFaces(r, heightOf(r), thickness)) : drawnFaces(floor, rooms, heightOf, thickness);
  return [...ground, ...tops, ...faces.filter((f) => projection.facing(...f.normal) > EPS)];
}

// A plan point in an item's own frame.

const inFrame = (item, pt) => geo.rotate(geo.sub(pt, flat(item.position)), -(item.rotation || 0));

// Where the ray lands on one plane, or null when it misses it.

export function hitPlane(ray, plane) {
  if (plane.kind === "wall") {
    const face = geo.add(plane.a, geo.scale(plane.normal, plane.offset));
    const hit = meet(ray, [...face, 0], [...plane.normal, 0]);
    if (!hit) return null;
    const along = geo.dot(geo.sub(hit.point, face), plane.dir);
    const inside = along >= 0 && along <= plane.length && hit.point[2] >= 0 && hit.point[2] <= plane.height;
    return inside ? { ...hit, plane, along } : null;
  }
  const hit = meetLevel(ray, plane.z);
  if (!hit) return null;
  if (plane.kind === "top") {
    const [x, y] = inFrame(plane.item, hit.point);
    return Math.abs(x) <= plane.item.size[0] / 2 && Math.abs(y) <= plane.item.size[1] / 2 ? { ...hit, plane } : null;
  }
  return geo.pointInPolygon(flat(hit.point), plane.polygon) ? { ...hit, plane } : null;
}

// Everything the ray lands on, nearest to the viewer first.

export function hitPlanes(ray, planes) {
  return planes.map((plane) => hitPlane(ray, plane)).filter(Boolean).sort((p, q) => q.near - p.near);
}

// The corners of a wall face or a top in 3D, to mark it. Null for the rest.

export function planeOutline(plane) {
  if (plane.kind === "top") return geo.itemCorners(plane.item).map((p) => [...p, plane.z]);
  if (plane.kind !== "wall") return null;
  const a = geo.add(plane.a, geo.scale(plane.normal, plane.offset));
  const b = geo.add(a, geo.scale(plane.dir, plane.length));
  return [[...a, 0], [...b, 0], [...b, plane.height], [...a, plane.height]];
}

// --- Seating a new item ---

// A length along a wall, kept so that `size` fits between its ends.

const fitAlong = (value, size, length) => (size >= length ? length / 2 : clamp(value, [size / 2, length - size / 2]));

// The spot a new item takes where the pointer landed, as
// `{ at: [x, y], z, rotation }`. `free` (Alt held) turns the grid off.

export function seatOn(hit, kind, size, { plan, floor, free = false }) {
  const { plane, point } = hit;
  const grid = free ? 0 : plan.settings.grid;
  const [w, d, h] = size;

  if (plane.kind === "wall") {
    const along = fitAlong(snapToGrid(hit.along, grid), w, plane.length);
    const on = geo.add(plane.a, geo.scale(plane.dir, along));
    const spot = geo.roundPoint(geo.add(on, geo.scale(plane.normal, plane.offset + d / 2)));
    const top = Math.max(0, ceilingAt(plan, floor, spot) - h);
    return { at: spot, z: clamp(snapToGrid(point[2] - h / 2, grid), [0, top]), rotation: facing(plane.normal) };
  }

  let spot = [snapToGrid(point[0], grid), snapToGrid(point[1], grid)];
  if (plane.kind === "top") {
    const host = plane.item;
    const [x, y] = inFrame(host, spot);
    const keep = (value, own, whole) => (own >= whole ? 0 : clamp(value, [(own - whole) / 2, (whole - own) / 2]));
    spot = geo.add(flat(host.position), geo.rotate([keep(x, w, host.size[0]), keep(y, d, host.size[1])], host.rotation || 0));
    const z = SUNK.has(kind.id) ? Math.max(host.position[2], plane.z - h) : plane.z;
    return { at: geo.roundPoint(spot), z: Math.round(z), rotation: host.rotation || 0 };
  }

  // The grid point nearest the pointer may lie past the wall.

  if (!geo.pointInPolygon(spot, plane.polygon)) spot = geo.roundPoint(point);
  return { at: spot, z: Math.round(mountZ(placeOf(kind) === "free" ? null : kind, h, plane.z)), rotation: 0 };
}

// --- Moving an item ---

// The wall face an item is mounted on, or null.

export function wallOf(plan, floor, item) {
  const room = geo.roomAt(floor, item.position);
  if (!room || item.path) return null;
  const faces = roomFaces(room, ceilingAt(plan, floor, item.position), plan.settings.wall_thickness);
  return (
    faces.find((face) => {
      const from = geo.sub(flat(item.position), face.a);
      const along = geo.dot(from, face.dir);
      const gap = geo.dot(from, face.normal) - face.offset - item.size[1] / 2;
      const turn = Math.abs(((item.rotation - facing(face.normal) + 540) % 360) - 180);
      return along >= 0 && along <= face.length && Math.abs(gap) <= SEAT_REACH && turn <= SEAT_DEGREES;
    }) || null
  );
}

// The heights an item can rest at where it is: the tops under it, and for a
// sink the height that brings its rim level with one.

export function restHeights(floor, item, kindOf = () => null) {
  const out = [];
  for (const other of floor.items) {
    if (other.id === item.id || !hasTop(other, kindOf(other.kind)) || !geo.itemOver(item, other)) continue;
    const top = other.position[2] + other.size[2];
    out.push(top);
    if (SUNK.has(item.kind)) out.push(top - item.size[2]);
  }
  return out;
}

// The plane a selected item is dragged on: the wall face behind a `free`
// item, or null for a level plane at its own height. An item that only
// touches the wall and stands on something stays level.

export function dragWall(plan, floor, item, kind, kindOf) {
  if (placeOf(kind) !== "free") return null;
  const wall = wallOf(plan, floor, item);
  if (!wall || kind.mount === "wall") return wall;
  const z = item.position[2];
  const rests = z <= REST_REACH || restHeights(floor, item, kindOf).some((height) => Math.abs(height - z) <= REST_REACH);
  return rests ? null : wall;
}

// The point a drag holds, on the plane through the item's middle. `level`
// says that a wall is seen edge-on and only the ground can be read.

export function gripPoint(ray, item, wall) {
  const middle = [item.position[0], item.position[1], item.position[2] + item.size[2] / 2];
  const normal = wall && [...wall.normal, 0];
  const steep = wall && Math.abs(geo.dot(flat(ray.toward), wall.normal)) >= EDGE_ON;
  const hit = steep ? meet(ray, middle, normal) : meetLevel(ray, wall ? middle[2] : item.position[2]);
  return { point: hit.point, level: !steep };
}

// The height nearest to `z` that the item may take: a rest height within
// half a step, else the grid. It stays between the floor and the ceiling,
// or where the item is now when that is outside them.

export function snapHeight(z, item, ceiling, { grid = 0, rests = [] } = {}) {
  const now = item.position[2];
  const range = [Math.min(0, now), Math.max(0, now, ceiling - item.size[2])];
  const rest = grid ? rests.filter((r) => Math.abs(r - z) <= Math.max(grid / 2, 10)).sort((p, q) => Math.abs(p - z) - Math.abs(q - z))[0] : undefined;
  return Math.round(clamp(rest ?? snapToGrid(z, grid), range));
}

// Where a drag from `from` to `to` (two grip points) takes the item, as
// `[x, y, z]`. A null `z` leaves the height alone.

export function dragTo(item, wall, from, to, { grid = 0, ceiling, rests = [] }) {
  const delta = [0, 1, 2].map((i) => to.point[i] - from.point[i]);
  const here = flat(item.position);
  if (!wall) return [snapToGrid(here[0] + delta[0], grid), snapToGrid(here[1] + delta[1], grid), null];
  const start = geo.dot(geo.sub(here, wall.a), wall.dir);
  const along = fitAlong(snapToGrid(start + geo.dot(flat(delta), wall.dir), grid), item.size[0], wall.length);
  const spot = geo.roundPoint(geo.add(here, geo.scale(wall.dir, along - start)));
  return [...spot, from.level || to.level ? null : snapHeight(item.position[2] + delta[2], item, ceiling, { grid, rests })];
}

// --- Keyboard ---

// The move for an arrow key `[right, down]` in the 3D view, as millimetres
// `[x, y, z]`. On a wall the arrows run along it and in height. Elsewhere they
// follow the plan axis that lies nearest to the arrow on the screen.

export function arrowMove([right, down], step, projection, wall = null) {
  if (wall) {
    const [rightward] = projection.point(...wall.dir);
    const by = right * step * (rightward < 0 ? -1 : 1);
    return [Math.round(wall.dir[0] * by), Math.round(wall.dir[1] * by), -down * step];
  }
  const [x, y] = geo.rotate([right * step, down * step], -Math.round(projection.yaw / 90) * 90);
  return [Math.round(x) + 0, Math.round(y) + 0, 0];
}
