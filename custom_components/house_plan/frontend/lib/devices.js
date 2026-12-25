// Home Assistant's devices as rows the plan can place: which entity stands
// for a device, which area it is in, whether it is drawn, and as what kind.

import { modelFor } from "../symbols/index.js";

export const NO_AREA = "";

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

const domainOf = (entityId) => entityId.split(".")[0];

export const domainIcon = (domain) => DOMAIN_ICONS[domain] || "mdi:devices";

function rank(domain) {
  const at = DOMAINS.indexOf(domain);
  return at < 0 ? DOMAINS.length : at;
}

// Entities worth drawing. A group stands for other devices, so it is left out.

function drawable(hass) {
  return Object.values(hass.entities || {}).filter(
    (entity) => !entity.hidden && !entity.entity_category && !Array.isArray(hass.states?.[entity.entity_id]?.attributes?.entity_id),
  );
}

// One row per device that has an entity worth drawing, by name.

export function readDevices(hass) {
  const byDevice = new Map();
  for (const entity of drawable(hass)) {
    if (!entity.device_id) continue;
    if (!byDevice.has(entity.device_id)) byDevice.set(entity.device_id, []);
    byDevice.get(entity.device_id).push(entity);
  }
  const rows = [];
  for (const device of Object.values(hass.devices || {})) {
    if (device.disabled_by || device.entry_type === "service") continue;
    const order = (a, b) => rank(domainOf(a.entity_id)) - rank(domainOf(b.entity_id)) || a.entity_id.localeCompare(b.entity_id);
    const entities = (byDevice.get(device.id) || []).sort(order);
    const main = entities[0];
    if (!main || rank(domainOf(main.entity_id)) >= DOMAINS.length) continue;
    rows.push({
      id: device.id,
      device: device.id,
      models: [device.model, device.model_id].filter(Boolean),
      name: device.name_by_user || device.name || hass.states?.[main.entity_id]?.attributes?.friendly_name || main.entity_id,
      entity: main.entity_id,
      entities: entities.map((e) => e.entity_id),
      domain: domainOf(main.entity_id),
      area: main.area_id || device.area_id || NO_AREA,
    });
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name));
}

// Rows for entities that belong to no device, such as helpers with an area.

function readLoose(hass) {
  return drawable(hass)
    .filter((entity) => !entity.device_id && entity.area_id && rank(domainOf(entity.entity_id)) < DOMAINS.length)
    .map((entity) => ({
      id: entity.entity_id,
      device: null,
      models: [],
      name: entity.name || hass.states?.[entity.entity_id]?.attributes?.friendly_name || entity.entity_id,
      entity: entity.entity_id,
      entities: [entity.entity_id],
      domain: domainOf(entity.entity_id),
      area: entity.area_id,
    }));
}

// `{ item, floor }` for a row that is on the plan, or null.

export function placedItem(plan, row) {
  const mine = (id) => id && row.entities.includes(id);
  for (const floor of plan.floors) {
    const item = floor.items.find((i) => (row.device && i.device_id === row.device) || mine(i.entity_id));
    if (item) return { item, floor };
  }
  return null;
}

// What an item takes over from its device: the name, the ids, and for a
// product the catalogue knows, the model and the real size.

export function deviceProps(row, kind, catalogue) {
  const props = { name: row.name, entity_id: row.entity, device_id: row.device };
  const known = kind && row.models.find((name) => modelFor(kind.id, name, catalogue));
  if (!known) return props;
  const { size } = modelFor(kind.id, known, catalogue);
  return { ...props, model: known, ...(size && !kind.linear ? { size: [...size] } : {}) };
}

// The devices and entities of one area that are not on the plan yet, in domain order.

export function waitingInArea(hass, plan, areaId) {
  if (!areaId) return [];
  return [...readDevices(hass), ...readLoose(hass)]
    .filter((row) => row.area === areaId && !placedItem(plan, row))
    .sort((a, b) => rank(a.domain) - rank(b.domain) || a.name.localeCompare(b.name));
}

// Remembers the kinds the integration suggests, and the kinds the user chose
// instead. The Devices tab and the palette share one.

export class KindFinder {
  constructor(api, catalogue) {
    this.api = api;
    this.catalogue = catalogue;
    this.suggested = {};
    this.choices = {};
  }

  // Asks about rows not asked about before. True when there were new answers.

  async ask(rows) {
    const ids = rows.map((r) => r.entity).filter((id) => !(id in this.suggested));
    if (!ids.length) return false;
    Object.assign(this.suggested, await this.api.suggest(ids));
    return true;
  }

  pending(row) {
    return !(row.entity in this.suggested);
  }

  choose(row, kindId) {
    this.choices[row.id] = kindId;
  }

  kindFor(row) {
    const byId = this.catalogue().byId;
    const ids = [this.choices[row.id], ...(this.suggested[row.entity] || [])].filter((id) => id && byId[id]);
    return byId[ids[0]] || null;
  }
}
