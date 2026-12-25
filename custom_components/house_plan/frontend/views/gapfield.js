// The small field that opens on a measurement. The typed length becomes the
// new gap and the item moves to match.

import { h, replace } from "../lib/dom.js";

const WIDTH = 150;
const HEIGHT = 44;

export class GapField {
  // `apply(side, mm)` moves the item. `done()` runs when the field closes.

  constructor(ctx, { apply, done }) {
    this.ctx = ctx;
    this.apply = apply;
    this.done = done;
    this.el = h("div", { class: "gap-field", hidden: true });
  }

  get isOpen() {
    return !this.el.hidden;
  }

  // Opens over a point of the stage, kept inside it.

  open(stage, { side, label, value }, clientX, clientY) {
    const rect = stage.getBoundingClientRect();
    const keep = (at, size, room) => Math.max(4, Math.min(room - size - 4, at - size / 2));
    const shown = this.ctx.field(value, "mm");
    const input = h("input", { type: "text", inputmode: "text", "aria-label": label, value: shown.text });
    const commit = (leaving = false) => {
      const raw = input.value.trim();
      const mm = raw === shown.text ? null : this.ctx.parse(raw, "mm");
      if (mm === null && raw !== shown.text) {
        if (leaving) return this.close();
        input.classList.add("invalid-input");
        input.setAttribute("aria-invalid", "true");
        return undefined;
      }
      this.close();
      if (mm !== null) this.apply(side, mm);
      return undefined;
    };
    input.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") commit();
      else if (ev.key === "Escape") this.close();
      else return;
      ev.preventDefault();
      ev.stopPropagation();
    });
    input.addEventListener("blur", () => this.isOpen && commit(true));
    replace(this.el, input, h("span", { class: "unit" }, shown.suffix));
    this.el.style.left = `${keep(clientX - rect.left, WIDTH, rect.width)}px`;
    this.el.style.top = `${keep(clientY - rect.top, HEIGHT, rect.height)}px`;
    this.el.hidden = false;
    input.focus();
    input.select();
  }

  close() {
    if (!this.isOpen) return;
    this.el.hidden = true;
    replace(this.el);
    this.done();
  }
}
