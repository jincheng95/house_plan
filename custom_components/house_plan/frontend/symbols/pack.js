// Draws a furniture pack's item from its parts. A part is a simple shape in
// fractions of the item's size: `x`, `z` its middle across and in depth with
// the front at +z, `w`, `d` its width and depth, `y` its underside and `h`
// its height.

import { s, g } from "../lib/svg.js";
import { lit } from "./kit.js";
import { build, oval, rounded } from "./iso.js";

const ROLES = new Set("body fabric cushion wood white front metal dark glass plant pot accent paint".split(" "));
const HEX = /^#[0-9a-f]{6}$/i;
const TOO_SMALL = 0.6;
const MIDDLE = 0.02;

// Where a part sits along one axis of an item of size `now` that was drawn
// for size `was`, as `[middle, extent]` in millimetres from the item's middle.
// A part that keeps its size also keeps its distance from the nearer edge.

function along(middle, extent, was, now, keeps) {
  if (!keeps || now < was * TOO_SMALL) return [middle * now, extent * now];
  const at = middle * was;
  const side = Math.abs(middle) < MIDDLE ? 0 : Math.sign(middle);
  return [side * (now / 2 - (was / 2 - Math.abs(at))), extent * was];
}

// A part's place in the item's frame: x to the right, y to the front, z up.

function place(part, entry, item) {
  const fix = part.fix || "";
  const [w0, d0, h0] = entry.size;
  const [w1, d1, h1] = item.size;
  const [cx, w] = along(part.x, part.w, w0, w1, fix.includes("w"));
  const [cy, d] = along(part.z, part.d, d0, d1, fix.includes("d"));
  const [mid, h] = along(part.y + part.h / 2 - 0.5, part.h, h0, h1, fix.includes("h"));
  const z0 = Math.max(0, mid + h1 / 2 - h / 2);
  return { cx, cy, w, d, h, z0, z1: z0 + h, kx: w / (part.w || 1), ky: d / (part.d || 1) };
}

function turned(points, deg, cx, cy) {
  if (!deg) return points;
  const [c, sn] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
  return points.map(([x, y]) => [cx + (x - cx) * c - (y - cy) * sn, cy + (x - cx) * sn + (y - cy) * c]);
}

const rectangle = (cx, cy, w, d) => [[cx - w / 2, cy - d / 2], [cx + w / 2, cy - d / 2], [cx + w / 2, cy + d / 2], [cx - w / 2, cy + d / 2]];

// The width of a shell at the share `t` of its depth.

function widthAt(plan, t) {
  if (!plan) return 1;
  if (t <= plan[0][0]) return plan[0][1];
  for (let i = 1; i < plan.length; i += 1) {
    const [[t0, w0], [t1, w1]] = [plan[i - 1], plan[i]];
    if (t <= t1) return t1 > t0 ? w0 + ((w1 - w0) * (t - t0)) / (t1 - t0) : w1;
  }
  return plan[plan.length - 1][1];
}

// The plan outline of a part, or null for one that is drawn as a round bar.

function outline(part, at) {
  const { cx, cy, w, d } = at;
  if (part.shape === "cyl" && !part.axis) return oval(Math.min(w, d) / 2, Math.min(w, d) / 2, cx, cy);
  if (part.shape === "sphere" || part.shape === "lathe") return oval(w / 2, d / 2, cx, cy);
  if (part.shape === "rbox") return turned(rounded(w, d, (part.round ?? 0.2) * Math.min(w, d, at.h), cx, cy), part.rot, cx, cy);
  if (part.shape === "poly" && (part.axis || "y") === "y") return turned(part.pts.map(([a, c]) => [cx + a * w, cy + c * d]), part.rot, cx, cy);
  return turned(rectangle(cx, cy, w, d), part.rot, cx, cy);
}

// Adds one part to a solid and returns its shapes.

function solidPart(b, part, at, cls) {
  const { cx, cy, w, d, h, z0, z1 } = at;
  const mid = (z0 + z1) / 2;
  switch (part.shape) {
    case "cyl":
      if (part.axis === "x") return [b.tube([cx - w / 2, cy, mid], [cx + w / 2, cy, mid], Math.min(d, h) / 2, undefined, cls)];
      if (part.axis === "z") return [b.tube([cx, cy - d / 2, mid], [cx, cy + d / 2, mid], Math.min(w, h) / 2, undefined, cls)];
      return [b.cylinder(cx, cy, Math.min(w, d) / 2, z0, z1, cls)];
    case "sphere":
      return [b.ball(cx, cy, mid, (w + d) / 4, h / 2, cls)];
    case "lathe": {
      const r = (w + d) / 4;
      const rings = (part.profile || []).map(([radius, height]) => [Math.max(0.5, radius * r), z0 + height * h]);
      const out = [];
      for (let i = 1; i < rings.length; i += 1) {
        const [[r0, a], [r1, c]] = [rings[i - 1], rings[i]];
        if (c > a + 0.5) out.push(b.frustum(cx, cy, r0, a, r1, c, cls));
      }
      return out.length ? out : [b.cylinder(cx, cy, r, z0, z1, cls)];
    }
    case "loft": {
      const top = rectangle(cx + ((part.tx ?? part.x) - part.x) * at.kx * part.w, cy + ((part.tz ?? part.z) - part.z) * at.ky * part.d, (part.tw ?? part.w) * at.kx, (part.td ?? part.d) * at.ky);
      return [b.loft(turned(rectangle(cx, cy, w, d), part.rot, cx, cy), z0, turned(top, part.rot, cx, cy), z1, cls)];
    }
    case "shell": {
      const side = part.side || [[0, 0, 1], [1, 0, 1]];
      const out = [];
      for (let i = 1; i < side.length; i += 1) {
        const [[t0, low0, high0], [t1, low1, high1]] = [side[i - 1], side[i]];
        if (t1 <= t0) continue;
        const wide = ((widthAt(part.plan, t0) + widthAt(part.plan, t1)) / 2) * w;
        const [low, high] = [z0 + ((low0 + low1) / 2) * h, z0 + ((high0 + high1) / 2) * h];
        const deep = (t1 - t0) * d;
        const slice = rounded(wide, deep, (part.round ?? 0.25) * Math.min(wide, deep), cx, cy - d / 2 + ((t0 + t1) / 2) * d);
        if (high > low + 0.5) out.push(b.extrusion(slice, low, high, cls));
      }
      return out.length ? out : [b.box([cx - w / 2, cy - d / 2, z0], [cx + w / 2, cy + d / 2, z1], cls)];
    }
    case "poly":
      if (part.axis === "z") return [b.panel(part.pts.map(([a, c]) => [cx + a * w, mid + c * h]), cy - d / 2, cy + d / 2, cls)];
      if (part.axis === "x") return [b.box([cx - w / 2, cy - d / 2, z0], [cx + w / 2, cy + d / 2, z1], cls)];
      return [b.extrusion(outline(part, at), z0, z1, cls)];
    case "box":
      if (!part.rot) return [b.box([cx - w / 2, cy - d / 2, z0], [cx + w / 2, cy + d / 2, z1], cls)];
      return [b.extrusion(outline(part, at), z0, z1, cls)];
    default:
      return [b.extrusion(outline(part, at), z0, z1, cls)];
  }
}

const roleOf = (part) => (ROLES.has(part.color) ? part.color : "body");
const classOf = (part) => `hp-b hp-pk-${roleOf(part)}`;

// Gives a shape the part's own colour, or the light's while it shines.

function toned(node, part, state, colour = part.color) {
  if (part.glow) return lit(state, node);
  if (HEX.test(colour || "")) node.setAttribute("style", `fill:${colour}`);
  return node;
}

function topMark(mark, [w, d]) {
  const cls = mark.fill ? "hp-b3" : "hp-d";
  if (mark.shape === "circle") return s("circle", { cx: (mark.x || 0) * w, cy: (mark.z || 0) * d, r: (mark.r ?? 0.5) * Math.min(w, d), class: cls });
  if (mark.shape === "line") return s("line", { x1: mark.x1 * w, y1: mark.z1 * d, x2: mark.x2 * w, y2: mark.z2 * d, class: "hp-d" });
  const [rw, rd] = [(mark.w ?? 1) * w, (mark.d ?? 1) * d];
  return s("rect", { x: (mark.x || 0) * w - rw / 2, y: (mark.z || 0) * d - rd / 2, width: rw, height: rd, class: cls });
}

const drawings = new WeakMap();

// The drawings of a catalogue entry that has `parts`.

export function packDrawing(entry) {
  if (!drawings.has(entry)) {
    drawings.set(entry, {
      face: false,
      thumb: undefined,

      // The parts seen from above, the lowest first, with the pack's own marks over them.

      top(item, state) {
        const placed = entry.parts.map((part) => ({ part, at: place(part, entry, item) })).sort((a, b) => a.at.z1 - b.at.z1);
        const shapes = placed.map(({ part, at }) => {
          const points = (part.shape === "cyl" && part.axis ? rectangle(at.cx, at.cy, at.w, at.d) : outline(part, at)).map((p) => p.map((v) => v.toFixed(1)).join(",")).join(" ");
          return toned(s("polygon", { points, class: classOf(part) }), part, state, part.top || part.color);
        });
        return g(null, shapes, (entry.symbol || []).map((mark) => topMark(mark, item.size)));
      },

      solid(item, state, env) {
        const b = build(env);
        for (const part of entry.parts) {
          for (const node of solidPart(b, part, place(part, entry, item), classOf(part))) toned(node, part, state);
        }
        return b.done();
      },
    });
  }
  return drawings.get(entry);
}
