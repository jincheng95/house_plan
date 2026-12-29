// Turns a Home Assistant state object into the small, fixed shape the symbols
// draw from. Symbols never read raw HA attributes.

const OFFLINE = new Set(["unavailable", "unknown"]);

const RUNNING_WORDS = [
  "running", "run", "washing", "wash", "prewash", "mainwash", "rinse", "rinsing", "spin", "spinning",
  "drying", "dry", "heating", "preheating", "cooking", "baking", "brewing", "active", "in_use", "cleaning",
  "in_progress", "printing", "cooling", "on",
];

const OPENING_CLASSES = new Set(["door", "window", "garage_door", "opening"]);

function blank() {
  return {
    available: true, on: false, level: 0, color: null, kelvin: null, open: 0, locked: null,
    running: false, phase: null, value: null, effect: null,
  };
}

function clamp01(x) {
  return Math.min(1, Math.max(0, x));
}

function domainOf(stateObj) {
  return String(stateObj.entity_id || "").split(".")[0];
}

function slug(text) {
  return String(text).trim().toLowerCase().replace(/[\s-]+/g, "_");
}

// A colour temperature as red, green, blue (0–255).
export function kelvinToRgb(kelvin) {
  const t = Math.min(40000, Math.max(1000, kelvin)) / 100;
  const r = t <= 66 ? 255 : 329.698727446 * (t - 60) ** -0.1332047592;
  const gr = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * (t - 60) ** -0.0755148492;
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  return [r, gr, b].map((c) => Math.round(Math.min(255, Math.max(0, c))));
}

// Red, green, blue as a CSS colour string.
export function rgbToCss(rgb) {
  return "#" + rgb.map((c) => Math.round(Math.min(255, Math.max(0, c))).toString(16).padStart(2, "0")).join("");
}

const WARM_WHITE_KELVIN = 2700;

function lightColor(attrs) {
  if (Array.isArray(attrs.rgb_color) && attrs.rgb_color.length >= 3) return rgbToCss(attrs.rgb_color.slice(0, 3));
  if (Number(attrs.color_temp_kelvin) > 0) return rgbToCss(kelvinToRgb(Number(attrs.color_temp_kelvin)));
  return rgbToCss(kelvinToRgb(WARM_WHITE_KELVIN));
}

function formatValue(state, unit) {
  const number = Number(state);
  if (state === "" || state === null || Number.isNaN(number)) return String(state);
  const text = Number.isInteger(number) ? String(number) : number.toFixed(1);
  return unit ? `${text} ${unit}` : text;
}

// A text state such as "washing" or "finished" becomes the phase.
function phaseState(out, raw) {
  out.phase = slug(raw);
  out.running = RUNNING_WORDS.includes(out.phase);
  out.on = out.running;
}

const DOMAINS = {
  light(out, state, attrs) {
    out.on = state === "on";
    if (!out.on) return;
    out.level = attrs.brightness === undefined || attrs.brightness === null ? 1 : clamp01(attrs.brightness / 255);
    out.color = lightColor(attrs);
    out.kelvin = Number(attrs.color_temp_kelvin) > 0 ? Number(attrs.color_temp_kelvin) : null;
    const effect = attrs.effect ? String(attrs.effect) : null;
    out.effect = effect && !["none", "off", "solid"].includes(effect.toLowerCase()) ? effect : null;
  },

  switch(out, state) {
    out.on = state === "on";
    out.level = out.on ? 1 : 0;
  },

  binary_sensor(out, state, attrs) {
    out.on = state === "on";
    out.level = out.on ? 1 : 0;
    if (OPENING_CLASSES.has(attrs.device_class)) out.open = out.on ? 1 : 0;
    out.phase = attrs.device_class || null;
  },

  cover(out, state, attrs) {
    const position = attrs.current_position;
    out.open = position === undefined || position === null ? (state === "closed" ? 0 : 1) : clamp01(position / 100);
    out.on = out.open > 0;
    out.level = out.open;
    out.running = state === "opening" || state === "closing";
    out.phase = state;
  },

  lock(out, state) {
    out.locked = state === "locked";
    out.open = state === "open" ? 1 : 0;
    out.on = !out.locked;
    out.running = state === "locking" || state === "unlocking";
    out.phase = state;
  },

  fan(out, state, attrs) {
    out.on = state === "on";
    out.running = out.on;
    const pct = attrs.percentage;
    out.level = !out.on ? 0 : pct === undefined || pct === null ? 0.6 : clamp01(pct / 100);
  },

  climate(out, state, attrs) {
    out.on = state !== "off";
    const action = attrs.hvac_action ? slug(attrs.hvac_action) : null;
    out.phase = action || (out.on ? "idle" : "off");
    out.running = ["heating", "cooling", "drying", "fan", "preheating"].includes(out.phase);
    out.level = out.running ? 1 : 0;
    const temp = attrs.current_temperature;
    if (temp !== undefined && temp !== null) out.value = `${formatValue(temp)}°`;
  },

  water_heater(out, state, attrs) {
    out.on = state !== "off";
    out.phase = slug(state);
    const temp = attrs.current_temperature;
    if (temp !== undefined && temp !== null) out.value = `${formatValue(temp)}°`;
  },

  media_player(out, state, attrs) {
    out.on = !["off", "standby"].includes(state);
    out.phase = slug(state);
    out.running = state === "playing";
    const volume = attrs.volume_level;
    out.level = !out.on ? 0 : volume === undefined || volume === null ? 1 : clamp01(volume);
  },

  vacuum(out, state) {
    out.phase = slug(state);
    out.running = state === "cleaning" || state === "returning";
    out.on = out.running;
    out.open = state === "docked" ? 0 : 1;
  },

  sensor(out, state, attrs) {
    if (Number.isNaN(Number(state)) || state === "") {
      phaseState(out, state);
      out.value = String(state);
    } else {
      out.value = formatValue(state, attrs.unit_of_measurement);
    }
  },

  camera(out, state) {
    out.on = state !== "off";
    out.running = state === "recording" || state === "streaming";
    out.phase = slug(state);
  },

  device_tracker(out, state) {
    out.on = state === "home";
  },

  default(out, state) {
    phaseState(out, state);
    if (state === "on") out.on = true;
  },
};

DOMAINS.input_boolean = DOMAINS.switch;
DOMAINS.humidifier = DOMAINS.fan;
DOMAINS.select = DOMAINS.default;
DOMAINS.input_select = DOMAINS.default;
DOMAINS.remote = DOMAINS.switch;

const POWER_RUNNING_WATTS = 5;

// What each extra role adds to an item's state. Every role is read through
// its own entity's normalised state.
const ROLES = {
  door: (out, own) => {
    out.open = own.open || (own.on ? 1 : 0);
  },
  power: (out, own, stateObj) => {
    if (Number(stateObj.state) > POWER_RUNNING_WATTS) out.running = true;
  },
  running: (out, own) => {
    if (own.on || own.running) out.running = true;
  },
  lock: (out, own) => {
    out.locked = Boolean(own.locked);
  },
};

ROLES.open = ROLES.door;
ROLES.lid = ROLES.door;
ROLES.active = ROLES.running;

// `extra` maps a role name to the state object of the entity in that role.
function applyExtra(out, extra) {
  for (const [role, stateObj] of Object.entries(extra || {})) {
    if (!ROLES[role] || !stateObj || typeof stateObj !== "object" || OFFLINE.has(stateObj.state)) continue;
    ROLES[role](out, normalise(stateObj), stateObj);
  }
  if (out.running) out.on = true;
}

export function normalise(stateObj, extra = {}) {
  const out = blank();
  if (!stateObj || OFFLINE.has(stateObj.state)) {
    out.available = false;
    return out;
  }
  const read = DOMAINS[domainOf(stateObj)] || DOMAINS.default;
  read(out, String(stateObj.state), stateObj.attributes || {});
  applyExtra(out, extra);
  return out;
}

// The lights under the roles `bulb_1`, `bulb_2` and so on, by number.
function bulbStates(extra) {
  const bulbs = {};
  for (const [role, stateObj] of Object.entries(extra)) {
    const found = /^bulb_(\d+)$/.exec(role);
    if (found) bulbs[Number(found[1])] = normalise(stateObj);
  }
  return bulbs;
}

// The mean of some `#rrggbb` colours, or null when one of them is not that.
function mixColors(colors) {
  const parts = colors.map((color) => /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color || ""));
  if (!parts.length || parts.some((found) => !found)) return null;
  return rgbToCss([1, 2, 3].map((i) => parts.reduce((sum, found) => sum + parseInt(found[i], 16), 0) / parts.length));
}

// Adds each bulb's state to a fixture's. The bulbs that are on give the
// fixture its colour. A fixture with no entity of its own
// is on when any bulb is, and takes the brightest bulb's level and colour.
function applyBulbs(out, extra, own) {
  const bulbs = bulbStates(extra);
  const all = Object.values(bulbs);
  if (!all.length) return out;
  out.bulbs = bulbs;
  const mixed = mixColors(all.filter((bulb) => bulb.on).map((bulb) => bulb.color));
  if (own) {
    if (out.on && mixed) out.color = mixed;
    return out;
  }
  out.available = all.some((bulb) => bulb.available);
  const lead = all.filter((bulb) => bulb.on).sort((a, b) => b.level - a.level)[0];
  if (lead) Object.assign(out, { on: true, level: lead.level, color: mixed || lead.color, kelvin: lead.kelvin, effect: lead.effect });
  return out;
}

// The normalised state of a plan item. An item with no entity is a plain
// object that is always "available"; one whose entity is missing is not.
export function itemState(item, states, live = true) {
  const extra = {};
  for (const [role, entityId] of Object.entries(item.entities || {})) {
    if (entityId && states && states[entityId]) extra[role] = states[entityId];
  }
  if (!live) return blank();
  if (!item.entity_id) {
    const out = blank();
    applyExtra(out, extra);
    return applyBulbs(out, extra, false);
  }
  return applyBulbs(normalise(states ? states[item.entity_id] : null, extra), extra, true);
}

// Every entity id an item reads, for change detection.
export function itemEntities(item) {
  const ids = [];
  if (item.entity_id) ids.push(item.entity_id);
  for (const id of Object.values(item.entities || {})) if (id) ids.push(id);
  for (const seg of (item.strip && item.strip.segments) || []) if (seg.entity_id) ids.push(seg.entity_id);
  return ids;
}

const words = (text) => String(text).replace(/_/g, " ");
const percent = (x) => `${Math.round(x * 100)} %`;
const PLAIN_PHASES = new Set(["on", "off", "open", "closed", "running"]);
const DOOR_ROLES = ["door", "open", "lid"];

// An item's name and state in words, for screen readers: "Sofa lamp, on,
// 60 %", "Dishwasher, running", "Front door, open". `state` is the item's
// normalised state, or null outside live mode. A door or window from the
// plan's openings is described the same way.
export function describe(item, state, fallbackName = "Item") {
  const name = item.name || fallbackName;
  const roles = item.entities || {};
  const linked = Boolean(item.entity_id) || Object.values(roles).some(Boolean);
  if (!state || !linked) return name;
  if (!state.available) return `${name}, unavailable`;

  const domain = String(item.entity_id || "").split(".")[0];
  const sensor = domain === "binary_sensor";
  const phase = !sensor && state.phase && !PLAIN_PHASES.has(state.phase) ? words(state.phase) : null;
  const closable = Boolean(item.a && item.b) || domain === "cover" || (sensor && OPENING_CLASSES.has(state.phase)) || DOOR_ROLES.some((role) => roles[role]);
  const parts = [name];

  if (state.color) parts.push("on", percent(state.level));
  else if (state.locked !== null) parts.push(state.locked ? "locked" : "unlocked");
  else if (phase) parts.push(phase);
  else if (state.running) parts.push("running");
  else if (!closable && domain && domain !== "sensor") parts.push(state.on ? "on" : "off");

  if (state.open > 0) parts.push(state.open < 1 ? `open ${percent(state.open)}` : "open");
  else if (closable) parts.push("closed");
  if (state.value !== null && slug(state.value) !== state.phase) parts.push(state.value);
  return parts.join(", ");
}
