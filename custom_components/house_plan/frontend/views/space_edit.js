// Editing in the 3D view. It places an armed item on the surface under the
// pointer and moves, lifts and turns the selected one. A selected window has
// a knob for its lower and its upper edge.
//
// A drag is one undo step, as in the plan. The geometry is in
// `lib/placement.js`.

import * as geo from "../lib/geometry.js";
import * as model from "../lib/model.js";
import { arrowMove, dragTo, dragWall, gripPoint, hitPlanes, meetLevel, planeOutline, restHeights, seatOn, snapHeight, targetPlanes } from "../lib/placement.js";
import { drawGhost } from "../lib/render3d.js";
import { placeOf } from "../lib/scope.js";
import { snapAngle, snapToGrid } from "../lib/snap.js";
import * as overlay from "./overlay.js";

const DRAG_START = 4;
const TURN_STEP = 15;

let dragSerial = 0;

export class SpaceEdit {
  constructor(space, host) {
    this.space = space;
    this.host = host;
    this.drag = null;
  }

  // True while a drag here has the pointer.

  get active() {
    return Boolean(this.drag);
  }

  get store() {
    return this.host.ctx.store;
  }

  get kindOf() {
    return (id) => this.host.catalogue.byId[id];
  }

  // --- Placing ---

  // Where an item of `kind` lands under the pointer, or null off every surface.

  spot(ev, kind, link) {
    const { host, space } = this;
    const lens = host.floor && space.lens(host.floor.id);
    if (!lens) return null;
    const options = { room: host.scope.room, projection: lens.projection, cutaway: space.view.cutaway, kindOf: this.kindOf };
    const [hit] = hitPlanes(lens.ray(ev), targetPlanes(host.plan, host.floor, kind, options));
    const size = link?.size || kind.size;
    return hit ? { ...seatOn(hit, kind, size, { plan: host.plan, floor: host.floor, free: ev.altKey }), size, plane: hit.plane } : null;
  }

  // Shows the item on the surface under the pointer before it is placed.

  preview(ev, kind, link) {
    const spot = this.spot(ev, kind, link);
    this.host.draft = spot && { kind: "solid", hover: true, item: kind, ...spot };
  }

  place(kind, ev, link = this.host.armedLink) {
    const spot = this.spot(ev, kind, link);
    if (spot) return this.host.interaction.add(kind, spot, link);
    const where = { floor: "the floor", ceiling: "the ceiling", free: "a wall, the floor or the top of furniture" }[placeOf(kind)];
    this.host.ctx.toast(`Nothing to place it on there. Pick a spot on ${where}.`);
    this.host.draft = null;
    this.space.drawOverlay();
    return null;
  }

  get armed() {
    return this.host.tool === "item" ? this.host.armedKind : null;
  }

  hover(ev) {
    if (!this.armed) return;
    this.preview(ev, this.armed, this.host.armedLink);
    this.space.drawOverlay();
  }

  leave() {
    if (this.active || !this.host.draft?.hover) return;
    this.host.draft = null;
    this.space.drawOverlay();
  }

  // A tap with the Item tool. True when the tool used it.

  tap(ev) {
    if (this.host.tool !== "item") return false;
    if (this.armed) this.place(this.armed, ev);
    else this.host.ctx.toast("Pick something from the list first.");
    return true;
  }

  // --- Dragging ---

  // Takes the press when it is on a handle or on the selected item.

  down(ev) {
    const { host } = this;
    if (ev.button || host.tool !== "select" || !host.selection) return false;
    const found = model.locate(host.plan, host.selection.id);
    const lens = found && this.space.lens(found.floor.id);
    if (!lens) return false;
    const grip = ev.target.closest?.("[data-handle]")?.getAttribute("data-handle");
    const onIt = !grip && ev.target.closest?.("[data-type]")?.getAttribute("data-id") === found.object.id;

    // The first step changes the object in the plan, so the drag measures
    // from a copy.

    const begin = this.begin(ev, { ...found, object: model.clone(found.object) }, lens, grip, onIt);
    if (!begin) return false;
    this.drag = { ...begin, key: `space-${++dragSerial}`, client: [ev.clientX, ev.clientY], moved: false };
    return true;
  }

  begin(ev, { type, floor, object }, lens, grip, onIt) {
    const { host } = this;
    const id = object.id;
    const plan = host.plan;
    const step = (move) => (move.altKey ? 0 : plan.settings.grid);
    const raised = (move) => (ev.clientY - move.clientY) / this.space.scale / lens.projection.rise;

    if (type === "opening") {
      if (grip !== "sill" && grip !== "head") return null;
      const from = object.sill + (grip === "head" ? object.height : 0);
      const ceiling = model.ceilingAt(plan, floor, this.besideOpening(floor, object));
      return { step: (move) => this.change(floor.id, (f) => model.setWindowEdge(f, id, grip, snapToGrid(from + raised(move), step(move)), ceiling)) };
    }
    if (type !== "item" || object.locked || object.path) return null;

    const ceiling = model.ceilingAt(plan, floor, object.position);
    const rests = restHeights(floor, object, this.kindOf);
    if (grip === "lift") {
      return {
        step: (move) => {
          const z = snapHeight(object.position[2] + raised(move), object, ceiling, { grid: step(move), rests });
          this.change(floor.id, (f) => model.setItemPosition(f, id, [null, null, z]));
        },
      };
    }
    if (grip === "rotate") {
      const angle = (at) => {
        const { point } = meetLevel(lens.ray(at), object.position[2]);
        return (Math.atan2(point[1] - object.position[1], point[0] - object.position[0]) * 180) / Math.PI;
      };
      const from = angle(ev);
      const corner = overlay.knobCorner(object, lens.place);
      return {
        step: (move) => {
          const raw = object.rotation + angle(move) - from;
          const turn = move.shiftKey ? snapAngle(raw, { step: TURN_STEP, within: TURN_STEP }) : snapAngle(raw, { off: move.altKey });
          host.draft = { kind: "turn", angle: turn, corner };
          this.change(floor.id, (f) => model.rotateItem(f, id, turn));
        },
      };
    }
    if (!onIt) return null;
    const wall = dragWall(plan, floor, object, this.kindOf(object.kind), this.kindOf);
    const from = gripPoint(lens.ray(ev), object, wall);
    return {
      step: (move) => {
        const to = dragTo(object, wall, from, gripPoint(lens.ray(move), object, wall), { grid: step(move), ceiling, rests });
        this.change(floor.id, (f, draft) => model.keepHung(draft, f, this.kindOf, () => model.setItemPosition(f, id, to)));
      },
    };
  }

  // A point just inside a room beside the opening, which tells its ceiling.

  besideOpening(floor, opening) {
    const mid = geo.midpoint(opening.a, opening.b);
    const by = geo.scale(geo.normal(opening.a, opening.b), 50);
    return [geo.add(mid, by), geo.sub(mid, by)].find((p) => geo.roomAt(floor, p)) || mid;
  }

  change(floorId, change) {
    this.store.edit((plan) => change(model.findFloor(plan, floorId), plan), { coalesce: this.drag?.key ?? null });
  }

  move(ev) {
    const { drag, space } = this;
    if (!drag.moved && Math.hypot(ev.clientX - drag.client[0], ev.clientY - drag.client[1]) < DRAG_START) return;
    drag.moved = true;
    space.fast = true;
    drag.step(ev);
  }

  // Ends the drag, or drops it when a second finger lands.

  up() {
    const { moved } = this.drag;
    this.drag = null;
    if (this.host.draft?.kind === "turn") this.host.draft = null;
    if (!moved) return;
    this.space.fast = false;
    this.store.commit();
  }

  // --- Keyboard ---

  // Moves the selection one step along an arrow `[right, down]`. The arrow
  // `[0, 0]` raises it by the step. True when there was something to move.

  nudge(arrow, step) {
    const { host } = this;
    const found = host.selection && model.locate(host.plan, host.selection.id);
    const lens = found && this.space.lens(found.floor.id);
    if (!lens || !["item", "opening"].includes(found.type)) return false;
    const { floor, object, type } = found;
    if (object.locked) return true;
    const lift = !arrow[0] && !arrow[1];

    if (type === "opening") {
      const dir = geo.scale(geo.sub(object.b, object.a), 1 / (geo.distance(object.a, object.b) || 1));
      const [dx, dy, dz] = lift ? [0, 0, step] : arrowMove(arrow, step, lens.projection, { dir });
      const ceiling = model.ceilingAt(host.plan, floor, this.besideOpening(floor, object));
      this.change(floor.id, (f) => {
        if (dz) model.raiseWindow(f, object.id, dz, ceiling);
        else model.moveOpening(f, object.id, geo.add(geo.midpoint(object.a, object.b), [dx, dy]));
      });
      return true;
    }
    const wall = object.path ? null : dragWall(host.plan, floor, object, this.kindOf(object.kind), this.kindOf);
    const [dx, dy, dz] = lift ? [0, 0, step] : arrowMove(arrow, step, lens.projection, wall);
    const [x, y, z] = object.position;
    this.change(floor.id, (f, plan) => {
      if (dz) model.setItemPosition(f, object.id, [null, null, snapHeight(z + dz, object, model.ceilingAt(plan, f, object.position))]);
      else model.keepHung(plan, f, this.kindOf, () => model.setItemPosition(f, object.id, [x + dx, y + dy, null]));
    });
    return true;
  }

  // --- Marks ---

  // What is drawn over the house: the item about to be placed, or the handles
  // and measurements of the selection.

  marks() {
    const { host, space } = this;
    const [px, units] = [1 / space.scale, host.units];
    const { draft } = host;
    if (draft?.kind === "solid") return this.ghostMarks(draft, px, units);
    if (host.tool !== "select" || !host.selection) return null;
    const found = model.locate(host.plan, host.selection.id);
    const lens = found && space.lens(found.floor.id);
    if (!lens) return null;
    if (found.type === "opening") return found.object.kind === "window" ? overlay.windowHandles(found.object, lens.place, px, units) : null;
    const measured = host.measured();
    if (!measured) return null;
    const turn = draft?.kind === "turn" ? overlay.angleMark(lens.place(...measured.item.position), draft.angle, px) : null;
    const handles = overlay.spaceHandles(measured.item, lens.place, px, draft?.kind === "turn" ? draft.corner : undefined);
    return [overlay.spreadPills([handles, this.measures(measured.item, measured, lens, px, units)], px), turn];
  }

  // The gaps on the item's base plane, and its heights.

  measures(item, { gaps, heights }, { place }, px, units) {
    const [x, y, z] = item.position;
    return [
      overlay.gapMarks(gaps, px, units, { place: (p) => place(p[0], p[1], z), bounds: this.space.box }),
      overlay.heightMarks(heights, (at) => place(x, y, at), px, units),
    ];
  }

  ghostMarks(draft, px, units) {
    const { host, space } = this;
    const lens = host.floor && space.lens(host.floor.id);
    if (!lens) return null;
    const kind = draft.item;
    const item = {
      id: "ghost", kind: kind.id, name: kind.label, position: [...draft.at, draft.z], rotation: draft.rotation, size: [...draft.size],
      entity_id: null, device_id: null, entities: {}, light: null, path: null, strip: null, shape: "", model: host.armedLink?.model || "", locked: false,
    };
    return [
      overlay.planeMark(planeOutline(draft.plane), lens.place),
      drawGhost(host.plan, host.floor.id, item, space.drawOptions(space.scale)),
      overlay.spreadPills(this.measures(item, host.measure(host.floor, item), lens, px, units), px),
    ];
  }
}
