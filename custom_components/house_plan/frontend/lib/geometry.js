// Plan geometry. Pure functions over points `[x, y]` in millimetres.
// `geometry.py` computes the same answers on the backend.

// Two points closer than this are the same point.

export const EPS = 1;

// An opening belongs to a room whose edge passes this close to its midpoint.

export const OPENING_REACH = 150;

const PARALLEL_SIN = 0.05;

// Rooms that share less floor than this, in mm², do not count as overlapping.

const OVERLAP_SLIVER = 50000;

export const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
export const scale = (a, k) => [a[0] * k, a[1] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
export const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
export const length = (a) => Math.hypot(a[0], a[1]);
export const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const samePoint = (a, b, eps = EPS) => Math.abs(a[0] - b[0]) <= eps && Math.abs(a[1] - b[1]) <= eps;
export const midpoint = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
export const roundPoint = (p) => [Math.round(p[0]), Math.round(p[1])];

// The unit vector at a right angle to `a`-`b`, on its right as drawn (y grows down).

export function normal(a, b) {
  const len = distance(a, b);
  return len ? [-(b[1] - a[1]) / len, (b[0] - a[0]) / len] : [0, 0];
}

// The edges of a polygon as `[a, b]` pairs, closing back to the first point.

export function edges(polygon) {
  return polygon.map((a, i) => [a, polygon[(i + 1) % polygon.length]]);
}

// A point on an edge counts as inside.

export function pointInPolygon(pt, polygon) {
  if (!polygon || polygon.length < 3) return false;
  let inside = false;
  for (const [a, b] of edges(polygon)) {
    if (distanceToSegment(pt, a, b) <= EPS / 2) return true;
    if (a[1] > pt[1] !== b[1] > pt[1] && pt[0] < ((b[0] - a[0]) * (pt[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

function signedArea(polygon) {
  let sum = 0;
  for (const [a, b] of edges(polygon)) sum += cross(a, b);
  return sum / 2;
}

// A whole-millimetre point inside the polygon, as `geometry.interior_point`
// finds it. The centroid is used when it is inside. Otherwise the tries are
// the middles of the stretches a horizontal line cuts through the polygon,
// widest first, at a half, a quarter and three quarters of its height.

export function interiorPoint(polygon) {
  const middle = roundPoint(centroid(polygon));
  const box = bbox(polygon);
  const tries = [middle];
  for (const share of [0.5, 0.25, 0.75]) {
    const y = box.y + Math.round(box.h * share);
    const hits = edges(polygon)
      .filter(([a, b]) => a[1] > y !== b[1] > y)
      .map(([a, b]) => a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1]))
      .sort((p, q) => p - q);
    const spans = [];
    for (let i = 0; i + 1 < hits.length; i += 2) spans.push([hits[i], hits[i + 1]]);
    spans.sort((p, q) => q[1] - q[0] - (p[1] - p[0]));
    for (const [lo, hi] of spans) tries.push([Math.round((lo + hi) / 2), y]);
  }
  return tries.find((pt) => pointInPolygon(pt, polygon)) || middle;
}

// The polygon with every edge moved `by` into it. Corners stay corners. The
// points keep their order and are rounded to whole millimetres.

export function insetPolygon(polygon, by) {
  const n = polygon?.length || 0;
  if (n < 3) return [];
  const turn = signedArea(polygon) > 0 ? 1 : -1;
  const lines = polygon.map((a, i) => {
    const b = polygon[(i + 1) % n];
    const len = distance(a, b) || 1;
    const dir = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    const inward = [-dir[1] * turn, dir[0] * turn];
    return { at: add(a, scale(inward, by)), dir };
  });
  return polygon.map((corner, i) => {
    const [before, after] = [lines[(i + n - 1) % n], lines[i]];
    const den = cross(before.dir, after.dir);
    if (Math.abs(den) < 1e-9) return roundPoint(after.at);
    const k = cross(sub(after.at, before.at), after.dir) / den;
    return roundPoint(add(before.at, scale(before.dir, k)));
  });
}

// The point a fraction of the way along a path, 0 at its start and 1 at its end.

export function pointAlong(path, fraction) {
  const total = pathLength(path);
  let left = Math.min(1, Math.max(0, fraction)) * total;
  for (let i = 1; i < path.length; i += 1) {
    const len = distance(path[i - 1], path[i]);
    if (left <= len || i === path.length - 1) return add(path[i - 1], scale(sub(path[i], path[i - 1]), len ? Math.min(1, left / len) : 0));
    left -= len;
  }
  return path[0];
}

export function polygonArea(polygon) {
  return polygon && polygon.length >= 3 ? Math.abs(signedArea(polygon)) : 0;
}

// The area centroid. A polygon without area answers with the mean of its points.

export function centroid(polygon) {
  if (!polygon?.length) return [0, 0];
  const area = signedArea(polygon);
  if (Math.abs(area) < 1e-9) {
    const sum = polygon.reduce((s, p) => add(s, p), [0, 0]);
    return scale(sum, 1 / polygon.length);
  }
  let x = 0;
  let y = 0;
  for (const [a, b] of edges(polygon)) {
    const k = cross(a, b);
    x += (a[0] + b[0]) * k;
    y += (a[1] + b[1]) * k;
  }
  return [x / (6 * area), y / (6 * area)];
}

export function bbox(points) {
  if (!points?.length) return { x: 0, y: 0, w: 0, h: 0 };
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of points) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

// Where `pt` falls along `a`-`b`: 0 at `a`, 1 at `b`, unclamped.

export function projectParam(pt, a, b) {
  const ab = sub(b, a);
  const len2 = dot(ab, ab);
  return len2 === 0 ? 0 : dot(sub(pt, a), ab) / len2;
}

export function closestOnSegment(pt, a, b) {
  const t = Math.min(1, Math.max(0, projectParam(pt, a, b)));
  return add(a, scale(sub(b, a), t));
}

export function distanceToSegment(pt, a, b) {
  return distance(pt, closestOnSegment(pt, a, b));
}

const turn = (o, a, b) => cross(sub(a, o), sub(b, o));
const between = (pt, a, b) =>
  Math.min(a[0], b[0]) <= pt[0] && pt[0] <= Math.max(a[0], b[0]) && Math.min(a[1], b[1]) <= pt[1] && pt[1] <= Math.max(a[1], b[1]);

// True when the two segments share at least one point.

export function segmentsTouch(a, b, c, d) {
  const [d1, d2, d3, d4] = [turn(c, d, a), turn(c, d, b), turn(a, b, c), turn(a, b, d)];
  if (d1 > 0 !== d2 > 0 && d1 !== 0 && d2 !== 0 && d3 > 0 !== d4 > 0 && d3 !== 0 && d4 !== 0) return true;
  return (d1 === 0 && between(a, c, d)) || (d2 === 0 && between(b, c, d)) || (d3 === 0 && between(c, a, b)) || (d4 === 0 && between(d, a, b));
}

// True when no two edges meet, other than neighbours at their shared corner.
// Neighbours fail when one folds back over the other.

export function isSimple(polygon) {
  const n = polygon.length;
  for (let i = 0; i < n; i++) {
    const [a, b] = [polygon[i], polygon[(i + 1) % n]];
    for (let j = i + 1; j < n; j++) {
      const [c, d] = [polygon[j], polygon[(j + 1) % n]];
      if (j === i + 1 || (i === 0 && j === n - 1)) {
        const [shared, p, q] = j === i + 1 ? [b, a, d] : [a, b, c];
        if (turn(shared, p, q) === 0 && dot(sub(p, shared), sub(q, shared)) > 0) return false;
      } else if (segmentsTouch(a, b, c, d)) return false;
    }
  }
  return true;
}

// The y ranges inside the polygon along the vertical line at `x`.

function spans(polygon, x) {
  const hits = [];
  for (const [a, b] of edges(polygon)) if (a[0] > x !== b[0] > x) hits.push(a[1] + ((x - a[0]) * (b[1] - a[1])) / (b[0] - a[0]));
  hits.sort((p, q) => p - q);
  const out = [];
  for (let i = 0; i + 1 < hits.length; i += 2) out.push([hits[i], hits[i + 1]]);
  return out;
}

// The x where two segments that are not parallel cross, or null.

function crossingX(a, b, c, d) {
  const den = cross(sub(b, a), sub(d, c));
  if (den === 0) return null;
  const t = cross(sub(c, a), sub(d, c)) / den;
  const u = cross(sub(c, a), sub(b, a)) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? a[0] + t * (b[0] - a[0]) : null;
}

// The area two simple polygons share, in mm². The plane is cut into upright
// strips at every corner and crossing; inside a strip no edges cross, so the
// shared height at its middle times its width is exact.

export function overlapArea(one, two) {
  const [p, q] = [bbox(one), bbox(two)];
  if (p.x + p.w <= q.x || q.x + q.w <= p.x || p.y + p.h <= q.y || q.y + q.h <= p.y) return 0;
  const cuts = new Set([...one, ...two].map((pt) => pt[0]));
  for (const [a, b] of edges(one)) {
    for (const [c, d] of edges(two)) {
      const x = crossingX(a, b, c, d);
      if (x !== null) cuts.add(x);
    }
  }
  const xs = [...cuts].sort((a, b) => a - b);
  let total = 0;
  for (let i = 0; i + 1 < xs.length; i++) {
    const mid = (xs[i] + xs[i + 1]) / 2;
    let shared = 0;
    for (const [lo1, hi1] of spans(one, mid)) for (const [lo2, hi2] of spans(two, mid)) shared += Math.max(0, Math.min(hi1, hi2) - Math.max(lo1, lo2));
    total += shared * (xs[i + 1] - xs[i]);
  }
  return total;
}

// True when two rooms share more than a sliver of floor, unless one lies inside the other.

export function roomsClash(one, two) {
  const shared = overlapArea(one, two);
  return shared > OVERLAP_SLIVER && shared < 0.99 * Math.min(polygonArea(one), polygonArea(two));
}

// Pairs of rooms on the floor that overlap: `[[room, room], ...]`.

export function overlappingRooms(floor) {
  const rooms = floor?.rooms || [];
  const out = [];
  for (let i = 0; i < rooms.length; i++) {
    for (let j = i + 1; j < rooms.length; j++) if (roomsClash(rooms[i].polygon, rooms[j].polygon)) out.push([rooms[i], rooms[j]]);
  }
  return out;
}

function parallel(a, b, c, d) {
  const u = sub(b, a);
  const v = sub(d, c);
  const len = length(u) * length(v);
  return len > 0 && Math.abs(cross(u, v)) / len <= PARALLEL_SIN;
}

const gcd = (a, b) => {
  [a, b] = [Math.abs(a), Math.abs(b)];
  while (b) [a, b] = [b, a % b];
  return a;
};

const pointOrder = (p, q) => p[0] - q[0] || p[1] - q[1];

// Every room edge, cut at the ends of other edges on the same line. Equal
// pieces merge, and a piece two rooms use is interior. Lines match exactly on
// whole millimetres. Walls come sorted by `a`, then `b`, with `a` the lower
// end and `rooms` in floor order.

export function deriveWalls(floor) {
  const lines = new Map();
  const rooms = floor?.rooms || [];
  for (const room of rooms) {
    for (const [p, q] of edges(room.polygon || [])) {
      const [a, b] = [roundPoint(p), roundPoint(q)];
      let [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      if (!dx && !dy) continue;
      const k = gcd(dx, dy);
      [dx, dy] = [dx / k, dy / k];
      if (dx < 0 || (dx === 0 && dy < 0)) [dx, dy] = [-dx, -dy];
      const key = `${dx},${dy},${dx * a[1] - dy * a[0]}`;
      if (!lines.has(key)) lines.set(key, { spans: [], points: new Map() });
      const line = lines.get(key);
      const [ta, tb] = [dx * a[0] + dy * a[1], dx * b[0] + dy * b[1]];
      line.points.set(ta, a);
      line.points.set(tb, b);
      line.spans.push([Math.min(ta, tb), Math.max(ta, tb), room.id]);
    }
  }
  const order = new Map(rooms.map((room, n) => [room.id, n]));
  const walls = [];
  for (const { spans, points } of lines.values()) {
    const cuts = [...new Set(spans.flatMap(([lo, hi]) => [lo, hi]))].sort((x, y) => x - y);
    for (let i = 0; i < cuts.length - 1; i++) {
      const [lo, hi] = [cuts[i], cuts[i + 1]];
      const ids = [...new Set(spans.filter(([sLo, sHi]) => sLo <= lo && hi <= sHi).map((span) => span[2]))].sort((x, y) => order.get(x) - order.get(y));
      if (ids.length) walls.push({ a: [...points.get(lo)], b: [...points.get(hi)], rooms: ids, exterior: ids.length < 2 });
    }
  }
  return walls.sort((v, w) => pointOrder(v.a, w.a) || pointOrder(v.b, w.b));
}

// The smallest room that holds the point, so a room drawn inside another wins.

export function roomAt(floor, pt) {
  let best = null;
  let bestArea = Infinity;
  for (const room of floor?.rooms || []) {
    if (!pointInPolygon(pt, room.polygon)) continue;
    const area = polygonArea(room.polygon);
    if (area < bestArea) [best, bestArea] = [room, area];
  }
  return best;
}

// The wall nearest to the point, as `{ wall, point, distance }` with the
// closest point on it, or null when none is within `reach`. Walls are
// `{ a, b }`. Of two walls at the same distance the longer one wins.

export function nearestWall(pt, walls, reach = Infinity) {
  let best = null;
  for (const wall of walls || []) {
    const point = closestOnSegment(pt, wall.a, wall.b);
    const d = distance(pt, point);
    if (d > reach) continue;
    const longer = best && d <= best.distance + EPS && distance(wall.a, wall.b) > distance(best.wall.a, best.wall.b);
    if (!best || d < best.distance - EPS || longer) best = { wall, point, distance: d };
  }
  return best;
}

// Every room edge on the floor as `{ a, b, room }`.

export function roomEdges(floor) {
  return (floor?.rooms || []).flatMap((room) => edges(room.polygon || []).map(([a, b]) => ({ a, b, room: room.id })));
}

export function zoneAt(room, pt) {
  return (room?.zones || []).find((zone) => pointInPolygon(pt, zone.polygon)) || null;
}

// True when the opening sits on the edge `a`-`b`: near its midpoint and parallel.

export function onEdge(opening, mid, a, b) {
  return distanceToSegment(mid, a, b) <= OPENING_REACH && parallel(a, b, opening.a, opening.b);
}

// Rooms with an edge near the opening's midpoint and parallel to it.

export function openingRooms(floor, opening) {
  const mid = midpoint(opening.a, opening.b);
  const out = [];
  for (const room of floor?.rooms || []) {
    const hit = edges(room.polygon || []).some(([a, b]) => onEdge(opening, mid, a, b));
    if (hit) out.push(room.id);
  }
  return out;
}

// Total length of an open path of 2D or 3D points.

export function pathLength(path) {
  let sum = 0;
  for (let i = 1; i < (path?.length || 0); i++) {
    sum += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1], (path[i][2] || 0) - (path[i - 1][2] || 0));
  }
  return sum;
}

// Rotates `pt` about `centre` by `deg`, clockwise on screen (y grows down).

export function rotate(pt, deg, centre = [0, 0]) {
  const r = (deg * Math.PI) / 180;
  const [x, y] = sub(pt, centre);
  return [centre[0] + x * Math.cos(r) - y * Math.sin(r), centre[1] + x * Math.sin(r) + y * Math.cos(r)];
}

// The four corners of an item's footprint, in plan space.

export function itemCorners(item) {
  const [w, d] = item.size;
  const c = [item.position[0], item.position[1]];
  return [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map((p) => rotate(add(c, p), item.rotation || 0, c));
}

// True when the middle of `item` is over the footprint of `other`.

export function itemOver(item, other) {
  const [x, y] = rotate(sub([item.position[0], item.position[1]], [other.position[0], other.position[1]]), -(other.rotation || 0));
  return Math.abs(x) <= other.size[0] / 2 && Math.abs(y) <= other.size[1] / 2;
}

// --- Clearances ---

// The sides of an item's box in its own frame, before rotation. The front
// faces local +y.

export const SIDES = { left: [-1, 0], right: [1, 0], back: [0, -1], front: [0, 1] };

// The stretch of the segment `a`-`b` whose second coordinate lies strictly
// within `half` of zero, or null. A segment that only touches the limit is out.

function clipToStrip(a, b, half) {
  const [lo, hi] = [Math.min(a[1], b[1]), Math.max(a[1], b[1])];
  const inset = Math.min(EPS, half / 2);
  if (hi <= -half + inset || lo >= half - inset) return null;
  if (hi === lo) return [a, b];
  const at = (y) => {
    const t = Math.min(1, Math.max(0, (y - a[1]) / (b[1] - a[1])));
    return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
  };
  return a[1] < b[1] ? [at(-half), at(half)] : [at(half), at(-half)];
}

// The gap from each side of an item's box to the nearest wall, along the
// item's own axes: `{ left, right, back, front }`, each `{ side, gap, from, to }`
// or null where no wall lies that way. `from` is on the box and `to` on the
// wall. The gap is negative where the box reaches past the wall.
//
// The edges of `room` and `walls` (`{ a, b }`) are the walls, which have no
// width. `face` moves every wall that far towards the item, for a caller
// that gives its walls a depth. `walls` alone serve an item outside every
// room.

export function clearances(item, room, walls = [], { face = 0 } = {}) {
  const centre = [item.position[0], item.position[1]];
  const turn = item.rotation || 0;
  const lines = [...(room ? edges(room.polygon) : []), ...(walls || []).map((wall) => [wall.a, wall.b])];
  const local = lines.map((line) => line.map((p) => rotate(sub(p, centre), -turn)));
  const plan = (p) => add(centre, rotate(p, turn));
  const out = {};

  for (const [side, [dx, dy]] of Object.entries(SIDES)) {
    const reach = (dx ? item.size[0] : item.size[1]) / 2;
    const half = (dx ? item.size[1] : item.size[0]) / 2;

    // Along the side's direction first, across it second.

    const seen = ([x, y]) => [x * dx + y * dy, x * -dy + y * dx];
    const back = ([along, across]) => [along * dx - across * dy, along * dy + across * dx];
    let best = null;
    for (const [a, b] of local) {
      const piece = clipToStrip(seen(a), seen(b), half);
      if (!piece) continue;
      const [near, far] = piece[0][0] <= piece[1][0] ? piece : [piece[1], piece[0]];
      if (near[0] <= 0) continue;
      const level = far[0] - near[0] < EPS / 2;
      const [lo, hi] = [Math.min(near[1], far[1]), Math.max(near[1], far[1])];
      const across = level ? Math.min(Math.min(hi, half), Math.max(Math.max(lo, -half), 0)) : near[1];
      const closer = !best || near[0] < best.along - EPS / 2 || (near[0] < best.along + EPS / 2 && Math.abs(across) < Math.abs(best.across));
      if (closer) best = { along: near[0], across };
    }
    out[side] = best && { side, gap: Math.round(best.along - face - reach), from: plan(back([reach, best.across])), to: plan(back([best.along - face, best.across])) };
  }
  return out;
}

// Where an item's centre goes so that its box sits flush on the wall faces
// near it: `[x, y]`. A side within `reach` of a face moves onto it, and a
// side that reaches into a wall comes out. Of two opposite sides, the nearer
// one wins. `room`, `walls` and `face` are as `clearances` takes them.

export function flushTo(item, room, walls = [], { face = 0, reach = 0 } = {}) {
  const turn = item.rotation || 0;
  let at = [item.position[0], item.position[1]];
  for (const pair of [["left", "right"], ["back", "front"]]) {
    const gaps = clearances({ ...item, position: at }, room, walls, { face });
    const close = pair.map((side) => gaps[side]).filter((g) => g && g.gap <= reach);
    const near = close.sort((p, q) => Math.abs(p.gap) - Math.abs(q.gap))[0];
    if (!near || !near.gap) continue;
    const way = rotate(SIDES[near.side], turn);

    // A half millimetre rounds towards the wall, so the gap reads zero.

    const whole = (v, w) => (w > 0.5 ? Math.ceil(v - 1e-6) : w < -0.5 ? Math.floor(v + 1e-6) : Math.round(v));
    at = add(at, scale(way, near.gap)).map((v, axis) => whole(v, way[axis]));
  }
  return at;
}

// --- Union and difference ---

// How far to either side of an edge the inside test looks, in millimetres.

const SIDE_STEP = 0.02;
const pointKey = (p) => `${Math.round(p[0] * 1000)},${Math.round(p[1] * 1000)}`;

// Even-odd test without the allowance `pointInPolygon` makes for edges.

function strictlyInside(pt, polygon) {
  let inside = false;
  for (const [a, b] of edges(polygon)) {
    if (a[1] > pt[1] !== b[1] > pt[1] && pt[0] < ((b[0] - a[0]) * (pt[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

// The edge `a`-`b` cut wherever an edge of `others` meets it.

function cutEdge(a, b, others) {
  const along = sub(b, a);
  const cuts = new Set([0, 1]);
  const len = length(along);
  const add01 = (t) => t * len > 1e-3 && (1 - t) * len > 1e-3 && cuts.add(t);
  for (const [c, d] of others) {
    const den = cross(along, sub(d, c));
    if (Math.abs(den) > 1e-9 * len * distance(c, d)) {
      const t = cross(sub(c, a), sub(d, c)) / den;
      const u = cross(sub(c, a), along) / den;
      if (u >= -1e-9 && u <= 1 + 1e-9) add01(t);
    } else for (const p of [c, d]) if (distanceToSegment(p, a, b) < 1e-3) add01(projectParam(p, a, b));
  }
  const ts = [...cuts].sort((x, y) => x - y);
  return ts.slice(1).map((t, i) => [add(a, scale(along, ts[i])), add(a, scale(along, t))]);
}

// Drops corners that lie on the straight line between their neighbours.

function dropStraight(polygon) {
  let pts = polygon.filter((p, i) => !samePoint(p, polygon[(i + 1) % polygon.length], 0));
  for (let i = 0; pts.length > 3 && i < pts.length; ) {
    const [a, b, c] = [pts[(i + pts.length - 1) % pts.length], pts[i], pts[(i + 1) % pts.length]];
    if (Math.abs(cross(sub(b, a), sub(c, b))) <= 0.5 * distance(a, c)) pts = pts.filter((_, n) => n !== i);
    else i += 1;
  }
  return pts;
}

// Joins directed edges into closed loops. Where several edges leave one
// corner, the sharpest turn toward the inside is taken, so shapes that meet
// at a corner only come out as separate loops.

function chain(pieces) {
  const from = new Map();
  for (const piece of pieces) {
    const key = pointKey(piece[0]);
    if (!from.has(key)) from.set(key, []);
    from.get(key).push(piece);
  }
  const take = (list, piece) => list.splice(list.indexOf(piece), 1);
  const loops = [];
  for (const start of pieces) {
    const list = from.get(pointKey(start[0]));
    if (!list.includes(start)) continue;
    take(list, start);
    const loop = [start[0]];
    let piece = start;
    while (pointKey(piece[1]) !== pointKey(start[0])) {
      const next = from.get(pointKey(piece[1]));
      if (!next?.length) return null;
      const dir = sub(piece[1], piece[0]);
      const angle = (q) => Math.atan2(cross(dir, sub(q[1], q[0])), dot(dir, sub(q[1], q[0])));
      const best = next.reduce((p, q) => (angle(q) > angle(p) ? q : p));
      take(next, best);
      loop.push(best[0]);
      piece = best;
    }
    loops.push(loop);
  }
  return loops;
}

// The outline of every point for which `keep(inOne, inTwo)` holds, as
// `{ outers, holes }`: lists of polygons in whole millimetres.

function combine(one, two, keep) {
  const pieces = new Map();
  for (const [mine, theirs] of [[one, two], [two, one]]) {
    const others = edges(theirs);
    for (const [a, b] of edges(mine)) {
      if (samePoint(a, b, 0)) continue;
      for (const [p, q] of cutEdge(a, b, others)) {
        const step = scale(normal(p, q), SIDE_STEP);
        const mid = midpoint(p, q);
        const kept = (pt) => keep(strictlyInside(pt, one), strictlyInside(pt, two));
        const [right, left] = [kept(add(mid, step)), kept(sub(mid, step))];
        if (right === left) continue;
        const piece = right ? [p, q] : [q, p];
        pieces.set(`${pointKey(piece[0])}|${pointKey(piece[1])}`, piece);
      }
    }
  }
  const loops = chain([...pieces.values()]) || [];
  const out = { outers: [], holes: [] };
  for (const loop of loops) {
    const clean = dropStraight(loop.map(roundPoint));
    if (clean.length < 3 || polygonArea(clean) < 1) continue;
    (signedArea(loop) > 0 ? out.outers : out.holes).push(clean);
  }
  return out;
}

// The floor covered by either polygon. Two shapes that share no edge and no
// floor come back as two outers.

export const polygonUnion = (one, two) => combine(one, two, (a, b) => a || b);

// The floor of `one` that `two` does not cover.

export const polygonDifference = (one, two) => combine(one, two, (a, b) => a && !b);
