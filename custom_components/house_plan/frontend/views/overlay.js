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
const ROTATE_STEM = 26;
const KNOB = 12;
const LIFT_STEM = 46;
const WINDOW_STEM = 22;
const BODY_HIT = 14;

// An item shorter than this on screen has no corner grips, because they would
// cover it and leave nothing to drag it by.

const GRIPS_FROM = 64;
const EDGE_HIT = 14;
const LABEL_PX = 12;
const ARROW = 6;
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

// The whole length of a wall takes the pointer: drag to move it, double-click to add a corner.

function edgeGrip(a, b, index) {
  const grip = line(a, b, "ov-hit-line");
  grip.setAttribute("stroke-width", EDGE_HIT);
  return s("g", { class: "ov-grip ov-edge", "data-handle": "edge", "data-index": index }, s("title", null, "Drag to move this wall. Double-click to add a corner."), grip);
}

// The rotation knob: a disc with a curved arrow, on a stem from a corner of
// the item so that it stays clear of the gap lines.

function rotateHandle(corner, px, way = [Math.SQRT1_2, -Math.SQRT1_2]) {
  const at = geo.add(corner, geo.scale(way, ROTATE_STEM * px));
  const r = KNOB * 0.55 * px;
  const [from, to] = [[at[0] - r * 0.87, at[1] + r * 0.5], [at[0] + r * 0.87, at[1] + r * 0.5]];
  const tip = 4.5 * px;
  return [
    line(corner, at, "ov-stem"),
    s(
      "g",
      { class: "ov-grip ov-rotate", "data-handle": "rotate" },
      s("title", null, "Drag to turn. Hold Shift for steps of 15°."),
      s("circle", { class: "ov-knob", cx: at[0], cy: at[1], r: KNOB * px }),
      s("path", { class: "ov-knob-arrow", d: `M${from[0]} ${from[1]} A${r} ${r} 0 1 1 ${to[0]} ${to[1]}` }),
      s("path", { class: "ov-knob-arrow", d: `M${to[0] + tip * 0.75} ${to[1] - tip * 0.75} L${to[0]} ${to[1]} L${to[0] - tip} ${to[1] - tip * 0.35}` }),
      s("circle", { class: "ov-hit", cx: at[0], cy: at[1], r: HIT * px }),
    ),
  ];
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
    out.push(edgeGrip(a, b, index));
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

// A strip's segments: a dot where each one starts and ends, and a pill with
// its name and its LEDs.

function stripMarks(item, px) {
  const strip = item.strip;
  const count = strip?.led_count;
  if (!count) return [];
  const first = strip.first_led || 0;
  const at = (led) => geo.pointAlong(item.path, strip.reversed ? 1 - (led - first) / count : (led - first) / count);
  const ends = new Set();
  const pills = [];
  for (const seg of strip.segments || []) {
    ends.add(seg.start).add(seg.stop);
    pills.push(pill(at((seg.start + seg.stop) / 2), `${seg.name || `Segment ${seg.id}`} ${seg.start}–${seg.stop - 1}`, px, { cls: "segment" }));
  }
  const ticks = [...ends].map((led) => at(led)).map(([cx, cy]) => s("circle", { class: "ov-tick", cx, cy, r: 3.5 * px }));
  return [...ticks, ...pills];
}

function itemMarks(item, px) {
  if (item.path) {
    const last = item.path.length - 1;
    const closed = last > 2 && geo.samePoint(item.path[0], item.path[last], 0);
    const zero = item.strip?.reversed ? item.path[last] : item.path[0];
    return [
      s("polyline", { class: "ov-outline open", points: points(item.path) }),
      ...item.path.map((p, index) => (closed && index === last ? null : handle("path", p, px, { index }))),
      ...stripMarks(item, px),
      label(geo.add(zero, [0, -LABEL_GAP * px]), `LED ${item.strip?.first_led || 0}`, px),
    ];
  }
  const [w, d] = item.size;
  const [x, y] = item.position;
  const group = s("g", { transform: `translate(${x} ${y}) rotate(${item.rotation || 0})` });
  group.append(s("rect", { class: "ov-outline", x: -w / 2, y: -d / 2, width: w, height: d }));
  if (item.locked) return [group];
  if (Math.max(w, d) >= GRIPS_FROM * px) [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sy]) => group.append(handle("resize", [(sx * w) / 2, (sy * d) / 2], px, { sx, sy }, "square")));
  group.append(...rotateHandle([w / 2, -d / 2], px));
  return [group];
}

// --- Handles in the 3D view ---

// A knob on a stem that sets a height. Its arrows point up and down.

function liftHandle(kind, foot, px, title, stem = LIFT_STEM) {
  const at = [foot[0], foot[1] - stem * px];
  const [r, wing] = [KNOB * 0.55 * px, 3.5 * px];
  const head = (way) => `M${at[0] - wing} ${at[1] + way * (r - wing)} L${at[0]} ${at[1] + way * r} L${at[0] + wing} ${at[1] + way * (r - wing)}`;
  return [
    line(foot, at, "ov-stem"),
    s(
      "g",
      { class: "ov-grip ov-lift", "data-handle": kind },
      s("title", null, title),
      s("circle", { class: "ov-knob", cx: at[0], cy: at[1], r: KNOB * px }),
      s("path", { class: "ov-knob-arrow", d: `M${at[0]} ${at[1] - r} L${at[0]} ${at[1] + r} ${head(-1)} ${head(1)}` }),
      s("circle", { class: "ov-hit", cx: at[0], cy: at[1], r: HIT * px }),
    ),
  ];
}

const solidPoints = (list, place) => points(list.map((p) => place(...p)));

// The corner of an item that is leftmost in the drawing. The height labels
// sit on the right, so the rotation knob goes there.

export function knobCorner(item, place) {
  const across = geo.itemCorners(item).map((p) => place(...p, item.position[2])[0]);
  return across.indexOf(Math.min(...across));
}

// The base outline of a selected item, its height knob over it and its
// rotation knob beside corner number `turnAt`. `place` turns a point of the
// floor into a point of the drawing.

export function spaceHandles(item, place, px, turnAt = knobCorner(item, place)) {
  const [x, y, z] = item.position;
  const base = geo.itemCorners(item).map((p) => [...p, z]);
  const out = [s("polygon", { class: "ov-outline", points: solidPoints(base, place) })];
  if (item.locked) return out;
  const [middle, corner] = [place(x, y, z), place(...base[turnAt])];

  // A small item gets a finger-sized area to drag it by.

  if (Math.max(...item.size) < 2 * BODY_HIT * px) {
    const [cx, cy] = place(x, y, z + item.size[2] / 2);
    out.push(s("circle", { class: "ov-hit ov-body", "data-type": "item", "data-id": item.id, cx, cy, r: BODY_HIT * px }));
  }
  const away = geo.sub(corner, middle);
  const len = Math.hypot(...away) || 1;
  out.push(...rotateHandle(corner, px, geo.scale(away, 1 / len)));
  out.push(...liftHandle("lift", place(x, y, z + item.size[2]), px, "Drag to change the height. Hold Alt for no snapping."));
  return out;
}

// The outline of a selected window with a knob on its upper and lower edge.

export function windowHandles(opening, place, px, units) {
  const { a, b, sill, height } = opening;
  const mid = geo.midpoint(a, b);
  const [low, high] = [place(...mid, sill), place(...mid, sill + height)];
  const beside = (foot, dy, text) => pill([foot[0] + (KNOB + 8) * px, foot[1] + dy * px], text, px, { cls: "height", anchor: "start" });
  return [
    s("polygon", { class: "ov-outline", points: solidPoints([[...a, sill], [...b, sill], [...b, sill + height], [...a, sill + height]], place) }),
    line(place(...mid, 0), low, "ov-height"),
    ...liftHandle("sill", low, px, "Drag to move the lower edge", -WINDOW_STEM),
    ...liftHandle("head", high, px, "Drag to move the upper edge", WINDOW_STEM),
    beside(low, WINDOW_STEM, `↥ ${formatLength(sill, units)} sill`),
    beside(high, -WINDOW_STEM, `↕ ${formatLength(height, units)} high`),
  ];
}

// Marks the wall face or the top that a new item lands on.

export function planeMark(outline, place) {
  return outline && s("polygon", { class: "ov-plane", points: solidPoints(outline, place) });
}

// --- Measurements ---

// A length on a pill. With a `side` it is a control: a click opens a field
// for that gap. `anchor` is the part of the pill that sits on `at`.

export function pill(at, text, px, { side = null, cls = "", anchor = "middle" } = {}) {
  const w = (text.length * LABEL_PX * 0.58 + 12) * px;
  const h = (LABEL_PX + 7) * px;
  const x = anchor === "start" ? at[0] : at[0] - w / 2;
  const attrs = side ? { "data-handle": "gap", "data-side": side } : {};
  return s(
    "g",
    { class: `ov-pill ${cls} ${side ? "live" : ""}`.trim(), ...attrs },
    side ? s("title", null, "Click to type this distance") : null,
    s("rect", { x, y: at[1] - h / 2, width: w, height: h, rx: h / 2 }),
    s("text", { x: x + w / 2, y: at[1], "font-size": LABEL_PX * px, "text-anchor": "middle", "dominant-baseline": "central" }, text),
  );
}

// Moves labels up or down until none covers another label or a knob. Takes
// nested lists of marks and returns them flat, labels last so that no line
// crosses their text.

export function spreadPills(marks, px) {
  const nodes = marks.flat(Infinity).filter(Boolean);
  const num = (node, name) => Number(node.getAttribute(name));
  const has = (node, name) => (node.getAttribute("class") || "").split(" ").includes(name);
  const knobs = nodes.flatMap((node) => [...node.children]).filter((child) => has(child, "ov-knob"));
  const taken = knobs.map((k) => ({ x: num(k, "cx") - num(k, "r"), y: num(k, "cy") - num(k, "r"), w: 2 * num(k, "r"), h: 2 * num(k, "r") }));
  for (const node of nodes) {
    if (!has(node, "ov-pill")) continue;
    const rect = [...node.children].find((child) => child.tagName === "rect");
    const box = { x: num(rect, "x"), y: num(rect, "y"), w: num(rect, "width"), h: num(rect, "height") };
    const free = (dy) => taken.every((t) => box.x + box.w <= t.x || t.x + t.w <= box.x || box.y + dy + box.h <= t.y || t.y + t.h <= box.y + dy);
    const step = 5 * px;
    const dy = Array.from({ length: 41 }, (_, i) => (i % 2 ? 1 : -1) * Math.ceil(i / 2) * step).find(free) || 0;
    if (dy) node.setAttribute("transform", `translate(0 ${dy})`);
    taken.push({ ...box, y: box.y + dy });
  }
  return [...nodes.filter((n) => !has(n, "ov-pill")), ...nodes.filter((n) => has(n, "ov-pill"))];
}

function arrow(tip, toward, px, cls) {
  const dir = geo.scale(geo.sub(toward, tip), 1 / (geo.distance(tip, toward) || 1));
  const wing = (deg) => geo.add(tip, geo.scale(geo.rotate(dir, deg), ARROW * px));
  return s("polyline", { class: cls, points: points([wing(28), tip, wing(-28)]) });
}

// One gap as a dashed line with arrow ends and its length. The points are in
// the drawing's own space, so the plan and the 3D view share this.

function gapMark(gap, a, b, px, units, bounds) {
  const len = geo.distance(a, b);
  const text = formatLength(gap.gap, units);
  const out = [line(a, b, "ov-gap")];
  if (len > 3 * ARROW * px) out.push(arrow(a, b, px, "ov-gap-end"), arrow(b, a, px, "ov-gap-end"));

  // A short gap has no room for its label, which then goes past the wall.

  const dir = len ? geo.scale(geo.sub(b, a), 1 / len) : geo.rotate(geo.SIDES[gap.side], 0);
  const half = Math.abs(dir[0]) * (text.length * LABEL_PX * 0.29 + 6) + Math.abs(dir[1]) * 10;
  const at = len > (2 * half + 3 * ARROW) * px ? geo.midpoint(a, b) : geo.add(b, geo.scale(dir, (half + 6) * px));
  if (bounds) {
    const [w, d] = [(text.length * LABEL_PX * 0.29 + 10) * px, 14 * px];
    at[0] = Math.min(bounds.x + bounds.w - w, Math.max(bounds.x + w, at[0]));
    at[1] = Math.min(bounds.y + bounds.h - d, Math.max(bounds.y + d, at[1]));
  }
  out.push(pill(at, text, px, { side: gap.side, cls: "gap" }));
  return out;
}

// The gaps around an item. `place` turns a plan point into a point of the
// drawing, and `bounds` is the box in view, which the labels stay inside.

export function gapMarks(gaps, px, units, { place = (p) => p, bounds = null } = {}) {
  return Object.values(gaps || {}).filter(Boolean).flatMap((gap) => gapMark(gap, place(gap.from), place(gap.to), px, units, bounds));
}

// The heights under and over an item, in the 3D view: dotted lines from the
// floor to its base and from its top to the ceiling. `lift(z)` is the point
// at height `z` on the item's middle.

export function heightMarks(heights, lift, px, units) {
  const out = [];
  const mark = (side, value, z0, z1) => {
    const [a, b] = [lift(z0), lift(z1)];
    if (Math.abs(value) >= 1) out.push(line(a, b, "ov-height"), s("circle", { class: "ov-height-end", cx: a[0], cy: a[1], r: 3 * px }), s("circle", { class: "ov-height-end", cx: b[0], cy: b[1], r: 3 * px }));
    out.push(pill(geo.add(geo.midpoint(a, b), [10 * px, 0]), `${side === "floor" ? "↥" : "↧"} ${formatLength(value, units)}`, px, { side, cls: "height", anchor: "start" }));
  };
  if (Math.abs(heights.floor) >= 1) mark("floor", heights.floor, 0, heights.base);
  mark("ceiling", heights.ceiling, heights.top, heights.top + heights.ceiling);
  return out;
}

// The same heights on the ceiling layer, written beside the item inside a dotted ring.

export function heightNotes(item, heights, px, units) {
  const r = Math.hypot(item.size[0], item.size[1]) / 2 + 6 * px;
  const [x, y] = [item.position[0] + r * 0.75 + 6 * px, item.position[1] + r * 0.75 + 12 * px];
  return [
    s("circle", { class: "ov-height ring", cx: item.position[0], cy: item.position[1], r }),
    pill([x, y], `↥ ${formatLength(heights.floor, units)} above floor`, px, { side: "floor", cls: "height", anchor: "start" }),
    pill([x, y + 24 * px], `↧ ${formatLength(heights.ceiling, units)} to ceiling`, px, { side: "ceiling", cls: "height", anchor: "start" }),
  ];
}

// The angle an item is turned to, while it turns.

export function angleMark(at, angle, px) {
  return pill(at, `${angle}°`, px, { cls: "angle" });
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

export function selectionMarks(floor, selection, px, units, { active = null, shape = true } = {}) {
  if (!selection || !floor) return [];
  if (selection.type === "room") {
    const room = floor.rooms.find((r) => r.id === selection.id);
    if (!room) return [];
    return shape ? roomMarks(room, px, units, active) : [s("polygon", { class: "ov-outline", points: points(room.polygon) })];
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

// The outline of an item that fits where it stands, or does not.

export function fitMark(item, fits) {
  return s("polygon", { class: fits ? "ov-fit" : "ov-fit ov-clash", points: points(geo.itemCorners(item)) });
}

// A picture to trace, under everything the editor draws.

export function traceImage(trace) {
  return s("image", { class: "ov-trace", href: trace.src, x: trace.x, y: trace.y, width: trace.w * trace.mm, height: trace.h * trace.mm, opacity: trace.opacity ?? 0.5, preserveAspectRatio: "none" });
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
  if (!closing && path.length > 2) out.push(s("circle", { class: "ov-handle ring", cx: path[0][0], cy: path[0][1], r: HANDLE * 1.5 * px }));
  path.forEach((p, i) => {
    const first = i === 0 && closing;
    out.push(s("circle", { class: `ov-handle ${first ? "ring" : ""}`, cx: p[0], cy: p[1], r: (first ? HANDLE * 1.5 : HANDLE * 0.8) * px }));
  });
  if (cursor && path.length) out.push(dimension(path[path.length - 1], cursor, px, units));
  return out;
}

// A measured span with its length.

export function measureMarks(a, b, px, units) {
  const dot = (p) => s("circle", { class: "ov-measure-end", cx: p[0], cy: p[1], r: 4 * px });
  const len = geo.distance(a, b);
  return [line(a, b, "ov-measure"), dot(a), dot(b), len < 1 ? null : pill(geo.midpoint(a, b), formatLength(len, units), px, { cls: "tape" })];
}

// The footprint of an item about to be placed.

// The room outlines of another floor, drawn under the one being edited.

export function underlay(floor) {
  const outline = (room) => `M${room.polygon.map((p) => `${p[0]} ${p[1]}`).join(" L")} Z`;
  return s("g", { class: "ov-under" }, floor.rooms.map((room) => s("path", { d: outline(room) })));
}

export function ghost(at, size, rotation = 0) {
  const transform = `translate(${at[0]} ${at[1]}) rotate(${rotation})`;
  return s("rect", { class: "ov-draft", x: -size[0] / 2, y: -size[1] / 2, width: size[0], height: size[1], transform });
}
