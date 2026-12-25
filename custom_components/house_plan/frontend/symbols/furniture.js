// Furniture seen from above. The front faces +y, so a sofa's back and a
// bed's headboard sit at -y. Furniture has no states.

import { g, rect, centredRect, circle, line, path, moveTo, lineTo, quadTo, corner } from "./kit.js";
import { boxes, frustum } from "./iso.js";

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

function sofaIso(item, env) {
  const [w, d, h] = item.size;
  const hw = w / 2;
  const hd = d / 2;
  const { arm, back } = seating(w, d);
  return g(
    null,
    boxes(env, [
      [[-hw + arm, -hd + back, 0], [hw - arm, hd, h * 0.5], "hp-b1"],
      [[-hw, -hd, 0], [hw, -hd + back, h], "hp-b"],
      [[-hw, -hd + back, 0], [-hw + arm, hd, h * 0.7], "hp-b"],
      [[hw - arm, -hd + back, 0], [hw, hd, h * 0.7], "hp-b"],
    ]),
  );
}

export const sofa = { top: (item) => sofaTop(item.size[0], item.size[1]), iso: (item, state, env) => sofaIso(item, env) };
export const armchair = { top: (item) => sofaTop(item.size[0], item.size[1]), iso: (item, state, env) => sofaIso(item, env) };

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

  iso(item, state, env) {
    const [w, d, h] = item.size;
    const hw = w / 2;
    const hd = d / 2;
    const { arm, back } = seating(w, 950);
    const md = Math.min(d * 0.6, 980);
    return g(
      null,
      boxes(env, [
        [[-hw + arm, -hd + back, 0], [hw - back, -hd + md, h * 0.5], "hp-b1"],
        [[hw - md, -hd + md, 0], [hw - back, hd, h * 0.5], "hp-b1"],
        [[-hw, -hd, 0], [hw, -hd + back, h], "hp-b"],
        [[hw - back, -hd + back, 0], [hw, hd, h], "hp-b"],
        [[-hw, -hd + back, 0], [-hw + arm, -hd + md, h * 0.7], "hp-b"],
      ]),
    );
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

  iso(item, state, env) {
    const [w, d, h] = item.size;
    const hw = w / 2;
    const hd = d / 2;
    const head = clamp(d * 0.05, 50, 110);
    const pillows = w > 1100 ? 2 : 1;
    const pw = (w - 60 - 60 * pillows) / pillows;
    const list = [
      [[-hw, -hd, 0], [hw, -hd + head, h * 1.7], "hp-b3"],
      [[-hw + 15, -hd + head, 0], [hw - 15, hd, h * 0.6], "hp-b3"],
      [[-hw + 15, -hd + head, h * 0.6], [hw - 15, -hd + head + 500, h], "hp-w"],
      [[-hw + 15, -hd + head + 500, h * 0.6], [hw - 15, hd, h * 1.04], "hp-b"],
    ];
    for (let i = 0; i < pillows; i += 1) {
      const x = -hw + 60 + (pw + 60) * i;
      list.push([[x, -hd + head + 50, h], [x + pw, -hd + head + 400, h + 110], "hp-b1"]);
    }
    return g(null, boxes(env, list));
  },
};

// A slab on four legs.
function tableIso(item, env, slab = 50, cls = "hp-b1") {
  const [w, d, h] = item.size;
  const leg = Math.min(70, w * 0.08);
  const inset = Math.min(60, w * 0.06);
  const legs = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => {
    const x = sx * (w / 2 - inset - leg / 2);
    const y = sy * (d / 2 - inset - leg / 2);
    return [[x - leg / 2, y - leg / 2, 0], [x + leg / 2, y + leg / 2, h - slab], "hp-b3"];
  });
  return g(null, boxes(env, legs), boxes(env, [[[-w / 2, -d / 2, h - slab], [w / 2, d / 2, h], cls]]));
}

export const nightstand = {
  top(item) {
    const [w, d] = item.size;
    return g(null, centredRect(w, d, corner(w, d, 0.08), "hp-b"), centredRect(w * 0.76, d * 0.7, 10, "hp-d"), circle(0, d * 0.42, Math.min(w, d) * 0.04, "hp-k"));
  },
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

  iso: (item, state, env) => tableIso(item, env),
};

export const chair = {
  top(item) {
    const [w, d] = item.size;
    return g(null, rect(-w / 2, -d / 2 + d * 0.1, w, d * 0.9, w * 0.2, "hp-b1"), rect(-w / 2, -d / 2, w, d * 0.18, d * 0.09, "hp-b3"));
  },

  iso(item, state, env) {
    const [w, d, h] = item.size;
    return g(null, boxes(env, [
      [[-w / 2, -d / 2 + d * 0.14, 0], [w / 2, d / 2, h * 0.5], "hp-b1"],
      [[-w / 2, -d / 2, 0], [w / 2, -d / 2 + d * 0.14, h], "hp-b3"],
    ]));
  },
};

export const dining_table = {
  top(item) {
    const [w, d] = item.size;
    return g(null, centredRect(w, d, corner(w, d, 0.1, 90), "hp-b1"), centredRect(w - 140, d - 140, 30, "hp-d"), line(0, -d / 2, 0, d / 2, "hp-d"));
  },

  iso: (item, state, env) => tableIso(item, env),
};

export const coffee_table = {
  top(item) {
    const [w, d] = item.size;
    return g(null, centredRect(w, d, corner(w, d, 0.14), "hp-b1"), centredRect(w * 0.8, d * 0.68, corner(w, d, 0.1), "hp-d"));
  },

  iso: (item, state, env) => tableIso(item, env),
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
};

export const wardrobe = {
  top(item) {
    const [w, d] = item.size;
    const hangers = [];
    for (let x = -w / 2 + 90; x < w / 2 - 60; x += 105) hangers.push(line(x - 14, -d * 0.3, x + 14, d * 0.26, "hp-d"));
    return g(null, centredRect(w, d, 12, "hp-b"), hangers, line(-w / 2 + 40, 0, w / 2 - 40, 0, "hp-l"), doors(w, d));
  },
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
};

export const counter = {
  top(item) {
    const [w, d] = item.size;
    return g(null, centredRect(w, d, 10, "hp-b1"), line(-w / 2, -d / 2 + 30, w / 2, -d / 2 + 30, "hp-d"), line(-w / 2, d / 2 - 36, w / 2, d / 2 - 36, "hp-d"));
  },
};

export const island = {
  top(item) {
    const [w, d] = item.size;
    return g(null, centredRect(w, d, 30, "hp-b1"), centredRect(w - 90, d - 90, 14, "hp-d"));
  },
};

export const wall_cabinet = {
  top(item) {
    const [w, d] = item.size;
    return g(null, centredRect(w, d, 8, "hp-over"), path(moveTo(-w / 2, -d / 2) + lineTo(w / 2, d / 2) + moveTo(w / 2, -d / 2) + lineTo(-w / 2, d / 2), "hp-d hp-dash"));
  },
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

  iso(item, state, env) {
    const [w, , h] = item.size;
    const r = w / 2;
    return g(
      null,
      frustum(env, 0, 0, r * 0.34, 0, r * 0.46, h * 0.3, "hp-b3"),
      frustum(env, 0, 0, r * 0.5, h * 0.3, r, h * 0.62, "hp-b1"),
      frustum(env, 0, 0, r, h * 0.62, r * 0.3, h, "hp-b1"),
    );
  },
};

export const box_symbol = {
  top(item) {
    const [w, d] = item.size;
    return g(null, centredRect(w, d, 12, "hp-b"), line(-w / 2, -d / 2, w / 2, d / 2, "hp-d"));
  },
};
