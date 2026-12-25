// Snapping for the editor. A point snaps to the first of these that is in
// reach: a corner, an edge, alignment with a corner, the grid.
//
// A snap context is `{ grid, corners: [[x, y]], edges: [[a, b]], tolerance, off }`.
// `tolerance` is in millimetres; the editor derives it from the zoom. `off`
// (Alt held) returns the point rounded to whole millimetres.

import { closestOnSegment, distance, projectParam, roundPoint as round } from "./geometry.js";

export { nearestWall } from "./geometry.js";

const GUIDE_REACH = 1e5;

export function snapToGrid(value, grid) {
  return grid > 0 ? Math.round(value / grid) * grid : Math.round(value);
}

function nearestCorner(pt, corners, tolerance) {
  let best = null;
  let bestD = tolerance;
  for (const c of corners || []) {
    const d = distance(pt, c);
    if (d <= bestD) [best, bestD] = [c, d];
  }
  return best;
}

// The nearest value on one axis among the corners, within tolerance.

function nearestOnAxis(value, corners, axis, tolerance) {
  let best = null;
  let bestD = tolerance;
  for (const c of corners || []) {
    const d = Math.abs(c[axis] - value);
    if (d <= bestD) [best, bestD] = [c, d];
  }
  return best;
}

const guideX = (x, a, b) => ({ a: [x, Math.min(a, b)], b: [x, Math.max(a, b)] });
const guideY = (y, a, b) => ({ a: [Math.min(a, b), y], b: [Math.max(a, b), y] });

export function snapPoint(pt, ctx = {}) {
  const { grid = 0, corners = [], edges = [], tolerance = 0, off = false } = ctx;
  if (off) return { point: round(pt), kind: null, guides: [] };

  const corner = nearestCorner(pt, corners, tolerance);
  if (corner) return { point: round(corner), kind: "corner", guides: [] };

  let edge = null;
  let edgeD = tolerance;
  for (const [a, b] of edges) {
    const on = closestOnSegment(pt, a, b);
    const d = distance(pt, on);
    if (d <= edgeD) [edge, edgeD] = [{ a, b, on }, d];
  }
  if (edge) {
    let on = edge.on;

    // Along a straight wall the free axis still lands on the grid.

    const vertical = Math.abs(edge.a[0] - edge.b[0]) < 1;
    const level = Math.abs(edge.a[1] - edge.b[1]) < 1;
    if (vertical || level) {
      const axis = vertical ? 1 : 0;
      const snapped = [...on];
      snapped[axis] = snapToGrid(on[axis], grid);
      const t = projectParam(snapped, edge.a, edge.b);
      if (t >= 0 && t <= 1) on = snapped;
    }
    return { point: round(on), kind: "edge", guides: [{ a: edge.a, b: edge.b }] };
  }

  const alignX = nearestOnAxis(pt[0], corners, 0, tolerance);
  const alignY = nearestOnAxis(pt[1], corners, 1, tolerance);
  const point = [alignX ? alignX[0] : snapToGrid(pt[0], grid), alignY ? alignY[1] : snapToGrid(pt[1], grid)];
  const guides = [];
  if (alignX) guides.push(guideX(alignX[0], alignX[1], point[1]));
  if (alignY) guides.push(guideY(alignY[1], alignY[0], point[0]));
  return { point: round(point), kind: alignX || alignY ? "align" : grid > 0 ? "grid" : null, guides };
}

// Snaps a moving shape. `points` are its own corners before the move; the
// answer is the corrected delta. The first point is the one the grid holds.

export function snapDelta(points, delta, ctx = {}) {
  const { grid = 0, corners = [], tolerance = 0, off = false } = ctx;
  if (off || !points.length) return { delta: round(delta), kind: null, guides: [] };
  const moved = points.map((p) => [p[0] + delta[0], p[1] + delta[1]]);

  let best = null;
  let bestD = tolerance;
  for (const p of moved) {
    const c = nearestCorner(p, corners, bestD);
    if (c) [best, bestD] = [[c[0] - p[0], c[1] - p[1]], distance(p, c)];
  }
  if (best) return { delta: round([delta[0] + best[0], delta[1] + best[1]]), kind: "corner", guides: [] };

  const out = [...delta];
  const guides = [];
  let aligned = false;
  for (const axis of [0, 1]) {
    let fix = null;
    let fixD = tolerance;
    let hit = null;
    for (const p of moved) {
      const c = nearestOnAxis(p[axis], corners, axis, fixD);
      if (c) [fix, fixD, hit] = [c[axis] - p[axis], Math.abs(c[axis] - p[axis]), { c, p }];
    }
    if (fix !== null) {
      out[axis] += fix;
      aligned = true;
      const other = 1 - axis;
      guides.push(axis === 0 ? guideX(hit.c[0], hit.c[other], hit.p[other]) : guideY(hit.c[1], hit.c[other], hit.p[other]));
    } else {
      out[axis] = snapToGrid(points[0][axis] + delta[axis], grid) - points[0][axis];
    }
  }
  return { delta: round(out), kind: aligned ? "align" : grid > 0 ? "grid" : null, guides };
}

// Pulls `pt` so that the line from `last` runs level, upright, or square to
// the line before it (`before` to `last`), when it is within `within` degrees
// of doing so.

export function snapSquare(pt, last, before = null, { grid = 0, within = 6 } = {}) {
  if (!last) return null;
  const line = [pt[0] - last[0], pt[1] - last[1]];
  const len = Math.hypot(line[0], line[1]);
  if (!len) return null;
  const axes = [[1, 0], [0, 1]];
  const run = before && [last[0] - before[0], last[1] - before[1]];
  const runLen = run && Math.hypot(run[0], run[1]);
  if (runLen) axes.push([run[0] / runLen, run[1] / runLen], [-run[1] / runLen, run[0] / runLen]);
  let best = null;
  for (const axis of axes) {
    const along = line[0] * axis[0] + line[1] * axis[1];
    const off = Math.abs(line[0] * axis[1] - line[1] * axis[0]);
    const angle = (Math.asin(Math.min(1, off / len)) * 180) / Math.PI;
    if (angle <= within && (!best || angle < best.angle - 1e-6)) best = { angle, axis, along };
  }
  if (!best) return null;
  const { axis } = best;
  const step = axis[0] === 0 || axis[1] === 0 ? grid : 0;
  const along = step ? snapToGrid(best.along, step) : best.along;
  return round([last[0] + axis[0] * along, last[1] + axis[1] * along]);
}

// Turns snap to multiples of `step` when within `within` degrees of one.

export function snapAngle(deg, { step = 90, within = 8, off = false } = {}) {
  const norm = ((deg % 360) + 360) % 360;
  if (off) return Math.round(norm) % 360;
  const near = Math.round(norm / step) * step;
  return (Math.abs(near - norm) <= within ? near : Math.round(norm)) % 360;
}

// A guide stretched to the edges of the view, for drawing.

export function extendGuide(guide) {
  const level = guide.a[1] === guide.b[1];
  return level ? { a: [-GUIDE_REACH, guide.a[1]], b: [GUIDE_REACH, guide.a[1]] } : { a: [guide.a[0], -GUIDE_REACH], b: [guide.a[0], GUIDE_REACH] };
}
