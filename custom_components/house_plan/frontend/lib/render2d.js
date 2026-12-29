// Top view of one floor as an SVG group in plan millimetres. The caller owns
// the <svg> and its viewBox, and adds RENDER_STYLES to its stylesheet.
//
// Layers, bottom to top: outlines of rooms out of scope, room floors, zones,
// light pools, walls, openings, items, dimensions, labels. Each item is one
// group in the items layer and each light one group in the pools layer, so
// `updateItems` can swap them.
//
// Scope comes in as options. `room` draws one room, `context` adds the other
// rooms as faint outlines, and `layer: "ceiling"` fades what stands on the floor.

import { s, g, num, polyPath, uid } from "./svg.js";
import { add, sub, scale as mul, cross, deriveWalls, pointInPolygon, centroid, bbox, polygonArea, openingRooms, roomAt, nearestWall, itemOver } from "./geometry.js";
import { formatLength, formatArea } from "./units.js";
import { itemState, normalise, describe } from "./state.js";
import { lightPool, slicePath } from "./light.js";
import { CATEGORY_LOOKS, categoryClass } from "./render_styles.js";
import { floorsFromTop, layerOf } from "./scope.js";
import { symbolFor } from "../symbols/index.js";

export { RENDER_STYLES } from "./render_styles.js";

const RAD = Math.PI / 180;
// A wall is a line with no width of its own. It is drawn this many screen
// pixels wide, and an outer wall wider by the factor.

const WALL_PX = 4;
const EXTERIOR_FACTOR = 1.6;
const MIN_ITEM_PX = 14;
const MAX_BOOST = 8;
const DEFAULT_SCALE = 0.08;

// How far a wall's length text reaches outside the wall, in screen pixels.
const DIMENSION_REACH_PX = 28;

// Gradients kept in <defs> before unused ones are cleared out.
const GRADIENT_LIMIT = 48;

export const unit = (a) => {
  const len = Math.hypot(a[0], a[1]) || 1;
  return [a[0] / len, a[1] / len];
};

// The wall an opening sits in.
function wallAt(walls, pt) {
  const hit = nearestWall(pt, walls);
  return hit ? hit.wall : null;
}

// --- Shared drawing context ---

// Holds what one drawing shares: options with defaults, <defs>, and the ids
// of the clip paths and gradients in it. Pass the <defs> of an earlier
// drawing to go on using its entries.
export function makeContext(plan, opts = {}, defs = null) {
  const ctx = {
    plan,
    opts,
    defs: defs || s("defs"),
    states: opts.states || {},
    catalogue: opts.catalogue || { kinds: [] },
    live: Boolean(opts.live),
    fast: Boolean(opts.fast),
    scale: opts.scale || DEFAULT_SCALE,
    selection: opts.selection || new Set(),
    units: opts.units || "metric",
    thickness: WALL_PX / (opts.scale || DEFAULT_SCALE),
    shared: new Map(),
    kinds: null,
  };
  for (const node of ctx.defs.children) {
    const key = node.getAttribute("data-key");
    if (key) ctx.shared.set(key, node.getAttribute("id"));
  }
  return ctx;
}

// A reference to the <defs> entry for `key`, built on first use.
export function shared(ctx, key, prefix, build) {
  if (!ctx.shared.has(key)) {
    const node = build(uid(prefix));
    node.setAttribute("data-key", key);
    ctx.defs.append(node);
    ctx.shared.set(key, node.getAttribute("id"));
  }
  return `url(#${ctx.shared.get(key)})`;
}

function refsIn(node, used) {
  for (const name of ["fill", "clip-path"]) {
    const value = node.getAttribute(name);
    if (value && value.startsWith("url(")) used.add(value);
  }
  for (const child of node.children) refsIn(child, used);
}

// Drops gradients nothing under `nodes` points at, once many have piled up.
export function pruneDefs(ctx, nodes) {
  if (ctx.shared.size <= GRADIENT_LIMIT) return;
  const used = new Set();
  for (const node of nodes) if (node) refsIn(node, used);
  for (const node of [...ctx.defs.children]) {
    const key = node.getAttribute("data-key") || "";
    if (key.startsWith("grad|") && !used.has(`url(#${node.getAttribute("id")})`)) node.remove();
  }
}

// The catalogue's entry for a kind, or null.
export function kindOf(ctx, kindId) {
  if (!ctx.kinds) ctx.kinds = new Map((ctx.catalogue.kinds || []).map((k) => [k.id, k]));
  return ctx.kinds.get(kindId) || null;
}

// The catalogue's name for a kind, for an item that has no name of its own.
const kindLabel = (ctx, kindId) => kindOf(ctx, kindId)?.label || "Item";

function ceilingOf(ctx, floor, room) {
  return (room && room.ceiling_height) || floor.ceiling_height || (ctx.plan.settings && ctx.plan.settings.ceiling_height) || 2440;
}

function roomsOf(floor, roomId) {
  return roomId ? floor.rooms.filter((r) => r.id === roomId) : floor.rooms;
}

function inScope(floor, roomId, pt) {
  if (!roomId) return true;
  const room = floor.rooms.find((r) => r.id === roomId);
  return Boolean(room) && pointInPolygon(pt, room.polygon);
}

// A selected item is drawn even outside the room, so a drag never hides it.
function itemShown(ctx, floor, item) {
  return ctx.selection.has(item.id) || inScope(floor, ctx.opts.room, [item.position[0], item.position[1]]);
}

// The plan-space box a floor, or one of its rooms, takes up. With
// `opts.dimensions` it leaves room for the wall lengths written outside the
// walls at `opts.scale` pixels per millimetre.
export function floorBounds(plan, floor, roomId = null, opts = {}) {
  let pad = (WALL_PX * EXTERIOR_FACTOR) / 2 / (opts.scale || DEFAULT_SCALE);
  if (opts.dimensions) pad += DIMENSION_REACH_PX / (opts.scale || DEFAULT_SCALE);
  const points = roomsOf(floor, roomId).flatMap((r) => r.polygon);
  if (!points.length) for (const item of floor.items || []) points.push([item.position[0], item.position[1]]);
  if (!points.length) return { x: 0, y: 0, w: 4000, h: 3000 };
  const box = bbox(points);
  return { x: box.x - pad, y: box.y - pad, w: box.w + pad * 2, h: box.h + pad * 2 };
}

// --- Categories ---

const TEXTURE_TILE = 8;
const TEXTURE_MIN_PX = 18;
const SHAPE_ATTRS = ["d", "x", "y", "width", "height", "rx", "ry", "cx", "cy", "r", "points", "transform"];

// A category's fill pattern at a fixed size on screen.
function textureFill(ctx, category, scale) {
  const look = CATEGORY_LOOKS[category];
  const build = (id) =>
    s(
      "pattern",
      { id, class: `hp-tex-tile ${categoryClass(category)}`, patternUnits: "userSpaceOnUse", width: TEXTURE_TILE, height: TEXTURE_TILE, patternTransform: `scale(${1 / scale})` },
      s("path", { d: look.pattern, class: "hp-tex-ink" }),
    );
  return shared(ctx, `tex|${category}|${num(scale * 1000)}`, "tex", build);
}

// Lays the category's pattern over each body shape of a symbol. The symbol
// itself is left as drawn.
export function addTexture(ctx, node, category, scale) {
  if (!CATEGORY_LOOKS[category]) return;
  for (const child of [...node.children]) {
    const names = (child.getAttribute("class") || "").split(" ");
    if (child.tagName === "g") addTexture(ctx, child, category, scale);
    else if (names.includes("hp-b")) {
      const attrs = Object.fromEntries(SHAPE_ATTRS.map((name) => [name, child.getAttribute(name)]));
      const pair = g();
      child.replaceWith(pair);
      pair.append(child, s(child.tagName, { ...attrs, class: "hp-tex", fill: textureFill(ctx, category, scale) }));
    }
  }
}

// --- Rooms and zones ---

// The outlines of the rooms out of scope. They carry no id, so they cannot be picked.
function contextLayer(ctx, floor) {
  const others = floor.rooms.filter((r) => r.id !== ctx.opts.room);
  return g("hp-context", others.map((r) => s("path", { d: polyPath(r.polygon), class: "hp-other-room" })));
}

export function roomsLayer(ctx, floor) {
  const layer = g("hp-rooms");
  for (const room of roomsOf(floor, ctx.opts.room)) {
    layer.append(
      s("path", {
        d: polyPath(room.polygon),
        class: `hp-room${ctx.selection.has(room.id) ? " hp-picked" : ""}`,
        "data-type": "room",
        "data-id": room.id,
      }),
    );
  }
  return layer;
}

export function zonesLayer(ctx, floor) {
  const layer = g("hp-zones");
  for (const room of roomsOf(floor, ctx.opts.room)) {
    for (const zone of room.zones || []) {
      layer.append(
        s("path", {
          d: polyPath(zone.polygon),
          class: `hp-zone${ctx.selection.has(zone.id) ? " hp-picked" : ""}`,
          "data-type": "zone",
          "data-id": zone.id,
        }),
      );
    }
  }
  return layer;
}

// --- Light pools ---

function clipFor(ctx, floor, room) {
  if (!room) return null;
  return shared(ctx, `clip|${floor.id}|${room.id}`, "clip", (id) => s("clipPath", { id }, s("path", { d: polyPath(room.polygon) })));
}

const STOPS = {
  soft: [[0, 1], [0.35, 0.62], [0.7, 0.2], [1, 0]],
  tight: [[0, 1], [0.6, 0.85], [0.85, 0.3], [1, 0]],
  halo: [[0, 0.9], [0.3, 0.45], [1, 0]],
};

// Fans and washes are drawn at this size and scaled into place, so each can
// share one gradient per colour.
const UNIT = 100;
const UNIT_SQUARE = polyPath([[0, 0], [UNIT, 0], [UNIT, UNIT], [0, UNIT]]);

const GRADIENTS = {
  // Fills the shape's own box from its centre.
  round: { tag: "radialGradient", attrs: {} },
  // Fades from the apex of a unit fan.
  fan: { tag: "radialGradient", attrs: { gradientUnits: "userSpaceOnUse", cx: 0, cy: 0, r: UNIT } },
  // Fades across a unit square, away from the strip.
  wash: { tag: "linearGradient", attrs: { x1: 0, y1: 0, x2: 0, y2: 1 } },
  // Fades down, or up, the shape's own box: a beam seen from the side.
  fall: { tag: "linearGradient", attrs: { x1: 0, y1: 0, x2: 0, y2: 1 } },
  rise: { tag: "linearGradient", attrs: { x1: 0, y1: 1, x2: 0, y2: 0 } },
};

// One gradient per colour, shape and fall-off, whatever the light's size.
export function gradient(ctx, shape, color, stopList, profile) {
  const { tag, attrs } = GRADIENTS[shape];
  const build = (id) => s(tag, { id, ...attrs }, stopList.map(([offset, opacity]) => s("stop", { offset, "stop-color": color, "stop-opacity": opacity })));
  return shared(ctx, `grad|${shape}|${color}|${profile}`, "grad", build);
}

const poolOpacity = (level) => 0.3 + 0.6 * Math.min(1, Math.max(0, level));

const FAN_STEPS = 12;

// A fan of radius UNIT opening toward +y.
function fanPath(spread) {
  const half = (spread / 2) * RAD;
  const pts = [[0, 0]];
  for (let i = 0; i <= FAN_STEPS; i += 1) {
    const a = -half + (i / FAN_STEPS) * half * 2;
    pts.push([-Math.sin(a) * UNIT, Math.cos(a) * UNIT]);
  }
  return polyPath(pts);
}

// The SVG for one light's shapes. `paint` is null for a dashed coverage
// outline, or `{ color, level }` for a lit pool.
function shapeNodes(ctx, shape, paint) {
  const outline = !paint;
  const fill = (kind, profile) => (outline ? null : gradient(ctx, kind, paint.color, STOPS[profile], profile));
  const cls = outline ? "hp-coverage" : null;
  const opacity = outline ? null : poolOpacity(paint.level) * (shape.gain || 1);

  if (shape.kind === "ellipse") {
    const out = [
      s("ellipse", {
        cx: shape.cx, cy: shape.cy, rx: shape.rx, ry: shape.ry, class: cls, opacity,
        fill: fill("round", shape.profile || "soft"),
        transform: shape.angle ? `rotate(${num(shape.angle)} ${num(shape.cx)} ${num(shape.cy)})` : null,
      }),
    ];
    if (shape.cone) out.push(s("path", { d: polyPath([shape.cone[1], shape.cone[0], shape.cone[2]], false), class: "hp-cone" }));
    return out;
  }

  if (shape.kind === "fan") {
    const place = `translate(${num(shape.x)} ${num(shape.y)}) rotate(${num(shape.angle)}) scale(${num(shape.r / UNIT)})`;
    return [s("path", { d: fanPath(shape.spread), class: cls, opacity, fill: fill("fan", "soft"), transform: place })];
  }

  if (shape.kind === "wash") {
    const along = mul(sub(shape.b, shape.a), 1 / UNIT);
    const across = mul(shape.reach, 1 / UNIT);
    const place = `matrix(${[along[0], along[1], across[0], across[1], shape.a[0], shape.a[1]].map(num).join(" ")})`;
    return [s("path", { d: UNIT_SQUARE, class: cls, opacity, fill: fill("wash", "halo"), transform: place })];
  }
  return [];
}

function paintOf(state) {
  return state.on && state.color ? { color: state.color, level: state.level } : null;
}

// The lit state of each part of a strip: `[{ from, to, state }]` along its length.
export function stripParts(item, states, live) {
  const main = itemState(item, states, live);
  const strip = item.strip;
  const count = strip && strip.led_count;
  const own = ((strip && strip.segments) || []).filter((seg) => seg.entity_id && count > 0);
  if (!own.length) return [{ from: 0, to: 1, state: main }];
  return own.map((seg) => {
    const first = strip.first_led || 0;
    let from = (seg.start - first) / count;
    let to = (seg.stop - first) / count;
    if (strip.reversed) [from, to] = [1 - to, 1 - from];
    const state = live ? normalise(states[seg.entity_id]) : main;
    return { from: Math.max(0, from), to: Math.min(1, to), state };
  });
}

// The group that holds one light's pool. It is there, empty, for a light
// that is off, so a later update finds its place in the layer.
export function poolFor(ctx, floor, item) {
  const slot = (nodes, room) => (nodes.length ? g({ class: "hp-pool", "clip-path": clipFor(ctx, floor, room), "data-light": item.id }, nodes) : g({ "data-light": item.id }));
  const selected = ctx.selection.has(item.id);
  if (!ctx.live && !selected) return slot([]);
  const centre = item.path && item.path.length ? item.path[Math.floor(item.path.length / 2)] : item.position;
  const room = roomAt(floor, [centre[0], centre[1]]);
  const nodes = [];

  if (item.light.pattern === "strip" && item.path && item.path.length > 1) {
    for (const part of stripParts(item, ctx.states, ctx.live)) {
      const paint = ctx.live ? paintOf(part.state) : null;
      if (ctx.live && !paint) continue;
      const piece = { ...item, path: slicePath(item.path, part.from, part.to) };
      for (const shape of lightPool(piece, ceilingOf(ctx, floor, room)).shapes) nodes.push(...shapeNodes(ctx, shape, paint));
    }
  } else {
    const paint = ctx.live ? paintOf(itemState(item, ctx.states, true)) : null;
    if (ctx.live && !paint) return slot([]);
    for (const shape of lightPool(item, ceilingOf(ctx, floor, room)).shapes) nodes.push(...shapeNodes(ctx, shape, paint));
  }
  return slot(nodes, room);
}

// One group per light, in plan order. A fast drawing leaves the layer empty.
export function poolsLayer(ctx, floor) {
  const layer = g("hp-pools");
  if (ctx.fast) return layer;
  for (const item of floor.items || []) {
    if (item.light && itemShown(ctx, floor, item)) layer.append(poolFor(ctx, floor, item));
  }
  return layer;
}

// --- Walls ---

// How wide a wall is drawn, in plan millimetres at the drawing's scale.

export function wallThickness(ctx, wall) {
  return wall.exterior ? ctx.thickness * EXTERIOR_FACTOR : ctx.thickness;
}

function lineHit(p, d, q, e) {
  const den = cross(d, e);
  if (Math.abs(den) < 1e-9) return null;
  return add(p, mul(d, cross(sub(q, p), e) / den));
}

// The outline of each wall as a four-point polygon, mitred where exactly two
// walls meet at an angle and squared off where three or more meet.
export function wallOutlines(ctx, walls) {
  const nodes = new Map();
  const key = (p) => `${p[0]},${p[1]}`;
  walls.forEach((wall, index) => {
    for (const end of ["a", "b"]) {
      const k = key(wall[end]);
      if (!nodes.has(k)) nodes.set(k, []);
      nodes.get(k).push({ index, end });
    }
  });

  return walls.map((wall, index) => {
    const t = wallThickness(ctx, wall) / 2;
    const corners = {};
    for (const end of ["a", "b"]) {
      const p = wall[end];
      const out = unit(sub(wall[end === "a" ? "b" : "a"], p));
      const n = [-out[1], out[0]];
      const others = nodes
        .get(key(p))
        .filter((o) => o.index !== index)
        .map((o) => {
          const w = walls[o.index];
          return { dir: unit(sub(w[o.end === "a" ? "b" : "a"], p)), t: wallThickness(ctx, w) / 2 };
        });
      const bent = others.filter((o) => Math.abs(cross(out, o.dir)) > 0.05);
      let left = add(p, mul(n, t));
      let right = add(p, mul(n, -t));
      if (others.length === 1 && bent.length === 1) {
        const o = bent[0];
        const on = [-o.dir[1], o.dir[0]];
        const hitLeft = lineHit(left, out, add(p, mul(on, -o.t)), o.dir);
        const hitRight = lineHit(right, out, add(p, mul(on, o.t)), o.dir);
        const limit = Math.max(t, o.t) * 4;
        if (hitLeft && hitRight && Math.hypot(...sub(hitLeft, p)) < limit && Math.hypot(...sub(hitRight, p)) < limit) {
          left = hitLeft;
          right = hitRight;
        }
      } else if (bent.length) {
        const reach = Math.max(...bent.map((o) => o.t));
        left = add(left, mul(out, -reach));
        right = add(right, mul(out, -reach));
      }
      corners[end] = { left, right };
    }
    return [corners.a.left, corners.a.right, corners.b.left, corners.b.right];
  });
}

export function wallsFor(ctx, floor) {
  const all = deriveWalls(floor);
  return ctx.opts.room ? all.filter((w) => w.rooms.includes(ctx.opts.room)) : all;
}

function wallsLayer(ctx, walls) {
  const d = wallOutlines(ctx, walls).map((pts) => polyPath(pts)).join(" ");
  return g("hp-walls", d ? s("path", { d, class: "hp-wall" }) : null);
}

// --- Openings ---

// How far a door or window stands open, 0 to 1.
function openingOpen(ctx, opening) {
  if (!ctx.live || !opening.entity_id) return 0;
  return normalise(ctx.states[opening.entity_id]).open;
}

const OPENING_NAMES = { door: "Door", window: "Window" };

// What makes a door or window with an entity reachable from the keyboard.
export function openingButton(ctx, opening) {
  if (!opening.entity_id) return {};
  const state = ctx.live ? normalise(ctx.states[opening.entity_id]) : null;
  return { role: "button", tabindex: -1, "aria-label": describe(opening, state, OPENING_NAMES[opening.kind] || "Opening") };
}

function drawOpening(ctx, opening, walls) {
  const { a, b } = opening;
  const mid = mul(add(a, b), 0.5);
  const wall = wallAt(walls, mid);
  const t = (wall ? wallThickness(ctx, wall) : ctx.thickness) / 2 + 2 / ctx.scale;
  const dir = unit(sub(b, a));
  const left = [dir[1], -dir[0]];
  const gap = [add(a, mul(left, t)), add(b, mul(left, t)), add(b, mul(left, -t)), add(a, mul(left, -t))];
  const jambs = `M${num(gap[0][0])} ${num(gap[0][1])} L${num(gap[3][0])} ${num(gap[3][1])} M${num(gap[1][0])} ${num(gap[1][1])} L${num(gap[2][0])} ${num(gap[2][1])}`;
  const parts = [s("path", { d: polyPath(gap), class: "hp-gap" }), s("path", { d: jambs, class: "hp-jamb" })];
  const open = openingOpen(ctx, opening);

  if (opening.kind === "door") {
    const hinge = opening.hinge === "b" ? b : a;
    const tip = opening.hinge === "b" ? a : b;
    const along = unit(sub(tip, hinge));
    const side = mul(left, opening.swing === -1 ? -1 : 1);
    const len = Math.hypot(...sub(tip, hinge));
    const full = add(hinge, mul(side, len));
    // A door with no live state is drawn swung open, as on a drawn plan.

    const angle = (ctx.live && opening.entity_id ? open : 1) * 90 * RAD;
    const end = add(hinge, add(mul(along, Math.cos(angle) * len), mul(side, Math.sin(angle) * len)));
    const sweep = cross(along, side) > 0 ? 1 : 0;
    parts.push(
      s("path", { d: `M${num(tip[0])} ${num(tip[1])} A${num(len)} ${num(len)} 0 0 ${sweep} ${num(full[0])} ${num(full[1])}`, class: "hp-swing" }),
      s("line", { x1: hinge[0], y1: hinge[1], x2: end[0], y2: end[1], class: open > 0 ? "hp-leaf hp-leaf-open" : "hp-leaf" }),
    );
  } else if (opening.kind === "window") {
    const lines = [-t, 0, t].map((k) => {
      const p = add(a, mul(left, k));
      const q = add(b, mul(left, k));
      return `M${num(p[0])} ${num(p[1])} L${num(q[0])} ${num(q[1])}`;
    });
    parts.push(s("path", { d: lines.join(" "), class: "hp-glazing" }));
    if (open > 0) {
      const len = Math.hypot(...sub(b, a)) * 0.5;
      const angle = 28 * RAD;
      const end = add(a, add(mul(dir, Math.cos(angle) * len), mul(left, Math.sin(angle) * len)));
      parts.push(s("line", { x1: a[0], y1: a[1], x2: end[0], y2: end[1], class: "hp-leaf hp-leaf-open" }));
    }
  }

  const cls = `hp-open hp-open-${opening.kind}${ctx.selection.has(opening.id) ? " hp-picked" : ""}`;
  return g({ class: cls, "data-type": "opening", "data-id": opening.id, ...openingButton(ctx, opening) }, parts);
}

function openingsLayer(ctx, floor, walls) {
  const layer = g("hp-openings");
  for (const opening of floor.openings || []) {
    if (ctx.opts.room && !openingRooms(floor, opening).includes(ctx.opts.room)) continue;
    layer.append(drawOpening(ctx, opening, walls));
  }
  return layer;
}

// --- Items ---

// A strip drawn along its path. Each part takes its own colour when lit.
// The class a strip's cover adds to its lines. A bare strip adds none.

export const coverClass = (item) => (item.strip?.cover && item.strip.cover !== "bare" ? ` hp-cover-${item.strip.cover}` : "");

function stripNode(ctx, item) {
  const cover = coverClass(item);
  const out = [s("path", { d: polyPath(item.path.map((p) => [p[0], p[1]]), false), class: `hp-strip-base${cover}` })];

  // A run that climbs a wall has no length in the plan, so a ring marks it.

  const upright = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]) < 1;
  const ring = (p, attrs) => s("circle", { cx: p[0], cy: p[1], r: 4 / ctx.scale, ...attrs });
  item.path.forEach((p, i) => {
    if (i && upright(item.path[i - 1], p)) out.push(ring(p, { class: "hp-strip-riser" }));
  });
  for (const part of stripParts(item, ctx.states, ctx.live)) {
    if (!part.state.on || !part.state.color) continue;
    const piece = slicePath(item.path, part.from, part.to).map((p) => [p[0], p[1]]);
    const opacity = 0.5 + 0.5 * part.state.level;
    if (upright(piece[0], piece[piece.length - 1])) out.push(ring(piece[0], { class: "hp-strip-riser", fill: part.state.color, "fill-opacity": opacity }));
    else out.push(s("path", { d: polyPath(piece, false), class: `hp-strip-lit${cover}`, stroke: part.state.color, "stroke-opacity": opacity }));
  }
  return out;
}

// What every item group carries: its id, and its name and state in words.
export function itemAttrs(ctx, item, state) {
  return { "data-type": "item", "data-id": item.id, role: "button", tabindex: -1, "aria-label": describe(item, ctx.live ? state : null, kindLabel(ctx, item.kind)) };
}

export function drawItem(ctx, item) {
  const state = itemState(item, ctx.states, ctx.live);
  const selected = ctx.selection.has(item.id);
  const kind = kindOf(ctx, item.kind);
  const faded = ctx.opts.layer === "ceiling" && layerOf(kind) !== "ceiling";
  const attrs = faded ? { "data-faded": item.id } : itemAttrs(ctx, item, state);
  const look = `${categoryClass(kind?.category)}${faded ? " hp-faded" : ""}`;

  if (item.path && item.path.length > 1) {
    const cls = `hp-item ${look} hp-sym${state.available ? "" : " hp-unavail"}${selected ? " hp-picked" : ""}`;
    return g({ ...attrs, class: cls }, stripNode(ctx, item));
  }

  const [w, d] = item.size;
  const boost = Math.min(MAX_BOOST, Math.max(1, MIN_ITEM_PX / (Math.max(w, d) * ctx.scale)));
  const env = { scale: ctx.scale * boost, live: ctx.live, selected, catalogue: ctx.catalogue, rotation: item.rotation || 0 };
  const drawing = symbolFor(item.kind, ctx.catalogue).top(item, state, env);
  if (boost === 1 && Math.min(w, d) * ctx.scale >= TEXTURE_MIN_PX) addTexture(ctx, drawing, kind?.category, ctx.scale);
  const turn = item.rotation ? ` rotate(${num(item.rotation)})` : "";
  return g(
    { ...attrs, class: `hp-item ${look}`, transform: `translate(${num(item.position[0])} ${num(item.position[1])})${turn}` },
    boost > 1 ? g({ transform: `scale(${num(boost)})` }, drawing) : drawing,
    selected ? s("rect", { x: -w / 2 - 40, y: -d / 2 - 40, width: w + 80, height: d + 80, rx: 30, class: "hp-sel" }) : null,
  );
}

// Lowest first, so what stands tallest is drawn last and stays in sight. An
// item set into another one, such as a sink in a vanity, comes after it.
export function sortItems(items) {
  const base = (item) => item.position[2] || 0;
  const top = (item) => base(item) + (item.size[2] || 0);
  const holds = (other, item) => other !== item && !other.path && !item.path && base(item) > base(other) && base(item) < top(other) && itemOver(item, other);
  return items
    .map((item, index) => ({ item, index, base: base(item), top: Math.max(top(item), ...items.filter((other) => holds(other, item)).map(top)) }))
    .sort((a, b) => a.top - b.top || a.base - b.base || a.index - b.index)
    .map(({ item }) => item);
}

function itemsLayer(ctx, floor) {
  const layer = g("hp-items");
  for (const item of sortItems(floor.items || [])) {
    if (itemShown(ctx, floor, item)) layer.append(drawItem(ctx, item));
  }
  return layer;
}

// --- Labels and dimensions ---

const GRID = 9;

// How much room a label has at `pt`: the distance to the nearest room edge
// or item box, counted in half label widths across and half label heights
// down. At 1 or more the label fits.
function clearance(pt, polygon, boxes, hw, hh) {
  const [px, py] = pt;
  let best = Infinity;
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    const [ax, ay, bx, by] = [(a[0] - px) / hw, (a[1] - py) / hh, (b[0] - px) / hw, (b[1] - py) / hh];
    const [dx, dy] = [bx - ax, by - ay];
    const len2 = dx * dx + dy * dy;
    const k = len2 ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / len2)) : 0;
    const [x, y] = [ax + dx * k, ay + dy * k];
    best = Math.min(best, x * x + y * y);
  }
  for (const box of boxes) {
    const x = Math.max(box[0] - px, 0, px - box[2]) / hw;
    const y = Math.max(box[1] - py, 0, py - box[3]) / hh;
    best = Math.min(best, x * x + y * y);
  }
  return Math.sqrt(best);
}

// True for a point inside the polygon. Even-odd rule, with no allowance for
// points on an edge, which a label never wants.
function within(pt, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const [a, b] = [polygon[i], polygon[j]];
    if (a[1] > pt[1] !== b[1] > pt[1] && pt[0] < ((b[0] - a[0]) * (pt[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

// The best place in a room for a label of half size `hw` by `hh`: the
// centroid when the label fits there, otherwise the point of a grid over the
// room that lies farthest from the walls and the item boxes.
function labelSpot(polygon, boxes, hw, hh) {
  const c = centroid(polygon);
  let best = { point: polygon[0], clear: -1 };
  if (within(c, polygon)) {
    best = { point: c, clear: clearance(c, polygon, boxes, hw, hh) };
    if (best.clear >= 1) return best;
  }
  const box = bbox(polygon);
  for (let i = 1; i < GRID; i += 1) {
    for (let j = 1; j < GRID; j += 1) {
      const pt = [box.x + (box.w * i) / GRID, box.y + (box.h * j) / GRID];
      if (!within(pt, polygon)) continue;
      const clear = clearance(pt, polygon, boxes, hw, hh);
      if (clear > best.clear) best = { point: pt, clear };
    }
  }
  return best;
}

// A point inside the polygon to hang a label on, clear of `boxes`
// (`[x0, y0, x1, y1]` each) where it can be.
export function labelPoint(polygon, boxes = [], hw = 1, hh = 1) {
  return labelSpot(polygon, boxes, hw, hh).point;
}

// Items lower than this lie flat on the floor and may sit under a label.
const FLAT_ITEM = 30;

// The box each standing item covers on screen, small devices at their
// enlarged size.
function itemBoxes(ctx, floor) {
  const boxes = [];
  for (const item of floor.items || []) {
    if ((item.path && item.path.length > 1) || (item.size[2] || 0) < FLAT_ITEM) continue;
    const [w, d] = item.size;
    const boost = Math.min(MAX_BOOST, Math.max(1, MIN_ITEM_PX / (Math.max(w, d) * ctx.scale)));
    const r = (item.rotation || 0) * RAD;
    const [c, sn] = [Math.abs(Math.cos(r)), Math.abs(Math.sin(r))];
    const [hx, hy] = [((w * c + d * sn) / 2) * boost, ((w * sn + d * c) / 2) * boost];
    boxes.push([item.position[0] - hx, item.position[1] - hy, item.position[0] + hx, item.position[1] + hy]);
  }
  return boxes;
}

function text(ctx, content, x, y, px, cls, angle = 0) {
  return s("text", { x, y, "font-size": px / ctx.scale, class: cls, transform: angle ? `rotate(${num(angle)} ${num(x)} ${num(y)})` : null }, content);
}

const NAME_PX = 12;
const GLYPH = 0.56;

// Room and zone names, drawn above everything else. A room's name goes where
// the room is emptiest, and loses its area line when that would not fit.
function labelsLayer(ctx, floor) {
  const layer = g("hp-labels");
  const px = (n) => n / ctx.scale;
  const boxes = itemBoxes(ctx, floor);
  for (const room of roomsOf(floor, ctx.opts.room)) {
    const box = bbox(room.polygon);
    const [wPx, hPx] = [box.w * ctx.scale, box.h * ctx.scale];
    if (wPx >= 56 && hPx >= 30 && room.name) {
      const near = boxes.filter((b) => b[2] > box.x && b[0] < box.x + box.w && b[3] > box.y && b[1] < box.y + box.h);
      const hw = px((room.name.length * NAME_PX * GLYPH) / 2 + 3);
      let two = hPx >= 54;
      let spot = labelSpot(room.polygon, near, hw, px(two ? 16 : 8));
      if (two && spot.clear < 1) {
        const single = labelSpot(room.polygon, near, hw, px(8));
        if (single.clear >= 1) [spot, two] = [single, false];
      }
      const [x, y] = spot.point;
      layer.append(text(ctx, room.name, x, y - (two ? px(7) : 0), NAME_PX, "hp-t hp-room-name"));
      if (two) layer.append(text(ctx, formatArea(polygonArea(room.polygon), ctx.units), x, y + px(8), 10, "hp-t hp-quiet"));
    }
    for (const zone of room.zones || []) {
      const zbox = bbox(zone.polygon);
      if (zbox.w * ctx.scale < 44 || !zone.name) continue;
      layer.append(text(ctx, zone.name, zbox.x + zbox.w / 2, zbox.y + px(9), 9, "hp-t hp-zone-name"));
    }
  }
  return layer;
}

// Wall lengths, written outside the room. A whole floor shows its outer walls only.
function dimensionsLayer(ctx, floor, walls) {
  const layer = g("hp-dimensions");
  for (const wall of walls) {
    const len = Math.hypot(...sub(wall.b, wall.a));
    if (len * ctx.scale < 40 || (!ctx.opts.room && !wall.exterior)) continue;
    const dir = unit(sub(wall.b, wall.a));
    let n = [-dir[1], dir[0]];
    const mid = mul(add(wall.a, wall.b), 0.5);
    const room = floor.rooms.find((r) => r.id === (ctx.opts.room || wall.rooms[0]));
    if (room && pointInPolygon(add(mid, mul(n, 60)), room.polygon)) n = mul(n, -1);
    const off = wallThickness(ctx, wall) / 2 + 12 / ctx.scale;
    const [p, q] = [add(wall.a, mul(n, off)), add(wall.b, mul(n, off))];
    const tick = mul(n, 4 / ctx.scale);
    const d = [[sub(p, tick), add(p, tick)], [p, q], [sub(q, tick), add(q, tick)]].map((seg) => polyPath(seg, false)).join(" ");
    let angle = Math.atan2(dir[1], dir[0]) / RAD;
    if (angle > 90 || angle <= -90) angle += 180;
    const at = add(mul(add(p, q), 0.5), mul(n, 8 / ctx.scale));
    layer.append(s("path", { d, class: "hp-dim" }), text(ctx, formatLength(len, ctx.units), at[0], at[1], 9, "hp-t hp-quiet", angle));
  }
  return layer;
}

// --- Entry point ---

export function rootClass(opts) {
  return `hp-root${opts.live ? " hp-live" : ""}${opts.dark ? " hp-dark" : ""}${opts.fast ? " hp-fast" : ""}`;
}

const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// How many devices and lit lights a list of items holds, in words.
export function tally(items, states, live) {
  const devices = items.filter((item) => item.entity_id).length;
  const parts = [count(devices, "device")];
  if (live) {
    const lit = items.filter((item) => item.light && stripParts(item, states, true).some((part) => part.state.on)).length;
    parts.push(lit === 1 ? "1 light on" : `${lit} lights on`);
  }
  return parts;
}

// One line that says what the drawing shows: "1F: 5 rooms, 12 devices, 3 lights on".
export function floorSummary(plan, floor, opts = {}) {
  const rooms = roomsOf(floor, opts.room);
  const items = (floor.items || []).filter((item) => inScope(floor, opts.room, [item.position[0], item.position[1]]));
  const one = opts.room && rooms[0];
  const name = one ? one.name || "Room" : floor.name || "Floor";
  return `${name}: ${[one ? null : count(rooms.length, "room"), ...tally(items, opts.states || {}, Boolean(opts.live))].filter(Boolean).join(", ")}`;
}

export function drawFloor(plan, floor, opts = {}) {
  const ctx = makeContext(plan, opts);
  const walls = wallsFor(ctx, floor);
  const root = g({ class: rootClass(opts), "data-floor": floor.id, role: "group", "aria-label": floorSummary(plan, floor, opts) }, ctx.defs);
  if (opts.room && opts.context) root.append(contextLayer(ctx, floor));
  root.append(roomsLayer(ctx, floor), zonesLayer(ctx, floor), poolsLayer(ctx, floor), wallsLayer(ctx, walls), openingsLayer(ctx, floor, walls), itemsLayer(ctx, floor));
  if (opts.dimensions) root.append(dimensionsLayer(ctx, floor, walls));
  root.append(opts.labels === false ? g("hp-labels") : labelsLayer(ctx, floor));
  return root;
}

// --- The whole house, floor beside floor ---

const TILE_GAP = 1200;
const TILE_HEAD_PX = 30;

// Where each floor goes when all are shown: `[{ floor, x, y, box }]`, top
// floor first. `box` is the floor's own box and `x`, `y` move it into place.
// `down` stacks the floors under each other for a tall view.
export function tileFloors(plan, opts = {}) {
  const head = TILE_HEAD_PX / (opts.scale || DEFAULT_SCALE);
  let at = 0;
  return floorsFromTop(plan).map((floor) => {
    const box = floorBounds(plan, floor, null, opts);
    const tile = opts.down ? { floor, box, x: -box.x, y: at + head - box.y } : { floor, box, x: at - box.x, y: head - box.y };
    at += opts.down ? box.h + head + TILE_GAP / 2 : box.w + TILE_GAP;
    return tile;
  });
}

// The box that holds every tile and its name.
export function houseBounds(plan, opts = {}) {
  const corners = tileFloors(plan, opts).flatMap(({ x, y, box }) => [[x + box.x, 0], [x + box.x + box.w, y + box.y + box.h]]);
  return corners.length ? bbox(corners) : { x: 0, y: 0, w: 4000, h: 3000 };
}

// Every floor in one group. Each tile carries `data-tile` with its floor's id
// and holds a drawing that `updateItems` takes.
export function drawHouse(plan, opts = {}) {
  const px = 1 / (opts.scale || DEFAULT_SCALE);
  const root = g({ class: `${rootClass(opts)} hp-house`, role: "group", "aria-label": `House, ${count(plan.floors.length, "floor")}` });
  for (const { floor, x, y, box } of tileFloors(plan, opts)) {
    root.append(
      g(
        { class: "hp-tile", "data-tile": floor.id, transform: `translate(${num(x)} ${num(y)})` },
        s("title", null, `Show ${floor.name || "this floor"}`),
        s("rect", { x: box.x, y: box.y - TILE_HEAD_PX * px, width: box.w, height: box.h + TILE_HEAD_PX * px, class: "hp-tile-area" }),
        drawFloor(plan, floor, { ...opts, room: null }),
        s("text", { x: box.x + box.w / 2, y: box.y - (TILE_HEAD_PX / 2) * px, "font-size": 14 * px, class: "hp-t hp-tile-name" }, floor.name || "Floor"),
      ),
    );
  }
  return root;
}

// --- Incremental update ---

export function childWithClass(node, name) {
  for (const child of node.children) if ((child.getAttribute("class") || "").split(" ").includes(name)) return child;
  return null;
}

// Swaps each child of `layer` whose `attr` names one of `wanted` for the node
// `build` makes for that id. Returns the ids it swapped.
export function swapChildren(layer, attr, wanted, build) {
  const done = new Set();
  if (!layer) return done;
  for (const child of [...layer.children]) {
    const id = child.getAttribute(attr);
    if (!wanted.has(id)) continue;
    const next = build(id);
    if (next) child.replaceWith(next);
    done.add(id);
  }
  return done;
}

// Redraws the named items and openings inside a group that `drawFloor` made,
// and leaves everything else as it is. Use it when entity states change;
// `opts` are the ones the group was drawn with, with the new states. Ids that
// are not on this floor are skipped. Returns false when the group does not
// hold one of the named things, which means it needs a full `drawFloor`.
export function updateItems(group, plan, floor, ids, opts = {}) {
  const defs = [...group.children].find((node) => node.tagName === "defs");
  const layers = Object.fromEntries(["pools", "openings", "items"].map((name) => [name, childWithClass(group, `hp-${name}`)]));
  if (!defs || !layers.items) return false;
  const ctx = makeContext(plan, opts, defs);
  const wanted = new Set(ids);
  const items = new Map((floor.items || []).filter((item) => wanted.has(item.id)).map((item) => [item.id, item]));
  const openings = new Map((floor.openings || []).filter((o) => wanted.has(o.id)).map((o) => [o.id, o]));
  let complete = true;

  const swap = (attr) => swapChildren(layers.items, attr, new Set(items.keys()), (id) => drawItem(ctx, items.get(id)));
  const drawn = new Set([...swap("data-id"), ...swap("data-faded")]);
  for (const item of items.values()) if (!drawn.has(item.id) && itemShown(ctx, floor, item)) complete = false;
  if (!ctx.fast) swapChildren(layers.pools, "data-light", new Set(items.keys()), (id) => (items.get(id).light ? poolFor(ctx, floor, items.get(id)) : null));
  if (openings.size) {
    const walls = wallsFor(ctx, floor);
    const swapped = swapChildren(layers.openings, "data-id", new Set(openings.keys()), (id) => drawOpening(ctx, openings.get(id), walls));
    for (const opening of openings.values()) {
      if (!swapped.has(opening.id) && (!opts.room || openingRooms(floor, opening).includes(opts.room))) complete = false;
    }
  }
  group.setAttribute("aria-label", floorSummary(plan, floor, opts));
  pruneDefs(ctx, [layers.pools]);
  return complete;
}
