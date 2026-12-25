// The bar over the workspace: Plan or 3D, the plan's layer, the floor, the
// room, and the live switch. Wide screens get chips, narrow ones lists.

import { checkbox, h, iconButton, option, replace } from "../lib/dom.js";
import { floorsFromTop } from "../lib/scope.js";

const ALL = "";
const ADD = "+";

const MODES = [
  { id: "plan", text: "Plan" },
  { id: "3d", text: "3D" },
];
const LAYERS = [
  { id: "floor", text: "Floor", title: "What stands on the floor or hangs on a wall" },
  { id: "ceiling", text: "Ceiling", title: "What hangs from the ceiling, over a faint floor" },
];

export class ScopeBar {
  constructor(view) {
    this.view = view;
    this.el = h("div", { class: "floorbar" });
  }

  // Draws the bar again and hands the focus back to the control that had it.

  render() {
    const view = this.view;
    const active = this.el.getRootNode().activeElement;
    const key = active && this.el.contains(active) ? active.getAttribute("data-key") : null;
    const floors = floorsFromTop(view.plan);
    const rooms = view.scope.floor ? view.floor.rooms : null;
    replace(
      this.el,
      h(
        "div",
        { class: "bar-views" },
        this.segments("View", "mode", MODES, view.mode, (id) => view.setMode(id)),
        view.mode === "plan" ? this.segments("Layer", "layer", LAYERS, view.layer, (id) => view.setLayer(id)) : null,
        h("span", { class: "grow" }),
        checkbox(view.live, (on) => view.setLive(on), "Live", { "data-key": "live", "aria-label": "Show live device states", title: "Show live device states" }),
      ),
      h("div", { class: "bar-scope" }, this.floorControl(floors), rooms && this.roomControl(rooms)),
    );
    if (key) this.el.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
  }

  segments(label, name, list, current, pick) {
    const press = (o) => ({ class: "segment", type: "button", "data-key": `${name}:${o.id}`, "aria-pressed": String(o.id === current), title: o.title, onclick: () => pick(o.id) });
    return h("div", { class: "segments", role: "group", "aria-label": label }, list.map((o) => h("button", press(o), o.text)));
  }

  floorControl(floors) {
    const view = this.view;
    const list = floors.map((f) => ({ id: f.id, text: f.name || "Floor" }));
    const pick = (id) => view.setScope({ floor: id || null, room: null });
    return this.control("Floor", list, view.scope.floor, floors.length > 1, pick, "Add floor", () => view.addFloor());
  }

  roomControl(rooms) {
    const view = this.view;
    const list = rooms.map((r) => ({ id: r.id, text: r.name || "Room" }));
    const pick = (id) => view.setScope({ floor: view.scope.floor, room: id || null });
    return this.control("Room", list, view.scope.room, rooms.length > 0, pick, "Add room", () => view.startRoom());
  }

  // All, one entry per floor or room, and `+`.

  control(label, list, current, all, pick, addLabel, add) {
    const entries = [...(all ? [{ id: ALL, text: "All" }] : []), ...list];
    const now = current ?? ALL;
    const key = label.toLowerCase();
    if (this.view.ctx.narrow()) {
      const change = (ev) => {
        const id = ev.target.value;
        if (id === ADD) return add();
        ev.target.blur();
        return pick(id);
      };
      return h(
        "label",
        { class: "scope-pick" },
        h("span", { class: "scope-label" }, label),
        h("select", { "data-key": key, onchange: change }, entries.length ? null : option(ALL, "None yet", true), entries.map((e) => option(e.id, e.text, e.id === now)), option(ADD, `${addLabel}…`)),
      );
    }
    const chip = (e) => h("button", { class: "segment", type: "button", "data-key": `${key}:${e.id}`, "aria-pressed": String(e.id === now), onclick: () => pick(e.id) }, e.text);
    return h(
      "div",
      { class: "scope-group" },
      h("span", { class: "scope-label", "aria-hidden": "true" }, label),
      h("div", { class: "segments flush", role: "group", "aria-label": label }, entries.map(chip), iconButton("mdi:plus", addLabel, add, { class: "small", "data-key": `${key}:add` })),
    );
  }
}
