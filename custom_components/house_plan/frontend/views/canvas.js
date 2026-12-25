// The editor's drawing surface: one `<svg>` in plan millimetres with pan and
// zoom. The scene group holds the renderer's drawing; the overlay group holds
// the editor's handles and guides.

import { s } from "../lib/dom.js";

const MIN_SCALE = 0.004;
const MAX_SCALE = 1.5;
const FIT_MARGIN = 48;
const LABEL = "Floor plan. Press [ or ] to step through rooms, doors and items, arrow keys to move the selection, and ? for all shortcuts.";

export class Canvas {
  // `onView` runs after each pan, zoom or resize.

  constructor(onView) {
    this.onView = onView;
    this.scene = s("g", { class: "scene" });
    this.overlay = s("g", { class: "overlay" });
    this.el = s("svg", { class: "canvas", role: "application", "aria-label": LABEL, tabindex: "0" }, this.scene, this.overlay);

    // Pixels per millimetre, and the plan point at the middle of the view.

    this.scale = 0.08;
    this.centre = [0, 0];
    this.size = [800, 600];
    this.fitted = false;

    // The svg's place on screen. It is read when the size changes and when
    // the pointer arrives, so wheel and move events need no layout read.

    this.rect = null;
    this.observer = new ResizeObserver(() => this.measure());
    this.observer.observe(this.el);
    this.el.addEventListener("wheel", (ev) => this.wheel(ev), { passive: false });
    this.el.addEventListener("pointerenter", () => this.locate());

    // A press would move the focus to the symbol under it, and the next
    // redraw removes that symbol. The canvas keeps the focus itself.

    this.el.addEventListener("mousedown", (ev) => ev.preventDefault());
  }

  locate() {
    this.rect = this.el.getBoundingClientRect();
    return this.rect;
  }

  measure() {
    const rect = this.locate();
    if (!rect.width || !rect.height) return;
    this.size = [rect.width, rect.height];
    this.apply();
  }

  apply() {
    const [w, h] = [this.size[0] / this.scale, this.size[1] / this.scale];
    this.el.setAttribute("viewBox", `${this.centre[0] - w / 2} ${this.centre[1] - h / 2} ${w} ${h}`);
    this.onView?.();
  }

  // Millimetres that one screen pixel covers.

  get px() {
    return 1 / this.scale;
  }

  toPlan(clientX, clientY) {
    const rect = this.rect || this.locate();
    return [this.centre[0] + (clientX - rect.left - rect.width / 2) / this.scale, this.centre[1] + (clientY - rect.top - rect.height / 2) / this.scale];
  }

  panBy(dxPixels, dyPixels) {
    this.centre = [this.centre[0] - dxPixels / this.scale, this.centre[1] - dyPixels / this.scale];
    this.apply();
  }

  // Zooms by a factor, holding the plan point under the given screen point.

  zoomBy(factor, clientX, clientY) {
    const rect = this.rect || this.locate();
    const [x, y] = [clientX ?? rect.left + rect.width / 2, clientY ?? rect.top + rect.height / 2];
    const before = this.toPlan(x, y);
    this.scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, this.scale * factor));
    const after = this.toPlan(x, y);
    this.centre = [this.centre[0] + before[0] - after[0], this.centre[1] + before[1] - after[1]];
    this.apply();
  }

  // Shows a box `{ x, y, w, h }` with a margin around it. `inset` keeps
  // extra pixels free at the `top` and `bottom` for controls over the plan.

  fit(box, inset = {}) {
    const [top, bottom] = [inset.top || 0, inset.bottom || 0];
    const w = Math.max(box.w, 2000);
    const h = Math.max(box.h, 2000);
    const room = [Math.max(100, this.size[0] - 2 * FIT_MARGIN), Math.max(100, this.size[1] - 2 * FIT_MARGIN - top - bottom)];
    this.scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.min(room[0] / w, room[1] / h)));
    this.centre = [box.x + box.w / 2, box.y + box.h / 2 + (bottom - top) / 2 / this.scale];
    this.fitted = true;
    this.apply();
  }

  centreOn(pt) {
    this.centre = [pt[0], pt[1]];
    this.apply();
  }

  wheel(ev) {
    ev.preventDefault();
    const step = ev.deltaMode === 1 ? ev.deltaY * 16 : ev.deltaY;
    this.zoomBy(Math.exp(-step * (ev.ctrlKey ? 0.01 : 0.0015)), ev.clientX, ev.clientY);
  }

  destroy() {
    this.observer.disconnect();
  }
}
