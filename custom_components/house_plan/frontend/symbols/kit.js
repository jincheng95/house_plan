// Drawing shorthand for the symbol modules. Everything is in millimetres
// around 0,0. Tones and strokes come from `hp-` classes:
//   hp-b  body        hp-b1 lighter part    hp-b3 darker part    hp-w  pale part
//   hp-l  outline     hp-d  fine detail     hp-k  solid ink
//   hp-acc / hp-warm / hp-cool / hp-alert   state strokes, with -f for fills
//   hp-lit            a light's body; its fill is the light's own colour

import { s, g, num } from "../lib/svg.js";

export { g };

export const rect = (x, y, w, h, r, cls) => s("rect", { x, y, width: w, height: h, rx: r || null, class: cls });
export const centredRect = (w, h, r, cls) => rect(-w / 2, -h / 2, w, h, r, cls);
export const circle = (cx, cy, r, cls) => s("circle", { cx, cy, r, class: cls });
export const ellipse = (cx, cy, rx, ry, cls) => s("ellipse", { cx, cy, rx, ry, class: cls });
export const line = (x1, y1, x2, y2, cls) => s("line", { x1, y1, x2, y2, class: cls });
export const path = (d, cls) => s("path", { d, class: cls });

// Text that stays upright and a fixed size on screen. x and y are measured
// in the upright frame, so "below" stays below however the item is turned.
export function text(content, x, y, env, cls = "hp-t", px = 10) {
  const size = px / ((env && env.scale) || 0.1);
  const label = s("text", { x, y, "font-size": size, class: cls }, String(content));
  return env && env.rotation ? g({ transform: `rotate(${num(-env.rotation)})` }, label) : label;
}

// A group moved to x, y.
export const at = (x, y, ...kids) => g({ transform: `translate(${num(x)} ${num(y)})` }, ...kids);

// A group turned by `deg` about x, y.
export const turned = (deg, x, y, ...kids) => g({ transform: `rotate(${num(deg)} ${num(x)} ${num(y)})` }, ...kids);

// Path data helpers. All absolute commands.
export const moveTo = (x, y) => `M${num(x)} ${num(y)}`;
export const lineTo = (x, y) => `L${num(x)} ${num(y)}`;
export const quadTo = (cx, cy, x, y) => `Q${num(cx)} ${num(cy)} ${num(x)} ${num(y)}`;
export const curveTo = (x1, y1, x2, y2, x, y) => `C${num(x1)} ${num(y1)} ${num(x2)} ${num(y2)} ${num(x)} ${num(y)}`;
export const arc = (r, x, y, sweep = 1, large = 0) => `A${num(r)} ${num(r)} 0 ${large} ${sweep} ${num(x)} ${num(y)}`;

// The body of a light. Lit, it takes the light's colour at its level.
export function lit(state, shape) {
  shape.setAttribute("class", state.on ? "hp-lit hp-lit-on" : "hp-lit");
  if (state.on && state.color) {
    shape.setAttribute("fill", state.color);
    shape.setAttribute("fill-opacity", num(0.45 + 0.55 * state.level));
  }
  return shape;
}

// Short rays around a lit source, so "on" reads without colour.
export function rays(state, r0, r1, count = 8) {
  if (!state.on) return null;
  let d = "";
  for (let i = 0; i < count; i += 1) {
    const a = ((i + 0.5) / count) * Math.PI * 2;
    d += moveTo(Math.cos(a) * r0, Math.sin(a) * r0) + lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
  }
  return path(d, "hp-ray");
}

// Three short rays leaving a lit lens toward +y.
export function beamTicks(state, y, len, spread) {
  if (!state.on) return null;
  return path([-1, 0, 1].map((i) => moveTo(i * spread, y) + lineTo(i * spread * 1.5, y + len)).join(""), "hp-ray");
}

// Short arcs in the gaps between `blades` turning blades. They show only
// where animation is off, so "running" still reads.
export function motionLines(r, blades) {
  let d = "";
  for (let i = 0; i < blades; i += 1) {
    const mid = -Math.PI / 2 + (Math.PI * (2 * i + 1)) / blades;
    const [a0, a1] = [mid - 0.35, mid + 0.35];
    d += moveTo(Math.cos(a0) * r, Math.sin(a0) * r) + arc(r, Math.cos(a1) * r, Math.sin(a1) * r);
  }
  return path(d, "hp-motion hp-acc");
}

// A dashed ring that turns slowly while a light runs an effect.
export function effectRing(state, r) {
  return state.on && state.effect ? g("hp-spin hp-slow", circle(0, 0, r, "hp-fx")) : null;
}

// A wavy line from x0,y to x1,y. Used for heat, air and water.
export function wave(x0, x1, y, amp, cls, bumps = 3) {
  const step = (x1 - x0) / (bumps * 2);
  let d = moveTo(x0, y);
  for (let i = 0; i < bumps * 2; i += 1) {
    const x = x0 + step * i;
    d += quadTo(x + step / 2, y + (i % 2 ? amp : -amp), x + step, y);
  }
  return path(d, cls);
}

// A wavy line running along y from y0 to y1 at x.
export function waveY(x, y0, y1, amp, cls, bumps = 2) {
  const step = (y1 - y0) / (bumps * 2);
  let d = moveTo(x, y0);
  for (let i = 0; i < bumps * 2; i += 1) {
    const y = y0 + step * i;
    d += quadTo(x + (i % 2 ? amp : -amp), y + step / 2, x, y + step);
  }
  return path(d, cls);
}

// Rows of wavy lines that pulse one after another, drifting toward +y.
export function ripples(x0, x1, y0, gap, count, cls) {
  const out = [];
  for (let i = 0; i < count; i += 1) {
    out.push(g(`hp-pulse hp-n${i % 3}`, wave(x0, x1, y0 + gap * i, gap * 0.28, cls)));
  }
  return out;
}

// Concentric arcs opening toward `deg` (0 = +x). Used for sound and fields.
export function arcs(cx, cy, r0, gap, count, deg, spread, cls) {
  const out = [];
  const a0 = ((deg - spread / 2) * Math.PI) / 180;
  const a1 = ((deg + spread / 2) * Math.PI) / 180;
  for (let i = 0; i < count; i += 1) {
    const r = r0 + gap * i;
    const d = moveTo(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r) + arc(r, cx + Math.cos(a1) * r, cy + Math.sin(a1) * r, 1, spread > 180 ? 1 : 0);
    out.push(g(`hp-pulse hp-n${i % 3}`, path(d, cls)));
  }
  return out;
}

// A pie wedge from 0,0 opening toward +y.
export function wedge(r, spread, cls) {
  const a = (spread / 2) * (Math.PI / 180);
  return path(moveTo(0, 0) + lineTo(-Math.sin(a) * r, Math.cos(a) * r) + arc(r, Math.sin(a) * r, Math.cos(a) * r, 0) + "Z", cls);
}

// A hinged door leaf seen from above. The hinge is at hx,hy; the closed leaf
// runs toward +x for `dir` 1 or -x for -1, and swings out toward +y.
export function leaf(hx, hy, len, open, dir = 1, maxDeg = 95) {
  const a = (open * maxDeg * Math.PI) / 180;
  const ex = hx + dir * Math.cos(a) * len;
  const ey = hy + Math.sin(a) * len;
  return g(
    null,
    path(moveTo(hx + dir * len, hy) + arc(len, ex, ey, dir > 0 ? 1 : 0), "hp-d hp-dash"),
    line(hx, hy, ex, ey, "hp-l hp-thick"),
  );
}

// A door that drops forward, seen from above as a slab in front of the body.
export function dropDoor(w, y, depth, open) {
  return open > 0.02 ? rect(-w / 2, y, w, depth * open, Math.min(12, depth * open * 0.2), "hp-b1") : null;
}

// Marks that show a device's reach, such as a camera's view or a sensor's
// field. They are left out where `env.overlays` is false.
export const overlay = (env, ...kids) => (env && env.overlays === false ? null : kids);

export const corner = (w, h, k = 0.12, max = 80) => Math.min(max, Math.min(w, h) * k);
