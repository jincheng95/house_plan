// Sensors. A triggered sensor shows its detection field.

import { g, rect, centredRect, circle, line, path, moveTo, lineTo, quadTo, text, at, arcs, wedge, corner } from "./kit.js";

const face = (item) => [item.size[0], Math.max(item.size[2], item.size[1])];

// A ring that grows and fades, for alarms.
const alarmRings = (r, cls) => [g("hp-ring", circle(0, 0, r, cls)), g("hp-ring hp-n1", circle(0, 0, r, cls))];

export const motion_sensor = {
  top(item, state) {
    const r = Math.min(item.size[0], item.size[1]) / 2;
    return g(
      null,
      state.on ? g("hp-pulse", wedge(r * 9, 80, "hp-field")) : null,
      circle(0, 0, r, "hp-b"),
      path(moveTo(-r * 0.55, r * 0.1) + quadTo(0, r * 0.75, r * 0.55, r * 0.1), "hp-d"),
      circle(0, -r * 0.1, r * 0.3, state.on ? "hp-acc-f" : "hp-w"),
    );
  },
};

export const presence_sensor = {
  face: true,

  top(item, state) {
    const [w, h] = face(item);
    const m = Math.min(w, h);
    return g(
      null,
      state.on ? [circle(0, 0, m * 2.3, "hp-field"), arcs(0, 0, m * 1.1, m * 0.55, 2, 90, 300, "hp-acc")] : null,
      centredRect(w, h, corner(w, h, 0.22), "hp-b"),
      circle(0, 0, m * 0.2, state.on ? "hp-acc-f" : "hp-w"),
      state.on ? null : circle(0, 0, m * 0.34, "hp-d"),
    );
  },
};

export const climate_sensor = {
  face: true,

  top(item, state, env) {
    const [w, h] = face(item);
    const m = Math.min(w, h);
    return g(
      null,
      centredRect(w, h, corner(w, h, 0.2), "hp-b"),
      line(0, -m * 0.28, 0, m * 0.08, "hp-l hp-thick"),
      circle(0, m * 0.18, m * 0.13, "hp-k"),
      env.live && state.value ? text(state.value, 0, h / 2 + 8 / env.scale, env) : null,
    );
  },
};

export const contact_sensor = {
  face: true,

  top(item, state) {
    const [w, h] = face(item);
    const gap = state.open > 0 || state.on ? w * 0.34 : w * 0.06;
    const bw = w * 0.56;
    const mw = w * 0.26;
    const x0 = -(bw + gap + mw) / 2;
    const open = state.open > 0 || state.on;
    return g(
      null,
      rect(x0, -h / 2, bw, h, h * 0.2, "hp-b"),
      rect(x0 + bw + gap, -h * 0.36, mw, h * 0.72, h * 0.16, open ? "hp-w hp-warn" : "hp-b3"),
      open ? path(moveTo(x0 + bw + gap * 0.3, -h * 0.2) + lineTo(x0 + bw + gap * 0.7, 0) + lineTo(x0 + bw + gap * 0.3, h * 0.2), "hp-warn") : null,
    );
  },
};

const drop = (r) => moveTo(0, -r) + quadTo(r * 0.95, r * 0.2, 0, r * 0.75) + quadTo(-r * 0.95, r * 0.2, 0, -r);

export const leak_sensor = {
  top(item, state) {
    const r = Math.min(item.size[0], item.size[1]) / 2;
    return g(
      null,
      state.on ? alarmRings(r * 1.6, "hp-cool") : null,
      circle(0, 0, r, "hp-b"),
      path(drop(r * 0.55) + "Z", state.on ? "hp-cool-f" : "hp-w"),
    );
  },
};

export const smoke_alarm = {
  top(item, state) {
    const r = Math.min(item.size[0], item.size[1]) / 2;
    let slits = "";
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2;
      slits += moveTo(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5) + lineTo(Math.cos(a) * r * 0.78, Math.sin(a) * r * 0.78);
    }
    return g(
      null,
      state.on ? alarmRings(r * 1.7, "hp-alert") : null,
      circle(0, 0, r, "hp-b"),
      path(slits, "hp-d"),
      circle(0, 0, r * 0.3, state.on ? "hp-alert-f" : "hp-w"),
    );
  },
};

export const camera = {
  top(item, state) {
    const [w, d] = item.size;
    const r = w * 0.3;
    return g(
      null,
      at(0, d * 0.3, wedge(Math.max(w, d) * 4.5, 70, state.running ? "hp-field" : "hp-field hp-faint")),
      rect(-w / 2, -d / 2, w, d * 0.7, corner(w, d, 0.2), "hp-b"),
      rect(-w * 0.32, d * 0.2 - 1, w * 0.64, d * 0.3, w * 0.08, "hp-b3"),
      circle(0, -d * 0.12, r, state.on ? "hp-w" : "hp-b3"),
      circle(0, -d * 0.12, r * 0.4, state.running ? "hp-alert-f" : "hp-k"),
    );
  },
};
