// Screens and speakers.

import { g, rect, centredRect, circle, path, moveTo, lineTo, arcs, overlay, corner } from "./kit.js";
import { build, plate, onFront, onTop } from "./iso.js";

// A TV at least this deep, in millimetres, is taken to include its feet.

const STAND_DEPTH = 150;

const face = (item) => [item.size[0], Math.max(item.size[2], item.size[1])];

const playMark = (r) => path(moveTo(-r * 0.4, -r * 0.5) + lineTo(r * 0.55, 0) + lineTo(-r * 0.4, r * 0.5) + "Z", "hp-acc-f");
const pauseMark = (r) => g(null, rect(-r * 0.45, -r * 0.5, r * 0.3, r, 0, "hp-acc-f"), rect(r * 0.15, -r * 0.5, r * 0.3, r, 0, "hp-acc-f"));

export const tv = {
  top(item, state, env) {
    const [w, d] = item.size;
    const stands = d >= STAND_DEPTH;
    const t = stands ? 60 : Math.max(d, 50);
    const glow = Math.min(w * 0.42, 520);
    const mark = Math.min(w * 0.1, 120);
    return g(
      null,
      state.on ? overlay(env, path(moveTo(-w / 2, t / 2) + lineTo(w / 2, t / 2) + lineTo(w * 0.42, t / 2 + glow) + lineTo(-w * 0.42, t / 2 + glow) + "Z", "hp-screen-glow")) : null,
      stands ? [-1, 1].map((i) => rect(i * w * 0.36 - 15, -d / 2, 30, d, 0, "hp-b3")) : rect(-w * 0.14, -t / 2 - t * 0.5, w * 0.28, t * 0.5, 0, "hp-b3"),
      centredRect(w, t, t * 0.2, "hp-b3"),
      rect(-w / 2 + t * 0.15, t * 0.1, w - t * 0.3, t * 0.4, 0, state.on ? "hp-acc-f" : "hp-k"),
      state.phase === "playing" ? g({ transform: `translate(0 ${t / 2 + glow * 0.45})` }, playMark(mark)) : null,
      state.phase === "paused" ? g({ transform: `translate(0 ${t / 2 + glow * 0.45})` }, pauseMark(mark)) : null,
    );
  },

  // An upright panel. A body deeper than STAND_DEPTH stands on two feet, a
  // shallower one hangs from a wall bracket.
  solid(item, state, env) {
    const [w, d, h] = item.size;
    const stands = d >= STAND_DEPTH;
    const thick = Math.min(45, d * 0.6);
    const foot = stands ? Math.min(70, h * 0.1) : 0;
    const y1 = stands ? thick / 2 : d / 2;
    const y0 = y1 - thick;
    const m = Math.min(14, w * 0.015);
    const [sw, sh] = [w - m * 2, h - foot - m * 2];
    const mark = Math.min(w * 0.1, 120);
    const screen = [rect(-sw / 2, -sh / 2, sw, sh, 0, state.on ? "hp-screen-on" : "hp-k"), state.phase === "playing" ? playMark(mark) : null, state.phase === "paused" ? pauseMark(mark) : null];
    const b = build(env);
    if (stands) for (const x of [-w * 0.36, w * 0.36]) b.box([x - 15, -d / 2, 0], [x + 15, d / 2, foot], "hp-b3");
    else b.box([-w * 0.14, -d / 2, h * 0.32], [w * 0.14, y0, h * 0.68], "hp-b3");
    b.box([-w / 2, y0, foot], [w / 2, y1, h], "hp-b3", onFront(env, y1, 0, foot + (h - foot) / 2, screen));
    return b.done();
  },

  // The picture is the screen from the front, since the plan view is a bar.
  thumb(item, state) {
    const w = Math.max(...item.size.slice(0, 2));
    const h = w * 0.58;
    return g(null, rect(-w * 0.2, h / 2 + w * 0.05, w * 0.4, w * 0.035, 0, "hp-b3"), rect(-w * 0.04, h / 2, w * 0.08, w * 0.05, 0, "hp-b3"), centredRect(w, h, w * 0.02, "hp-b3"), centredRect(w * 0.95, h * 0.91, 0, state.on ? "hp-screen-on" : "hp-k"));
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

  solid(item, state, env) {
    const [w, d, h] = item.size;
    const r = Math.min(w, d) / 2;
    const b = build(env);
    b.cylinder(0, 0, r, 0, h, "hp-b", onTop(env, h, circle(0, 0, r * 0.62, state.on ? "hp-w hp-acc" : "hp-w"), circle(0, 0, r * 0.2, state.on ? "hp-acc-f" : "hp-k")));
    return b.done();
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

  solid: plate((...args) => display.top(...args)),
};
