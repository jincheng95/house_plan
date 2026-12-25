// What the editor draws over the plan: selection outlines, drag handles,
// snap guides and dimension labels. Sizes are given in screen pixels and
// turned into plan millimetres with `px`, so they keep their size at any zoom.

import { s } from "../lib/dom.js";
import * as geo from "../lib/geometry.js";
import { extendGuide } from "../lib/snap.js";
import { formatLength } from "../lib/units.js";

const HANDLE = 6;
const HIT = 20;
const ADD_HIT = 14;
const ADD_INSET = 22;
const LABEL_GAP = 16;
const LABEL_SIDE = 24;
const ROTATE_STEM = 30;
const FOCUS_PAD = 8;

let clipSerial = 0;

const points = (list) => list.map((p) => `${p[0]},${p[1]}`).join(" ");

// A drag handle: a visible mark under a finger-sized hit area.

export function handle(kind, at, px, data = {}, shape = "circle") {
  const attrs = Object.fromEntries(Object.entries(data).map(([k, v]) => [`data-${k}`, v]));
  const half = HANDLE * px * 0.8;
  const mark =
    shape === "square"
      ? s("rect", { class: "ov-handle", x: at[0] - half, y: at[1] - half, width: 2 * half, height: 2 * half })
      : s("circle", { class: `ov-handle ${shape === "ring" ? "ring" : ""}`, cx: at[0], cy: at[1], r: HANDLE * px });
  return s("g", { class: `ov-grip ov-${kind}`, "data-handle": kind, ...attrs }, mark, s("circle", { class: "ov-hit", cx: at[0], cy: at[1], r: HIT * px }));
}

// The "+" handle that adds a corner to an edge.

function addHandle(at, px, index) {
  const arm = HANDLE * px * 0.7;
  return s(
    "g",
    { class: "ov-grip ov-add", "data-handle": "add", "data-index": index },
    s("title", null, "Add a corner: click, or drag to where it goes"),
    s("circle", { class: "ov-handle add", cx: at[0], cy: at[1], r: HANDLE * px * 1.4 }),
    line([at[0] - arm, at[1]], [at[0] + arm, at[1]], "ov-plus"),
    line([at[0], at[1] - arm], [at[0], at[1] + arm], "ov-plus"),
    s("circle", { class: "ov-hit", cx: at[0], cy: at[1], r: ADD_HIT * px }),
  );
}

export function label(at, text, px, extra = "") {
  const attrs = { x: at[0], y: at[1], "font-size": 12 * px, "stroke-width": 4 * px, "text-anchor": "middle", "dominant-baseline": "central" };
  return s("text", { class: `ov-label ${extra}`.trim(), ...attrs }, text);
}

// The length of `a`-`b`, written beside its middle on the side `away` points to.

export function dimension(a, b, px, units, away = null) {
  const len = geo.distance(a, b);
  if (len < 1) return null;
  const mid = geo.midpoint(a, b);
  let normal = geo.normal(a, b);
  if (away && geo.dot(normal, geo.sub(away, mid)) < 0) normal = geo.scale(normal, -1);

  // Text runs level, so a label beside an upright line needs more room.

  const gap = LABEL_GAP + Math.abs(normal[0]) * LABEL_SIDE;
  return label(geo.add(mid, geo.scale(normal, gap * px)), formatLength(len, units), px);
}

export function line(a, b, cls) {
  return s("line", { class: cls, x1: a[0], y1: a[1], x2: b[0], y2: b[1] });
}

// Snap guides across the view, and a ring on the snapped point.

export function snapMarks(snap, px) {
  if (!snap) return [];
  const out = (snap.guides || []).map((g) => {
    const long = g.a[0] === g.b[0] || g.a[1] === g.b[1] ? extendGuide(g) : g;
    return line(long.a, long.b, "ov-guide");
  });
  if (snap.point && snap.kind && snap.kind !== "grid") {
    out.push(s("circle", { class: `ov-snap ${snap.kind}`, cx: snap.point[0], cy: snap.point[1], r: 9 * px }));
  }
  return out;
}

// The room's outline with a square on each edge to move the wall, a "+"
// just inside it to add a corner, and a dot on each corner. `active` is the
// handle picked last, as `{ handle, index }`.

function roomMarks(room, px, units, active) {
  const middle = geo.centroid(room.polygon);
  const out = [s("polygon", { class: "ov-outline", points: points(room.polygon) })];
  const mark = (grip, kind, index) => {
    if (active?.handle === kind && active.index === index) grip.classList.add("active");
    return grip;
  };
  room.polygon.forEach((a, index) => {
    const b = room.polygon[(index + 1) % room.polygon.length];
    const mid = geo.midpoint(a, b);
    out.push(dimension(a, b, px, units, geo.add(mid, geo.sub(mid, middle))));
    if (geo.distance(a, b) <= 4 * HIT * px) return;
    let inward = geo.normal(a, b);
    if (!geo.pointInPolygon(geo.add(mid, geo.scale(inward, 20)), room.polygon)) inward = geo.scale(inward, -1);
    out.push(mark(handle("edge", mid, px, { index }, "square"), "edge", index));
    out.push(addHandle(geo.add(mid, geo.scale(inward, ADD_INSET * px)), px, index));
  });
  room.polygon.forEach((p, index) => out.push(mark(handle("vertex", p, px, { index }), "vertex", index)));
  return out;
}

function zoneMarks(zone, px) {
  return [s("polygon", { class: "ov-outline zone", points: points(zone.polygon) }), ...zone.polygon.map((p, index) => handle("zone-vertex", p, px, { index }))];
}

function openingMarks(opening, px, units) {
  return [
    line(opening.a, opening.b, "ov-outline thick"),
    handle("opening-end", opening.a, px, { end: "a" }),
    handle("opening-end", opening.b, px, { end: "b" }),
    dimension(opening.a, opening.b, px, units),
  ];
}

function itemMarks(item, px) {
  if (item.path) {
    return [
      s("polyline", { class: "ov-outline open", points: points(item.path) }),
      ...item.path.map((p, index) => handle("path", p, px, { index })),
      label(geo.add(item.path[0], [0, -LABEL_GAP * px]), "LED 0", px),
    ];
  }
  const [w, d] = item.size;
  const [x, y] = item.position;
  const group = s("g", { transform: `translate(${x} ${y}) rotate(${item.rotation || 0})` });
  group.append(s("rect", { class: "ov-outline", x: -w / 2, y: -d / 2, width: w, height: d }));
  if (item.locked) return [group];
  const stem = -d / 2 - ROTATE_STEM * px;
  group.append(line([0, -d / 2], [0, stem], "ov-stem"));
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sy]) => group.append(handle("resize", [(sx * w) / 2, (sy * d) / 2], px, { sx, sy }, "square")));
  group.append(handle("rotate", [0, stem], px, {}, "ring"));
  return [group];
}

// The corner points of whatever is selected, or null.

function selectionPoints(floor, selection) {
  if (!selection || !floor) return null;
  if (selection.type === "room") return floor.rooms.find((r) => r.id === selection.id)?.polygon || null;
  if (selection.type === "zone") return floor.rooms.flatMap((r) => r.zones).find((z) => z.id === selection.id)?.polygon || null;
  if (selection.type === "opening") {
    const opening = floor.openings.find((o) => o.id === selection.id);
    return opening ? [opening.a, opening.b] : null;
  }
  const item = floor.items.find((i) => i.id === selection.id);
  return item ? item.path || geo.itemCorners(item) : null;
}

// Marks for the current selection `{ type, id }` on a floor.

export function selectionMarks(floor, selection, px, units, active = null) {
  if (!selection || !floor) return [];
  if (selection.type === "room") {
    const room = floor.rooms.find((r) => r.id === selection.id);
    return room ? roomMarks(room, px, units, active) : [];
  }
  if (selection.type === "zone") {
    const zone = floor.rooms.flatMap((r) => r.zones).find((z) => z.id === selection.id);
    return zone ? zoneMarks(zone, px) : [];
  }
  if (selection.type === "opening") {
    const opening = floor.openings.find((o) => o.id === selection.id);
    return opening ? openingMarks(opening, px, units) : [];
  }
  const item = floor.items.find((i) => i.id === selection.id);
  return item ? itemMarks(item, px) : [];
}

// A dashed ring around the selection while the keyboard drives it.

export function focusRing(floor, selection, px) {
  const pts = selectionPoints(floor, selection);
  if (!pts) return null;
  const box = geo.bbox(pts);
  const pad = FOCUS_PAD * px;
  return s("rect", { class: "ov-focus", x: box.x - pad, y: box.y - pad, width: box.w + 2 * pad, height: box.h + 2 * pad, rx: 4 * px });
}

// A tint over the floor two rooms share: one room's shape, clipped to the other's.

export function overlapMarks(pairs) {
  return pairs.map(([one, two]) => {
    const id = `ov-clip-${++clipSerial}`;
    return s(
      "g",
      null,
      s("clipPath", { id }, s("polygon", { points: points(two.polygon) })),
      s("polygon", { class: "ov-overlap", points: points(one.polygon), "clip-path": `url(#${id})` }),
    );
  });
}

// A rectangle being dragged out, with its two sizes.

export function rectPreview(a, b, px, units, cls = "ov-draft") {
  const [x, y] = [Math.min(a[0], b[0]), Math.min(a[1], b[1])];
  const [w, d] = [Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])];
  return [
    s("rect", { class: cls, x, y, width: w, height: d }),
    w > 0 ? label([x + w / 2, y - LABEL_GAP * px], formatLength(w, units), px) : null,
    d > 0 ? label([x + w + LABEL_GAP * 2 * px, y + d / 2], formatLength(d, units), px) : null,
  ];
}

// An open path being clicked out, with a rubber band to the pointer.

export function pathPreview(path, cursor, px, units, closing = false) {
  const all = cursor ? [...path, cursor] : path;
  const out = [s("polyline", { class: "ov-draft open", points: points(all) })];
  if (closing && path.length >= 2 && cursor) out.push(line(cursor, path[0], "ov-guide"));
  path.forEach((p, i) => {
    const first = i === 0 && closing;
    out.push(s("circle", { class: `ov-handle ${first ? "ring" : ""}`, cx: p[0], cy: p[1], r: (first ? HANDLE * 1.5 : HANDLE * 0.8) * px }));
  });
  if (cursor && path.length) out.push(dimension(path[path.length - 1], cursor, px, units));
  return out;
}

// A measured span with its length.

export function measureMarks(a, b, px, units) {
  const dot = (p) => s("circle", { class: "ov-handle", cx: p[0], cy: p[1], r: 4 * px });
  return [line(a, b, "ov-measure"), dot(a), dot(b), dimension(a, b, px, units)];
}

// The footprint of an item about to be placed.

export function ghost(at, size, rotation = 0) {
  const transform = `translate(${at[0]} ${at[1]}) rotate(${rotation})`;
  return s("rect", { class: "ov-draft", x: -size[0] / 2, y: -size[1] / 2, width: size[0], height: size[1], transform });
}
