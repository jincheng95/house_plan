// Bathroom and kitchen fixtures seen from above. The wall side is -y.

import { g, rect, centredRect, circle, ellipse, line, path, moveTo, lineTo, quadTo, corner } from "./kit.js";
import { build, arch, flat, hollow, oval, rounded, onFront, onTop } from "./iso.js";
import { cupboard } from "./bodies.js";
import { polyPath } from "../lib/svg.js";

// How deep a basin is, in millimetres. What is left of the height is its stand.

const BASIN = 180;
const KITCHEN_BASIN = 220;

// A tap: a base on the wall side and a spout reaching toward +y.
const tap = (x, y, reach, size) => g(null, line(x, y, x, y + reach, "hp-l hp-thick"), circle(x, y, size, "hp-b3"));

export const toilet = {
  top(item) {
    const [w, d] = item.size;
    const hd = d / 2;
    const tank = d * 0.27;
    const ry = (d - tank + 30) / 2;
    const cy = hd - ry;
    return g(
      null,
      ellipse(0, cy, w * 0.46, ry, "hp-w"),
      ellipse(0, cy + ry * 0.08, w * 0.3, ry * 0.66, "hp-glass"),
      rect(-w * 0.48, -hd, w * 0.96, tank, 30, "hp-b"),
      rect(-w * 0.1, -hd + tank * 0.3, w * 0.2, tank * 0.3, 10, "hp-d"),
    );
  },

  solid(item, state, env) {
    const [w, d, h] = item.size;
    const hd = d / 2;
    const tank = d * 0.27;
    const ry = (d - tank) / 2;
    const cy = hd - ry;
    const seat = Math.min(420, h * 0.54);
    const b = build(env);
    b.loft(oval(w * 0.27, ry * 0.62, 0, cy - ry * 0.3), 0, oval(w * 0.46, ry, 0, cy), seat - 25, "hp-w");
    b.extrusion(oval(w * 0.47, ry, 0, cy), seat - 25, seat, "hp-w", hollow(env, oval(w * 0.3, ry * 0.66, 0, cy + ry * 0.08), seat, oval(w * 0.16, ry * 0.36, 0, cy), seat - 170));
    b.box([-w * 0.3, -hd, 0], [w * 0.3, -hd + tank, seat - 25], "hp-w");
    b.box([-w * 0.48, -hd, seat - 25], [w * 0.48, -hd + tank, h], "hp-b", onTop(env, h, circle(0, -hd + tank / 2, w * 0.05, "hp-b3")));
    return b.done();
  },
};

export const sink = {
  top(item) {
    const [w, d] = item.size;
    return g(
      null,
      centredRect(w, d, corner(w, d, 0.16), "hp-w"),
      rect(-w * 0.38, -d * 0.24, w * 0.76, d * 0.62, Math.min(w, d) * 0.22, "hp-glass"),
      circle(0, d * 0.1, 22, "hp-k"),
      tap(0, -d * 0.38, d * 0.24, 26),
    );
  },

  // A basin. A tall one gets a pedestal under it. Sunk into a counter or a
  // vanity, only its rim and bowl show.
  solid(item, state, env) {
    const [w, d, h] = item.size;
    const deep = Math.min(h, BASIN);
    const base = h - deep;
    const rim = rounded(w, d, corner(w, d, 0.16));
    const bowl = rounded(w * 0.8, d * 0.66, Math.min(w, d) * 0.22, 0, d * 0.07);
    const inside = hollow(env, bowl, h, rounded(w * 0.5, d * 0.36, Math.min(w, d) * 0.16, 0, d * 0.07), base + deep * 0.2);
    if (env.sunk) return g(null, flat(env, rim.map(([x, y]) => [x, y, h]), "hp-w"), inside);
    const b = build(env);
    if (base > 40) b.frustum(0, -d * 0.12, Math.min(w, d) * 0.22, 0, Math.min(w, d) * 0.16, base, "hp-w");
    b.loft(rounded(w * 0.66, d * 0.6, Math.min(w, d) * 0.2), base, rim, h, "hp-w", inside);
    return b.done();
  },
};

export const vanity = {
  top(item) {
    const [w, d] = item.size;
    return g(
      null,
      centredRect(w, d, 14, "hp-b1"),
      centredRect(w - 60, d - 90, 10, "hp-d hp-dash"),
      line(-w / 2, d / 2 - 30, w / 2, d / 2 - 30, "hp-d"),
      line(0, d / 2 - 30, 0, d / 2, "hp-d"),
    );
  },

  // A cabinet with doors under a worktop. The sink is an item of its own.
  solid(item, state, env) {
    return cupboard(item, env, { top: 30, kick: 80 });
  },
};

export const bathtub = {
  top(item) {
    const [w, d] = item.size;
    const m = Math.min(70, d * 0.1);
    const ih = d - m * 2;
    return g(
      null,
      centredRect(w, d, 50, "hp-w"),
      rect(-w / 2 + m, -ih / 2, w - m * 2, ih, ih * 0.42, "hp-glass"),
      circle(-w / 2 + m + ih * 0.42, 0, 28, "hp-k"),
      rect(-w / 2 + m * 0.2, -40, m * 0.6, 80, 10, "hp-b3"),
    );
  },

  solid(item, state, env) {
    const [w, d, h] = item.size;
    const m = Math.min(70, d * 0.1);
    const [iw, ih] = [w - m * 2, d - m * 2];
    const b = build(env);
    b.box([-w / 2, -d / 2, 0], [w / 2, d / 2, h], "hp-w", hollow(env, rounded(iw, ih, ih * 0.42), h, rounded(iw * 0.82, ih * 0.7, ih * 0.3), Math.max(60, h - 400)));
    b.cylinder(-w / 2 + m * 0.5, 0, 14, h, h + 1, "hp-b3");
    return b.done();
  },
};

// Where the shower head hangs: out from the middle of the wall the shape
// names. `back` is the wall side, -y; `left` and `right` are the ends.

function showerHead(item) {
  const [w, d] = item.size;
  const reach = Math.min(w, d) * 0.3;
  if (item.shape === "left") return { foot: [-w / 2 + 20, 0], at: [-w / 2 + reach, 0] };
  if (item.shape === "right") return { foot: [w / 2 - 20, 0], at: [w / 2 - reach, 0] };
  return { foot: [0, -d / 2 + 20], at: [0, -d / 2 + reach] };
}

// How high a shower head hangs, however tall the stall is.

const HEAD_HEIGHT = 2050;

export const shower = {
  top(item) {
    const [w, d] = item.size;
    const hw = w / 2;
    const hd = d / 2;
    const size = Math.min(w, d) * 0.11;
    const { foot, at: [x, y] } = showerHead(item);
    return g(
      null,
      centredRect(w, d, 24, "hp-w"),
      path(moveTo(-hw, -hd) + lineTo(hw, hd) + moveTo(hw, -hd) + lineTo(-hw, hd), "hp-d"),
      circle(0, 0, Math.min(w, d) * 0.06, "hp-b3"),
      line(foot[0], foot[1], x, y, "hp-l hp-thick"),
      circle(x, y, size, "hp-b"),
      [0, 1, 2, 3, 4].map((i) => circle(x + Math.cos(i * 1.257) * size * 0.5, y + Math.sin(i * 1.257) * size * 0.5, size * 0.1, "hp-k")),
    );
  },

  // A tray and a riser with its head. The glass is an item of its own.
  solid(item, state, env) {
    const [w, d, h] = item.size;
    const [hw, hd] = [w / 2, d / 2];
    const tray = Math.min(60, h * 0.1);
    const { foot, at: [x, y] } = showerHead(item);
    const top = Math.min(h * 0.97, HEAD_HEIGHT);
    const b = build(env);
    b.box([-hw, -hd, 0], [hw, hd, tray], "hp-w", onTop(env, tray, centredRect(w * 0.86, d * 0.86, 20, "hp-d"), circle(0, 0, 45, "hp-b3")));
    b.cylinder(foot[0], foot[1], 11, top * 0.45, top, "hp-b3");
    b.tube([foot[0], foot[1], top - 11], [x, y, top - 11], 11, 11, "hp-b3");
    b.cylinder(x, y, Math.min(w, d) * 0.11, top - 45, top - 24, "hp-b");
    return b.done();
  },
};

// A pane of glass standing on the floor, such as the screen beside a shower.

export const glass_screen = {
  top(item) {
    const [w, d] = item.size;
    return g(null, centredRect(w, Math.max(d, 10), 0, "hp-glass"), line(-w / 2, 0, w / 2, 0, "hp-cool hp-thick"));
  },

  solid(item, state, env) {
    const [w, d, h] = item.size;
    const pane = [[-w / 2, 0, 0], [w / 2, 0, 0], [w / 2, 0, h], [-w / 2, 0, h]];
    const b = build(env);
    b.part([-w / 2, -d / 2, 0], [w / 2, d / 2, h], flat(env, pane, "hp-glass3"));
    return b.done();
  },
};

export const kitchen_sink = {
  top(item) {
    const [w, d] = item.size;
    const top = -d / 2 + d * 0.24;
    const bh = d * 0.62;
    const big = w * 0.5;
    const small = w * 0.28;
    return g(
      null,
      centredRect(w, d, 14, "hp-b1"),
      rect(-w * 0.44, top, big, bh, 40, "hp-glass"),
      rect(-w * 0.44 + big + w * 0.05, top, small, bh, 40, "hp-glass"),
      circle(-w * 0.44 + big / 2, top + bh / 2, 26, "hp-k"),
      circle(-w * 0.44 + big + w * 0.05 + small / 2, top + bh / 2, 20, "hp-k"),
      path(moveTo(w * 0.1, -d / 2 + d * 0.12) + quadTo(-w * 0.02, top + bh * 0.1, -w * 0.12, top + bh * 0.34), "hp-l hp-thick"),
      circle(w * 0.1, -d / 2 + d * 0.12, 26, "hp-b3"),
    );
  },

  // Two bowls hung in a worktop. A tall one stands on its own cabinet.
  solid(item, state, env) {
    const [w, d, h] = item.size;
    const deep = Math.min(h, KITCHEN_BASIN);
    const y = d * 0.05;
    const bowl = (x, bw) => hollow(env, rounded(bw, d * 0.62, 40, x, y), h, rounded(bw * 0.84, d * 0.5, 30, x, y), h - deep * 0.85, "hp-b3", "hp-glass");
    const [big, small] = [w * 0.5, w * 0.28];
    const bowls = [bowl(-w * 0.44 + big / 2, big), bowl(w * 0.11 + small / 2, small)];
    if (env.sunk) return g(null, flat(env, [[-w / 2, -d / 2, h], [w / 2, -d / 2, h], [w / 2, d / 2, h], [-w / 2, d / 2, h]], "hp-b1"), bowls);
    if (h - deep > 200) return cupboard(item, env, { top: 30, kick: 80 }, bowls);
    const b = build(env);
    b.box([-w / 2, -d / 2, h - deep], [w / 2, d / 2, h], "hp-b1", bowls);
    return b.done();
  },
};

// --- Mirrors ---

const FRAME = 18;

// The outline of a mirror as x, z, standing on `base`. A round one takes the
// smaller of its width and height. The first shape is the default.

const MIRRORS = {
  rect: (w, h, base) => rounded(w, h, 8, 0, base + h / 2),
  round: (w, h, base) => oval(Math.min(w, h) / 2, Math.min(w, h) / 2, 0, base + h / 2),
  oval: (w, h, base) => oval(w / 2, h / 2, 0, base + h / 2),
  arch: (w, h, base) => arch(w, h, base),
};

// The glass in its frame from the front, around 0,0.
function mirrorFace(item) {
  const [w, , h] = item.size;
  const shape = MIRRORS[item.shape] || MIRRORS.rect;
  const m = Math.min(FRAME, w * 0.08, h * 0.08);
  const draw = (outline, cls) => path(polyPath(outline.map(([x, z]) => [x, h / 2 - z])), cls);
  const k = Math.min(w, h) * 0.12;
  return g(
    null,
    draw(shape(w, h, 0), "hp-b3"),
    draw(shape(w - m * 2, h - m * 2, m), "hp-glass"),
    path([-1, 0.4].map((i) => moveTo(i * k - k, k * 1.2) + lineTo(i * k + k, -k * 1.2)).join(""), "hp-l"),
  );
}

export const mirror = {
  top(item) {
    const [w, d, h] = item.size;
    const across = item.shape === "round" ? Math.min(w, h) : w;
    return g(null, centredRect(across, d, 0, "hp-b3"), rect(-across / 2 + across * 0.03, d * 0.1, across * 0.94, d * 0.4, 0, "hp-glass"));
  },

  solid(item, state, env) {
    const [w, d, h] = item.size;
    const outline = (MIRRORS[item.shape] || MIRRORS.rect)(w, h, 0);
    const b = build(env);
    b.panel(outline, -d / 2, d / 2, "hp-b3", onFront(env, d / 2, 0, h / 2, mirrorFace(item)));
    return b.done();
  },

  // The mirror from the front, since its plan view is a sliver.
  thumb(item) {
    const [w, d, h] = item.size;
    return g({ transform: `scale(${(Math.max(w, d) / Math.max(w, h)).toFixed(3)})` }, mirrorFace(item));
  },
};

// --- Painting ---

// A framed picture from the front, around 0,0: a mat, a line of hills and a sun.
function paintingFace(item) {
  const [w, , h] = item.size;
  const m = Math.min(FRAME * 2, w * 0.1, h * 0.1);
  const [iw, ih] = [w - m * 2, h - m * 2];
  const hills = moveTo(-iw / 2, ih * 0.22) + lineTo(-iw * 0.18, -ih * 0.08) + lineTo(iw * 0.05, ih * 0.14) + lineTo(iw * 0.28, -ih * 0.16) + lineTo(iw / 2, ih * 0.2);
  return g(
    null,
    centredRect(w, h, 4, "hp-b3"),
    centredRect(iw, ih, 0, "hp-b1"),
    path(hills, "hp-l"),
    circle(-iw * 0.26, -ih * 0.24, Math.min(iw, ih) * 0.08, "hp-l"),
  );
}

export const painting = {
  top(item) {
    const [w, d] = item.size;
    return centredRect(w, d, 0, "hp-b3");
  },

  solid(item, state, env) {
    const [w, d, h] = item.size;
    const b = build(env);
    b.panel(rounded(w, h, 4, 0, h / 2), -d / 2, d / 2, "hp-b3", onFront(env, d / 2, 0, h / 2, paintingFace(item)));
    return b.done();
  },

  // The picture from the front, since its plan view is a sliver.
  thumb(item) {
    const [w, d, h] = item.size;
    return g({ transform: `scale(${(Math.max(w, d) / Math.max(w, h)).toFixed(3)})` }, paintingFace(item));
  },
};
