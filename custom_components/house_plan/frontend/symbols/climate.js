// Heating, cooling and air movers.

import { g, centredRect, circle, line, path, moveTo, quadTo, text, ripples, arcs, waveY, motionLines, corner } from "./kit.js";
import { cyl, stick, flat, disc } from "./iso.js";

const face = (item) => [item.size[0], Math.max(item.size[2], item.size[1])];

// The stroke class for a climate phase.
const tone = (state) => (state.phase === "cooling" ? "hp-cool" : state.phase === "heating" || state.phase === "preheating" ? "hp-warm" : "hp-acc");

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

  iso(item, state, env) {
    const [w, , h] = item.size;
    const r = w / 2;
    const arms = [];
    for (let i = 0; i < 4; i += 1) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      const b = 0.16;
      arms.push(
        flat(env, [
          [Math.cos(a - b) * r * 0.2, Math.sin(a - b) * r * 0.2, 60],
          [Math.cos(a - b) * r, Math.sin(a - b) * r, 60],
          [Math.cos(a + b) * r, Math.sin(a + b) * r, 60],
          [Math.cos(a + b) * r * 0.2, Math.sin(a + b) * r * 0.2, 60],
        ], "hp-b1"),
      );
    }
    return g(
      null,
      state.running ? disc(env, 0, 0, r, 60, "hp-field") : null,
      arms,
      stick(env, [0, 0, 90], [0, 0, h], "hp-l hp-thick"),
      cyl(env, 0, 0, r * 0.18, 30, 100, "hp-b"),
    );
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
