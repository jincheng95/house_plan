// Where a light falls. Pure geometry in plan millimetres, shared by the top
// view, the 3D view and the tests.
//
// A pool is a list of shapes on the floor:
//   ellipse  { cx, cy, rx, ry, angle, profile, cone? }   round and oval pools
//   fan      { x, y, r, spread, angle }                   a floodlight's wash
//   wash     { a, b, reach: [dx, dy] }                    the band beside a strip

const RAD = Math.PI / 180;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

// The way an item's front points on the plan. Rotation 0 faces +y.
export function frontOf(rotation) {
  const r = (rotation || 0) * RAD;
  return [-Math.sin(r), Math.cos(r)];
}

// True for a light that throws its light at the ceiling.
export function pointsUp(item) {
  return Boolean(item.light) && item.light.tilt >= 135;
}

// Height of the glowing part above the floor.
export function sourceHeight(item) {
  const z = item.position[2] || 0;
  const h = item.size[2] || 0;
  if (pointsUp(item)) return z + h;
  return z >= 1500 ? z : z + h * 0.85;
}

function stripShapes(item, light) {
  const front = frontOf(item.rotation);
  const both = light.tilt < 20 || light.tilt >= 135;
  const width = both ? light.reach * 0.6 : light.reach;
  const shapes = [];
  for (let i = 1; i < item.path.length; i += 1) {
    const a = [item.path[i - 1][0], item.path[i - 1][1]];
    const b = [item.path[i][0], item.path[i][1]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1) continue;
    let n = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len];
    if (n[0] * front[0] + n[1] * front[1] < 0) n = [-n[0], -n[1]];
    shapes.push({ kind: "wash", a, b, reach: [n[0] * width, n[1] * width] });
    if (both) shapes.push({ kind: "wash", a, b, reach: [-n[0] * width, -n[1] * width] });
  }
  return shapes;
}

export function lightPool(item, ceiling = 2440) {
  const light = item.light;
  if (!light) return { pattern: null, height: 0, shapes: [] };
  const [x, y] = item.position;
  const h = Math.max(100, pointsUp(item) ? ceiling - sourceHeight(item) : sourceHeight(item));
  const front = frontOf(item.rotation);
  const out = { pattern: light.pattern, height: sourceHeight(item), shapes: [] };

  if (light.pattern === "strip" && item.path && item.path.length > 1) {
    out.shapes = stripShapes(item, light);
  } else if (light.pattern === "spot") {
    const tilt = clamp(light.tilt, 0, 75);
    const half = clamp(light.beam, 5, 120) / 2;
    const near = h * Math.tan(Math.max(tilt - half, -80) * RAD);
    const far = h * Math.tan(Math.min(tilt + half, 80) * RAD);
    const off = (near + far) / 2;
    const ry = Math.min((far - near) / 2, light.reach);
    const rx = Math.min((h / Math.cos(tilt * RAD)) * Math.tan(half * RAD), light.reach);
    const cx = x + front[0] * off;
    const cy = y + front[1] * off;
    const side = [-front[1] * rx, front[0] * rx];
    out.shapes = [{
      kind: "ellipse", cx, cy, rx, ry, angle: item.rotation || 0, profile: "tight",
      cone: [[x, y], [cx + side[0], cy + side[1]], [cx - side[0], cy - side[1]]],
    }];
  } else if (light.pattern === "flood") {
    const r = Math.min(light.reach, Math.max(600, h * Math.tan(Math.min(78, light.tilt + 20) * RAD)));
    out.shapes = [{ kind: "fan", x, y, r, spread: clamp(light.beam, 20, 170), angle: item.rotation || 0 }];
  } else if (light.pattern === "glow") {
    if (pointsUp(item) || light.beam >= 300) {
      const r = Math.max(item.size[0], item.size[1]) / 2 + light.reach * 0.45;
      out.shapes = [{ kind: "ellipse", cx: x, cy: y, rx: r, ry: r, angle: 0, profile: "halo", gain: 0.85 }];
    } else {
      out.shapes = [{
        kind: "ellipse", cx: x + front[0] * light.reach * 0.12, cy: y + front[1] * light.reach * 0.12,
        rx: light.reach * 0.62, ry: light.reach * 0.42, angle: item.rotation || 0, profile: "halo",
      }];
    }
  } else {
    const r = light.reach * (0.55 + 0.45 * Math.min(1, h / 2400));
    out.shapes = [{ kind: "ellipse", cx: x, cy: y, rx: r, ry: r, angle: 0, profile: "soft" }];
  }
  return out;
}

// The part of a path between two fractions of its length.
export function slicePath(path, from, to) {
  const lengths = [0];
  for (let i = 1; i < path.length; i += 1) {
    const [a, b] = [path[i - 1], path[i]];
    lengths.push(lengths[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1], (b[2] || 0) - (a[2] || 0)));
  }
  const total = lengths[lengths.length - 1];
  if (total <= 0) return path.slice(0, 1);
  const [d0, d1] = [clamp(from, 0, 1) * total, clamp(to, 0, 1) * total];
  const at = (dist) => {
    let i = 1;
    while (i < path.length - 1 && lengths[i] < dist) i += 1;
    const span = lengths[i] - lengths[i - 1] || 1;
    const t = clamp((dist - lengths[i - 1]) / span, 0, 1);
    return path[i].map((v, k) => (path[i - 1][k] || 0) + ((v || 0) - (path[i - 1][k] || 0)) * t);
  };
  const out = [at(d0)];
  for (let i = 1; i < path.length - 1; i += 1) if (lengths[i] > d0 && lengths[i] < d1) out.push(path[i]);
  out.push(at(d1));
  return out;
}
