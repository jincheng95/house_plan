// Light fixtures seen from above. A lit fixture fills with its own colour.

import { g, rect, centredRect, circle, path, moveTo, lineTo, quadTo, lit, rays, beamTicks, effectRing } from "./kit.js";
import { build, onTop } from "./iso.js";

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

  solid(item, state, env) {
    const [w, d, h] = item.size;
    const r = Math.min(w, d) / 2;
    const b = build(env);
    b.cylinder(0, 0, r * 0.6, h * 0.75, h, "hp-b3");
    lit(state, b.frustum(0, 0, r * 0.82, 0, r, h * 0.75));
    return b.done();
  },
};

// A ceiling fixture with several bulbs on one canopy. Each bulb takes its
// own state from `state.bulbs`, numbered from 1 at the top and on clockwise.

const BULBS = { two: 2, three: 3, four: 4, five: 5 };

export const bulbCount = (item) => BULBS[item.shape] || 3;

function bulbSpots(item) {
  const r = Math.min(item.size[0], item.size[1]) / 2;
  const count = bulbCount(item);
  return [...Array(count)].map((_, i) => {
    const turn = (i / count) * Math.PI * 2 - Math.PI / 2;
    return { x: Math.cos(turn) * r * 0.6, y: Math.sin(turn) * r * 0.6, r: r * 0.36, n: i + 1 };
  });
}

const bulbState = (state, n) => (state.bulbs && state.bulbs[n]) || state;

export const multi_light = {
  top(item, state) {
    const r = Math.min(item.size[0], item.size[1]) / 2;
    return g(
      null,
      bulbSpots(item).map((spot) => path(moveTo(0, 0) + lineTo(spot.x, spot.y), "hp-d")),
      circle(0, 0, r * 0.3, "hp-b3"),
      bulbSpots(item).map((spot) => lit(bulbState(state, spot.n), circle(spot.x, spot.y, spot.r))),
      rays(state, r * 1.16, r * 1.4), effectRing(state, r * 1.62),
    );
  },

  solid(item, state, env) {
    const [w, d, h] = item.size;
    const r = Math.min(w, d) / 2;
    const b = build(env);
    b.cylinder(0, 0, r * 0.3, h * 0.82, h, "hp-b3");
    for (const spot of bulbSpots(item)) {
      b.cylinder(spot.x, spot.y, spot.r * 0.4, h * 0.6, h * 0.82, "hp-b3");
      lit(bulbState(state, spot.n), b.frustum(spot.x, spot.y, spot.r * 0.55, 0, spot.r, h * 0.6));
    }
    return b.done();
  },
};

export const pendant_light = {
  top(item, state) {
    const r = Math.min(item.size[0], item.size[1]) / 2;
    return g(null, lit(state, circle(0, 0, r)), circle(0, 0, r * 0.45, "hp-d"), circle(0, 0, r * 0.12, "hp-k"), rays(state, r * 1.16, r * 1.4), effectRing(state, r * 1.62));
  },

  // The shade hangs from a canopy on a cord.
  solid(item, state, env) {
    const [w, d, h] = item.size;
    const r = Math.min(w, d) / 2;
    const shade = Math.min(h * 0.4, 220);
    const canopy = Math.min(h * 0.06, 30);
    const b = build(env);
    lit(state, b.frustum(0, 0, r, 0, r * 0.35, shade));
    b.cylinder(0, 0, 5, shade, h - canopy, "hp-k");
    b.cylinder(0, 0, Math.min(r, 60), h - canopy, h, "hp-b3");
    return b.done();
  },
};

export const recessed_light = {
  top(item, state) {
    const r = Math.min(item.size[0], item.size[1]) / 2;
    return g(null, circle(0, 0, r, "hp-b"), lit(state, circle(0, 0, r * 0.62)), rays(state, r * 1.2, r * 1.5), effectRing(state, r * 1.8));
  },

  // The trim ring shows below the ceiling and the can sits above it.
  solid(item, state, env) {
    const [w, d, h] = item.size;
    const r = Math.min(w, d) / 2;
    const trim = Math.min(8, h * 0.3);
    const b = build(env);
    lit(state, b.cylinder(0, 0, r, 0, trim));
    b.cylinder(0, 0, r * 0.78, trim, h, "hp-b3");
    return b.done();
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

  // The head leans by the light's own tilt.
  solid(item, state, env) {
    const [w, d, h] = item.size;
    const tilt = ((item.light ? item.light.tilt : 25) * Math.PI) / 180;
    const r = Math.min(w * 0.4, d * 0.32, h * 0.3);
    const reach = Math.min(d / 2 - r, h * 0.42 - r * 0.6);
    const [sy, sz] = [Math.sin(tilt), -Math.cos(tilt)];
    const mid = h * 0.45;
    const along = (t) => [0, sy * t, mid + sz * t];
    const b = build(env);
    b.cylinder(0, 0, r * 0.8, h * 0.88, h, "hp-b3");
    b.cylinder(0, 0, 7, mid, h * 0.88, "hp-b3");
    b.tube(along(-reach), along(reach * 0.65), r * 0.8, r, "hp-b");
    lit(state, b.tube(along(reach * 0.65), along(reach), r, r));
    return b.done();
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

  solid(item, state, env) {
    const [w, d, h] = item.size;
    const b = build(env);
    b.box([-w * 0.14, -d / 2, h * 0.3], [w * 0.14, -d * 0.2, h * 0.7], "hp-b3");
    b.box([-w / 2, -d * 0.2, 0], [w / 2, d * 0.32, h], "hp-b");
    lit(state, b.box([-w * 0.46, d * 0.32, h * 0.05], [w * 0.46, d / 2, h * 0.95], null));
    return b.done();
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

  solid(item, state, env) {
    const [w, d, h] = item.size;
    const r = Math.min(w, d) / 2;
    const shade = Math.min(320, h * 0.22);
    const b = build(env);
    b.cylinder(0, 0, r * 0.75, 0, 25, "hp-b3");
    b.cylinder(0, 0, 12, 25, h - shade, "hp-b3");
    lit(state, b.frustum(0, 0, r, h - shade, r * 0.7, h));
    return b.done();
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

  solid(item, state, env) {
    const [w, d, h] = item.size;
    const r = Math.min(w, d) / 2;
    const bowl = Math.min(160, h * 0.2);
    const b = build(env);
    b.cylinder(0, 0, r * 0.85, 0, 25, "hp-b3");
    b.cylinder(0, 0, 14, 25, h - bowl, "hp-b3");
    b.frustum(0, 0, r * 0.25, h - bowl, r, h, "hp-b", onTop(env, h, lit(state, circle(0, 0, r * 0.88))));
    return b.done();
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

  solid(item, state, env) {
    const [w, d, h] = item.size;
    const r = Math.min(w, d) / 2;
    const b = build(env);
    b.cylinder(0, 0, r * 0.5, 0, h * 0.05, "hp-b3");
    b.frustum(0, 0, r * 0.38, h * 0.05, r * 0.2, h * 0.42, "hp-b3");
    b.cylinder(0, 0, 8, h * 0.42, h * 0.5, "hp-b3");
    lit(state, b.frustum(0, 0, r, h * 0.5, r * 0.62, h));
    return b.done();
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

  // A half-round shade on a wall plate.
  solid(item, state, env) {
    const [w, d, h] = item.size;
    const back = -d / 2 + d * 0.18;
    const shade = [];
    for (let i = 0; i <= 12; i += 1) {
      const a = (i / 12) * Math.PI;
      shade.push([Math.cos(a) * w * 0.44, back + Math.sin(a) * (d / 2 - back)]);
    }
    const b = build(env);
    b.box([-w / 2, -d / 2, 0], [w / 2, back, h], "hp-b3");
    lit(state, b.extrusion(shade, h * 0.08, h * 0.92, null));
    return b.done();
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

  // The screw base is at the top and the globe hangs below it.
  solid(item, state, env) {
    const [w, d, h] = item.size;
    const r = Math.min(w, d, h) / 2;
    const b = build(env);
    lit(state, b.ball(0, 0, r, r));
    b.frustum(0, 0, r * 0.75, r * 1.65, r * 0.45, Math.max(r * 1.7, h * 0.75), "hp-b");
    b.cylinder(0, 0, r * 0.42, Math.max(r * 1.7, h * 0.75), Math.max(r * 2, h), "hp-b3");
    return b.done();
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

  solid(item, state, env) {
    const [w, d, h] = item.size;
    const r = Math.min(w, d) / 2;
    const lamps = [];
    for (let i = 0; i < 12; i += 1) {
      const a = i * 2.4;
      const z = h * (0.14 + 0.065 * i);
      const rr = r * (1 - z / h) * 0.95;
      lamps.push(lit(state, circle(...env.P(Math.cos(a) * rr, Math.sin(a) * rr, z), r * 0.05)));
    }
    const b = build(env);
    b.cylinder(0, 0, r * 0.12, 0, h * 0.1, "hp-b3");
    b.frustum(0, 0, r, h * 0.1, r * 0.55, h * 0.42, "hp-b");
    b.frustum(0, 0, r * 0.7, h * 0.38, r * 0.3, h * 0.72, "hp-b1");
    b.frustum(0, 0, r * 0.4, h * 0.68, 4, h, "hp-b");
    return b.done(lamps);
  },
};
