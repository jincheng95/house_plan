// Keyboard focus for the devices in a drawing. One device at a time takes
// part in the tab order. The arrow keys, Home and End move between devices,
// Enter or Space opens the focused one, and Escape hands focus back.

const BUTTONS = '[role="button"]';
const STEPS = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

export class Rover {
  // `order()` lists the ids to visit, in reading order. `activate(node)`
  // opens a device. `leave()` runs on Escape.
  constructor(svg, { order, activate, leave }) {
    this.svg = svg;
    this.order = order;
    this.activate = activate;
    this.leave = leave;
    this.current = null;
    svg.addEventListener("focusin", (ev) => this.note(ev.target));
    svg.addEventListener("keydown", (ev) => this.key(ev));
  }

  note(target) {
    const node = target.closest ? target.closest(BUTTONS) : null;
    if (!node) return;
    this.current = node.getAttribute("data-id");
    this.mark();
  }

  // The focusable groups, in reading order.
  stops() {
    const byId = new Map();
    for (const node of this.svg.querySelectorAll(BUTTONS)) byId.set(node.getAttribute("data-id"), node);
    return this.order().map((id) => byId.get(id)).filter(Boolean);
  }

  // Puts the one tab stop on the current device, or the first.
  mark(stops = this.stops()) {
    const chosen = stops.find((node) => node.getAttribute("data-id") === this.current) || stops[0];
    for (const node of this.svg.querySelectorAll(`${BUTTONS}[tabindex="0"]`)) if (node !== chosen) node.setAttribute("tabindex", "-1");
    if (chosen) chosen.setAttribute("tabindex", "0");
    return chosen;
  }

  // True while a device in the drawing has the focus.
  focused() {
    const active = this.svg.getRootNode().activeElement;
    return Boolean(active && this.svg.contains(active));
  }

  // Call after the drawing changed. `hadFocus` is what `focused()` said
  // before the change; the same device takes the focus back.
  refresh(hadFocus = false) {
    const chosen = this.mark();
    if (hadFocus && chosen) chosen.focus({ preventScroll: true });
  }

  key(ev) {
    const node = ev.target.closest ? ev.target.closest(BUTTONS) : null;
    if (!node) return;
    if (ev.key === "Enter" || ev.key === " ") {
      ev.preventDefault();
      ev.stopPropagation();
      this.activate(node);
      return;
    }
    if (ev.key === "Escape" && this.leave) {
      ev.stopPropagation();
      this.leave();
      return;
    }
    const stops = this.stops();
    const at = stops.indexOf(node);
    const next = ev.key in STEPS ? at + STEPS[ev.key] : { Home: 0, End: stops.length - 1 }[ev.key];
    if (next === undefined || !stops.length) return;
    ev.preventDefault();
    ev.stopPropagation();
    const target = stops[(next + stops.length) % stops.length];
    this.current = target.getAttribute("data-id");
    this.mark(stops);
    target.focus({ preventScroll: true });
  }
}
