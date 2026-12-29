// The rulers along the top and left edges of the plan. They count from an
// origin: the top left corner of the room in scope, else of the floor's
// rooms, at the face of the wall.
//
// Pure functions. `views/rulers.js` draws what they answer.

import { bbox } from "./geometry.js";

const MM_PER_INCH = 25.4;

// Numbered steps and the small steps between them, in millimetres.

const METRIC = [[50, 10], [100, 10], [500, 100], [1000, 100], [5000, 1000], [10000, 1000], [50000, 10000]];
const INCHES = [[6, 1], [12, 1], [24, 6], [48, 12], [96, 12], [240, 48], [480, 120], [1200, 240]].map((pair) => pair.map((inches) => inches * MM_PER_INCH));
const IMPERIAL = [[6, 1], [12, 1], [24, 6], [60, 12], [120, 12], [240, 60], [600, 120], [1200, 120]].map((pair) => pair.map((inches) => inches * MM_PER_INCH));

// The smallest step whose numbers stand at least `minPixels` apart:
// `{ major, minor }` in millimetres.

export function rulerStep(pxPerMm, system = "metric", minPixels = 64) {
  const steps = { imperial: IMPERIAL, inches: INCHES }[system] || METRIC;
  const [major, minor] = steps.find(([step]) => step * pxPerMm >= minPixels) || steps[steps.length - 1];
  return { major, minor };
}

// The marks between `from` and `to` on one axis: `[{ at, value, major }]`.
// `at` is the plan coordinate and `value` the distance from `origin`.

export function rulerTicks(from, to, origin, { major, minor }) {
  const each = Math.round(major / minor);
  const ticks = [];
  for (let k = Math.ceil((from - origin) / minor); k * minor + origin <= to; k += 1) {
    ticks.push({ at: origin + k * minor, value: k * minor, major: k % each === 0 });
  }
  return ticks;
}

// A number on the ruler: metres, feet and inches, or inches.

export function rulerLabel(value, { major }, system = "metric") {
  const sign = value < -0.5 ? "-" : "";
  const abs = Math.abs(value);
  if (system === "metric") return sign + (abs / 1000).toFixed(major >= 1000 ? 0 : major >= 100 ? 1 : 2);
  const inches = Math.round(abs / MM_PER_INCH);
  if (system === "inches") return `${sign}${inches}`;
  const [feet, rest] = [Math.floor(inches / 12), inches % 12];
  return `${sign}${feet}'${rest ? ` ${rest}"` : ""}`;
}

export const rulerUnit = (system = "metric") => ({ imperial: "ft", inches: "in" })[system] || "m";

// Where the rulers read zero. `face` is half the wall's thickness.

export function rulerOrigin(floor, roomId = null, face = 0) {
  const room = floor?.rooms.find((r) => r.id === roomId);
  const points = room ? room.polygon : (floor?.rooms || []).flatMap((r) => r.polygon);
  if (!points.length) return [0, 0];
  const box = bbox(points);
  return [box.x + face, box.y + face];
}
