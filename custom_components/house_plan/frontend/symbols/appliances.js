// Appliances seen from above. The front faces +y. An open door swings or
// drops out of the front; a running machine shows a quiet moving mark.

import { g, rect, centredRect, circle, line, path, moveTo, lineTo, quadTo, arc, at, arcs, wave, waveY, leaf, dropDoor, corner } from "./kit.js";
import { build, flat, rounded, onFront, onTop } from "./iso.js";
import { frontLoader, swungDoor } from "./bodies.js";

// The robot's width as a share of its dock's depth.

const ROBOT = 0.764;

// The cabinet. `cut` leaves room at the front for a door drawn apart.
const body = (w, d, cut = 0) => rect(-w / 2, -d / 2, w, d - cut, corner(w, d, 0.06, 40), "hp-b");

export const fridge = {
  top(item, state) {
    const [w, d] = item.size;
    const hw = w / 2;
    const hd = d / 2;
    const t = d * 0.09;
    const open = state.open > 0.02;
    return g(
      null,
      body(w, d, t),
      rect(-w * 0.4, -hd + d * 0.1, w * 0.8, (d - t) * 0.72, 20, "hp-d hp-dash"),
      open ? leaf(-hw, hd - t / 2, hw, state.open) : rect(-hw, hd - t, hw, t, t * 0.3, "hp-b1"),
      rect(0, hd - t, hw, t, t * 0.3, "hp-b1"),
      open ? null : line(-t * 0.7, hd + t * 0.35, -t * 2.2, hd + t * 0.35, "hp-l hp-thick"),
      line(t * 0.7, hd + t * 0.35, t * 2.2, hd + t * 0.35, "hp-l hp-thick"),
      path(moveTo(-w * 0.12, -d * 0.18) + lineTo(w * 0.12, -d * 0.02) + moveTo(w * 0.12, -d * 0.18) + lineTo(-w * 0.12, -d * 0.02) + moveTo(0, -d * 0.22) + lineTo(0, d * 0.02), "hp-d"),
    );
  },

  // Two doors over a freezer drawer. The left door swings.
  solid(item, state, env) {
    const [w, d, h] = item.size;
    const [hw, hd] = [w / 2, d / 2];
    const t = Math.min(70, d * 0.1);
    const y = hd - t;
    const split = h * 0.34;
    const open = state.open > 0.02;
    const handle = (x) => onFront(env, hd, x, (split + h) / 2, line(0, -(h - split) * 0.3, 0, (h - split) * 0.3, "hp-l hp-thick"));
    const b = build(env);
    b.box([-hw, -hd, 0], [hw, y, h], "hp-b", open ? onFront(env, y, -w / 4, (split + h) / 2, rect(-w * 0.23, -(h - split) * 0.48, w * 0.46, (h - split) * 0.96, 0, "hp-w"), [-0.25, 0, 0.25].map((k) => line(-w * 0.23, (h - split) * k, w * 0.23, (h - split) * k, "hp-d"))) : null);
    b.box([-hw, y, 0], [hw, hd, split], "hp-b1", onFront(env, hd, 0, split * 0.82, line(-w * 0.3, 0, w * 0.3, 0, "hp-l hp-thick")));
    b.box([0, y, split], [hw, hd, h], "hp-b1", handle(w * 0.06));
    if (open) swungDoor(b, -hw, y, hw, state.open, split, h);
    else b.box([-hw, y, split], [0, hd, h], "hp-b1", handle(-w * 0.06));
    return b.done();
  },
};

export const dishwasher = {
  top(item, state) {
    const [w, d] = item.size;
    const hd = d / 2;
    const t = d * 0.1;
    const open = state.open > 0.02;
    const racks = [];
    for (let i = 1; i < 5; i += 1) racks.push(line(-w * 0.34, -hd + (d * i) / 5.6, w * 0.34, -hd + (d * i) / 5.6, "hp-d"));
    return g(
      null,
      body(w, d),
      centredRect(w * 0.8, d * 0.74, 30, "hp-w"),
      state.running ? null : racks,
      state.running ? [arcs(0, 0, d * 0.1, d * 0.09, 3, -90, 120, "hp-cool"), arcs(0, 0, d * 0.1, d * 0.09, 3, 90, 120, "hp-cool")] : null,
      open ? null : rect(-w / 2, hd - t, w, t, t * 0.3, "hp-b3"),
      open ? null : line(-w * 0.2, hd - t / 2, w * 0.2, hd - t / 2, "hp-l hp-thick"),
      open ? [dropDoor(w, hd, d * 0.9, state.open), rect(-w * 0.4, hd + d * 0.9 * state.open * 0.14, w * 0.8, d * 0.9 * state.open * 0.72, 16, "hp-d")] : null,
    );
  },

  solid(item, state, env) {
    const [w, d, h] = item.size;
    const face = [rect(-w / 2, -h / 2, w, h * 0.13, 0, "hp-b3"), circle(w * 0.4, -h * 0.435, h * 0.012, state.running ? "hp-acc-f" : "hp-k"), line(-w * 0.36, -h * 0.29, w * 0.36, -h * 0.29, "hp-l hp-thick"), line(-w / 2, h * 0.39, w / 2, h * 0.39, "hp-l")];
    return frontLoader(item, state, env, face, { from: h * 0.11, to: h, racks: 2 });
  },
};

export const range = {
  top(item, state) {
    const [w, d] = item.size;
    const hd = d / 2;
    const hot = state.running || state.on;
    const burner = (x, y, r) => g(null, circle(x, y, r, hot ? "hp-w hp-warm" : "hp-w"), circle(x, y, r * 0.5, hot ? "hp-warm" : "hp-d"));
    const knobs = [-2, -1, 0, 1, 2].map((i) => circle(i * w * 0.14, hd - d * 0.07, d * 0.028, "hp-k"));
    const r = Math.min(w, d) * 0.13;
    return g(
      null,
      body(w, d),
      rect(-w / 2, -hd, w, d * 0.1, 10, "hp-b3"),
      burner(-w * 0.24, -d * 0.16, r),
      burner(w * 0.24, -d * 0.16, r * 0.78),
      burner(-w * 0.24, d * 0.17, r * 0.78),
      burner(w * 0.24, d * 0.17, r),
      knobs,
      hot ? [-0.24, 0.24].map((k, i) => g(`hp-pulse hp-n${i}`, waveY(w * k, -d * 0.08, d * 0.1, d * 0.03, "hp-warm"))) : null,
      state.open > 0.02 ? dropDoor(w, hd, d * 0.7, state.open) : null,
    );
  },

  // Four burners on top, knobs and an oven door on the front.
  solid(item, state, env) {
    const [w, d, h] = item.size;
    const hot = state.running || state.on;
    const r = Math.min(w, d) * 0.13;
    const burner = (x, y, size) => [circle(x, y, size, hot ? "hp-w hp-warm" : "hp-w"), circle(x, y, size * 0.5, hot ? "hp-warm" : "hp-d")];
    const face = [
      [-2, -1, 0, 1, 2].map((i) => circle(i * w * 0.15, -h * 0.44, h * 0.022, "hp-k")),
      line(-w / 2, -h * 0.38, w / 2, -h * 0.38, "hp-l"),
      line(-w * 0.38, -h * 0.33, w * 0.38, -h * 0.33, "hp-l hp-thick"),
      rect(-w * 0.34, -h * 0.24, w * 0.68, h * 0.3, 10, hot ? "hp-w hp-warm" : "hp-b3"),
      line(-w / 2, h * 0.27, w / 2, h * 0.27, "hp-l"),
    ];
    const top = onTop(env, h, burner(-w * 0.24, -d * 0.2, r), burner(w * 0.24, -d * 0.2, r * 0.78), burner(-w * 0.24, d * 0.18, r * 0.78), burner(w * 0.24, d * 0.18, r));
    return frontLoader(item, state, env, face, { from: h * 0.23, to: h * 0.88, racks: 2 }, top);
  },
};

export const hood = {
  top(item, state) {
    const [w, d] = item.size;
    const on = state.running || state.on;
    return g(
      null,
      centredRect(w, d, 20, "hp-over"),
      rect(-w * 0.4, -d * 0.3, w * 0.36, d * 0.6, 10, "hp-d"),
      rect(w * 0.04, -d * 0.3, w * 0.36, d * 0.6, 10, "hp-d"),
      on ? [-0.22, 0.22].map((k, i) => g(`hp-pulse hp-n${i}`, waveY(w * k, d * 0.2, -d * 0.2, d * 0.05, "hp-acc"))) : null,
    );
  },

  // A low canopy with the duct cover behind it.
  solid(item, state, env) {
    const [w, d, h] = item.size;
    const lip = Math.min(h * 0.4, 90);
    const duct = h > 300 ? [w * 0.2, -d / 2 + Math.min(300, d * 0.6)] : [w * 0.44, d * 0.2];
    const on = state.running || state.on;
    const b = build(env);
    b.box([-w / 2, -d / 2, 0], [w / 2, d / 2, lip], "hp-b", onFront(env, d / 2, 0, lip / 2, [-1, 0, 1].map((i) => circle(w * 0.36 + i * w * 0.04, 0, lip * 0.12, on ? "hp-acc-f" : "hp-k"))));
    b.box([-duct[0], -d / 2, lip], [duct[0], duct[1], h], "hp-b1");
    return b.done();
  },
};

export const microwave = {
  top(item, state) {
    const [w, d] = item.size;
    const hw = w / 2;
    const hd = d / 2;
    const t = d * 0.1;
    const open = state.open > 0.02;
    return g(
      null,
      body(w, d, t),
      line(hw - w * 0.26, -hd, hw - w * 0.26, hd - t, "hp-d"),
      [0, 1, 2].map((i) => circle(hw - w * 0.13, -d * 0.24 + i * d * 0.16, d * 0.035, "hp-k")),
      rect(-hw + w * 0.07, -hd + d * 0.14, w * 0.58, (d - t) * 0.62, 12, "hp-d hp-dash"),
      state.running ? arcs(-w * 0.14, d * 0.12, d * 0.1, d * 0.1, 3, -90, 110, "hp-warm") : null,
      open ? leaf(-hw, hd - t / 2, w * 0.74, state.open) : rect(-hw, hd - t, w * 0.74, t, t * 0.3, "hp-b1"),
      rect(hw - w * 0.26, hd - t, w * 0.26, t, t * 0.3, "hp-b3"),
    );
  },

  solid(item, state, env) {
    const [w, d, h] = item.size;
    const [hw, hd] = [w / 2, d / 2];
    const t = d * 0.08;
    const y = hd - t;
    const door = w * 0.74;
    const open = state.open > 0.02;
    const keys = [0, 1, 2, 3].map((i) => circle(0, h * (-0.1 + 0.14 * i), h * 0.035, "hp-k"));
    const b = build(env);
    b.box([-hw, -hd, 0], [hw, y, h], "hp-b", open ? onFront(env, y, -hw + door / 2, h / 2, centredRect(door * 0.86, h * 0.78, 8, "hp-w")) : null);
    b.box([-hw + door, y, 0], [hw, hd, h], "hp-b3", onFront(env, hd, hw - (w - door) / 2, h / 2, rect(-w * 0.09, -h * 0.4, w * 0.18, h * 0.16, 4, state.running ? "hp-acc-f" : "hp-w"), keys));
    if (open) swungDoor(b, -hw, y, door, state.open, 0, h);
    else b.box([-hw, y, 0], [-hw + door, hd, h], "hp-b1", onFront(env, hd, -hw + door / 2, h / 2, centredRect(door * 0.74, h * 0.66, 10, state.running ? "hp-w hp-warm" : "hp-b3")));
    return b.done();
  },
};

export const coffee_machine = {
  top(item, state) {
    const [w, d] = item.size;
    const hd = d / 2;
    const cy = hd - d * 0.24;
    const r = w * 0.26;
    return g(
      null,
      rect(-w * 0.44, -hd + d * 0.5, w * 0.88, d * 0.5, 14, "hp-b1"),
      rect(-w / 2, -hd, w, d * 0.58, corner(w, d, 0.14), "hp-b"),
      circle(0, -hd + d * 0.2, w * 0.2, "hp-d"),
      circle(0, cy, r, "hp-w"),
      circle(0, cy, r * 0.66, state.running || state.on ? "hp-k" : "hp-d"),
      state.running
        ? [-0.5, 0.5].map((k, i) => g(`hp-pulse hp-n${i}`, waveY(r * k, cy - r * 0.2, cy - r * 2.1, r * 0.3, "hp-warm")))
        : null,
    );
  },

  // A tank at the back, a brew head on top and a cup between head and tray.
  solid(item, state, env) {
    const [w, d, h] = item.size;
    const y = -d / 2 + d * 0.45;
    const cup = Math.min(w * 0.2, d * 0.16);
    const b = build(env);
    b.box([-w / 2, -d / 2, 0], [w / 2, y, h], "hp-b");
    b.box([-w * 0.46, y, 0], [w * 0.46, d / 2, h * 0.1], "hp-b3");
    b.box([-w / 2, y, h * 0.68], [w / 2, d * 0.42, h], "hp-b1", onFront(env, d * 0.42, 0, h * 0.84, circle(0, 0, h * 0.05, state.on || state.running ? "hp-acc-f" : "hp-k")));
    b.frustum(0, (y + d / 2) / 2, cup * 0.7, h * 0.1, cup, h * 0.36, "hp-w");
    if (state.running) b.cylinder(0, (y + d / 2) / 2, 4, h * 0.36, h * 0.68, "hp-warm-f");
    return b.done();
  },
};

function laundry(item, state, dryer) {
  const [w, d] = item.size;
  const hd = d / 2;
  const strip = d * 0.15;
  const cy = strip / 2;
  const r = Math.min(w, d - strip) * 0.39;
  const paddles = [0, 120, 240].map((deg) => g({ transform: `rotate(${deg})` }, line(0, -r * 0.3, 0, -r * 0.82, state.running ? "hp-acc hp-thick" : "hp-d")));
  const mark = dryer
    ? [-0.3, 0, 0.3].map((k) => waveY(r * k, cy - r * 0.26, cy + r * 0.26, r * 0.1, state.running ? "hp-warm" : "hp-d"))
    : wave(-r * 0.6, r * 0.6, cy + r * 0.12, r * 0.14, state.running ? "hp-cool" : "hp-d");
  return g(
    null,
    body(w, d),
    rect(-w / 2, -hd, w, strip, 10, "hp-b3"),
    circle(-w * 0.3, -hd + strip / 2, strip * 0.28, "hp-w"),
    rect(w * 0.04, -hd + strip * 0.28, w * 0.32, strip * 0.44, 6, state.running ? "hp-acc-f" : "hp-w"),
    circle(0, cy, r, "hp-b1"),
    circle(0, cy, r * 0.84, dryer ? "hp-w" : "hp-glass"),
    state.running ? at(0, cy, g("hp-spin", circle(0, 0, r * 0.84, "hp-none"), paddles)) : mark,
    state.running ? mark : null,
    state.open > 0.02 ? leaf(-w * 0.3, hd, w * 0.6, state.open) : line(-w * 0.3, hd, w * 0.3, hd, "hp-l hp-thick"),
  );
}

// A front loader: controls along the top edge and a round door below them.
function laundrySolid(item, state, env, dryer) {
  const [w, d, h] = item.size;
  const hd = d / 2;
  const r = Math.min(w * 0.33, h * 0.27);
  const cz = h * 0.46;
  const open = state.open > 0.02;
  const paddles = [0, 120, 240].map((deg) => g({ transform: `rotate(${deg})` }, line(0, -r * 0.3, 0, -r * 0.74, state.running ? "hp-acc hp-thick" : "hp-d")));
  const drum = [circle(0, 0, r, "hp-b1"), circle(0, 0, r * 0.78, dryer || open ? "hp-w" : "hp-glass"), g(state.running ? "hp-spin" : null, circle(0, 0, r * 0.78, "hp-none"), paddles)];
  const strip = [rect(-w / 2, -h * 0.07, w, h * 0.14, 0, "hp-b3"), circle(-w * 0.32, 0, h * 0.035, "hp-w"), rect(w * 0.02, -h * 0.03, w * 0.34, h * 0.06, 6, state.running ? "hp-acc-f" : "hp-w")];
  const b = build(env);
  b.box([-w / 2, -hd, 0], [w / 2, hd, h], "hp-b", onFront(env, hd, 0, h * 0.93, strip), onFront(env, hd, 0, cz, drum));
  if (open) {
    const a = (state.open * 95 * Math.PI) / 180;
    const door = Array.from({ length: 24 }, (_, i) => [Math.cos((i / 12) * Math.PI) * r, Math.sin((i / 12) * Math.PI) * r]).map(([u, v]) => [-r + Math.cos(a) * (u + r), hd + Math.sin(a) * (u + r), cz + v]);
    b.part([-r * 1.2, hd, cz - r], [r, hd + r * 2, cz + r], flat(env, door, "hp-glass"));
  }
  return b.done();
}

export const washer = {
  top: (item, state) => laundry(item, state, false),
  solid: (item, state, env) => laundrySolid(item, state, env, false),
};

export const dryer = {
  top: (item, state) => laundry(item, state, true),
  solid: (item, state, env) => laundrySolid(item, state, env, true),
};

export const vacuum = {
  top(item, state) {
    const [w, d] = item.size;
    const hd = d / 2;
    const r = Math.min(w, d * ROBOT) / 2;
    const cy = hd - r;
    const away = state.available && state.open > 0 && state.phase !== null && state.phase !== "docked";
    const robot = away
      ? [circle(0, cy, r, "hp-d hp-dash"), arcs(0, cy, r * 0.3, r * 0.26, 2, 90, 120, "hp-acc")]
      : [
          circle(0, cy, r, "hp-b"),
          path(moveTo(-r * 0.86, cy + r * 0.3) + arc(r * 0.92, r * 0.86, cy + r * 0.3, 0), "hp-l hp-thick"),
          circle(0, cy - r * 0.28, r * 0.3, "hp-w"),
          circle(0, cy - r * 0.28, r * 0.1, "hp-k"),
        ];
    return g(
      null,
      rect(-w * 0.4, -hd, w * 0.8, d * 0.3, 16, "hp-b3"),
      rect(-w * 0.3, -hd + d * 0.3, w * 0.6, d * 0.12, 0, "hp-b1"),
      circle(w * 0.28, -hd + d * 0.12, d * 0.035, away ? "hp-k" : "hp-acc-f"),
      robot,
    );
  },

  // The dock tower stands over the back of the robot.
  solid(item, state, env) {
    const [w, d, h] = item.size;
    const hd = d / 2;
    const r = Math.min(w, d * ROBOT) / 2;
    const away = state.available && state.open > 0 && state.phase !== null && state.phase !== "docked";
    const deck = Math.min(15, h * 0.05);
    const tall = Math.min(90, h * 0.24);
    const y = -hd + d * 0.62;
    const slot = deck + tall + 12;
    const b = build(env);
    b.extrusion(rounded(w * 0.92, d, 40), 0, deck, "hp-b3");
    b.box([-w * 0.48, -hd, deck], [w * 0.48, -hd + d * 0.12, slot], "hp-b3");
    if (!away) b.cylinder(0, hd - r, r, deck, deck + tall, "hp-w", onTop(env, deck + tall, circle(0, hd - r * 0.8, r * 0.24, "hp-b3")));
    b.extrusion(rounded(w, y + hd, 45, 0, (y - hd) / 2), slot, h, "hp-b", onFront(env, y, 0, (slot + h) / 2, line(-w * 0.4, -(h - slot) * 0.16, w * 0.4, -(h - slot) * 0.16, "hp-d"), circle(0, (h - slot) * 0.1, 9, away ? "hp-k" : "hp-acc-f")));
    return b.done();
  },
};

export const water_heater = {
  top(item, state) {
    const r = Math.min(item.size[0], item.size[1]) / 2;
    const hot = state.on || state.running;
    return g(
      null,
      circle(0, 0, r, "hp-b"),
      circle(0, 0, r * 0.72, hot ? "hp-w hp-warm hp-thick" : "hp-w"),
      circle(-r * 0.32, -r * 0.2, r * 0.13, "hp-cool-f"),
      circle(r * 0.32, -r * 0.2, r * 0.13, "hp-warm-f"),
      hot ? g("hp-pulse", waveY(0, r * 0.1, r * 0.55, r * 0.1, "hp-warm")) : circle(0, r * 0.3, r * 0.08, "hp-k"),
    );
  },

  solid(item, state, env) {
    const [w, d, h] = item.size;
    const r = Math.min(w, d) / 2;
    const hot = state.on || state.running;
    const b = build(env);
    b.cylinder(0, 0, r, 0, h * 0.9, "hp-b");
    b.frustum(0, 0, r, h * 0.9, r * 0.8, h * 0.94, "hp-b1");
    b.cylinder(-r * 0.4, 0, 14, h * 0.94, h, "hp-cool-f");
    b.cylinder(r * 0.4, 0, 14, h * 0.94, h, "hp-warm-f");
    b.box([-r * 0.24, r * 0.97, h * 0.14], [r * 0.24, r, h * 0.26], "hp-b3", onFront(env, r, 0, h * 0.2, circle(0, 0, r * 0.08, hot ? "hp-warm-f" : "hp-k")));
    return b.done();
  },
};

const flame = (r) => moveTo(0, -r) + quadTo(r * 0.9, -r * 0.1, r * 0.5, r * 0.6) + quadTo(0, r, -r * 0.5, r * 0.6) + quadTo(-r * 0.9, -r * 0.1, 0, -r) + "Z";

export const furnace = {
  top(item, state) {
    const [w, d] = item.size;
    const dw = w * 0.62;
    const dh = d * 0.3;
    const y0 = -d * 0.4;
    const hot = state.running;
    return g(
      null,
      body(w, d),
      rect(-dw / 2, y0, dw, dh, 0, "hp-b1"),
      path(moveTo(-dw / 2, y0) + lineTo(dw / 2, y0 + dh) + moveTo(dw / 2, y0) + lineTo(-dw / 2, y0 + dh), "hp-d"),
      circle(0, d * 0.2, w * 0.17, "hp-w"),
      at(0, d * 0.2, g(hot ? "hp-flicker" : null, path(flame(w * 0.1), hot ? "hp-warm-f" : "hp-d"))),
    );
  },

  // The cabinet, with the start of its duct on top.
  solid(item, state, env) {
    const [w, d, h] = item.size;
    const top = h * 0.86;
    const hot = state.running;
    const face = [line(-w / 2, 0, w / 2, 0, "hp-l"), [-1, 0, 1].map((i) => line(-w * 0.3, -top * 0.3 + i * top * 0.04, w * 0.3, -top * 0.3 + i * top * 0.04, "hp-d")), circle(0, top * 0.2, w * 0.13, "hp-w"), at(0, top * 0.2, g(hot ? "hp-flicker" : null, path(flame(w * 0.08), hot ? "hp-warm-f" : "hp-d")))];
    const b = build(env);
    b.box([-w / 2, -d / 2, 0], [w / 2, d / 2, top], "hp-b", onFront(env, d / 2, 0, top / 2, face));
    b.box([-w * 0.36, -d * 0.36, top], [w * 0.36, d * 0.2, h], "hp-b1");
    return b.done();
  },
};

export const printer = {
  top(item, state) {
    const [w, d] = item.size;
    const hd = d / 2;
    return g(
      null,
      rect(-w * 0.34, -hd, w * 0.68, d * 0.22, 8, "hp-w"),
      rect(-w / 2, -hd + d * 0.12, w, d * 0.7, corner(w, d, 0.1), "hp-b"),
      line(-w * 0.36, hd - d * 0.3, w * 0.36, hd - d * 0.3, "hp-l hp-thick"),
      rect(-w * 0.32, hd - d * 0.3, w * 0.64, d * 0.3, 6, state.running ? "hp-w hp-pulse" : "hp-b1"),
      circle(w * 0.38, -hd + d * 0.26, d * 0.035, state.on || state.running ? "hp-acc-f" : "hp-k"),
    );
  },

  solid(item, state, env) {
    const [w, d, h] = item.size;
    const on = state.on || state.running;
    const face = [rect(-w * 0.34, -h * 0.2, w * 0.68, h * 0.16, 4, "hp-k"), state.running ? rect(-w * 0.28, -h * 0.12, w * 0.56, h * 0.08, 0, "hp-w hp-pulse") : null, line(-w * 0.46, h * 0.2, w * 0.46, h * 0.2, "hp-l"), circle(w * 0.42, -h * 0.34, h * 0.03, on ? "hp-acc-f" : "hp-k")];
    const b = build(env);
    b.extrusion(rounded(w, d, corner(w, d, 0.08)), 0, h, "hp-b", onFront(env, d / 2, 0, h / 2, face), onTop(env, h, rect(-w * 0.36, -d * 0.3, w * 0.72, d * 0.52, 8, "hp-b3")));
    return b.done();
  },
};

export const appliance = {
  top(item, state) {
    const [w, d] = item.size;
    const r = Math.min(w, d) * 0.2;
    const on = state.on || state.running;
    return g(
      null,
      body(w, d),
      path(moveTo(-r * 0.6, -r * 0.7) + arc(r, r * 0.6, -r * 0.7, 0, 1) + moveTo(0, -r * 1.15) + lineTo(0, -r * 0.1), on ? "hp-acc hp-thick" : "hp-l hp-thick"),
    );
  },

  solid(item, state, env) {
    const [w, d, h] = item.size;
    const r = Math.min(w, h) * 0.13;
    const mark = path(moveTo(-r * 0.6, -r * 0.7) + arc(r, r * 0.6, -r * 0.7, 0, 1) + moveTo(0, -r * 1.15) + lineTo(0, -r * 0.1), state.on || state.running ? "hp-acc hp-thick" : "hp-l hp-thick");
    const b = build(env);
    b.box([-w / 2, -d / 2, 0], [w / 2, d / 2, h], "hp-b", onFront(env, d / 2, 0, h / 2, mark));
    return b.done();
  },
};
