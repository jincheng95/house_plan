// Heating, cooling and air movers.

import { g, centredRect, circle, line, path, moveTo, quadTo, text, ripples, arcs, waveY, motionLines, corner } from "./kit.js";
import { build, plate, oval, rounded, onFront, onBack, onTop } from "./iso.js";
import { tone } from "./shared.js";

const face = (item) => [item.size[0], Math.max(item.size[2], item.size[1])];

// A blade-turn time in seconds. Faster at a higher level.
const spinTime = (state) => `animation-duration:${(3.2 - 2.4 * (state.level || 0.5)).toFixed(2)}s`;

function blades(count, r, width, cls) {
  const out = [];
  for (let i = 0; i < count; i += 1) {
    const d = moveTo(0, -r * 0.16) + quadTo(width, -r * 0.5, width * 0.7, -r * 0.96) + quadTo(0, -r * 1.06, -width * 0.7, -r * 0.96) + quadTo(-width, -r * 0.5, 0, -r * 0.16) + "Z";
    out.push(g({ transform: `rotate(${(360 / count) * i})` }, path(d, cls)));
  }
  return out;
}

export const thermostat = {
  face: true,

  top(item, state, env) {
    const [w, h] = face(item);
    const r = Math.min(w, h) * 0.5;
    return g(
      null,
      circle(0, 0, r, "hp-b"),
      circle(0, 0, r * 0.7, state.running ? `hp-w ${tone(state)} hp-thick` : "hp-w"),
      line(0, -r * 0.7, 0, -r * 0.5, "hp-l"),
      state.running ? null : circle(0, 0, r * 0.1, "hp-k"),
      env.live && state.value ? text(state.value, 0, r + 8 / env.scale, env) : null,
    );
  },

  solid: plate((item, state, env) => thermostat.top(item, state, { ...env, live: false }), (w, h, mid) => oval(Math.min(w, h) / 2, Math.min(w, h) / 2, 0, mid)),
};

export const radiator = {
  top(item, state, env) {
    const [w, d] = item.size;
    const fins = [];
    const count = Math.max(4, Math.round(w / 85));
    for (let i = 1; i < count; i += 1) fins.push(line(-w / 2 + (w * i) / count, -d / 2, -w / 2 + (w * i) / count, d / 2, "hp-d"));
    return g(
      null,
      centredRect(w, d, d * 0.25, state.running ? "hp-b hp-warm" : "hp-b"),
      fins,
      state.running ? ripples(-w * 0.38, w * 0.38, d / 2 + d * 0.7, d * 0.9, 3, "hp-warm") : null,
      env.live && state.value && !state.running ? text(state.value, 0, d / 2 + 9 / env.scale, env) : null,
    );
  },

  solid(item, state, env) {
    const [w, d, h] = item.size;
    const fins = Math.max(4, Math.round(w / 85));
    const front = [];
    for (let i = 1; i < fins; i += 1) front.push(line(-w / 2 + (w * i) / fins, -h * 0.42, -w / 2 + (w * i) / fins, h * 0.42, "hp-d"));
    const cls = state.running ? "hp-b hp-warm" : "hp-b";
    const b = build(env);
    b.box([-w / 2, -d / 2, 0], [w / 2, d / 2, h], cls, onFront(env, d / 2, 0, h / 2, front), onBack(env, -d / 2, 0, h / 2, front));
    return b.done();
  },
};

export const air_conditioner = {
  top(item, state) {
    const [w, d] = item.size;
    return g(
      null,
      centredRect(w, d, corner(w, d, 0.25), "hp-b"),
      line(-w * 0.42, d * 0.22, w * 0.42, d * 0.22, "hp-l"),
      line(-w * 0.42, -d * 0.1, w * 0.42, -d * 0.1, "hp-d"),
      circle(w * 0.4, -d * 0.3, d * 0.07, state.on ? "hp-acc-f" : "hp-k"),
      state.running ? ripples(-w * 0.36, w * 0.36, d / 2 + d * 0.45, d * 0.55, 3, tone(state)) : null,
    );
  },

  solid(item, state, env) {
    const [w, d, h] = item.size;
    const vent = state.running ? `${tone(state)} hp-thick` : "hp-l";
    const face = [line(-w * 0.45, h * 0.24, w * 0.45, h * 0.24, "hp-d"), line(-w * 0.42, h * 0.38, w * 0.42, h * 0.38, vent), circle(w * 0.42, h * 0.12, h * 0.025, state.on ? "hp-acc-f" : "hp-k")];
    const b = build(env);
    b.box([-w / 2, -d / 2, 0], [w / 2, d / 2, h], "hp-w", onFront(env, d / 2, 0, h / 2, face));
    return b.done();
  },
};

export const ceiling_fan = {
  top(item, state) {
    const r = Math.min(item.size[0], item.size[1]) / 2;
    return g(
      null,
      g({ class: state.running ? "hp-spin" : null, style: state.running ? spinTime(state) : null }, circle(0, 0, r, "hp-none"), blades(4, r, r * 0.17, "hp-b1")),
      state.running ? motionLines(r * 0.72, 4) : null,
      circle(0, 0, r * 0.2, "hp-b"),
      circle(0, 0, r * 0.07, state.running ? "hp-acc-f" : "hp-k"),
    );
  },

  // A rod from the ceiling, a motor and level blades.
  solid(item, state, env) {
    const [w, d, h] = item.size;
    const r = Math.min(w, d) / 2;
    const low = h * 0.3;
    const turning = g({ class: state.running ? "hp-spin" : null, style: state.running ? spinTime(state) : null }, circle(0, 0, r, "hp-none"), blades(4, r, r * 0.17, "hp-b1"));
    const b = build(env);
    b.cylinder(0, 0, r * 0.13, 0, low - 5, "hp-w");
    b.part([-r, -r, low - 4], [r, r, low + 4], g(null, state.running ? onTop(env, low, circle(0, 0, r, "hp-field")) : null, onTop(env, low, turning)));
    b.cylinder(0, 0, r * 0.18, low + 5, h * 0.55, "hp-b");
    b.cylinder(0, 0, 14, h * 0.55, h * 0.9, "hp-b3");
    b.cylinder(0, 0, r * 0.12, h * 0.9, h, "hp-b3");
    return b.done();
  },
};

export const pedestal_fan = {
  top(item, state) {
    const r = Math.min(item.size[0], item.size[1]) / 2;
    return g(
      null,
      circle(0, 0, r * 0.5, "hp-d hp-dash"),
      circle(0, 0, r, "hp-w"),
      g({ class: state.running ? "hp-spin" : null, style: state.running ? spinTime(state) : null }, circle(0, 0, r * 0.9, "hp-none"), blades(3, r * 0.9, r * 0.3, "hp-b")),
      state.running ? motionLines(r * 0.66, 3) : null,
      circle(0, 0, r * 0.16, state.running ? "hp-acc-f" : "hp-k"),
    );
  },

  // A round base, a pole and a round caged head that faces the front.
  solid(item, state, env) {
    const [w, d, h] = item.size;
    const r = Math.min(w / 2, h * 0.42);
    const deep = Math.min(d * 0.3, 130);
    const mid = h - r;
    const [y0, y1] = [d * 0.02, d * 0.02 + deep];
    const turning = () => g({ class: state.running ? "hp-spin" : null, style: state.running ? spinTime(state) : null }, circle(0, 0, r * 0.88, "hp-none"), blades(3, r * 0.88, r * 0.3, "hp-b"));
    const cage = () => [circle(0, 0, r * 0.94, "hp-w"), turning(), state.running ? motionLines(r * 0.66, 3) : null, circle(0, 0, r * 0.72, "hp-d"), circle(0, 0, r * 0.46, "hp-d"), circle(0, 0, r * 0.17, state.running ? "hp-acc-f" : "hp-k")];
    const b = build(env);
    b.cylinder(0, 0, Math.min(w, d) * 0.45, 0, 28, "hp-b3");
    b.cylinder(0, -d * 0.06, 16, 28, mid - 45, "hp-b3");
    b.tube([0, -d * 0.24, mid], [0, y0, mid], 48, 62, "hp-b3");
    b.tube([0, y0, mid], [0, y1, mid], r, r, "hp-b", onFront(env, y1, 0, mid, cage()), onBack(env, y0, 0, mid, cage(), circle(0, 0, 60, "hp-b3")));
    return b.done();
  },
};

export const purifier = {
  top(item, state) {
    const [w, d] = item.size;
    const r = Math.min(w, d) / 2;
    return g(
      null,
      centredRect(w, d, r * 0.5, "hp-b"),
      circle(0, 0, r * 0.66, "hp-w"),
      circle(0, 0, r * 0.44, "hp-d"),
      circle(0, 0, r * 0.22, "hp-d"),
      state.running ? [0, 90, 180, 270].map((deg) => arcs(0, 0, r * 1.25, r * 0.3, 2, deg, 50, "hp-acc")) : null,
      state.running ? circle(0, 0, r * 0.1, "hp-acc-f") : null,
    );
  },

  solid(item, state, env) {
    const [w, d, h] = item.size;
    const r = Math.min(w, d) / 2;
    const slots = [];
    for (let y = -h * 0.12; y < h * 0.42; y += 40) slots.push(line(-w * 0.32, y, w * 0.32, y, "hp-d"));
    const face = [slots, circle(0, -h * 0.34, Math.min(w, h) * 0.05, state.running ? "hp-acc-f" : "hp-k")];
    const b = build(env);
    b.extrusion(rounded(w, d, r * 0.5), 0, h, "hp-b", onFront(env, d / 2, 0, h / 2, face), onTop(env, h, circle(0, 0, r * 0.66, state.running ? "hp-w hp-acc" : "hp-w"), circle(0, 0, r * 0.44, "hp-d"), circle(0, 0, r * 0.22, "hp-d")));
    return b.done();
  },
};

export const vent = {
  top(item, state) {
    const [w, d] = item.size;
    const slats = [];
    for (let i = 1; i < 4; i += 1) slats.push(line(-w * 0.42, -d / 2 + (d * i) / 4, w * 0.42, -d / 2 + (d * i) / 4, "hp-l"));
    const flowing = state.running || state.open > 0 || state.on;
    return g(
      null,
      centredRect(w, d, corner(w, d, 0.1), "hp-b"),
      slats,
      flowing ? [-0.25, 0, 0.25].map((k, i) => g(`hp-pulse hp-n${i}`, waveY(w * k, d * 0.7, d * 1.7, d * 0.14, "hp-acc"))) : null,
    );
  },
};
