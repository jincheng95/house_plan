// Light fixtures seen from above. A lit fixture fills with its own colour.

import { g, rect, centredRect, circle, path, moveTo, lineTo, quadTo, lit, rays, beamTicks, effectRing } from "./kit.js";
import { cyl, frustum, stick, disc } from "./iso.js";

export const ceiling_light = {
  top(item, state) {
    const r = Math.min(item.size[0], item.size[1]) / 2;
    return g(
      null,
      lit(state, circle(0, 0, r)),
      circle(0, 0, r * 0.62, "hp-d"),
      path(moveTo(-r, 0) + lineTo(-r * 0.62, 0) + moveTo(r, 0) + lineTo(r * 0.62, 0) + moveTo(0, -r) + lineTo(0, -r * 0.62) + moveTo(0, r) + lineTo(0, r * 0.62), "hp-d"),
      rays(state, r * 1.16, r * 1.4), effectRing(state, r * 1.62),
    );
  },
};

export const pendant_light = {
  top(item, state) {
    const r = Math.min(item.size[0], item.size[1]) / 2;
    return g(null, lit(state, circle(0, 0, r)), circle(0, 0, r * 0.45, "hp-d"), circle(0, 0, r * 0.12, "hp-k"), rays(state, r * 1.16, r * 1.4), effectRing(state, r * 1.62));
  },

  iso(item, state, env) {
    const [w, , h] = item.size;
    const r = w / 2;
    const shade = Math.min(h * 0.4, 220);
    return g(null, stick(env, [0, 0, shade], [0, 0, h], "hp-l"), lit(state, frustum(env, 0, 0, r, 0, r * 0.35, shade)));
  },
};

export const recessed_light = {
  top(item, state) {
    const r = Math.min(item.size[0], item.size[1]) / 2;
    return g(null, circle(0, 0, r, "hp-b"), lit(state, circle(0, 0, r * 0.62)), rays(state, r * 1.2, r * 1.5), effectRing(state, r * 1.8));
  },
};

export const spot_light = {
  top(item, state) {
    const [w, d] = item.size;
    const r = w * 0.42;
    return g(
      null,
      rect(-w * 0.3, -d / 2, w * 0.6, d * 0.62, w * 0.12, "hp-b"),
      lit(state, circle(0, d / 2 - r, r)),
      circle(0, d / 2 - r, r * 0.45, "hp-d"),
      beamTicks(state, d / 2 + w * 0.1, w * 0.3, w * 0.3),
    );
  },
};

export const flood_light = {
  top(item, state) {
    const [w, d] = item.size;
    const hw = w / 2;
    const hd = d / 2;
    return g(
      null,
      rect(-w * 0.14, -hd, w * 0.28, d * 0.3, 0, "hp-b3"),
      path(moveTo(-hw * 0.6, -hd * 0.5) + lineTo(hw * 0.6, -hd * 0.5) + lineTo(hw, hd * 0.55) + lineTo(-hw, hd * 0.55) + "Z", "hp-b"),
      lit(state, rect(-hw, hd * 0.55, w, hd * 0.45, hd * 0.12)),
      beamTicks(state, hd + d * 0.12, d * 0.3, w * 0.3),
    );
  },
};

export const floor_lamp = {
  top(item, state) {
    const r = Math.min(item.size[0], item.size[1]) / 2;
    return g(
      null,
      circle(0, 0, r * 0.78, "hp-d hp-dash"),
      lit(state, circle(0, 0, r)),
      circle(0, 0, r * 0.5, "hp-d"),
      circle(0, 0, r * 0.14, "hp-k"),
      rays(state, r * 1.16, r * 1.4), effectRing(state, r * 1.62),
    );
  },

  iso(item, state, env) {
    const [w, , h] = item.size;
    const r = w / 2;
    const shade = Math.min(320, h * 0.22);
    return g(
      null,
      cyl(env, 0, 0, r * 0.7, 0, 30, "hp-b3"),
      stick(env, [0, 0, 30], [0, 0, h - shade], "hp-l hp-thick"),
      lit(state, frustum(env, 0, 0, r, h - shade, r * 0.7, h)),
    );
  },
};

export const uplighter = {
  top(item, state) {
    const r = Math.min(item.size[0], item.size[1]) / 2;
    return g(
      null,
      circle(0, 0, r, "hp-b"),
      lit(state, circle(0, 0, r * 0.74)),
      path(moveTo(-r * 0.3, r * 0.1) + lineTo(0, -r * 0.22) + lineTo(r * 0.3, r * 0.1), "hp-d"),
      rays(state, r * 1.16, r * 1.4), effectRing(state, r * 1.62),
    );
  },

  iso(item, state, env) {
    const [w, , h] = item.size;
    const r = w / 2;
    return g(
      null,
      cyl(env, 0, 0, r * 0.8, 0, 30, "hp-b3"),
      stick(env, [0, 0, 30], [0, 0, h - 160], "hp-l hp-thick"),
      frustum(env, 0, 0, r * 0.25, h - 160, r, h, "hp-b"),
      lit(state, disc(env, 0, 0, r * 0.85, h)),
    );
  },
};

export const table_lamp = {
  top(item, state) {
    const r = Math.min(item.size[0], item.size[1]) / 2;
    let d = "";
    const pleats = 10;
    for (let i = 0; i < pleats; i += 1) {
      const a = (i / pleats) * Math.PI * 2;
      d += moveTo(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5) + lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    return g(null, lit(state, circle(0, 0, r)), path(d, "hp-d"), circle(0, 0, r * 0.5, "hp-d"), rays(state, r * 1.16, r * 1.4), effectRing(state, r * 1.62));
  },

  iso(item, state, env) {
    const [w, , h] = item.size;
    const r = w / 2;
    return g(
      null,
      cyl(env, 0, 0, r * 0.45, 0, h * 0.12, "hp-b3"),
      stick(env, [0, 0, h * 0.12], [0, 0, h * 0.5], "hp-l hp-thick"),
      lit(state, frustum(env, 0, 0, r, h * 0.48, r * 0.6, h)),
    );
  },
};

export const wall_light = {
  top(item, state) {
    const [w, d] = item.size;
    const hw = w / 2;
    const hd = d / 2;
    return g(
      null,
      rect(-hw, -hd, w, d * 0.22, 0, "hp-b3"),
      lit(state, path(moveTo(-hw * 0.85, -hd + d * 0.22) + lineTo(hw * 0.85, -hd + d * 0.22) + quadTo(hw * 0.85, hd, 0, hd) + quadTo(-hw * 0.85, hd, -hw * 0.85, -hd + d * 0.22) + "Z")),
      beamTicks(state, hd + d * 0.14, d * 0.3, w * 0.26),
    );
  },
};

export const led_strip = {
  top(item, state) {
    const [w, d] = item.size;
    const t = Math.max(d, w * 0.03, 24);
    const dots = [];
    const count = Math.max(3, Math.min(24, Math.round(w / 90)));
    for (let i = 0; i < count; i += 1) dots.push(circle(-w / 2 + (w * (i + 0.5)) / count, 0, t * 0.16, "hp-k"));
    return g(null, lit(state, centredRect(w, t, t / 2)), state.on ? null : dots);
  },
};

export const bulb = {
  top(item, state) {
    const r = Math.min(item.size[0], item.size[1]) / 2;
    return g(
      null,
      lit(state, circle(0, 0, r * 0.72)),
      path(moveTo(-r * 0.3, -r * 0.3) + lineTo(r * 0.3, r * 0.3) + moveTo(r * 0.3, -r * 0.3) + lineTo(-r * 0.3, r * 0.3), "hp-d"),
      rays(state, r * 0.9, r * 1.15),
      effectRing(state, r * 1.4),
    );
  },
};

export const tree_lights = {
  top(item, state) {
    const r = Math.min(item.size[0], item.size[1]) / 2;
    const tiers = [];
    [1, 0.68, 0.38].forEach((k, tier) => {
      const points = 9 - tier * 2;
      let d = "";
      for (let i = 0; i <= points * 2; i += 1) {
        const a = (i / (points * 2)) * Math.PI * 2 + tier * 0.4;
        const rr = r * k * (i % 2 ? 0.74 : 1);
        d += (i ? "L" : "M") + `${(Math.cos(a) * rr).toFixed(1)} ${(Math.sin(a) * rr).toFixed(1)}`;
      }
      tiers.push(path(d + "Z", tier === 1 ? "hp-b1" : "hp-b"));
    });
    const lamps = [];
    for (let i = 0; i < 11; i += 1) {
      const a = i * 2.4;
      const rr = r * (0.22 + 0.066 * i);
      lamps.push(lit(state, circle(Math.cos(a) * rr, Math.sin(a) * rr, r * 0.06)));
    }
    return g(null, tiers, lamps, rays(state, r * 1.06, r * 1.2, 12), effectRing(state, r * 1.32));
  },

  iso(item, state, env) {
    const [w, , h] = item.size;
    const r = w / 2;
    const lamps = [];
    for (let i = 0; i < 12; i += 1) {
      const a = i * 2.4;
      const z = h * (0.14 + 0.065 * i);
      const rr = r * (1 - z / h) * 0.95;
      lamps.push(lit(state, circle(...env.P(Math.cos(a) * rr, Math.sin(a) * rr, z), r * 0.05)));
    }
    return g(
      null,
      cyl(env, 0, 0, r * 0.12, 0, h * 0.12, "hp-b3"),
      frustum(env, 0, 0, r, h * 0.1, r * 0.55, h * 0.42, "hp-b"),
      frustum(env, 0, 0, r * 0.7, h * 0.38, r * 0.3, h * 0.72, "hp-b1"),
      frustum(env, 0, 0, r * 0.4, h * 0.68, 4, h, "hp-b"),
      lamps,
    );
  },
};
