// Axonometric view of the house as an SVG group. Floors stack by elevation.
// On each floor the flat parts (rooms, zones, light pools) are the top view
// laid onto the floor plane; walls and items are solids painted far to near;
// lit lights add beams and glows on top.
//
// Each item is one group among the solids and each light one group among the
// pools and one among the lights, so `updateItems` can swap them.
//
// Scope comes in as options: `floors` lists the floors to draw, and `room`
// draws one room alone with its own walls.

import { s, g, num, polyPath } from "./svg.js";
import { add, sub, scale as mul, midpoint, pointInPolygon, roomAt, onEdge, itemOver } from "./geometry.js";
import { STUB, makeProjection, paintOrder, screenBounds } from "./project.js";
import { itemState, normalise } from "./state.js";
import { lightPool, sourceHeight, pointsUp, slicePath } from "./light.js";
import {
  makeContext, shared, gradient, pruneDefs, unit, roomsLayer, zonesLayer, poolsLayer, poolFor, wallsFor, stripParts, coverClass,
  labelPoint, rootClass, itemAttrs, openingButton, tally, childWithClass, swapChildren, kindOf,
} from "./render2d.js";
import { categoryClass } from "./render_styles.js";
import { roomFloor } from "./scope.js";
import { symbolFor } from "../symbols/index.js";
import { box, hull } from "../symbols/iso.js";

const RAD = Math.PI / 180;
const SLAB = 160;

// How far a sunk item's rim may sit from the top of what holds it.

const SUNK_LIP = 60;

// In a fast drawing, an item smaller than this on screen is a plain box,
// unless it is selected.
const DETAIL_PX = 16;

const matrix = (m) => `matrix(${m.map(num).join(" ")})`;

function ceilingOf(plan, floor) {
  return floor.ceiling_height || (plan.settings && plan.settings.ceiling_height) || 2440;
}

// The floors to draw, lowest first, each with the height its floor sits at.
export function floorStack(plan, opts = {}) {
  const wanted = opts.floors && opts.floors.length ? new Set(opts.floors) : null;
  return [...(plan.floors || [])]
    .sort((a, b) => (a.elevation || 0) - (b.elevation || 0) || (a.level || 0) - (b.level || 0))
    .map((floor, rank) => ({ floor, base: (floor.elevation || 0) + rank * (opts.explode || 0) }))
    .filter(({ floor }) => !wanted || wanted.has(floor.id))
    .map((entry) => (opts.room ? { ...entry, floor: roomFloor(entry.floor, opts.room, opts.selection) } : entry));
}

// How far to spread the floors, per floor, so that no floor hides the floor
// surface of the one below it at this yaw and pitch.
export function spreadToShow(plan, opts = {}) {
  const projection = makeProjection(opts);
  const stack = floorStack(plan, { floors: opts.floors });
  const depths = (floor) => floor.rooms.flatMap((room) => room.polygon.map(([x, y]) => projection.ground(x, y)));
  let need = 0;
  for (let i = 1; i < stack.length; i += 1) {
    const [below, above] = [depths(stack[i - 1].floor), depths(stack[i].floor)];
    if (!below.length || !above.length) continue;
    const reach = Math.max(...above) - Math.min(...below);
    const rise = stack[i].base - SLAB - stack[i - 1].base;
    need = Math.max(need, reach * Math.tan(projection.pitch * RAD) - rise);
  }
  return Math.max(0, Math.ceil(need / 100) * 100);
}

// --- Walls ---

// The openings that sit on a wall, as spans along it.
function spansOn(wall, openings) {
  const dir = unit(sub(wall.b, wall.a));
  const len = Math.hypot(...sub(wall.b, wall.a));
  const spans = [];
  for (const opening of openings) {
    if (!onEdge(opening, midpoint(opening.a, opening.b), wall.a, wall.b)) continue;
    const t = [opening.a, opening.b].map((p) => (p[0] - wall.a[0]) * dir[0] + (p[1] - wall.a[1]) * dir[1]);
    const from = Math.max(0, Math.min(...t));
    const to = Math.min(len, Math.max(...t));
    if (to - from > 10) spans.push({ from, to, opening });
  }
  return spans.sort((p, q) => p.from - q.from);
}

// A wall as pieces along its length. Each piece is `{ from, to, bands }`,
// where bands are the solid height ranges, plus `glass` for a window pane.
export function wallPieces(wall, openings, height, lowered) {
  const len = Math.hypot(...sub(wall.b, wall.a));
  const top = lowered ? Math.min(STUB, height) : height;
  const pieces = [];
  let at = 0;
  const solid = (from, to) => {
    if (to - from > 1) pieces.push({ from, to, bands: [[0, top]] });
  };
  for (const span of spansOn(wall, openings)) {
    if (span.from < at) continue;
    solid(at, span.from);
    const o = span.opening;
    const bands = [];
    if (o.kind === "window" && o.sill > 0) bands.push([0, Math.min(o.sill, top)]);
    const head = (o.sill || 0) + o.height;
    if (head < top) bands.push([head, top]);
    const piece = { from: span.from, to: span.to, bands, opening: o };
    if (o.kind === "window" && head <= top) piece.glass = [o.sill || 0, head];
    pieces.push(piece);
    at = span.to;
  }
  solid(at, len);
  return pieces;
}

// True for a wall that stands between the viewer and the rooms behind it.
function facesViewer(wall, floor, projection) {
  const dir = unit(sub(wall.b, wall.a));
  const n = [-dir[1], dir[0]];
  if (!wall.exterior) return true;
  const room = floor.rooms.find((r) => r.id === wall.rooms[0]);
  const mid = midpoint(wall.a, wall.b);
  const inward = room && pointInPolygon(add(mid, mul(n, 60)), room.polygon) ? n : mul(n, -1);
  return projection.facing(-inward[0], -inward[1]) > 0;
}

function quad(points, cls) {
  return s("path", { d: polyPath(points), class: cls });
}

// What a wall piece with an opening in it carries. A window speaks for its
// entity here; a door does so on its leaf.
function pieceAttrs(ctx, opening) {
  if (!opening) return {};
  return { "data-type": "opening", "data-id": opening.id, ...(opening.kind === "window" ? openingButton(ctx, opening) : {}) };
}

// Every wall stands this deep in 3D. An outer wall grows outward from the
// room's edge, so the room keeps its drawn size. A wall between two rooms
// straddles the edge.

const WALL_DEPTH = 100;

// How far a wall reaches to each side of its line, as `[low, high]` along its
// left normal `n`. With one room in view, each of its walls is an outer wall.
function wallReach(ctx, floor, wall, n) {
  const own = ctx.opts.room || (wall.exterior ? wall.rooms[0] : null);
  const room = own && floor.rooms.find((r) => r.id === own);
  if (!room) return [-WALL_DEPTH / 2, WALL_DEPTH / 2];
  const inside = pointInPolygon(add(midpoint(wall.a, wall.b), mul(n, 10)), room.polygon);
  return inside ? [-WALL_DEPTH, 0] : [0, WALL_DEPTH];
}

function wallSolids(scene, floor, base, walls) {
  const { projection, ctx } = scene;
  const height = ceilingOf(ctx.plan, floor);
  const ends = new Map();
  for (const wall of walls) for (const p of [wall.a, wall.b]) ends.set(`${p[0]},${p[1]}`, (ends.get(`${p[0]},${p[1]}`) || 0) + 1);
  const solids = [];

  for (const wall of walls) {
    const lowered = scene.cutaway && facesViewer(wall, floor, projection);
    const dir = unit(sub(wall.b, wall.a));
    const n = [-dir[1], dir[0]];
    const [low, high] = wallReach(ctx, floor, wall, n);
    const len = Math.hypot(...sub(wall.b, wall.a));

    // A wall runs on past a corner to fill it, unless that would reach into a room.
    const grow = (p, sign) => {
      if (ends.get(`${p[0]},${p[1]}`) < 2) return 0;
      const by = Math.max(-low, high);
      const probe = add(add(p, mul(dir, (sign * by) / 2)), mul(n, (low + high) / 2 || by / 2));
      return floor.rooms.some((room) => pointInPolygon(probe, room.polygon)) ? 0 : by;
    };
    const pieces = wallPieces(wall, floor.openings || [], height, lowered);

    pieces.forEach((piece, index) => {
      const from = piece.from <= 1 ? -grow(wall.a, -1) : piece.from;
      const to = piece.to >= len - 1 ? len + grow(wall.b, 1) : piece.to;
      const corner = (along, side) => add(add(wall.a, mul(dir, along)), mul(n, side > 0 ? high : low));
      const footprint = [corner(from, 1), corner(to, 1), corner(to, -1), corner(from, -1)];
      const P = (pt, z) => projection.point(pt[0], pt[1], base + z);
      const faces = [];
      for (const [z0, z1] of piece.bands) {
        if (z1 - z0 < 1) continue;
        for (const side of [1, -1]) {
          if (projection.facing(n[0] * side, n[1] * side) <= 1e-6) continue;
          const [p, q] = [corner(from, side), corner(to, side)];
          faces.push(quad([P(p, z0), P(q, z0), P(q, z1), P(p, z1)], projection.shaded(n[0] * side, n[1] * side) ? "hp-wall3 hp-wall3-dark" : "hp-wall3"));
        }
        const prev = pieces[index - 1];
        const next = pieces[index + 1];
        const open = (other) => !other || !other.bands.some(([a, b]) => a <= z0 + 1 && b >= z1 - 1);
        for (const [along, sign, other] of [[from, -1, prev], [to, 1, next]]) {
          if (!open(other) || projection.facing(dir[0] * sign, dir[1] * sign) <= 1e-6) continue;
          const [p, q] = [corner(along, 1), corner(along, -1)];
          faces.push(quad([P(p, z0), P(q, z0), P(q, z1), P(p, z1)], projection.shaded(dir[0] * sign, dir[1] * sign) ? "hp-wall3 hp-wall3-dark" : "hp-wall3"));
        }
        faces.push(quad(footprint.map((p) => P(p, z1)), "hp-wall3 hp-wall3-top"));
      }
      if (piece.glass) {
        const [p, q] = [add(wall.a, mul(dir, piece.from)), add(wall.a, mul(dir, piece.to))];
        faces.push(quad([P(p, piece.glass[0]), P(q, piece.glass[0]), P(q, piece.glass[1]), P(p, piece.glass[1])], "hp-glass3"));
      }
      if (!faces.length) return;
      solids.push({ footprint, z: 0, node: g({ class: "hp-wallpiece", ...pieceAttrs(ctx, piece.opening) }, faces) });
    });
  }
  return solids;
}

// How far a door with no live state stands open, so that it reads as a swing door.
const AJAR = 0.28;
const LEAF = 40;
const HANDLE_Z = 1000;

// A door leaf at its full height, standing in its opening or swung open.
// `ghost` draws it see-through, for a door in a wall that is cut low.
function doorSolid(scene, o, base, ghost = false) {
  const { projection, ctx } = scene;
  const open = ctx.live && o.entity_id ? normalise(ctx.states[o.entity_id]).open : AJAR;
  const hinge = o.hinge === "b" ? o.b : o.a;
  const tip = o.hinge === "b" ? o.a : o.b;
  const along = unit(sub(tip, hinge));
  const dir = unit(sub(o.b, o.a));
  const side = mul([dir[1], -dir[0]], o.swing === -1 ? -1 : 1);
  const len = Math.hypot(...sub(tip, hinge));
  const angle = open * 90 * RAD;
  const run = add(mul(along, Math.cos(angle)), mul(side, Math.sin(angle)));
  const n = [-run[1], run[0]];
  const h = o.height;
  const P = (pt, z) => projection.point(pt[0], pt[1], base + z);

  // A point on the leaf: `u` along it from the hinge, `v` across its thickness.

  const at = (u, v) => add(add(hinge, mul(run, u)), mul(n, v * (LEAF / 2)));
  const face = (points, nx, ny, cls) => (projection.facing(nx, ny) > 0 ? quad(points, projection.shaded(nx, ny) ? `${cls} hp-leaf3-dark` : cls) : null);
  const wide = (v) => {
    if (projection.facing(n[0] * v, n[1] * v) <= 0) return [];
    const rect = (u0, u1, z0, z1, cls) => quad([P(at(u0, v), z0), P(at(u1, v), z0), P(at(u1, v), z1), P(at(u0, v), z1)], cls);
    const shade = projection.shaded(n[0] * v, n[1] * v) ? " hp-leaf3-dark" : "";
    return [
      rect(0, len, 0, h, `hp-leaf3${shade}`),
      rect(len * 0.14, len * 0.86, h * 0.08, h * 0.44, "hp-panel3"),
      rect(len * 0.14, len * 0.86, h * 0.5, h * 0.93, "hp-panel3"),
      rect(len - 150, len - 50, HANDLE_Z, HANDLE_Z + 26, "hp-handle3"),
    ];
  };
  const faces = [
    ...wide(-1),
    ...wide(1),
    face([P(at(len, -1), 0), P(at(len, 1), 0), P(at(len, 1), h), P(at(len, -1), h)], run[0], run[1], "hp-leaf3"),
    face([P(at(0, -1), 0), P(at(0, 1), 0), P(at(0, 1), h), P(at(0, -1), h)], -run[0], -run[1], "hp-leaf3"),
    quad([P(at(0, -1), h), P(at(len, -1), h), P(at(len, 1), h), P(at(0, 1), h)], "hp-leaf3 hp-leaf3-top"),
  ];
  const cls = `hp-wallpiece hp-door3${ghost ? " hp-door3-ghost" : ""}`;
  const attrs = { class: cls, "data-type": "opening", "data-id": o.id, ...openingButton(ctx, o) };
  return { footprint: [at(0, -1), at(len, -1), at(len, 1), at(0, 1)], z: 1, node: g(attrs, faces) };
}

// True for a door in a wall that the cutaway view draws low.
function doorCut(scene, floor, walls, o) {
  if (!scene.cutaway) return false;
  const mid = midpoint(o.a, o.b);
  const wall = walls.find((w) => onEdge(o, mid, w.a, w.b));
  return Boolean(wall) && facesViewer(wall, floor, scene.projection);
}

// --- Items ---

function itemFrame(scene, item, base) {
  const { projection } = scene;
  const r = (item.rotation || 0) * RAD;
  const [c, sn] = [Math.cos(r), Math.sin(r)];
  const [x, y, z] = item.position;
  const world = (lx, ly) => [x + lx * c - ly * sn, y + lx * sn + ly * c];
  return {
    world,
    P: (lx, ly, lz = 0) => projection.point(...world(lx, ly), base + (z || 0) + lz),
    facing: (nx, ny) => projection.facing(nx * c - ny * sn, nx * sn + ny * c),
    shaded: (nx, ny) => projection.shaded(nx * c - ny * sn, nx * sn + ny * c),
  };
}

// True for an item set into another one: its top is at or just above the
// other's top, its underside is inside, and its centre is over it.
function isSunk(plan, item) {
  const floor = plan.floors.find((f) => (f.items || []).includes(item));
  const z = item.position[2];
  const top = z + item.size[2];
  return Boolean(floor) && floor.items.some((other) => {
    if (other === item || other.path) return false;
    const [low, high] = [other.position[2], other.position[2] + other.size[2]];
    return z > low && z < high && Math.abs(top - high) <= SUNK_LIP && itemOver(item, other);
  });
}

function itemSolid(scene, item, base) {
  const { projection, ctx } = scene;
  const state = itemState(item, ctx.states, ctx.live);
  const selected = ctx.selection.has(item.id);
  const attrs = itemAttrs(ctx, item, state);
  const cls = `hp-item hp-solid${selected ? " hp-picked" : ""}`;
  const z = item.position[2] || 0;

  if (item.path && item.path.length > 1) {
    const P = (p) => projection.point(p[0], p[1], base + (p[2] || 0));
    const cover = coverClass(item);
    const nodes = [s("path", { d: polyPath(item.path.map(P), false), class: `hp-strip-base${cover}` })];
    for (const part of stripParts(item, ctx.states, ctx.live)) {
      if (!part.state.on || !part.state.color) continue;
      const d = polyPath(slicePath(item.path, part.from, part.to).map(P), false);
      nodes.push(s("path", { d, class: `hp-strip-lit${cover}`, stroke: part.state.color, "stroke-opacity": 0.5 + 0.5 * part.state.level }));
    }
    const pts = item.path.map((p) => [p[0], p[1]]);
    const footprint = pts.length > 2 ? pts : [pts[0], pts[1], add(pts[1], [1, 1]), add(pts[0], [1, 1])];
    return { footprint, z: Math.min(...item.path.map((p) => p[2] || 0)), node: g({ ...attrs, class: `${cls} hp-sym` }, nodes) };
  }

  const [w, d, h] = item.size;
  const frame = itemFrame(scene, item, base);
  const footprint = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([lx, ly]) => frame.world(lx, ly));
  const env = {
    ...frame, scale: ctx.scale, live: ctx.live, selected, catalogue: ctx.catalogue, rotation: (item.rotation || 0) + projection.yaw,
    get sunk() {
      return isSunk(ctx.plan, item);
    },
  };
  const small = scene.fast && !selected && Math.max(w, d, h) * ctx.scale < DETAIL_PX;
  const node = small
    ? g(`hp-sym${state.available ? "" : " hp-unavail"}`, box(env, [-w / 2, -d / 2, 0], [w / 2, d / 2, Math.max(h, 1)], "hp-b"))
    : symbolFor(item.kind, ctx.catalogue).solid(item, state, env);
  return { footprint, z, node: g({ ...attrs, class: cls }, node) };
}

// The item's solid in its category's colours.
function dressedSolid(scene, item, base) {
  const solid = itemSolid(scene, item, base);
  solid.node.setAttribute("class", `${solid.node.getAttribute("class")} ${categoryClass(kindOf(scene.ctx, item.kind)?.category)}`);
  return solid;
}

// --- Lights ---

function outlineOf(shape) {
  const pts = [];
  if (shape.kind === "ellipse") {
    const a = (shape.angle || 0) * RAD;
    for (let i = 0; i < 20; i += 1) {
      const t = (i / 20) * Math.PI * 2;
      const [ex, ey] = [Math.cos(t) * shape.rx, Math.sin(t) * shape.ry];
      pts.push([shape.cx + ex * Math.cos(a) - ey * Math.sin(a), shape.cy + ex * Math.sin(a) + ey * Math.cos(a)]);
    }
  } else if (shape.kind === "fan") {
    const a = shape.angle * RAD;
    const half = (shape.spread / 2) * RAD;
    for (let i = 0; i <= 10; i += 1) {
      const t = -half + (i / 10) * half * 2;
      const [fx, fy] = [-Math.sin(t) * shape.r, Math.cos(t) * shape.r];
      pts.push([shape.x + fx * Math.cos(a) - fy * Math.sin(a), shape.y + fx * Math.sin(a) + fy * Math.cos(a)]);
    }
  }
  return pts;
}

// The outline of a room from its floor to its ceiling as the viewer sees it,
// as a clip for the light inside it.
function roomClip(scene, floor, room, base) {
  if (!room) return null;
  const { projection, ctx } = scene;
  return shared(ctx, `clip|space|${floor.id}|${room.id}`, "clip", (id) => {
    const at = (z) => room.polygon.map(([x, y]) => projection.point(x, y, base + z));
    const [low, high] = [at(0), at(ceilingOf(ctx.plan, floor))];
    const sides = low.map((p, i) => [p, low[(i + 1) % low.length], high[(i + 1) % low.length], high[i]]);
    return s("clipPath", { id }, [low, high, ...sides].map((pts) => s("path", { d: polyPath(pts) })));
  });
}

const BEAM_STOPS = { wide: [[0, 0.28], [1, 0.03]], narrow: [[0, 0.5], [1, 0.03]] };
const CEILING_STOPS = [[0, 0.7], [0.5, 0.3], [1, 0]];
const GLOW_STOPS = [[0, 0.95], [0.25, 0.6], [1, 0]];

// The beam and glow of one lit light, as SVG nodes.
function lightNodes(scene, floor, item, base) {
  const { projection, ctx } = scene;
  const out = [];
  const ceiling = ceilingOf(ctx.plan, floor);

  if (item.path && item.path.length > 1) {
    for (const part of stripParts(item, ctx.states, true)) {
      if (!part.state.on || !part.state.color) continue;
      const d = polyPath(slicePath(item.path, part.from, part.to).map((p) => projection.point(p[0], p[1], base + (p[2] || 0))), false);
      out.push(s("path", { d, class: "hp-glow hp-strip-glow", stroke: part.state.color, "stroke-opacity": 0.2 + 0.3 * part.state.level }));
    }
    return out;
  }

  const state = itemState(item, ctx.states, true);
  if (!state.on || !state.color) return out;
  const [x, y] = item.position;
  const h = sourceHeight(item);
  const source = projection.point(x, y, base + h);
  const pool = lightPool(item, ceiling);
  const up = pointsUp(item);
  const target = base + (up ? ceiling : 0);
  const strength = 0.25 + 0.75 * state.level;
  const spread = pool.pattern === "omni" || pool.pattern === "glow" ? "wide" : "narrow";

  for (const shape of pool.shapes) {
    const ring = outlineOf(shape);
    if (!ring.length) continue;
    const far = ring.map((p) => projection.point(p[0], p[1], target));
    const r = Math.max(30, Math.min(item.size[0], item.size[1]) / 2);
    const near = [];
    for (let i = 0; i < 8; i += 1) near.push(projection.point(x + Math.cos(i * 0.785) * r, y + Math.sin(i * 0.785) * r, base + h));
    const fill = gradient(ctx, up ? "rise" : "fall", state.color, BEAM_STOPS[spread], spread);
    out.push(s("path", { d: polyPath(hull([...near, ...far])), class: "hp-beam", fill, opacity: strength }));
    if (up) out.push(s("path", { d: polyPath(far), class: "hp-beam", fill: gradient(ctx, "round", state.color, CEILING_STOPS, "ceiling"), opacity: strength }));
  }

  const fill = gradient(ctx, "round", state.color, GLOW_STOPS, "glow");
  out.push(s("circle", { cx: source[0], cy: source[1], r: 140 + 260 * state.level, class: "hp-glow", fill, opacity: 0.55 + 0.45 * strength }));
  return out;
}

// The group that holds one light's beam and glow, clipped to its room. It is
// there, empty, for a light that is off.
function lightSlot(scene, floor, item, base) {
  const nodes = lightNodes(scene, floor, item, base);
  if (!nodes.length) return g({ "data-light": item.id });
  const centre = item.path && item.path.length ? item.path[Math.floor(item.path.length / 2)] : item.position;
  const room = roomAt(floor, [centre[0], centre[1]]);
  return g({ "data-light": item.id, "clip-path": roomClip(scene, floor, room, base) }, nodes);
}

// --- Floors ---

// Each room's ceiling as a clear sheet, so what hangs from it reads in place.
function ceilingSheet(scene, floor, base) {
  const { projection, ctx } = scene;
  const top = ceilingOf(ctx.plan, floor);
  const sheet = g({ class: "hp-ceiling3", "aria-hidden": "true" });
  for (const room of floor.rooms) {
    sheet.append(g({ transform: matrix(projection.planeMatrix(base + (room.ceiling_height || top))) }, s("path", { d: polyPath(room.polygon), class: "hp-ceil" })));
  }
  return sheet;
}

function floorGroup(scene, floor, base) {
  const { projection, ctx } = scene;
  const walls = wallsFor(ctx, floor);
  const outline = floor.rooms.map((r) => polyPath(r.polygon)).join(" ");
  const group = g({ class: "hp-floor3", "data-floor": floor.id });

  group.append(
    g({ transform: matrix(projection.planeMatrix(base - SLAB)) }, outline ? s("path", { d: outline, class: "hp-slab" }) : null),
    g({ class: "hp-plane", transform: matrix(projection.planeMatrix(base)) }, roomsLayer(ctx, floor), zonesLayer(ctx, floor), poolsLayer(ctx, floor)),
  );

  const solids = wallSolids(scene, floor, base, walls);
  for (const o of floor.openings || []) if (o.kind === "door") solids.push(doorSolid(scene, o, base, doorCut(scene, floor, walls, o)));
  for (const item of floor.items || []) solids.push(dressedSolid(scene, item, base));
  const painted = g("hp-solids");
  for (const index of paintOrder(solids, projection)) painted.append(solids[index].node);
  group.append(painted);

  const lights = g("hp-lights");
  if (ctx.live && !scene.fast) {
    for (const item of floor.items || []) if (item.light) lights.append(lightSlot(scene, floor, item, base));
  }
  group.append(lights);
  if (ctx.opts.ceiling) group.append(ceilingSheet(scene, floor, base));

  if (ctx.opts.labels) {
    const labels = g("hp-labels");
    for (const room of floor.rooms) {
      if (!room.name) continue;
      const [x, y] = projection.point(...labelPoint(room.polygon), base);
      labels.append(s("text", { x, y, "font-size": 11 / ctx.scale, class: "hp-t hp-room-name" }, room.name));
    }
    group.append(labels);
  }
  return group;
}

// The screen box the drawing takes up, for fitting a viewBox.
export function spaceBounds(plan, opts = {}) {
  const projection = makeProjection(opts);
  const points = [];
  for (const { floor, base } of floorStack(plan, opts)) {
    const top = ceilingOf(plan, floor);
    for (const room of floor.rooms) {
      for (const [x, y] of room.polygon) points.push(projection.point(x, y, base - SLAB), projection.point(x, y, base + top));
    }
    for (const item of floor.items || []) {
      const [x, y, z] = item.position;
      points.push(projection.point(x, y, base + (z || 0) + item.size[2]));
    }
  }
  const bounds = screenBounds(points);
  return bounds.w || bounds.h ? bounds : { x: -2000, y: -1500, w: 4000, h: 3000 };
}

// One line that says what the drawing shows: "House, 3 floors: 15 rooms,
// 40 devices, 6 lights on".
export function spaceSummary(plan, opts = {}) {
  const floors = floorStack(plan, opts).map(({ floor }) => floor);
  const rooms = floors.reduce((sum, floor) => sum + floor.rooms.length, 0);
  const name = floors.length === 1 ? floors[0].name || "Floor" : `House, ${floors.length} floors`;
  const items = floors.flatMap((floor) => floor.items || []);
  return `${name}: ${[`${rooms} ${rooms === 1 ? "room" : "rooms"}`, ...tally(items, opts.states || {}, Boolean(opts.live))].join(", ")}`;
}

function makeScene(plan, opts, defs = null) {
  const ctx = makeContext(plan, { ...opts, room: null }, defs);
  return { ctx, projection: makeProjection(opts), cutaway: Boolean(opts.cutaway), fast: ctx.fast };
}

// `opts.fast` draws for a gesture in flight: no light pools, beams or glows,
// no animation, and small items as plain boxes.
export function drawSpace(plan, opts = {}) {
  const scene = makeScene(plan, opts);
  const cls = `${rootClass(opts)} hp-space${scene.cutaway ? " hp-cut" : ""}`;
  const root = g({ class: cls, role: "group", "aria-label": spaceSummary(plan, opts) }, scene.ctx.defs);
  for (const { floor, base } of floorStack(plan, opts)) root.append(floorGroup(scene, floor, base));
  return root;
}

// An item that is not in the plan yet, drawn on its floor as it would stand.
export function drawGhost(plan, floorId, item, opts = {}) {
  const joined = { ...plan, floors: plan.floors.map((f) => (f.id === floorId ? { ...f, items: [...f.items, item] } : f)) };
  const scene = makeScene(joined, { ...opts, live: false });
  const entry = floorStack(plan, opts).find(({ floor }) => floor.id === floorId);
  if (!entry) return null;
  const { node } = dressedSolid(scene, item, entry.base);
  for (const name of ["data-type", "data-id", "role", "tabindex"]) node.removeAttribute(name);
  return g({ class: `${rootClass(opts)} hp-ghost`, "aria-hidden": "true" }, scene.ctx.defs, node);
}

// --- Incremental update ---

// Redraws the named items and openings inside a group that `drawSpace` made,
// and leaves everything else as it is: the paint order does not depend on
// entity states. `opts` are the ones the group was drawn with, with the new
// states. Returns false when the group does not hold one of the named
// things, which means it needs a full `drawSpace`.
export function updateItems(group, plan, ids, opts = {}) {
  const nodes = [...group.children];
  const defs = nodes.find((node) => node.tagName === "defs");
  if (!defs) return false;
  const scene = makeScene(plan, opts, defs);
  const { ctx } = scene;
  const wanted = new Set(ids);
  const lit = [];
  let complete = true;

  for (const { floor, base } of floorStack(plan, opts)) {
    const items = new Map((floor.items || []).filter((item) => wanted.has(item.id)).map((item) => [item.id, item]));
    const openings = new Map((floor.openings || []).filter((o) => wanted.has(o.id)).map((o) => [o.id, o]));
    const node = nodes.find((n) => n.getAttribute("data-floor") === floor.id);
    const plane = node && childWithClass(node, "hp-plane");
    const [pools, solids, lights] = [plane && childWithClass(plane, "hp-pools"), node && childWithClass(node, "hp-solids"), node && childWithClass(node, "hp-lights")];
    lit.push(pools, lights);
    if (!items.size && !openings.size) continue;
    if (!solids) {
      complete = false;
      continue;
    }

    const found = new Set();
    for (const child of [...solids.children]) {
      const id = child.getAttribute("data-id");
      if (items.has(id)) child.replaceWith(dressedSolid(scene, items.get(id), base).node);
      else if (!openings.has(id)) continue;
      else if (childWithClass(child, "hp-leaf3")) child.replaceWith(doorSolid(scene, openings.get(id), base, (child.getAttribute("class") || "").includes("hp-door3-ghost")).node);
      else for (const [name, value] of Object.entries(pieceAttrs(ctx, openings.get(id)))) child.setAttribute(name, value);
      found.add(id);
    }
    if ([...items.keys()].some((id) => !found.has(id))) complete = false;

    if (ctx.live && !scene.fast) {
      const lamps = new Set([...items.values()].filter((item) => item.light).map((item) => item.id));
      swapChildren(pools, "data-light", lamps, (id) => poolFor(ctx, floor, items.get(id)));
      swapChildren(lights, "data-light", lamps, (id) => lightSlot(scene, floor, items.get(id), base));
    }
  }
  group.setAttribute("aria-label", spaceSummary(plan, opts));
  pruneDefs(ctx, lit);
  return complete;
}
