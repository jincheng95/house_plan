// Bathroom and kitchen fixtures seen from above. The wall side is -y.

import { g, rect, centredRect, circle, ellipse, line, path, moveTo, lineTo, quadTo, corner } from "./kit.js";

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
};

export const vanity = {
  top(item) {
    const [w, d] = item.size;
    return g(
      null,
      centredRect(w, d, 14, "hp-b1"),
      ellipse(0, d * 0.06, Math.min(w * 0.22, 260), d * 0.3, "hp-glass"),
      circle(0, d * 0.1, 20, "hp-k"),
      tap(0, -d * 0.38, d * 0.22, 24),
      line(-w / 2, d / 2 - 30, w / 2, d / 2 - 30, "hp-d"),
    );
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
};

export const shower = {
  top(item) {
    const [w, d] = item.size;
    const hw = w / 2;
    const hd = d / 2;
    const head = Math.min(w, d) * 0.11;
    return g(
      null,
      centredRect(w, d, 24, "hp-w"),
      path(moveTo(-hw, -hd) + lineTo(hw, hd) + moveTo(hw, -hd) + lineTo(-hw, hd), "hp-d"),
      circle(0, 0, Math.min(w, d) * 0.06, "hp-b3"),
      circle(-hw * 0.56, -hd * 0.56, head, "hp-b"),
      [0, 1, 2, 3, 4].map((i) => circle(-hw * 0.56 + Math.cos(i * 1.257) * head * 0.5, -hd * 0.56 + Math.sin(i * 1.257) * head * 0.5, head * 0.1, "hp-k")),
      line(-hw, -hd * 0.56, -hw * 0.56 - head, -hd * 0.56, "hp-l hp-thick"),
      line(-hw, hd, hw, hd, "hp-cool hp-thick"),
    );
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
};
