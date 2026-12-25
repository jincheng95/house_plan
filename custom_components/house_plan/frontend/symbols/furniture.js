// Furniture seen from above. The front faces +y, so a sofa's back and a
// bed's headboard sit at -y. Furniture has no states.

import { g, rect, centredRect, circle, line, path, moveTo, lineTo, quadTo, corner } from "./kit.js";
import { build, flat, stick, rounded, onFront } from "./iso.js";
import { cupboard } from "./bodies.js";

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

// Arm width and back depth shared by the seating symbols.
function seating(w, d) {
  return { arm: clamp(w * 0.09, 90, 200), back: clamp(d * 0.24, 140, 240) };
}

function sofaTop(w, d) {
  const hw = w / 2;
  const hd = d / 2;
  const { arm, back } = seating(w, d);
  const seats = Math.max(1, Math.round((w - arm * 2) / 720));
  const cw = (w - arm * 2) / seats;
  const cushions = [];
  for (let i = 0; i < seats; i += 1) cushions.push(rect(-hw + arm + cw * i, -hd + back, cw, d - back, 50, "hp-b1"));
  return g(
    null,
    centredRect(w, d, 70, "hp-b3"),
    cushions,
    rect(-hw, -hd, w, back, 60, "hp-b"),
    rect(-hw, -hd + back * 0.4, arm, d - back * 0.4, arm * 0.4, "hp-b"),
    rect(hw - arm, -hd + back * 0.4, arm, d - back * 0.4, arm * 0.4, "hp-b"),
  );
}

const FOOT = 60;
const MATTRESS = 560;

// Short square feet under a body.
function feet(b, points) {
  for (const [x, y] of points) b.box([x - 22, y - 22, 0], [x + 22, y + 22, FOOT], "hp-b3");
}

// Seat cushions between two arms, in front of an upright back.
function sofaSolid(item, state, env) {
  const [w, d, h] = item.size;
  const hw = w / 2;
  const hd = d / 2;
  const { arm, back } = seating(w, d);
  const seats = Math.max(1, Math.round((w - arm * 2) / 720));
  const cw = (w - arm * 2) / seats;
  const b = build(env);
  for (let i = 0; i < seats; i += 1) b.box([-hw + arm + cw * i, -hd + back, FOOT], [-hw + arm + cw * (i + 1), hd, h * 0.5], "hp-b1");
  b.box([-hw, -hd, FOOT], [hw, -hd + back, h], "hp-b");
  for (const x of [-hw, hw - arm]) b.box([x, -hd + back, FOOT], [x + arm, hd, h * 0.7], "hp-b");
  feet(b, [[-hw + 60, -hd + 60], [hw - 60, -hd + 60], [-hw + 60, hd - 60], [hw - 60, hd - 60]]);
  return b.done();
}

export const sofa = {
  top: (item) => sofaTop(item.size[0], item.size[1]),

  solid: sofaSolid,
};

export const armchair = {
  top: (item) => sofaTop(item.size[0], item.size[1]),

  solid: sofaSolid,
};

export const sectional = {
  top(item) {
    const [w, d] = item.size;
    const hw = w / 2;
    const hd = d / 2;
    const { arm, back } = seating(w, 950);
    const md = Math.min(d * 0.6, 980);
    const run = w - arm - md;
    const seats = Math.max(1, Math.round(run / 720));
    const cw = run / seats;
    const cushions = [];
    for (let i = 0; i < seats; i += 1) cushions.push(rect(-hw + arm + cw * i, -hd + back, cw, md - back, 50, "hp-b1"));
    return g(
      null,
      path(moveTo(-hw, -hd) + lineTo(hw, -hd) + lineTo(hw, hd) + lineTo(hw - md, hd) + lineTo(hw - md, -hd + md) + lineTo(-hw, -hd + md) + "Z", "hp-b3"),
      cushions,
      rect(hw - md, -hd + back, md - back, md - back, 50, "hp-b1"),
      rect(hw - md, -hd + md, md - back, d - md, 50, "hp-b1"),
      rect(-hw, -hd, w, back, 60, "hp-b"),
      rect(hw - back, -hd, back, d, 60, "hp-b"),
      rect(-hw, -hd + back * 0.4, arm, md - back * 0.4, arm * 0.4, "hp-b"),
    );
  },

  solid(item, state, env) {
    const [w, d, h] = item.size;
    const hw = w / 2;
    const hd = d / 2;
    const { arm, back } = seating(w, 950);
    const md = Math.min(d * 0.6, 980);
    const seat = h * 0.5;
    const run = w - arm - md;
    const seats = Math.max(1, Math.round(run / 720));
    const cw = run / seats;
    const b = build(env);
    for (let i = 0; i < seats; i += 1) b.box([-hw + arm + cw * i, -hd + back, FOOT], [-hw + arm + cw * (i + 1), -hd + md, seat], "hp-b1");
    b.box([hw - md, -hd + back, FOOT], [hw - back, -hd + md, seat], "hp-b1");
    b.box([hw - md, -hd + md, FOOT], [hw - back, hd, seat], "hp-b1");
    b.box([-hw, -hd, FOOT], [hw, -hd + back, h], "hp-b");
    b.box([hw - back, -hd + back, FOOT], [hw, hd, h], "hp-b");
    b.box([-hw, -hd + back, FOOT], [-hw + arm, -hd + md, h * 0.7], "hp-b");
    feet(b, [[-hw + 60, -hd + 60], [hw - 60, -hd + 60], [-hw + 60, -hd + md - 60], [hw - md + 60, hd - 60], [hw - 60, hd - 60]]);
    return b.done();
  },
};

export const bed = {
  top(item) {
    const [w, d] = item.size;
    const hw = w / 2;
    const hd = d / 2;
    const head = clamp(d * 0.05, 50, 110);
    const pillows = w > 1100 ? 2 : 1;
    const pw = (w - 60 - 60 * pillows) / pillows;
    const ph = clamp(d * 0.17, 250, 400);
    const fold = -hd + head + ph + 110;
    return g(
      null,
      rect(-hw, -hd, w, head, 20, "hp-b3"),
      rect(-hw + 15, -hd + head, w - 30, d - head, 50, "hp-w"),
      [...Array(pillows)].map((_, i) => rect(-hw + 60 + (pw + 60) * i, -hd + head + 50, pw, ph, 70, "hp-b1")),
      rect(-hw + 15, fold, w - 30, hd - fold, 50, "hp-b"),
      rect(-hw + 15, fold, w - 30, d * 0.08, 30, "hp-b1"),
    );
  },

  // The height is the headboard's. The mattress top sits at usual seat
  // height below it, or just under the top of a low bed.
  solid(item, state, env) {
    const [w, d, h] = item.size;
    const hw = w / 2;
    const hd = d / 2;
    const head = clamp(d * 0.05, 50, 110);
    const pillows = w > 1100 ? 2 : 1;
    const pw = (w - 60 - 60 * pillows) / pillows;
    const top = Math.min(MATTRESS, h * 0.8);
    const frame = top * 0.5;
    const fold = -hd + head + 480;
    const b = build(env);
    b.box([-hw, -hd, 0], [hw, -hd + head, h], "hp-b3");
    b.box([-hw + 15, -hd + head, 0], [hw - 15, hd, frame], "hp-b3");
    b.box([-hw + 15, -hd + head, frame], [hw - 15, fold, top], "hp-w");
    b.box([-hw + 10, fold, frame], [hw - 10, hd, top + 15], "hp-b");
    for (let i = 0; i < pillows; i += 1) {
      const x = -hw + 60 + (pw + 60) * i;
      b.extrusion(rounded(pw, 350, 70, x + pw / 2, -hd + head + 215), top, Math.min(h, top + 90), "hp-b1");
    }
    return b.done();
  },
};

// A slab on four legs.
function tableSolid(item, state, env) {
  const [w, d, h] = item.size;
  const slab = Math.min(40, h * 0.1);
  const leg = Math.min(70, w * 0.08) / 2;
  const [x, y] = [w / 2 - Math.min(60, w * 0.06) - leg, d / 2 - Math.min(60, d * 0.08) - leg];
  const b = build(env);
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.box([sx * x - leg, sy * y - leg, 0], [sx * x + leg, sy * y + leg, h - slab], "hp-b3");
  b.extrusion(rounded(w, d, corner(w, d, 0.1, 90)), h - slab, h, "hp-b1");
  return b.done();
}

export const nightstand = {
  top(item) {
    const [w, d] = item.size;
    return g(null, centredRect(w, d, corner(w, d, 0.08), "hp-b"), centredRect(w * 0.76, d * 0.7, 10, "hp-d"), circle(0, d * 0.42, Math.min(w, d) * 0.04, "hp-k"));
  },

  solid: (item, state, env) => cupboard(item, env, { top: 20, legs: true, rows: 2 }),
};

export const desk = {
  top(item) {
    const [w, d] = item.size;
    return g(
      null,
      centredRect(w, d, 24, "hp-b1"),
      rect(w / 2 - w * 0.3, -d * 0.4, w * 0.26, d * 0.8, 10, "hp-d hp-dash"),
      circle(-w * 0.36, -d * 0.32, 28, "hp-d"),
      line(-w * 0.2, d / 2 - 30, w * 0.08, d / 2 - 30, "hp-d"),
    );
  },

  // A top on legs, with a drawer block at one end.
  solid(item, state, env) {
    const [w, d, h] = item.size;
    const slab = 40;
    const x = w / 2 - w * 0.3;
    const drawers = [-1, 1].map((i) => line(-w * 0.12, (i * (h - slab)) / 6, w * 0.12, (i * (h - slab)) / 6, "hp-l"));
    const b = build(env);
    for (const y of [-d / 2 + 60, d / 2 - 60]) b.box([-w / 2 + 40, y - 25, 0], [-w / 2 + 90, y + 25, h - slab], "hp-b3");
    b.box([x, -d * 0.44, 0], [w / 2 - 40, d * 0.44, h - slab], "hp-b", onFront(env, d * 0.44, (x + w / 2 - 40) / 2, (h - slab) / 2, drawers));
    b.box([-w / 2, -d / 2, h - slab], [w / 2, d / 2, h], "hp-b1");
    return b.done();
  },
};

export const chair = {
  top(item) {
    const [w, d] = item.size;
    return g(null, rect(-w / 2, -d / 2 + d * 0.1, w, d * 0.9, w * 0.2, "hp-b1"), rect(-w / 2, -d / 2, w, d * 0.18, d * 0.09, "hp-b3"));
  },

  // Four legs, a seat and an upright back.
  solid(item, state, env) {
    const [w, d, h] = item.size;
    const seat = Math.min(460, h * 0.53);
    const [x, y] = [w / 2 - 20, d / 2 - 20];
    const b = build(env);
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.box([sx * x - 18, sy * y - 18, 0], [sx * x + 18, sy * y + 18, seat - 40], "hp-b3");
    b.box([-w / 2, -d / 2, seat - 40], [w / 2, d / 2, seat], "hp-b1");
    b.box([-w / 2, -d / 2, seat], [w / 2, -d / 2 + 40, h], "hp-b3");
    return b.done();
  },
};

export const dining_table = {
  top(item) {
    const [w, d] = item.size;
    return g(null, centredRect(w, d, corner(w, d, 0.1, 90), "hp-b1"), centredRect(w - 140, d - 140, 30, "hp-d"), line(0, -d / 2, 0, d / 2, "hp-d"));
  },

  solid: tableSolid,
};

export const coffee_table = {
  top(item) {
    const [w, d] = item.size;
    return g(null, centredRect(w, d, corner(w, d, 0.14), "hp-b1"), centredRect(w * 0.8, d * 0.68, corner(w, d, 0.1), "hp-d"));
  },

  solid: tableSolid,
};

export const tv_stand = {
  top(item) {
    const [w, d] = item.size;
    return g(
      null,
      centredRect(w, d, 16, "hp-b"),
      line(-w / 2, d / 2 - 36, w / 2, d / 2 - 36, "hp-d"),
      line(-w / 6, d / 2 - 36, -w / 6, d / 2, "hp-d"),
      line(w / 6, d / 2 - 36, w / 6, d / 2, "hp-d"),
    );
  },

  solid: (item, state, env) => cupboard(item, env, { top: 25, legs: true, doors: 3 }),
};

function doors(w, d) {
  const count = Math.max(1, Math.round(w / 480));
  const out = [line(-w / 2, d / 2 - 30, w / 2, d / 2 - 30, "hp-d")];
  for (let i = 1; i < count; i += 1) out.push(line(-w / 2 + (w * i) / count, d / 2 - 30, -w / 2 + (w * i) / count, d / 2, "hp-d"));
  return out;
}

export const cabinet = {
  top(item) {
    const [w, d] = item.size;
    return g(null, centredRect(w, d, 12, "hp-b"), line(-w / 2, -d / 2, w / 2, d / 2 - 30, "hp-d"), doors(w, d));
  },

  solid: (item, state, env) => cupboard(item, env, { top: 25, kick: 60 }),
};

export const wardrobe = {
  top(item) {
    const [w, d] = item.size;
    const hangers = [];
    for (let x = -w / 2 + 90; x < w / 2 - 60; x += 105) hangers.push(line(x - 14, -d * 0.3, x + 14, d * 0.26, "hp-d"));
    return g(null, centredRect(w, d, 12, "hp-b"), hangers, line(-w / 2 + 40, 0, w / 2 - 40, 0, "hp-l"), doors(w, d));
  },

  solid: (item, state, env) => cupboard(item, env, { top: 0, kick: 60 }),
};

export const bookcase = {
  top(item) {
    const [w, d] = item.size;
    const books = [];
    let i = 0;
    for (let x = -w / 2 + 50; x < w / 2 - 30; x += 46) {
      books.push(line(x, -d / 2 + 24, x, -d / 2 + 24 + d * (0.48 + 0.3 * (((i * 7) % 5) / 4)), "hp-d"));
      i += 1;
    }
    return g(null, centredRect(w, d, 8, "hp-b"), line(-w / 2, -d / 2 + 24, w / 2, -d / 2 + 24, "hp-l"), books);
  },

  // Open shelves with books on them.
  solid(item, state, env) {
    const [w, d, h] = item.size;
    const side = 25;
    const rows = Math.max(1, Math.round(h / 360));
    const step = (h - side) / rows;
    const inner = [];
    for (let row = 0; row < rows; row += 1) {
      const floor = h / 2 - side - step * row;
      for (let x = -w / 2 + 50, i = row; x < w / 2 - 90; x += 44, i += 1) {
        if (i % 9 > 6) continue;
        const tall = step * (0.5 + 0.28 * (((i * 7) % 5) / 4));
        inner.push(rect(x, floor - tall, 36, tall, 0, i % 3 ? "hp-b1" : "hp-b3"));
      }
      if (row) inner.push(rect(-w / 2 + side, floor, w - side * 2, side, 0, "hp-b"));
    }
    const b = build(env);
    b.box([-w / 2, -d / 2, 0], [w / 2, d / 2, h], "hp-b", onFront(env, d / 2, 0, h / 2, rect(-w / 2 + side, -h / 2 + side, w - side * 2, h - side * 2, 0, "hp-b3"), inner));
    return b.done();
  },
};

export const counter = {
  top(item) {
    const [w, d] = item.size;
    return g(null, centredRect(w, d, 10, "hp-b1"), line(-w / 2, -d / 2 + 30, w / 2, -d / 2 + 30, "hp-d"), line(-w / 2, d / 2 - 36, w / 2, d / 2 - 36, "hp-d"));
  },

  solid: (item, state, env) => cupboard(item, env, { top: 40, kick: 100 }),
};

export const island = {
  top(item) {
    const [w, d] = item.size;
    return g(null, centredRect(w, d, 30, "hp-b1"), centredRect(w - 90, d - 90, 14, "hp-d"));
  },

  solid: (item, state, env) => cupboard(item, env, { top: 40, kick: 100, lip: 120 }),
};

export const wall_cabinet = {
  top(item) {
    const [w, d] = item.size;
    return g(null, centredRect(w, d, 8, "hp-over"), path(moveTo(-w / 2, -d / 2) + lineTo(w / 2, d / 2) + moveTo(w / 2, -d / 2) + lineTo(-w / 2, d / 2), "hp-d hp-dash"));
  },

  solid: (item, state, env) => cupboard(item, env, { top: 0, kick: 0 }),
};

export const rug = {
  top(item) {
    const [w, d] = item.size;
    const fringe = [];
    const along = w >= d;
    const half = (along ? d : w) / 2;
    const end = (along ? w : d) / 2;
    for (let t = -half + 50; t <= half - 50; t += 90) {
      for (const side of [-1, 1]) {
        fringe.push(along ? line(side * end, t, side * (end + 50), t, "hp-d") : line(t, side * end, t, side * (end + 50), "hp-d"));
      }
    }
    return g(null, centredRect(w, d, 30, "hp-rug"), centredRect(w - 220, d - 220, 20, "hp-d"), fringe);
  },
};

export const plant = {
  top(item) {
    const r = Math.min(item.size[0], item.size[1]) / 2;
    const leaves = [];
    for (let i = 0; i < 8; i += 1) {
      const len = r * (i % 2 ? 0.78 : 1);
      const wd = r * 0.26;
      leaves.push(g({ transform: `rotate(${i * 45 + 10})` }, path(moveTo(0, 0) + quadTo(wd, -len * 0.5, 0, -len) + quadTo(-wd, -len * 0.5, 0, 0) + "Z", "hp-b1"), line(0, -len * 0.15, 0, -len * 0.8, "hp-d")));
    }
    return g(null, circle(0, 0, r * 0.4, "hp-b3"), leaves);
  },

  // A pot with leaves that arch up and outward, in two tiers.
  solid(item, state, env) {
    const [w, d, h] = item.size;
    const r = Math.min(w, d) / 2;
    const pot = Math.min(h * 0.3, r * 1.3);
    const tall = h - pot;
    const b = build(env);
    b.frustum(0, 0, r * 0.4, 0, r * 0.55, pot, "hp-b3");
    for (let i = 0; i < 13; i += 1) {
      const upper = i >= 8;
      const a = (i * 2 * Math.PI) / (upper ? 5 : 8) + 0.3;
      const [reach, top, wide] = upper ? [r * 0.45, tall, r * 0.2] : [r * 0.95, tall * 0.62, r * 0.24];
      const [c, sn] = [Math.cos(a), Math.sin(a)];
      const at = (out, side, z) => [c * out - sn * side, sn * out + c * side, pot + z];
      const leaf = [at(0, 0, 0), at(reach * 0.35, wide * 0.8, top * 0.6), at(reach * 0.7, wide, top * 0.9), at(reach, 0, top), at(reach * 0.7, -wide, top * 0.9), at(reach * 0.35, -wide * 0.8, top * 0.6)];
      const span = [0, 1].map((k) => leaf.map((p) => p[k]));
      const node = g(null, flat(env, leaf, "hp-b1"), stick(env, leaf[0], at(reach * 0.7, 0, top * 0.92), "hp-d"));
      b.part([Math.min(...span[0]), Math.min(...span[1]), pot], [Math.max(...span[0]), Math.max(...span[1]), pot + top], node);
    }
    return b.done();
  },
};

export const box_symbol = {
  top(item) {
    const [w, d] = item.size;
    return g(null, centredRect(w, d, 12, "hp-b"), line(-w / 2, -d / 2, w / 2, d / 2, "hp-d"));
  },

  solid(item, state, env) {
    const [w, d, h] = item.size;
    const b = build(env);
    b.box([-w / 2, -d / 2, 0], [w / 2, d / 2, h], "hp-b", onFront(env, d / 2, 0, h / 2, line(-w / 2, -h / 2, w / 2, h / 2, "hp-d")));
    return b.done();
  },
};
