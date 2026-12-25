// Solid shapes for the 3D drawings, in the item's own millimetre frame: x to
// the right, y toward the front, z up from the item's underside.
//
// A symbol's `solid` starts with `build(env)`, adds shapes to it and ends
// with `done()`. The builder paints the shapes in the right order for the
// view, so a symbol lists them in any order it likes. `env` comes from the
// renderer:
//   P(x, y, z)       the point on the screen
//   facing(nx, ny)   positive for a side that faces the viewer
//   shaded(nx, ny)   true for a side turned away from the light

import { s, g, polyPath } from "../lib/svg.js";

const RING = 32;
const EPS = 1e-6;

// Two shapes that overlap by less than this, in millimetres, only touch.

const TOUCH = 0.5;

// Corners sharper than this show as an edge line on an extrusion.

const CREASE = Math.cos((35 * Math.PI) / 180);

const poly = (points, cls) => s("path", { d: polyPath(points), class: cls || null });
const project = (env, points) => points.map((p) => env.P(...p));

// How much a direction points at the viewer. Positive is toward.

function toward(env, [nx, ny, nz]) {
  const rise = env.P(0, 0, 0)[1] - env.P(0, 0, 1)[1];
  return env.facing(nx, ny) * rise + nz * Math.sqrt(Math.max(0, 1 - rise * rise));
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

// --- Outlines ---

// Closed convex outlines as lists of points. A solid that stands reads them
// as x, y. A panel reads them as x, z.

export function oval(rx, ry = rx, cx = 0, cy = 0) {
  return Array.from({ length: RING }, (_, i) => {
    const a = (i / RING) * Math.PI * 2;
    return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry];
  });
}

export function rounded(w, h, r, cx = 0, cy = 0) {
  const k = Math.min(r, w / 2, h / 2);
  const steps = 5;
  const out = [];
  [[1, 1], [-1, 1], [-1, -1], [1, -1]].forEach(([sx, sy], corner) => {
    for (let i = 0; i <= steps; i += 1) {
      const a = ((corner + i / steps) * Math.PI) / 2;
      out.push([cx + sx * (w / 2 - k) + Math.cos(a) * k, cy + sy * (h / 2 - k) + Math.sin(a) * k]);
    }
  });
  return out;
}

// A rectangle standing on `base` whose top is a half circle, or a half oval
// when it is too low for one.
export function arch(w, h, base = 0) {
  const rise = Math.min(w / 2, h);
  const steps = 14;
  const out = [[-w / 2, base], [w / 2, base]];
  for (let i = 0; i <= steps; i += 1) {
    const a = (i / steps) * Math.PI;
    out.push([(Math.cos(a) * w) / 2, base + h - rise + Math.sin(a) * rise]);
  }
  return out;
}

// --- Shapes ---

// Each returns one SVG group. `deco` is drawn on top of the shape.

// A box between two opposite corners. Draws the top and the two near sides.
export function box(env, [x0, y0, z0], [x1, y1, z1], cls = "hp-b", ...deco) {
  const out = [];
  const side = (nx, ny, points) => {
    if (env.facing(nx, ny) <= EPS) return;
    const screen = project(env, points);
    out.push(poly(screen));
    if (env.shaded(nx, ny)) out.push(poly(screen, "hp-shade"));
  };
  side(0, 1, [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]]);
  side(0, -1, [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]]);
  side(1, 0, [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]]);
  side(-1, 0, [[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]]);
  out.push(poly(project(env, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]])));
  return g(cls, out, deco);
}

// A solid between a low outline and a high outline with as many points.
function loft(env, low, z0, high, z1, cls, deco) {
  const n = low.length;
  const [a, b] = [low.map(([x, y]) => env.P(x, y, z0)), high.map(([x, y]) => env.P(x, y, z1))];
  const normals = low.map((p, i) => {
    const j = (i + 1) % n;
    const [ex, ey] = [low[j][0] - p[0] + high[j][0] - high[i][0], low[j][1] - p[1] + high[j][1] - high[i][1]];
    const len = Math.hypot(ex, ey) || 1;
    return [ey / len, -ex / len];
  });
  const seen = normals.map(([nx, ny]) => env.facing(nx, ny) > EPS);
  const dark = [];
  const creases = [];
  for (let i = 0; i < n; i += 1) {
    const j = (i + 1) % n;
    const last = (i + n - 1) % n;
    if (seen[i] && env.shaded(...normals[i])) dark.push(polyPath([a[i], a[j], b[j], b[i]]));
    const turn = normals[i][0] * normals[last][0] + normals[i][1] * normals[last][1];
    if (turn < CREASE && (seen[i] || seen[last])) creases.push(s("line", { x1: a[i][0], y1: a[i][1], x2: b[i][0], y2: b[i][1] }));
  }
  return g(cls || null, poly(hull([...a, ...b])), dark.length ? s("path", { d: dark.join(" "), class: "hp-shade" }) : null, creases, poly(b), deco);
}

// An outline in x, y raised from z0 to z1.
export const extrusion = (env, outline, z0, z1, cls = "hp-b", ...deco) => loft(env, outline, z0, outline, z1, cls, deco);

// A round shape that changes radius from r0 at z0 to r1 at z1.
export const frustum = (env, cx, cy, r0, z0, r1, z1, cls, ...deco) => loft(env, oval(r0, r0, cx, cy), z0, oval(r1, r1, cx, cy), z1, cls, deco);

export const cylinder = (env, cx, cy, r, z0, z1, cls, ...deco) => frustum(env, cx, cy, r, z0, r, z1, cls, ...deco);

// A thin upright body: an outline in x, z between the planes y0 and y1.
export function panel(env, outline, y0, y1, cls = "hp-b", ...deco) {
  const at = (y) => outline.map(([x, z]) => env.P(x, y, z));
  const front = env.facing(0, 1) > 0;
  const near = at(front ? y1 : y0);
  const edgeOn = Math.abs(env.facing(0, 1)) <= EPS;
  const dark = !edgeOn && env.shaded(0, front ? 1 : -1);
  return g(cls, poly(hull([...at(y0), ...at(y1)])), edgeOn ? null : poly(near), dark ? poly(near, "hp-shade") : null, deco);
}

// A round bar from one point to another, in any direction. Its radius runs
// from r0 to r1.
export function tube(env, a, b, r0, r1 = r0, cls = "hp-b", ...deco) {
  const axis = [0, 1, 2].map((i) => b[i] - a[i]);
  const len = Math.hypot(...axis) || 1;
  const [dx, dy, dz] = axis.map((v) => v / len);
  const flat = Math.hypot(dx, dy);
  const u = flat > EPS ? [-dy / flat, dx / flat, 0] : [1, 0, 0];
  const v = [dy * u[2] - dz * u[1], dz * u[0] - dx * u[2], dx * u[1] - dy * u[0]];
  const ring = (c, r) => oval(r).map(([p, q]) => env.P(c[0] + u[0] * p + v[0] * q, c[1] + u[1] * p + v[1] * q, c[2] + u[2] * p + v[2] * q));
  const [low, high] = [ring(a, r0), ring(b, r1)];
  return g(cls, poly(hull([...low, ...high])), poly(toward(env, [dx, dy, dz]) > 0 ? high : low), deco);
}

// A ball of radius r, or a flattened one with half height rz.
export function ball(env, cx, cy, cz, r, rz = r, cls = "hp-b", ...deco) {
  const [x, y] = env.P(cx, cy, cz);
  const rise = env.P(0, 0, 0)[1] - env.P(0, 0, 1)[1];
  const ry = Math.sqrt((rz * rise) ** 2 + r * r * Math.max(0, 1 - rise * rise));
  return g(cls, s("ellipse", { cx: x, cy: y, rx: r, ry }), deco);
}

// The outline of a body that is round about its own axis. `radius(t)` gives
// its radius at the share t of its height h.
export function turnedBody(env, radius, h) {
  const points = [];
  for (let k = 0; k <= 12; k += 1) for (const [x, y] of oval(radius(k / 12))) points.push(env.P(x, y, (h * k) / 12));
  return poly(hull(points));
}

// A flat polygon given as 3D points.
export const flat = (env, points, cls) => poly(project(env, points), cls);

export function stick(env, a, b, cls = "hp-l") {
  const [x1, y1] = env.P(...a);
  const [x2, y2] = env.P(...b);
  return s("line", { x1, y1, x2, y2, class: cls });
}

// The part of one convex screen polygon inside another. Both wind the same way.
function clipTo(points, clip) {
  let out = points;
  for (let i = 0; i < clip.length && out.length; i += 1) {
    const [a, b] = [clip[i], clip[(i + 1) % clip.length]];
    const side = (p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    const input = out;
    out = [];
    input.forEach((p, k) => {
      const q = input[(k + 1) % input.length];
      const [dp, dq] = [side(p), side(q)];
      if (dp >= 0) out.push(p);
      if (dp >= 0 !== dq >= 0) {
        const t = dp / (dp - dq);
        out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
      }
    });
  }
  return out;
}

// A bowl sunk into a top surface at height z. `bottom` is the outline of its
// floor at height z0, seen through the opening.
export function hollow(env, outline, z, bottom, z0, wall = "hp-b3", floor = "hp-glass", ...deco) {
  const rim = outline.map(([x, y]) => env.P(x, y, z));
  const seen = clipTo(bottom.map(([x, y]) => env.P(x, y, z0)), rim);
  return g(null, poly(rim, wall), seen.length > 2 ? poly(seen, floor) : null, deco);
}

// --- Drawings laid on a surface ---

const placed = (o, ux, vx, kids) => g({ transform: `matrix(${[ux[0] - o[0], ux[1] - o[1], vx[0] - o[0], vx[1] - o[1], o[0], o[1]].map((v) => Math.round(v * 1e4) / 1e4).join(" ")})` }, ...kids);

// Kit shapes on the front plane at depth y, centred on x, z. They are drawn
// as seen from the front, with their own y pointing down. Nothing shows when
// the front is turned away.
export function onFront(env, y, x, z, ...kids) {
  return env.facing(0, 1) > EPS ? placed(env.P(x, y, z), env.P(x + 1, y, z), env.P(x, y, z - 1), kids) : null;
}

// The same on the back plane, as seen from behind.
export function onBack(env, y, x, z, ...kids) {
  return env.facing(0, -1) > EPS ? placed(env.P(x, y, z), env.P(x - 1, y, z), env.P(x, y, z - 1), kids) : null;
}

// Kit shapes on a level plane at height z, as seen from above.
export function onTop(env, z, ...kids) {
  return placed(env.P(0, 0, z), env.P(1, 0, z), env.P(0, 1, z), kids);
}

// --- Builder ---

// Which of two parts is painted first: -1 for `a`, 1 for `b`, 0 for either.
// A gap between them along an axis settles it. Parts that overlap keep the
// order they were added in.
function firstOf(a, b, near) {
  let [aFirst, bFirst] = [false, false];
  for (let i = 0; i < 3; i += 1) {
    if (Math.abs(near[i]) <= EPS) continue;
    if (a.max[i] <= b.min[i] + TOUCH) near[i] > 0 ? (aFirst = true) : (bFirst = true);
    else if (b.max[i] <= a.min[i] + TOUCH) near[i] > 0 ? (bFirst = true) : (aFirst = true);
  }
  if (aFirst && bFirst) return 0;
  if (!aFirst && !bFirst) return -1;
  return aFirst ? -1 : 1;
}

function paintParts(env, parts) {
  const near = [env.facing(1, 0), env.facing(0, 1), 1];
  const info = parts.map((part) => ({ ...part, waits: 0, after: [] }));
  for (let i = 0; i < info.length; i += 1) {
    for (let j = i + 1; j < info.length; j += 1) {
      const order = firstOf(info[i], info[j], near);
      if (!order) continue;
      const [first, second] = order < 0 ? [info[i], info[j]] : [info[j], info[i]];
      first.after.push(second);
      second.waits += 1;
    }
  }
  const waiting = [...info];
  const out = [];
  while (waiting.length) {
    const free = waiting.findIndex((part) => part.waits <= 0);
    const [part] = waiting.splice(Math.max(0, free), 1);
    out.push(part.node);
    for (const next of part.after) next.waits -= 1;
  }
  return out;
}

// Collects the shapes of one solid. Every method returns the shape's group,
// so `lit(state, b.cylinder(...))` works. The last arguments are drawings to
// put on that shape.
export function build(env) {
  const parts = [];
  const add = (min, max, node) => {
    parts.push({ min, max, node });
    return node;
  };
  const span = (outline, i) => [Math.min(...outline.map((p) => p[i])), Math.max(...outline.map((p) => p[i]))];

  return {
    box: (a, b, cls, ...deco) => add(a, b, box(env, a, b, cls, ...deco)),

    extrusion(outline, z0, z1, cls, ...deco) {
      const [[x0, x1], [y0, y1]] = [span(outline, 0), span(outline, 1)];
      return add([x0, y0, z0], [x1, y1, z1], extrusion(env, outline, z0, z1, cls, ...deco));
    },

    loft(low, z0, high, z1, cls, ...deco) {
      const all = [...low, ...high];
      const [[x0, x1], [y0, y1]] = [span(all, 0), span(all, 1)];
      return add([x0, y0, z0], [x1, y1, z1], loft(env, low, z0, high, z1, cls, deco));
    },

    frustum(cx, cy, r0, z0, r1, z1, cls, ...deco) {
      const r = Math.max(r0, r1);
      return add([cx - r, cy - r, z0], [cx + r, cy + r, z1], frustum(env, cx, cy, r0, z0, r1, z1, cls, ...deco));
    },

    cylinder: (cx, cy, r, z0, z1, cls, ...deco) => add([cx - r, cy - r, z0], [cx + r, cy + r, z1], cylinder(env, cx, cy, r, z0, z1, cls, ...deco)),

    panel(outline, y0, y1, cls, ...deco) {
      const [[x0, x1], [z0, z1]] = [span(outline, 0), span(outline, 1)];
      return add([x0, y0, z0], [x1, y1, z1], panel(env, outline, y0, y1, cls, ...deco));
    },

    tube(a, b, r0, r1, cls, ...deco) {
      const r = Math.max(r0, r1 ?? r0);
      const len = Math.hypot(...[0, 1, 2].map((i) => b[i] - a[i])) || 1;
      const reach = [0, 1, 2].map((i) => r * Math.sqrt(Math.max(0, 1 - ((b[i] - a[i]) / len) ** 2)));
      const min = [0, 1, 2].map((i) => Math.min(a[i], b[i]) - reach[i]);
      const max = [0, 1, 2].map((i) => Math.max(a[i], b[i]) + reach[i]);
      return add(min, max, tube(env, a, b, r0, r1, cls, ...deco));
    },

    ball: (cx, cy, cz, r, rz = r, cls = "hp-b", ...deco) => add([cx - r, cy - r, cz - rz], [cx + r, cy + r, cz + rz], ball(env, cx, cy, cz, r, rz, cls, ...deco)),

    // Any drawing that fills the space between two corners.
    part: (min, max, node) => add(min, max, node),

    done: (...extra) => g(null, paintParts(env, parts), extra),
  };
}

// --- Common bodies ---

// The solid of a wall device: a shallow plate that carries its own face-on
// drawing. `outline` shapes the plate from its width, height and mid height.
export function plate(front, outline = (w, h, mid) => rounded(w, h, Math.min(w, h) * 0.16, 0, mid)) {
  return (item, state, env) => {
    const [w, d, h] = item.size;
    const face = onFront(env, d / 2, 0, h / 2, front(item, state, { ...env, rotation: 0 }));
    const b = build(env);
    b.panel(outline(w, h, h / 2), -d / 2, d / 2, "hp-b", face);
    return b.done();
  };
}
