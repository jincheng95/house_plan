// The Devices tab: Home Assistant's devices by area, whether each one is on
// the plan, the kind it would be drawn as, and buttons to place, link, find
// or remove it.

import { button, debounce, h, icon, option, replace, select } from "../lib/dom.js";
import * as geo from "../lib/geometry.js";
import * as model from "../lib/model.js";
import { loadPref, savePref } from "../lib/prefs.js";

// The entity that stands for a device is the first of its entities in this order.

const DOMAINS = [
  "light",
  "climate",
  "media_player",
  "cover",
  "fan",
  "vacuum",
  "camera",
  "water_heater",
  "humidifier",
  "lock",
  "switch",
  "binary_sensor",
  "sensor",
  "event",
  "button",
  "remote",
  "device_tracker",
  "update",
];

const DOMAIN_ICONS = {
  light: "mdi:lightbulb-outline",
  climate: "mdi:thermostat",
  media_player: "mdi:television",
  cover: "mdi:blinds",
  fan: "mdi:fan",
  lock: "mdi:lock-outline",
  vacuum: "mdi:robot-vacuum",
  camera: "mdi:cctv",
  switch: "mdi:light-switch",
  binary_sensor: "mdi:motion-sensor",
  sensor: "mdi:gauge",
};

const FILTERS = [
  { id: "all", text: "All" },
  { id: "unplaced", text: "Not placed" },
  { id: "placed", text: "Placed" },
];

const NO_AREA = "";

export default class DevicesView {
  constructor(ctx) {
    this.ctx = ctx;
    this.filter = loadPref("devices.filter", "all");
    this.domain = "";
    this.query = "";
    this.suggested = {};
    this.choices = {};
    this.listEl = h("div", { class: "device-list" });
    this.barEl = h("div", { class: "card filter-bar" });
    this.el = h("div", { class: "page" }, this.barEl, this.listEl);
    this.renderListSoon = debounce(() => this.renderList(), 150);
  }

  async show() {
    this.rows = this.readDevices();
    this.renderBar();
    this.renderList();
    this.askKinds();
  }

  storeChanged() {
    this.renderList();
  }

  hassChanged(hass, last) {
    if (["devices", "entities", "areas", "floors"].every((key) => hass[key] === last[key])) return;
    this.rows = this.readDevices();
    this.renderList();
    this.askKinds();
  }

  // One row per device that has an entity worth drawing.

  readDevices() {
    const hass = this.ctx.hass();
    const byDevice = new Map();
    for (const entity of Object.values(hass.entities || {})) {
      if (!entity.device_id || entity.hidden || entity.entity_category) continue;
      if (Array.isArray(hass.states?.[entity.entity_id]?.attributes?.entity_id)) continue; // a group stands for other devices
      if (!byDevice.has(entity.device_id)) byDevice.set(entity.device_id, []);
      byDevice.get(entity.device_id).push(entity);
    }
    const rank = (entity) => {
      const at = DOMAINS.indexOf(entity.entity_id.split(".")[0]);
      return at < 0 ? DOMAINS.length : at;
    };
    const rows = [];
    for (const device of Object.values(hass.devices || {})) {
      if (device.disabled_by || device.entry_type === "service") continue;
      const entities = (byDevice.get(device.id) || []).sort((a, b) => rank(a) - rank(b) || a.entity_id.localeCompare(b.entity_id));
      const main = entities[0];
      if (!main || rank(main) >= DOMAINS.length) continue;
      const state = hass.states?.[main.entity_id];
      rows.push({
        id: device.id,
        name: device.name_by_user || device.name || state?.attributes?.friendly_name || main.entity_id,
        entity: main.entity_id,
        entities: entities.map((e) => e.entity_id),
        domain: main.entity_id.split(".")[0],
        area: main.area_id || device.area_id || NO_AREA,
      });
    }
    return rows.sort((a, b) => a.name.localeCompare(b.name));
  }

  // Asks the integration which kinds suit each device.

  async askKinds() {
    const ids = this.rows.map((r) => r.entity).filter((id) => !(id in this.suggested));
    if (!ids.length) return;
    try {
      Object.assign(this.suggested, await this.ctx.api.suggest(ids));
      this.renderList();
    } catch (err) {
      this.ctx.toast(`Kinds could not be suggested: ${this.ctx.errorText(err)}`);
    }
  }

  kindFor(row) {
    const byId = this.ctx.catalogue().byId;
    const ids = [this.choices[row.id], ...(this.suggested[row.entity] || [])].filter((id) => id && byId[id]);
    return byId[ids[0]] || null;
  }

  // `{ item, floor }` for a device that is on the plan.

  placedItem(row) {
    for (const floor of this.ctx.store.plan.floors) {
      const item = floor.items.find((i) => i.device_id === row.id || (i.entity_id && row.entities.includes(i.entity_id)));
      if (item) return { item, floor };
    }
    return null;
  }

  // `{ room, floor }` for the room linked to an area.

  roomFor(areaId) {
    if (!areaId) return null;
    for (const floor of this.ctx.store.plan.floors) {
      const room = floor.rooms.find((r) => r.area_id === areaId);
      if (room) return { room, floor };
    }
    return null;
  }

  // Items in the room that have no entity yet, such as furniture drawn first.

  unlinked(linked) {
    if (!linked) return [];
    return linked.floor.items.filter((i) => !i.entity_id && !i.device_id && geo.roomAt(linked.floor, i.position)?.id === linked.room.id);
  }

  renderBar() {
    const domains = [...new Set(this.rows.map((r) => r.domain))].sort();
    const types = [{ value: "", text: "Every type" }, ...domains.map((d) => ({ value: d, text: d.replace(/_/g, " ") }))];
    const setFilter = (id) => () => {
      this.filter = id;
      savePref("devices.filter", id);
      this.renderBar();
      this.renderList();
    };
    const search = (ev) => {
      this.query = ev.target.value;
      this.renderListSoon();
    };
    replace(
      this.barEl,
      h(
        "div",
        { class: "segments flush", role: "group", "aria-label": "Show" },
        FILTERS.map((f) => h("button", { class: "segment", type: "button", "aria-pressed": String(f.id === this.filter), onclick: setFilter(f.id) }, f.text)),
      ),
      select(types, this.domain, (v) => ((this.domain = v), this.renderList()), { "aria-label": "Type of device" }),
      h("input", { type: "search", class: "grow", value: this.query, placeholder: "Search devices", "aria-label": "Search devices", oninput: search }),
    );
  }

  renderList() {
    if (!this.rows) return;
    const hass = this.ctx.hass();
    const words = this.query.toLowerCase().split(/\s+/).filter(Boolean);
    const shown = (row) =>
      (this.filter === "all" || (this.filter === "placed") === Boolean(row.placed)) &&
      (!this.domain || row.domain === this.domain) &&
      words.every((w) => `${row.name} ${row.entity}`.toLowerCase().includes(w));
    const rows = this.rows.map((row) => ({ ...row, placed: this.placedItem(row) })).filter(shown);

    const level = (areaId) => hass.floors?.[hass.areas?.[areaId]?.floor_id]?.level ?? 99;
    const areaName = (areaId) => hass.areas?.[areaId]?.name || "No area";
    const order = (a, b) => (a === NO_AREA) - (b === NO_AREA) || level(a) - level(b) || areaName(a).localeCompare(areaName(b));
    const areas = [...new Set(rows.map((r) => r.area))].sort(order);
    const note = (text) => replace(this.listEl, h("div", { class: "card" }, h("p", { class: "muted" }, text)));

    if (!this.rows.length) return note("Home Assistant has no devices with entities to place yet.");
    if (!rows.length) return note("No devices match. Clear the search or pick another filter.");
    replace(this.listEl, areas.map((areaId) => this.areaCard(areaId, areaName(areaId), rows.filter((r) => r.area === areaId))));
  }

  // Why a device cannot be placed yet, or "" when it can.

  blocker(areaId, linked, kind) {
    if (!areaId) return "Give this device an area in Home Assistant first.";
    if (!linked) return "Draw a room for this area first.";
    if (!kind) return "Choose a kind first.";
    return "";
  }

  areaCard(areaId, name, rows) {
    const hass = this.ctx.hass();
    const linked = this.roomFor(areaId);
    const floorName = hass.floors?.[hass.areas?.[areaId]?.floor_id]?.name;
    const waiting = rows.filter((r) => !r.placed && this.kindFor(r));
    const note = !areaId
      ? "Give these devices an area in Home Assistant to place them from here."
      : linked
        ? `Room: ${linked.room.name}, ${linked.floor.name}`
        : "Draw a room for this area first: on the Plan tab, draw or select a room and pick this area in its details.";
    const all = () => this.placeAll(linked, waiting);
    return h(
      "section",
      { class: "card area-card" },
      h(
        "div",
        { class: "row spread area-head" },
        h(
          "div",
          { class: "grow" },
          h("h2", null, name, floorName ? h("span", { class: "muted" }, ` · ${floorName}`) : null),
          h("p", { class: "muted area-note" }, note),
        ),
        linked && waiting.length > 1 ? button(`Place all ${waiting.length} in this room`, all, "outline", { icon: "mdi:auto-fix" }) : null,
      ),
      h("ul", { class: "list device-rows" }, rows.map((row) => this.deviceRow(row, linked, this.unlinked(linked)))),
    );
  }

  deviceRow(row, linked, loose) {
    const catalogue = this.ctx.catalogue();
    const kind = row.placed ? catalogue.byId[row.placed.item.kind] : this.kindFor(row);
    const pending = !row.placed && !(row.entity in this.suggested);
    const choose = (ev) => {
      this.choices[row.id] = ev.target.value;
      this.renderList();
    };
    const kindControl = row.placed
      ? h("span", { class: "chip primary" }, kind?.label || row.placed.item.kind)
      : h(
          "select",
          { class: "kind-pick", "aria-label": `Draw ${row.name} as`, onchange: choose },
          kind ? null : option("", pending ? "Finding a kind…" : "Choose a kind", true),
          catalogue.categories.map((c) => h("optgroup", { label: c.label }, c.kinds.map((k) => option(k.id, k.label, k.id === kind?.id)))),
        );
    const blocked = row.placed ? "" : this.blocker(row.area, linked, kind);
    return h(
      "li",
      { class: "device-row" },
      h("span", { class: "icon-box" }, icon(DOMAIN_ICONS[row.domain] || "mdi:devices")),
      h("div", { class: "grow device-name" }, h("span", { class: "name" }, row.name), h("span", { class: "sub" }, row.entity)),
      kindControl,
      h("div", { class: "row device-actions" }, row.placed ? this.placedActions(row) : this.unplacedActions(row, linked, kind, loose, blocked)),
      blocked ? h("p", { class: "help device-help" }, blocked) : null,
    );
  }

  placedActions(row) {
    return [
      button("Find", () => this.find(row.placed), "outline small", { icon: "mdi:crosshairs-gps", "aria-label": `Find ${row.name} on the plan` }),
      button("Remove from plan", () => this.remove(row), "outline small", {
        icon: "mdi:map-marker-off-outline",
        "aria-label": `Remove ${row.name} from the plan`,
      }),
    ];
  }

  unplacedActions(row, linked, kind, loose, blocked) {
    const place = button("Place", () => this.place(row, linked, kind), "outline small", {
      icon: "mdi:map-marker-plus-outline",
      disabled: Boolean(blocked),
      "aria-label": `Place ${row.name}`,
      title: blocked || `Place in ${linked.room.name}`,
    });
    if (!loose.length) return [place];
    const pick = (ev) => ev.target.value && this.link(row, linked, ev.target.value);
    const link = h(
      "select",
      { class: "link-pick", "aria-label": `Link ${row.name} to an item already on the plan`, onchange: pick },
      option("", "Link to an item already on the plan…", true),
      loose.map((i) => option(i.id, `${i.name} (${this.ctx.catalogue().byId[i.kind]?.label || i.kind})`)),
    );
    return [place, link];
  }

  // Adds the device's item at a sensible first spot, then opens the Plan tab on it.

  place(row, linked, kind) {
    const item = this.ctx.store.edit((plan) => this.addItems(plan, linked, [row], [kind])[0]);
    this.ctx.toast(`Placed ${row.name} in ${linked.room.name}. Drag it to its real spot.`);
    this.ctx.open("plan", { select: item.id });
  }

  // Places the room's unplaced devices by kind, as one undo step.

  placeAll(linked, rows) {
    const kinds = rows.map((r) => this.kindFor(r));
    this.ctx.store.edit((plan) => this.addItems(plan, linked, rows, kinds));
    this.ctx.toast(`Placed ${rows.length} devices in ${linked.room.name}. Open the Plan tab to move them to their real spots.`, {
      label: "Open the plan",
      run: () => this.ctx.open("plan", { select: linked.room.id, fit: true }),
    });
  }

  addItems(plan, linked, rows, kinds) {
    const floor = model.findFloor(plan, linked.floor.id);
    const room = model.findRoom(floor, linked.room.id);
    const ceiling = room.ceiling_height ?? floor.ceiling_height;
    const spots = model.arrange(floor, room, kinds, { wallThickness: plan.settings.wall_thickness, ceiling });
    return rows.map((row, n) => {
      const path = spots[n].path?.map((p) => [p[0], p[1], kinds[n].z ?? 0]);
      const props = { name: row.name, entity_id: row.entity, device_id: row.id, rotation: spots[n].rotation, path };
      return model.addItem(plan, floor.id, kinds[n], spots[n].position, props);
    });
  }

  // Gives the device's entity to an item that is already drawn.

  link(row, linked, itemId) {
    const kinds = this.ctx.catalogue().byId;
    this.ctx.store.edit((plan) => {
      const item = model.findItem(model.findFloor(plan, linked.floor.id), itemId);
      if (item.name === kinds[item.kind]?.label) item.name = row.name;
      Object.assign(item, { entity_id: row.entity, device_id: row.id });
    });
    this.ctx.toast(`Linked ${row.name} to an item in ${linked.room.name}.`);
  }

  remove(row) {
    const { item, floor } = row.placed;
    this.ctx.store.edit((plan) => model.deleteItem(model.findFloor(plan, floor.id), item.id));
    this.ctx.toast(`Removed ${row.name} from the plan.`, { label: "Undo", run: () => this.ctx.store.undo() });
  }

  find({ item }) {
    this.ctx.open("plan", { select: item.id });
  }
}
