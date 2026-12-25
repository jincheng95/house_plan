// Solid shapes for the 3D drawings. Each takes `env.P(x, y, z)`, which maps a
// point in the item's own millimetre frame (z up from its underside) to the
// screen, and `env.facing(nx, ny)`, which is positive for a side that faces
// the viewer.

import { s, g, polyPath } from "../lib/svg.js";

const RING = 20;

function poly(points, cls) {
  return s("path", { d: polyPath(points), class: cls || null });
}

// A box between two opposite corners. Draws the top and the two near sides.
export function box(env, a, b, cls = "hp-b") {
  const [x0, y0, z0] = a;
  const [x1, y1, z1] = b;
  const out = [];
  const side = (nx, ny, pts) => {
    if (env.facing(nx, ny) <= 1e-6) return;
    const screen = pts.map((p) => env.P(...p));
    out.push(poly(screen));
    if (env.shaded(nx, ny)) out.push(poly(screen, "hp-shade"));
  };
  side(0, 1, [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]]);
  side(0, -1, [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]]);
  side(1, 0, [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]]);
  side(-1, 0, [[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]]);
  out.push(poly([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]].map((p) => env.P(...p))));
  return g(cls, out);
}

function ring(env, cx, cy, r, z) {
  const pts = [];
  for (let i = 0; i < RING; i += 1) {
    const a = (i / RING) * Math.PI * 2;
    pts.push(env.P(cx + Math.cos(a) * r, cy + Math.sin(a) * r, z));
  }
  return pts;
}

// The outline around a set of screen points.
export function hull(points) {
  const pts = [...points].sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  if (pts.length < 3) return pts;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => {
    const out = [];
    for (const p of list) {
      while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(pts), ...half(pts.reverse())];
}

// A round shape that changes radius from r0 at z0 to r1 at z1.
export function frustum(env, cx, cy, r0, z0, r1, z1, cls) {
  const low = ring(env, cx, cy, r0, z0);
  const high = ring(env, cx, cy, r1, z1);
  return g(cls || null, poly(hull([...low, ...high])), poly(high, "hp-d"));
}

export const cyl = (env, cx, cy, r, z0, z1, cls) => frustum(env, cx, cy, r, z0, r, z1, cls);

export function disc(env, cx, cy, r, z, cls) {
  return poly(ring(env, cx, cy, r, z), cls);
}

export function stick(env, a, b, cls = "hp-l") {
  const [x1, y1] = env.P(...a);
  const [x2, y2] = env.P(...b);
  return s("line", { x1, y1, x2, y2, class: cls });
}

// A flat polygon given as 3D points.
export function flat(env, points, cls) {
  return poly(points.map((p) => env.P(...p)), cls);
}

// Boxes drawn far to near, so nearer ones cover the ones behind.
export function boxes(env, list) {
  const keyed = list.map((b, i) => ({ b, i, k: env.depth((b[0][0] + b[1][0]) / 2, (b[0][1] + b[1][1]) / 2, 0) + b[0][2] * 1e-3 }));
  keyed.sort((p, q) => p.k - q.k || p.i - q.i);
  return keyed.map(({ b }) => box(env, b[0], b[1], b[2]));
}
