// Limits, defaults and checks for the plan document. `model.py` holds the
// same numbers and refuses a plan that breaks them.

import * as geo from "./geometry.js";

// Accepted ranges as `[low, high]`, in millimetres unless named otherwise.

export const LIMITS = {
  coord: [-1_000_000, 1_000_000],
  ceiling: [1500, 6000],
  elevation: [-20_000, 60_000],
  level: [-5, 20],
  grid: [1, 1000],
  wall: [10, 1000],
  itemZ: [-3000, 10_000],
  itemSize: [1, 20_000],
  linearLength: [1, 100_000],
  openingSize: [0, 6000],
  reach: [0, 20_000],
  beamDegrees: [1, 360],
  tiltDegrees: [0, 180],
  ledCount: [1, 10_000],
  textLength: 200,
  notesLength: 2000,
};

export const SETTINGS = { north: 0, grid: 50, wall_thickness: 115, ceiling_height: 2440 };

export const OPENING_DEFAULTS = {
  door: { width: 810, height: 2030, sill: 0 },
  window: { width: 1200, height: 1200, sill: 900 },
  archway: { width: 1000, height: 2030, sill: 0 },
};

const FALLBACK_SIZE = [300, 300, 300];
const DERIVED_ITEM_KEYS = ["room_id", "zone_id", "area_id", "floor_id", "height", "category"];

export const clamp = (value, [low, high]) => Math.min(high, Math.max(low, value));
const within = (value, [low, high]) => typeof value === "number" && value >= low && value <= high;
const list = (value) => (Array.isArray(value) ? value : []);

// --- Defaults ---

// A copy of a plan with every optional key present, so the editor can read
// any plan the backend accepts. `catalogue` supplies a kind's size and light
// where an item leaves them out.

export function normalisePlan(raw, catalogue = null) {
  const settings = { ...SETTINGS, ...(raw?.settings || {}) };
  return {
    schema: raw?.schema ?? 1,
    revision: raw?.revision ?? 0,
    settings,
    floors: list(raw?.floors).map((floor) => ({
      id: floor.id,
      name: floor.name ?? "",
      ha_floor_id: floor.ha_floor_id ?? null,
      level: floor.level ?? 0,
      elevation: floor.elevation ?? 0,
      ceiling_height: floor.ceiling_height ?? settings.ceiling_height,
      rooms: list(floor.rooms).map(normaliseRoom),
      openings: list(floor.openings).map(normaliseOpening),
      items: list(floor.items).map((item) => normaliseItem(item, catalogue)),
    })),
  };
}

function normaliseRoom(room) {
  return {
    id: room.id,
    name: room.name ?? "",
    area_id: room.area_id ?? null,
    polygon: list(room.polygon),
    ceiling_height: room.ceiling_height ?? null,
    zones: list(room.zones).map((zone) => ({ id: zone.id, name: zone.name ?? "", polygon: list(zone.polygon) })),
  };
}

function normaliseOpening(opening) {
  const defaults = OPENING_DEFAULTS[opening.kind] || OPENING_DEFAULTS.door;
  return {
    id: opening.id,
    kind: opening.kind,
    name: opening.name ?? "",
    a: opening.a,
    b: opening.b,
    height: opening.height ?? defaults.height,
    sill: opening.sill ?? defaults.sill,
    hinge: opening.hinge ?? "a",
    swing: opening.swing ?? 1,
    entity_id: opening.entity_id ?? null,
  };
}

function normaliseItem(item, catalogue) {
  const kind = catalogue?.byId?.[item.kind];
  const light = "light" in item ? item.light : kind?.light;
  const out = {
    ...item,
    name: item.name ?? "",
    position: item.position ?? [0, 0, 0],
    rotation: item.rotation ?? 0,
    size: item.size ?? [...(kind?.size || FALLBACK_SIZE)],
    entity_id: item.entity_id ?? null,
    device_id: item.device_id ?? null,
    entities: { ...(item.entities || {}) },
    light: light ? { tilt: 0, ...light } : null,
    path: item.path ?? null,
    strip: item.strip
      ? {
          led_count: item.strip.led_count,
          first_led: item.strip.first_led ?? 0,
          cover: item.strip.cover || "bare",
          reversed: item.strip.reversed ?? false,
          segments: list(item.strip.segments).map((seg) => ({ ...seg, name: seg.name ?? "", entity_id: seg.entity_id ?? null })),
        }
      : null,
    links_floor: item.links_floor ?? null,
    shape: item.shape ?? "",
    model: item.model ?? "",
    notes: item.notes ?? "",
    locked: item.locked ?? false,
    locks: [...(item.locks || [])],
  };
  for (const key of DERIVED_ITEM_KEYS) delete out[key];
  return out;
}

// --- Checks before saving ---

export function polygonProblem(polygon) {
  if (!Array.isArray(polygon) || polygon.length < 3) return "needs at least three corners";
  if (polygon.some((p, i) => geo.samePoint(p, polygon[(i + 1) % polygon.length], 0))) return "has two corners on the same spot";
  if (!geo.isSimple(polygon)) return "has edges that cross or touch";
  if (geo.polygonArea(polygon) < 1) return "has no area";
  return null;
}

const span = ([low, high], unit = "mm") => `between ${low} and ${high}${unit ? ` ${unit}` : ""}`;

function itemProblems(item, path, fail) {
  const name = item.name || "An item";
  const widest = item.path ? LIMITS.linearLength : LIMITS.itemSize;
  const sizes = [widest, LIMITS.itemSize, LIMITS.itemSize];
  if (item.size.some((v, n) => !within(v, sizes[n]))) fail(`${path}.size`, `${name} needs a size above zero and at most ${widest[1]} mm.`);
  if (!within(item.position[2], LIMITS.itemZ)) fail(`${path}.position`, `${name}: the height above the floor must be ${span(LIMITS.itemZ)}.`);
  if (item.path && item.path.length < 2) fail(`${path}.path`, `${name} needs at least two path points.`);
  if (item.light && !within(item.light.reach, LIMITS.reach)) fail(`${path}.light.reach`, `${name}: the light's reach must be ${span(LIMITS.reach)}.`);
  if (!item.strip) return;
  const count = item.strip.led_count;
  if (!within(count, LIMITS.ledCount)) fail(`${path}.strip.led_count`, `${name}: the LED count must be ${span(LIMITS.ledCount, "")}.`);
  item.strip.segments.forEach((seg, n) => {
    const first = item.strip.first_led || 0;
    if (!(seg.start >= first && seg.start < seg.stop && seg.stop <= first + count)) {
      fail(`${path}.strip.segments.${n}`, `${name}: segment ${seg.id} must start before it ends and stay within the strip's LEDs.`);
    }
  });
}

// Problems that would make the backend refuse the plan: `[{ path, message }]`.

export function validatePlan(plan) {
  const out = [];
  const seen = new Set();
  const fail = (path, message) => out.push({ path, message });
  const id = (value, path) => {
    if (seen.has(value)) fail(path, `The id ${value} is used twice.`);
    seen.add(value);
  };
  const settings = plan.settings || SETTINGS;
  if (!within(settings.grid, LIMITS.grid)) fail("settings.grid", `The grid step must be ${span(LIMITS.grid)}.`);
  if (!within(settings.wall_thickness, LIMITS.wall)) fail("settings.wall_thickness", `The wall thickness must be ${span(LIMITS.wall)}.`);
  if (!within(settings.ceiling_height, LIMITS.ceiling)) fail("settings.ceiling_height", `The default ceiling height must be ${span(LIMITS.ceiling)}.`);
  list(plan.floors).forEach((floor, f) => {
    const at = `floors.${f}`;
    id(floor.id, at);
    if (!String(floor.name || "").trim()) fail(`${at}.name`, "A floor needs a name.");
    if (!within(floor.ceiling_height, LIMITS.ceiling)) fail(`${at}.ceiling_height`, `${floor.name}: the ceiling height must be ${span(LIMITS.ceiling)}.`);
    if (!within(floor.level, LIMITS.level)) fail(`${at}.level`, `${floor.name}: the level must be ${span(LIMITS.level, "")}.`);
    if (!within(floor.elevation, LIMITS.elevation)) fail(`${at}.elevation`, `${floor.name}: the elevation must be ${span(LIMITS.elevation)}.`);
    list(floor.rooms).forEach((room, r) => {
      id(room.id, `${at}.rooms.${r}`);
      const problem = polygonProblem(room.polygon);
      if (problem) fail(`${at}.rooms.${r}.polygon`, `${room.name || "A room"} ${problem}.`);
      if (room.ceiling_height !== null && room.ceiling_height !== undefined && !within(room.ceiling_height, LIMITS.ceiling)) {
        fail(`${at}.rooms.${r}.ceiling_height`, `${room.name || "A room"}: the ceiling height must be ${span(LIMITS.ceiling)}.`);
      }
      list(room.zones).forEach((zone, z) => {
        id(zone.id, `${at}.rooms.${r}.zones.${z}`);
        const bad = polygonProblem(zone.polygon);
        if (bad) fail(`${at}.rooms.${r}.zones.${z}.polygon`, `${zone.name || "A zone"} ${bad}.`);
      });
    });
    list(floor.openings).forEach((opening, o) => {
      id(opening.id, `${at}.openings.${o}`);
      if (geo.samePoint(opening.a, opening.b, 0)) fail(`${at}.openings.${o}`, "An opening has no width.");
      if (!within(opening.height, LIMITS.openingSize) || !within(opening.sill, LIMITS.openingSize)) {
        fail(`${at}.openings.${o}`, `An opening's height and sill must be ${span(LIMITS.openingSize)}.`);
      }
    });
    list(floor.items).forEach((item, i) => {
      id(item.id, `${at}.items.${i}`);
      itemProblems(item, `${at}.items.${i}`, fail);
    });
  });
  return out;
}
