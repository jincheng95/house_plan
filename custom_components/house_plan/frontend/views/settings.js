// The Settings tab: floors, plan-wide sizes, the starter, and import and
// export of the whole plan as JSON.

import { button, download, errorBox, field, h, iconButton, lengthField, replace, select } from "../lib/dom.js";
import { floorPicker } from "../lib/ha.js";
import { SYSTEMS, SYSTEM_NAMES, unitSystem } from "../lib/units.js";
import * as model from "../lib/model.js";

const LIMITS = model.LIMITS;

export default class SettingsView {
  constructor(ctx) {
    this.ctx = ctx;
    this.floorsEl = h("div");
    this.planEl = h("div");
    this.starterEl = h("div");
    this.transferEl = h("div");
    this.historyEl = h("div");
    this.packsEl = h("div");
    this.resultEl = h("div", { class: "import-result" });
    this.pasted = "";
    this.checked = null;
    this.el = h(
      "div",
      { class: "page" },
      h("section", { class: "card" }, h("h2", null, "Floors"), this.floorsEl),
      h("section", { class: "card" }, h("h2", null, "Plan settings"), this.planEl),
      h("section", { class: "card" }, h("h2", null, "Start from Home Assistant"), this.starterEl),
      h("section", { class: "card" }, h("h2", null, "Import and export"), this.transferEl),
      h("section", { class: "card" }, h("h2", null, "Restore points"), this.historyEl),
      h("section", { class: "card" }, h("h2", null, "Furniture packs"), this.packsEl),
    );
  }

  async show() {
    this.renderTransfer();
    this.render();
    this.renderHistory();
    this.renderPacks();
  }

  // The furniture packs the house has, with who made each and its licence.

  renderPacks() {
    const packs = this.ctx.catalogue().packs || [];
    replace(
      this.packsEl,
      h("p", { class: "muted" }, "A pack adds furniture as variants of the kinds it suits. Put a pack in the folder house_plan/packs of the Home Assistant configuration and restart. Packs in the home3d-pack format load as they are."),
      packs.length
        ? h(
            "ul",
            { class: "points" },
            packs.map((pack) => h("li", { class: "point" }, h("span", null, h("strong", null, pack.name), h("span", { class: "muted" }, ` · ${pack.items} items · ${pack.publisher || pack.id} · licence ${pack.licence}`)))),
          )
        : h("p", { class: "muted" }, "No packs yet."),
    );
  }

  // The plans that earlier saves replaced. Restoring one saves it as the plan.

  async renderHistory() {
    let points = [];
    try {
      points = await this.ctx.api.restorePoints();
    } catch (err) {
      replace(this.historyEl, h("p", { class: "muted" }, this.ctx.errorText(err)));
      return;
    }
    const when = (iso) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
    const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
    replace(
      this.historyEl,
      h("p", { class: "muted" }, "Each save keeps the plan it replaces, up to 30 of them. Restoring one saves it as the plan, and the plan you have now becomes a restore point."),
      points.length
        ? h(
            "ul",
            { class: "points" },
            points.map((point) =>
              h(
                "li",
                { class: "point" },
                h("span", null, h("strong", null, `Revision ${point.revision}`), h("span", { class: "muted" }, ` · replaced ${when(point.saved_at)} · ${count(point.rooms, "room")}, ${count(point.items, "item")}`)),
                button("Restore", () => this.restore(point), "small", { icon: "mdi:history", "data-key": `restore.${point.revision}` }),
              ),
            ),
          )
        : h("p", { class: "muted" }, "No restore points yet. The next save makes the first one."),
    );
  }

  async restore(point) {
    const text = `The plan goes back to revision ${point.revision}. ${this.ctx.store.dirty ? "Your unsaved changes are lost. " : ""}The plan you have now is kept as a restore point.`;
    if (!(await this.ctx.confirm({ title: "Restore this plan?", text, action: "Restore" }))) return;
    try {
      await this.ctx.api.restore(point.revision);
      await this.ctx.reload();
      this.ctx.toast(`Restored revision ${point.revision}.`);
    } catch (err) {
      this.ctx.toast(this.ctx.errorText(err));
    }
    this.renderHistory();
  }

  storeChanged() {
    this.render();
  }

  get plan() {
    return this.ctx.store.plan;
  }

  edit(change) {
    return this.ctx.store.edit(change);
  }

  // Redraws the parts that show the plan and keeps the focus where it was.

  render() {
    const active = this.el.getRootNode().activeElement;
    const key = active && this.el.contains(active) ? active.closest("[data-key]")?.dataset.key : null;
    this.renderFloors();
    this.renderPlan();
    this.renderStarter();
    if (key) this.el.querySelector(`[data-key="${key}"]`)?.focus({ preventScroll: true });
  }

  unitsChanged() {
    this.render();
  }

  // A length field in the user's units. `unit` is `mm` for small sizes and `m` for heights.

  length(key, label, mm, commit, unit, [min, max], help = null) {
    return lengthField(this.ctx, key, label, mm, commit, { unit, min, max, help });
  }

  ha() {
    const hass = this.ctx.hass();
    return { floors: Object.values(hass.floors || {}), areas: Object.values(hass.areas || {}) };
  }

  floorRow(floor, index, count) {
    const hass = this.ctx.hass();
    const set = (patch) => this.edit((plan) => model.updateFloor(plan, floor.id, patch));
    const rename = (ev) => ev.target.value.trim() && set({ name: ev.target.value.trim() });
    const relevel = (ev) => {
      const level = Math.round(Number(ev.target.value));
      if (ev.target.value !== "" && level >= LIMITS.level[0] && level <= LIMITS.level[1]) set({ level });
      else ev.target.value = floor.level;
    };
    const haFloor = floorPicker({ hass, value: floor.ha_floor_id, label: `Home Assistant floor for ${floor.name}`, onChange: (v) => set({ ha_floor_id: v }) });
    const level = { type: "number", class: "level", "data-key": `${floor.id}.level`, value: floor.level, min: LIMITS.level[0], max: LIMITS.level[1], step: 1 };
    const move = (step) => () => this.edit((plan) => model.reorderFloor(plan, floor.id, step));
    return h(
      "li",
      { class: "floor-row" },
      field("Name", h("input", { type: "text", "data-key": `${floor.id}.name`, value: floor.name, onchange: rename })),
      field("Home Assistant floor", h("span", { "data-key": `${floor.id}.ha` }, haFloor)),
      field("Level", h("input", { ...level, onchange: relevel })),
      this.length(`${floor.id}.elevation`, "Elevation", floor.elevation, (v) => set({ elevation: v }), "m", LIMITS.elevation),
      this.length(`${floor.id}.ceiling`, "Ceiling height", floor.ceiling_height, (v) => this.setCeiling(floor.id, v), "m", LIMITS.ceiling),
      h(
        "div",
        { class: "row floor-actions" },
        iconButton("mdi:arrow-up", `Move ${floor.name} up`, move(1), { disabled: index === 0 }),
        iconButton("mdi:arrow-down", `Move ${floor.name} down`, move(-1), { disabled: index === count - 1 }),
        iconButton("mdi:delete-outline", `Delete ${floor.name}`, () => this.deleteFloor(floor)),
      ),
    );
  }

  // Ceiling items keep their distance to the ceiling.

  setCeiling(floorId, mm) {
    const kinds = this.ctx.catalogue().byId;
    this.edit((plan) => model.keepHung(plan, model.findFloor(plan, floorId), (id) => kinds[id], () => model.updateFloor(plan, floorId, { ceiling_height: mm })));
  }

  renderFloors() {
    const floors = [...this.plan.floors].sort((a, b) => b.level - a.level);
    replace(
      this.floorsEl,
      floors.length ? null : h("p", { class: "muted" }, "No floors yet. Add one here, or use the starter below."),
      h("ul", { class: "list floor-rows" }, floors.map((floor, index) => this.floorRow(floor, index, floors.length))),
      h("div", { class: "row" }, button("Add a floor", () => this.edit((plan) => model.addFloor(plan)), "", { icon: "mdi:plus" })),
      h("p", { class: "help" }, "Level sets the order of the floors: 0 is the ground floor, 1 the floor above it and -1 a basement."),
      h("p", { class: "help" }, "Elevation is how high the floor's surface is above the ground floor's. It places the floors in the 3D view."),
    );
  }

  async deleteFloor(floor) {
    const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
    const holds = floor.rooms.length + floor.items.length;
    const text = `${floor.name} has ${count(floor.rooms.length, "room")} and ${count(floor.items.length, "item")}. Undo brings them back until you save.`;
    if (holds && !(await this.ctx.confirm({ title: `Delete ${floor.name}?`, text, action: "Delete floor", danger: true }))) return;
    this.edit((plan) => model.removeFloor(plan, floor.id));
  }

  renderPlan() {
    const settings = this.plan.settings;
    const set = (key) => (value) => this.edit((plan) => (plan.settings[key] = value));
    const north = (ev) => ev.target.value !== "" && set("north")(((Math.round(Number(ev.target.value)) % 360) + 360) % 360);
    const follows = SYSTEM_NAMES[unitSystem(this.ctx.hass())].toLowerCase();
    const choices = [{ value: "auto", text: `Home Assistant's (${follows})` }, ...SYSTEMS.map((value) => ({ value, text: SYSTEM_NAMES[value] }))];
    replace(
      this.planEl,
      h(
        "div",
        { class: "grid" },
        field("Units", select(choices, this.ctx.unitChoice(), (v) => this.ctx.setUnits(v), { "data-key": "units" }), "Every length is shown and typed in these units, in this browser."),
        this.length("grid", "Grid step", settings.grid, set("grid"), "mm", LIMITS.grid, "Dragging snaps to this step."),
        this.length("ceiling", "Default ceiling height", settings.ceiling_height, set("ceiling_height"), "m", LIMITS.ceiling),
        field(
          "North (°)",
          h("input", { type: "number", "data-key": "north", value: settings.north, min: 0, max: 359, step: 1, onchange: north }),
          "Which way north points on the plan, clockwise from the top.",
        ),
      ),
      h(
        "p",
        { class: "muted" },
        "A number typed without a unit takes the unit shown beside its field. A written unit always wins, such as 900 mm or 3 ft.",
      ),
    );
  }

  renderStarter() {
    const missing = model.starterCount(this.plan, this.ha());
    const label = missing ? `Add ${missing === 1 ? "a room for 1 area" : `rooms for ${missing} areas`}` : "Every indoor area has a room";
    replace(
      this.starterEl,
      h(
        "p",
        { class: "muted" },
        "Adds a floor for each Home Assistant floor and one 3.6 m × 3.0 m room for each area that has no room yet, laid out in a grid. ",
        "Outdoor areas are left out. Nothing already on the plan moves.",
      ),
      h("div", { class: "row" }, button(label, () => this.runStarter(), "primary", { disabled: !missing, icon: "mdi:auto-fix" })),
    );
  }

  runStarter() {
    const made = this.edit((plan) => model.starter(plan, this.ha()));
    this.ctx.toast(`Added ${made.rooms === 1 ? "1 room" : `${made.rooms} rooms`}. Open the Plan tab to arrange them.`);
  }

  // --- Import and export ---

  renderTransfer() {
    const file = h("input", { type: "file", accept: ".json,application/json", "aria-label": "Plan file", onchange: (ev) => this.readFile(ev.target.files[0]) });
    const typed = (ev) => {
      this.pasted = ev.target.value;
      this.clearCheck();
    };
    this.pasteEl = h("textarea", { class: "paste", rows: 6, "aria-label": "Plan as JSON", placeholder: "Or paste a plan here", oninput: typed });
    this.checkBtn = button("Check this plan", () => this.check(), "", { icon: "mdi:check-circle-outline" });
    replace(
      this.transferEl,
      h("p", { class: "muted" }, "The export is one JSON file with every floor, room and item. It includes unsaved changes."),
      h(
        "div",
        { class: "row" },
        button("Download the plan", () => this.exportPlan(), "", { icon: "mdi:download" }),
        button("Discard changes and reload", () => this.reload(), "", { icon: "mdi:reload" }),
      ),
      h("h3", null, "Import"),
      h("p", { class: "muted" }, "Pick a file or paste a plan, then check it. Nothing changes until you apply it, and you can still undo before saving."),
      h("div", { class: "stack" }, file, this.pasteEl, h("div", { class: "row" }, this.checkBtn)),
      this.resultEl,
    );
  }

  exportPlan() {
    download("house_plan.json", JSON.stringify(model.savable(this.plan, this.ctx.store.revision), null, 2));
  }

  async reload() {
    const sure = { title: "Discard unsaved changes?", text: "The plan goes back to what Home Assistant has stored.", action: "Discard", danger: true };
    if (this.ctx.store.dirty && !(await this.ctx.confirm(sure))) return;
    try {
      await this.ctx.reload();
      this.ctx.toast("Reloaded the stored plan.");
    } catch (err) {
      this.ctx.toast(this.ctx.errorText(err));
    }
  }

  async readFile(file) {
    if (!file) return;
    this.pasted = await file.text();
    this.pasteEl.value = this.pasted;
    this.clearCheck();
  }

  clearCheck() {
    this.checked = null;
    replace(this.resultEl);
  }

  // A dry run: the backend checks the plan and hands it back with every
  // default filled in. Nothing is stored.

  async check() {
    let plan;
    try {
      plan = JSON.parse(this.pasted);
    } catch (err) {
      return replace(this.resultEl, errorBox(`This is not valid JSON: ${err.message}`));
    }
    plan = plan?.plan && plan.plan.floors ? plan.plan : plan;
    if (!plan || !Array.isArray(plan.floors)) return replace(this.resultEl, errorBox("This does not look like a plan: it has no list of floors."));
    this.checkBtn.disabled = true;
    replace(this.resultEl, h("div", { class: "loading" }, "Checking…"));
    let answer = {};
    try {
      answer = await this.ctx.api.validate(plan);
    } catch (err) {
      answer = { errors: [{ path: "", message: this.ctx.errorText(err) }] };
    } finally {
      this.checkBtn.disabled = false;
    }
    const errors = answer.errors || [];
    const warnings = answer.warnings || [];
    this.checked = errors.length ? null : model.normalisePlan(answer.plan || plan, this.ctx.catalogue());
    const line = (p) => (p.path ? `${p.path}: ${p.message}` : p.message);
    const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
    const floors = this.checked?.floors || [];
    const rooms = floors.reduce((n, f) => n + f.rooms.length, 0);
    const items = floors.reduce((n, f) => n + f.items.length, 0);
    replace(
      this.resultEl,
      errors.length ? [h("h3", null, count(errors.length, "error")), errorBox(errors.map(line))] : null,
      warnings.length ? [h("h3", null, count(warnings.length, "warning")), errorBox(warnings.map(line), "warning")] : null,
      errors.length
        ? h("p", { class: "muted" }, "Fix the errors in the file and check again.")
        : [
            errorBox(`The plan is valid: ${count(floors.length, "floor")}, ${count(rooms, "room")} and ${count(items, "item")}.`, "success"),
            h("div", { class: "row" }, button("Replace my plan with this one", () => this.apply(), "primary", { icon: "mdi:import" })),
          ],
    );
  }

  apply() {
    if (!this.checked) return;
    this.ctx.store.replace(this.checked);
    this.ctx.setScope({ floor: null, room: null });
    this.clearCheck();
    this.ctx.toast("Imported. Review the plan, then save. Undo brings the old plan back.");
  }
}
