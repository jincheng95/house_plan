// Solids that several symbols share.

import { circle, line, rect } from "./kit.js";
import { build, flat, onFront } from "./iso.js";

const RAD = Math.PI / 180;

// A cupboard with its doors on the front. `top` is the worktop's thickness
// and `lip` how far the worktop reaches past the doors. The body stands on a
// kick plate of height `kick` or on legs. `rows` draws drawers in place of
// doors. The last arguments are drawings for the worktop.
export function cupboard(item, env, { top = 25, kick = 0, legs = false, rows = 0, doors = 0, lip = 20 } = {}, ...deco) {
  const [w, d, h] = item.size;
  const base = legs ? Math.min(100, h * 0.2) : Math.min(kick, h * 0.15);
  const slab = Math.min(top, h * 0.1);
  const y = d / 2 - (slab ? Math.min(lip, d * 0.2) : 0);
  const tall = h - slab - base;
  const face = [];
  if (rows) {
    for (let i = 0; i < rows; i += 1) {
      const middle = -tall / 2 + (tall * (i + 0.5)) / rows;
      if (i) face.push(line(-w / 2, middle - tall / rows / 2, w / 2, middle - tall / rows / 2, "hp-l"));
      face.push(circle(0, middle, 12, "hp-k"));
    }
  } else {
    const count = doors || Math.max(1, Math.round(w / 480));
    const grip = Math.min(90, tall * 0.2);
    for (let i = 0; i < count; i += 1) {
      const x = -w / 2 + (w * i) / count;
      if (i) face.push(line(x, -tall / 2, x, tall / 2, "hp-l"));
      const side = i % 2 ? x + 35 : x + w / count - 35;
      face.push(line(side, -grip / 2, side, grip / 2, "hp-l hp-thick"));
    }
  }
  const b = build(env);
  if (legs) {
    for (const sx of [-1, 1]) for (const sy of [-d / 2 + 40, y - 40]) b.box([sx * (w / 2 - 40) - 18, sy - 18, 0], [sx * (w / 2 - 40) + 18, sy + 18, base], "hp-b3");
  } else if (base) {
    b.box([-w / 2, -d / 2, 0], [w / 2, y - Math.min(50, d * 0.1), base], "hp-b3");
  }
  b.box([-w / 2, -d / 2, base], [w / 2, y, h - slab], "hp-b", onFront(env, y, 0, base + tall / 2, face), slab ? null : deco);
  if (slab) b.box([-w / 2, -d / 2, h - slab], [w / 2, d / 2, h], "hp-b1", deco);
  return b.done();
}

// A door that swings on an upright hinge at `x`, `y`. Shut, it runs `len`
// toward +x.
export function swungDoor(b, x, y, len, open, z0, z1, thick = 40) {
  const a = open * 95 * RAD;
  const [dx, dy] = [Math.cos(a), Math.sin(a)];
  const [nx, ny] = [-dy * thick, dx * thick];
  b.extrusion([[x, y], [x + dx * len, y + dy * len], [x + dx * len + nx, y + dy * len + ny], [x + nx, y + ny]], z0, z1, "hp-b1");
}

// A machine whose front door drops forward on a hinge at height `from`. The
// door runs up to height `to`. `face` is the shut front, drawn around its
// middle, and `deco` goes on the worktop.
export function frontLoader(item, state, env, face, { from, to, racks = 0 }, ...deco) {
  const [w, d, h] = item.size;
  const hd = d / 2;
  const tall = to - from;
  const open = state.open > 0.02;
  const inside = [rect(-w * 0.44, h / 2 - to + tall * 0.05, w * 0.88, tall * 0.9, 6, "hp-w")];
  for (let i = 1; i <= racks; i += 1) {
    const y = h / 2 - to + (tall * i) / (racks + 1);
    inside.push(line(-w * 0.42, y, w * 0.42, y, "hp-l"));
  }
  const b = build(env);
  b.box([-w / 2, -hd, 0], [w / 2, hd, h], "hp-b", onFront(env, hd, 0, h / 2, face, open ? inside : null), deco);
  if (open) {
    const a = state.open * 90 * RAD;
    const [out, up] = [Math.sin(a) * tall, Math.cos(a) * tall];
    const x = w * 0.48;
    const door = flat(env, [[-x, hd, from], [x, hd, from], [x, hd + out, from + up], [-x, hd + out, from + up]], "hp-b1");
    b.part([-x, hd, from], [x, hd + out, from + Math.max(up, 1)], door);
  }
  return b.done();
}
