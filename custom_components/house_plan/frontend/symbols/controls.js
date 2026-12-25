// Switches, plugs, locks, blinds and hubs. Thin wall devices are drawn
// face-on (width by height), because their true plan view is a sliver.

import { g, rect, centredRect, circle, line, path, moveTo, lineTo, arc, arcs, corner } from "./kit.js";
import { build, plate, rounded, onFront, onBack } from "./iso.js";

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

  solid: plate((...args) => wall_switch.top(...args)),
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

  // A plug body standing out from the wall plate.
  solid(item, state, env) {
    const [w, d, h] = item.size;
    const wall = -d / 2 + Math.min(8, d * 0.3);
    const b = build(env);
    b.panel(rounded(w, h, w * 0.12, 0, h / 2), -d / 2, wall, "hp-b");
    b.panel(rounded(w * 0.78, h * 0.62, w * 0.2, 0, h / 2), wall, d / 2, "hp-w", onFront(env, d / 2, 0, h / 2, circle(0, 0, w * 0.13, state.on ? "hp-acc-f" : "hp-k")));
    return b.done();
  },
};

export const button = {
  top(item, state) {
    const r = Math.min(item.size[0], item.size[1]) / 2;
    return g(null, circle(0, 0, r, "hp-b"), circle(0, 0, r * 0.56, state.on ? "hp-acc-f" : "hp-w"), circle(0, 0, r * 0.16, "hp-k"));
  },

  solid(item, state, env) {
    const [w, d, h] = item.size;
    const r = Math.min(w, d) / 2;
    const b = build(env);
    b.cylinder(0, 0, r, 0, h * 0.6, "hp-b");
    b.cylinder(0, 0, r * 0.72, h * 0.6, h, state.on ? "hp-acc-f" : "hp-w");
    return b.done();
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

  // A plate with a thumb turn, level when locked and upright when open.
  solid(item, state, env) {
    const [w, d, h] = item.size;
    const wall = -d / 2 + d * 0.4;
    const [tw, th] = state.locked === false ? [w * 0.2, w * 0.72] : [w * 0.72, w * 0.2];
    const mid = h * 0.36;
    const b = build(env);
    b.panel(rounded(w, h, w * 0.3, 0, h / 2), -d / 2, wall, state.locked ? "hp-b3" : "hp-b", onFront(env, wall, 0, h * 0.76, circle(0, 0, w * 0.1, state.locked === false ? "hp-w hp-warn" : "hp-k")));
    b.tube([0, wall, mid], [0, d * 0.25, mid], w * 0.24, w * 0.24, "hp-b1");
    b.panel(rounded(tw, th, w * 0.08, 0, mid), d * 0.25, d / 2, "hp-w");
    return b.done();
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

  // The rail stays at the top and the slats come down as it closes.
  solid(item, state, env) {
    const [w, d, h] = item.size;
    const rail = Math.min(60, h * 0.1);
    const drop = (h - rail) * Math.max(0.04, state.available ? 1 - state.open : 0);
    const [y0, y1] = [-d * 0.12, d * 0.12];
    const slats = [];
    for (let y = 50; y < drop - 15; y += 50) slats.push(line(-w * 0.48, y, w * 0.48, y, "hp-d"));
    const b = build(env);
    b.box([-w / 2, -d / 2, h - rail], [w / 2, d / 2, h], "hp-b3");
    b.box([-w * 0.48, y0, h - rail - drop], [w * 0.48, y1, h - rail], state.running ? "hp-w hp-pulse" : "hp-w", onFront(env, y1, 0, h - rail, slats), onBack(env, y0, 0, h - rail, slats));
    return b.done();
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

  solid(item, state, env) {
    const [w, d, h] = item.size;
    const lamps = [-1, 0, 1].map((i) => circle(i * w * 0.14, 0, Math.min(h * 0.12, 8), state.on ? "hp-acc-f" : "hp-k"));
    const b = build(env);
    b.extrusion(rounded(w, d, corner(w, d, 0.2)), 0, h, "hp-b", onFront(env, d / 2, 0, h * 0.5, lamps));
    return b.done();
  },
};
