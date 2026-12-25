// Axonometric projection. Plan space is x right, y down the screen, z up.
// `yaw` turns the house about the vertical axis; `pitch` is the viewing
// angle above the horizon, so 90 looks straight down.

const RAD = Math.PI / 180;

// The height a wall is cut down to in a cutaway view.

export const STUB = 180;

export function makeProjection({ yaw = 30, pitch = 35 } = {}) {
  const cy = Math.cos(yaw * RAD);
  const sy = Math.sin(yaw * RAD);
  const cp = Math.cos(pitch * RAD);
  const sp = Math.sin(pitch * RAD);

  return {
    yaw,
    pitch,

    // Plan point to screen point, in the same millimetre scale.
    point(x, y, z = 0) {
      return [x * cy - y * sy, (x * sy + y * cy) * sp - z * cp];
    },

    // The line of plan points that land on a screen point. `origin` is the one
    // at height 0 and `toward` points at the viewer, one millimetre long.
    ray(across, down) {
      const u = down / sp;
      return { origin: [across * cy + u * sy, u * cy - across * sy, 0], toward: [sy * cp, cy * cp, sp] };
    },

    // How far up the screen one millimetre of height reaches.
    rise: cp,

    // How near a point is to the viewer. Larger is nearer.
    depth(x, y, z = 0) {
      return (x * sy + y * cy) * cp + z * sp;
    },

    // Nearness along the ground only. Things standing on one floor sort by this.
    ground(x, y) {
      return x * sy + y * cy;
    },

    // Positive when a wall or box side with this ground normal faces the viewer.
    facing(nx, ny) {
      return nx * sy + ny * cy;
    },

    // True when that side turns to the right of the screen, away from the light.
    shaded(nx, ny) {
      return nx * cy - ny * sy > 1e-6;
    },

    // The SVG matrix that lays plan x, y at height z onto the screen.
    planeMatrix(z = 0) {
      return [cy, sy * sp, -sy, cy * sp, 0, -z * cp];
    },
  };
}

// The bounding box of screen points.
export function screenBounds(points) {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of points) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return points.length ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : { x: 0, y: 0, w: 0, h: 0 };
}

function rangeAt(points, x) {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    if ((a[0] - x) * (b[0] - x) > 0) continue;
    const d = a[0] === b[0] ? [a[1], b[1]] : [a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0])];
    for (const v of d) {
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
  }
  return [lo, hi];
}

// Far-to-near drawing order for things standing on one floor. Each solid is
// `{ footprint: [[x, y], ...], z }`: a convex outline on the ground and the
// height of its underside. Where two outlines line up along the view, the one
// farther back goes first; where they overlap, the lower one goes first.
// Returns indexes into `solids`.
export function paintOrder(solids, projection) {
  const SLACK = 1;
  const info = solids.map((solid, index) => {
    const pts = solid.footprint.map(([x, y]) => [projection.point(x, y, 0)[0], projection.ground(x, y)]);
    const xs = pts.map((p) => p[0]);
    const key = pts.reduce((sum, p) => sum + p[1], 0) / pts.length;
    return { index, pts, x0: Math.min(...xs), x1: Math.max(...xs), key, z: solid.z || 0, after: [], waits: 0 };
  });

  for (let i = 0; i < info.length; i += 1) {
    for (let j = i + 1; j < info.length; j += 1) {
      const [a, b] = [info[i], info[j]];
      const x0 = Math.max(a.x0, b.x0);
      const x1 = Math.min(a.x1, b.x1);
      if (x1 - x0 <= SLACK) continue;
      const [alo, ahi] = rangeAt(a.pts, (x0 + x1) / 2);
      const [blo, bhi] = rangeAt(b.pts, (x0 + x1) / 2);
      let first;
      if (ahi <= blo + SLACK) first = a;
      else if (bhi <= alo + SLACK) first = b;
      else if (a.z !== b.z) first = a.z < b.z ? a : b;
      else continue;
      const second = first === a ? b : a;
      first.after.push(second);
      second.waits += 1;
    }
  }

  const byKey = (p, q) => p.key - q.key || p.z - q.z || p.index - q.index;
  const waiting = new Set(info);
  const order = [];
  while (waiting.size) {
    let pick = null;
    for (const node of waiting) if (node.waits <= 0 && (!pick || byKey(node, pick) < 0)) pick = node;
    if (!pick) for (const node of waiting) if (!pick || byKey(node, pick) < 0) pick = node;
    waiting.delete(pick);
    order.push(pick.index);
    for (const next of pick.after) next.waits -= 1;
  }
  return order;
}
