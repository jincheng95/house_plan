// Rulers along the top and left edges of the plan, in screen pixels over the
// canvas. They number the distance from the room's or the floor's top left
// corner, mark where the pointer is, and shade the span of the item being
// placed or selected.

import * as geo from "../lib/geometry.js";
import { rulerLabel, rulerOrigin, rulerStep, rulerTicks, rulerUnit } from "../lib/ruler.js";
import { formatLength } from "../lib/units.js";
import { s } from "../lib/svg.js";

// The width of a ruler, and the room a readout takes, in pixels.

export const RULER = 22;
const READOUT = 62;

export class Rulers {
  constructor(view) {
    this.view = view;
    this.pointer = null;
    this.scaleEl = s("g", { class: "ru-scale" });
    this.marksEl = s("g", { class: "ru-marks" });
    this.el = s("svg", { class: "rulers", "aria-hidden": "true" }, this.scaleEl, this.marksEl);
  }

  get shown() {
    const view = this.view;
    return view.rulersOn && view.mode === "plan" && !view.choosing && Boolean(view.floor);
  }

  // The plan coordinate of the view's left and top edges, and the origin.

  frame() {
    const { canvas, plan, floor, scope } = this.view;
    const [w, h] = canvas.size;
    const from = [canvas.centre[0] - w / 2 / canvas.scale, canvas.centre[1] - h / 2 / canvas.scale];
    const origin = rulerOrigin(floor, scope.room, plan.settings.wall_thickness / 2);
    return { w, h, from, origin, scale: canvas.scale, pixel: (v, axis) => (v - from[axis]) * canvas.scale };
  }

  // The bands, the ticks and their numbers. Runs after each pan and zoom.

  draw() {
    this.el.toggleAttribute("hidden", !this.shown);
    if (!this.shown) return;
    const units = this.view.units;
    const { w, h, from, origin, scale, pixel } = this.frame();
    const step = rulerStep(scale, units);
    const out = [s("rect", { class: "ru-band", x: 0, y: 0, width: w, height: RULER }), s("rect", { class: "ru-band", x: 0, y: 0, width: RULER, height: h })];
    for (const tick of rulerTicks(from[0], from[0] + w / scale, origin[0], step)) {
      const x = pixel(tick.at, 0);
      if (x < RULER) continue;
      out.push(s("line", { class: "ru-tick", x1: x, x2: x, y1: tick.major ? 0 : RULER * 0.6, y2: RULER }));
      if (tick.major) out.push(s("text", { class: "ru-text", x: x + 3, y: RULER * 0.5 }, rulerLabel(tick.value, step, units)));
    }
    for (const tick of rulerTicks(from[1], from[1] + h / scale, origin[1], step)) {
      const y = pixel(tick.at, 1);
      if (y < RULER) continue;
      out.push(s("line", { class: "ru-tick", y1: y, y2: y, x1: tick.major ? 0 : RULER * 0.6, x2: RULER }));
      if (tick.major) out.push(s("text", { class: "ru-text", transform: `translate(${RULER * 0.5} ${y + 3}) rotate(90)` }, rulerLabel(tick.value, step, units)));
    }
    out.push(s("line", { class: "ru-edge", x1: 0, x2: w, y1: RULER, y2: RULER }), s("line", { class: "ru-edge", x1: RULER, x2: RULER, y1: 0, y2: h }));
    out.push(s("rect", { class: "ru-corner", x: 0, y: 0, width: RULER, height: RULER }), s("text", { class: "ru-text unit", x: RULER / 2, y: RULER / 2 }, rulerUnit(units)));
    this.scaleEl.replaceChildren(...out);
    this.marks();
  }

  // The plan point under the pointer, or null when it has left the plan.

  cursor(point) {
    this.pointer = point;
    if (this.shown) this.marks();
  }

  // The box of the item being placed, or of the selected item.

  span() {
    const view = this.view;
    const draft = view.draft;
    if (draft?.kind === "ghost") return geo.bbox(geo.itemCorners({ position: draft.at, size: draft.size, rotation: draft.rotation }));
    const found = view.tool === "select" ? view.measured() : null;
    return found ? geo.bbox(geo.itemCorners(found.item)) : null;
  }

  // A value in a small box beside a ruler.

  readout(axis, at, value, cls = "") {
    const units = this.view.units;
    const text = formatLength(Math.round(value), units);
    const [x, y] = axis === 0 ? [Math.max(RULER + 2, at - READOUT / 2), RULER + 2] : [RULER + 2, Math.max(RULER + 2, at - 9)];
    return s(
      "g",
      { class: `ru-readout ${cls}`.trim() },
      s("rect", { x, y, width: READOUT, height: 18, rx: 4 }),
      s("text", { class: "ru-text value", x: x + READOUT / 2, y: y + 9 }, text),
    );
  }

  // The pointer's marks and the item's span. Runs on every pointer move.

  marks() {
    if (!this.shown) return;
    const { origin, pixel } = this.frame();
    const out = [];
    const box = this.span();
    if (box) {
      const [x0, x1, y0, y1] = [pixel(box.x, 0), pixel(box.x + box.w, 0), pixel(box.y, 1), pixel(box.y + box.h, 1)];
      out.push(s("rect", { class: "ru-span", x: x0, y: 0, width: x1 - x0, height: RULER }), s("rect", { class: "ru-span", x: 0, y: y0, width: RULER, height: y1 - y0 }));
      const wide = x1 - x0 >= READOUT + 6;
      const tall = y1 - y0 >= 24;
      out.push(this.readout(0, wide ? x0 + READOUT / 2 : x0 - READOUT / 2, box.x - origin[0], "edge"), this.readout(1, tall ? y0 + 9 : y0 - 9, box.y - origin[1], "edge"));
      if (wide) out.push(this.readout(0, x1 - READOUT / 2, box.x + box.w - origin[0], "edge"));
      if (tall) out.push(this.readout(1, y1 - 9, box.y + box.h - origin[1], "edge"));
    }
    if (this.pointer) {
      const [x, y] = [pixel(this.pointer[0], 0), pixel(this.pointer[1], 1)];
      out.push(s("line", { class: "ru-cursor", x1: x, x2: x, y1: 0, y2: RULER }), s("line", { class: "ru-cursor", y1: y, y2: y, x1: 0, x2: RULER }));
      if (!box) out.push(this.readout(0, x, this.pointer[0] - origin[0]), this.readout(1, y, this.pointer[1] - origin[1]));
    }
    this.marksEl.replaceChildren(...out.filter(Boolean));
  }
}
