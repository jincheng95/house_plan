// Appliances seen from above. The front faces +y. An open door swings or
// drops out of the front; a running machine shows a quiet moving mark.

import { g, rect, centredRect, circle, line, path, moveTo, lineTo, quadTo, arc, at, arcs, wave, waveY, leaf, dropDoor, corner } from "./kit.js";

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

export const washer = { top: (item, state) => laundry(item, state, false) };
export const dryer = { top: (item, state) => laundry(item, state, true) };

export const vacuum = {
  top(item, state) {
    const [w, d] = item.size;
    const hd = d / 2;
    const r = Math.min(w, d * 0.74) / 2;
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
};
