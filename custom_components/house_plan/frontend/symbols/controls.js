// Switches, plugs, locks, blinds and hubs. Thin wall devices are drawn
// face-on (width by height), because their true plan view is a sliver.

import { g, rect, centredRect, circle, line, path, moveTo, lineTo, arc, arcs, corner } from "./kit.js";

// Width and height of a wall device's face.
const face = (item) => [item.size[0], Math.max(item.size[2], item.size[1])];

export const wall_switch = {
  face: true,

  top(item, state) {
    const [w, h] = face(item);
    const rw = w * 0.46;
    const rh = h * 0.56;
    return g(
      null,
      centredRect(w, h, corner(w, h, 0.14), "hp-b"),
      centredRect(rw, rh, rw * 0.18, "hp-w"),
      state.on
        ? rect(-rw / 2, -rh / 2, rw, rh / 2, rw * 0.18, "hp-acc-f")
        : rect(-rw / 2, 0, rw, rh / 2, rw * 0.18, "hp-b3"),
      line(-rw / 2, 0, rw / 2, 0, "hp-d"),
    );
  },
};

export const outlet = {
  face: true,

  top(item, state) {
    const [w, h] = face(item);
    const r = Math.min(w, h) * 0.36;
    return g(
      null,
      centredRect(w, h, corner(w, h, 0.14), "hp-b"),
      circle(0, 0, r, state.on ? "hp-w hp-acc" : "hp-w"),
      path(moveTo(-r * 0.36, -r * 0.42) + lineTo(-r * 0.36, r * 0.02) + moveTo(r * 0.36, -r * 0.42) + lineTo(r * 0.36, r * 0.02), state.on ? "hp-acc hp-thick" : "hp-l hp-thick"),
      circle(0, r * 0.48, r * 0.12, state.on ? "hp-acc-f" : "hp-k"),
    );
  },
};

export const button = {
  top(item, state) {
    const r = Math.min(item.size[0], item.size[1]) / 2;
    return g(null, circle(0, 0, r, "hp-b"), circle(0, 0, r * 0.56, state.on ? "hp-acc-f" : "hp-w"), circle(0, 0, r * 0.16, "hp-k"));
  },
};

export const lock = {
  face: true,

  top(item, state) {
    const [w, h] = face(item);
    const bw = w * 0.9;
    const bh = h * 0.5;
    const top = h / 2 - bh;
    const r = bw * 0.3;
    const open = state.locked === false;
    const shackle = open
      ? moveTo(-r, top) + lineTo(-r, top - h * 0.16) + arc(r, r, top - h * 0.16) + lineTo(r, top - h * 0.1)
      : moveTo(-r, top) + lineTo(-r, top - h * 0.06) + arc(r, r, top - h * 0.06) + lineTo(r, top);
    return g(
      null,
      path(shackle, open ? "hp-warn hp-thick" : "hp-l hp-thick"),
      rect(-bw / 2, top, bw, bh, bw * 0.14, state.locked ? "hp-b3" : "hp-w"),
      circle(0, top + bh * 0.42, bw * 0.1, "hp-k"),
      line(0, top + bh * 0.42, 0, top + bh * 0.72, "hp-l hp-thick"),
    );
  },
};

export const blind = {
  top(item, state) {
    const [w, d] = item.size;
    const drawn = state.available ? 1 - state.open : 0;
    const slats = [];
    const cover = w * drawn;
    for (let x = -w / 2 + 40; x < -w / 2 + cover - 10; x += 60) slats.push(line(x, -d / 2, x, d / 2, "hp-d"));
    return g(
      null,
      centredRect(w, d, d * 0.2, "hp-w"),
      cover > 20 ? rect(-w / 2, -d / 2, cover, d, d * 0.2, state.running ? "hp-b3 hp-pulse" : "hp-b3") : null,
      slats,
    );
  },
};

export const hub = {
  top(item, state) {
    const [w, d] = item.size;
    const dots = [-1, 0, 1].map((i) => circle(i * w * 0.14, d * 0.26, Math.min(w, d) * 0.06, state.on ? "hp-acc-f" : "hp-k"));
    return g(
      null,
      centredRect(w, d, corner(w, d, 0.2), "hp-b"),
      dots,
      state.on ? arcs(0, -d * 0.02, d * 0.14, d * 0.13, 2, -90, 100, "hp-acc") : null,
    );
  },
};
