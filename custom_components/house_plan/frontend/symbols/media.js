// Screens and speakers.

import { g, rect, centredRect, circle, path, moveTo, lineTo, arcs, corner } from "./kit.js";
import { box, flat } from "./iso.js";

const face = (item) => [item.size[0], Math.max(item.size[2], item.size[1])];

const playMark = (r) => path(moveTo(-r * 0.4, -r * 0.5) + lineTo(r * 0.55, 0) + lineTo(-r * 0.4, r * 0.5) + "Z", "hp-acc-f");
const pauseMark = (r) => g(null, rect(-r * 0.45, -r * 0.5, r * 0.3, r, 0, "hp-acc-f"), rect(r * 0.15, -r * 0.5, r * 0.3, r, 0, "hp-acc-f"));

export const tv = {
  top(item, state) {
    const [w, d] = item.size;
    const t = Math.max(d, 50);
    const glow = Math.min(w * 0.42, 520);
    const mark = Math.min(w * 0.1, 120);
    return g(
      null,
      state.on ? path(moveTo(-w / 2, t / 2) + lineTo(w / 2, t / 2) + lineTo(w * 0.42, t / 2 + glow) + lineTo(-w * 0.42, t / 2 + glow) + "Z", "hp-screen-glow") : null,
      rect(-w * 0.14, -t / 2 - t * 0.5, w * 0.28, t * 0.5, 0, "hp-b3"),
      centredRect(w, t, t * 0.2, "hp-b3"),
      rect(-w / 2 + t * 0.15, t * 0.1, w - t * 0.3, t * 0.4, 0, state.on ? "hp-acc-f" : "hp-k"),
      state.phase === "playing" ? g({ transform: `translate(0 ${t / 2 + glow * 0.45})` }, playMark(mark)) : null,
      state.phase === "paused" ? g({ transform: `translate(0 ${t / 2 + glow * 0.45})` }, pauseMark(mark)) : null,
    );
  },

  iso(item, state, env) {
    const [w, d, h] = item.size;
    const hw = w / 2;
    const y = d / 2;
    const m = Math.min(40, w * 0.03);
    const front = env.facing(0, 1) > 1e-6;
    return g(
      null,
      box(env, [-hw, -y, 0], [hw, y, h], "hp-b3"),
      front ? flat(env, [[-hw + m, y, m], [hw - m, y, m], [hw - m, y, h - m], [-hw + m, y, h - m]], state.on ? "hp-screen-on" : "hp-k") : null,
    );
  },
};

export const speaker = {
  top(item, state) {
    const r = Math.min(item.size[0], item.size[1]) / 2;
    return g(
      null,
      state.running ? [arcs(0, 0, r * 1.3, r * 0.4, 3, 0, 70, "hp-acc"), arcs(0, 0, r * 1.3, r * 0.4, 3, 180, 70, "hp-acc")] : null,
      circle(0, 0, r, "hp-b"),
      circle(0, 0, r * 0.62, state.on ? "hp-w hp-acc" : "hp-w"),
      circle(0, 0, r * 0.2, state.on ? "hp-acc-f" : "hp-k"),
    );
  },
};

export const display = {
  face: true,

  top(item, state) {
    const [w, h] = face(item);
    const m = Math.min(w, h) * 0.08;
    return g(
      null,
      centredRect(w, h, corner(w, h, 0.08), "hp-b3"),
      centredRect(w - m * 2, h - m * 2, m * 0.5, state.on ? "hp-screen-on" : "hp-k"),
      state.phase === "playing" ? playMark(h * 0.22) : null,
    );
  },
};
