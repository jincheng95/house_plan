// Home Assistant's own form elements. Home Assistant loads them with the
// pages that use them, so the panel asks for one of those pages first. Where
// that fails, and in the dev harness, a plain input stands in.

import { h, option } from "./dom.js";

const WAIT_MS = 4000;
const SELECTOR = "ha-selector";
const ENTITY = "ha-selector-entity";
const AREA = "ha-selector-area";

const has = (tag) => Boolean(customElements.get(tag));

let loading = null;
let serial = 0;

async function loadConfigPage() {
  const resolver = document.createElement("partial-panel-resolver");
  resolver.hass = { panels: { config: { url_path: "config", component_name: "config" } } };
  resolver._updateRoutes();
  await resolver.routerOptions.routes.config.load();
  await customElements.whenDefined("ha-panel-config");
  await document.createElement("ha-panel-config").routerOptions.routes.automation.load();
  await customElements.whenDefined(SELECTOR);
}

// `ha-selector` fetches each selector type on its first render. It draws only
// inside Home Assistant's page tree, so the probe goes under the panel.

async function loadSelector(hass, host, tag, selector) {
  const probe = document.createElement(SELECTOR);
  probe.hidden = true;
  Object.assign(probe, { hass, selector });
  host.append(probe);
  try {
    await customElements.whenDefined(tag);
  } finally {
    probe.remove();
  }
}

async function load(hass, host) {
  if (!has(SELECTOR) && !has("partial-panel-resolver")) return;
  if (!has(SELECTOR)) await loadConfigPage();
  if (!has(ENTITY)) await loadSelector(hass, host, ENTITY, { entity: {} });
  if (!has(AREA)) await loadSelector(hass, host, AREA, { area: {} });
}

// Settles once the pickers can draw, or after a few seconds without them. It
// never rejects. A failed load is tried again on the next call.

export function loadPickers(hass, host) {
  loading ||= Promise.race([load(hass, host), new Promise((resolve) => setTimeout(resolve, WAIT_MS))]).catch((err) => {
    loading = null;
    console.warn("House Plan: Home Assistant's pickers did not load", err);
  });
  return loading;
}

// Hands a new `hass` to the pickers on screen.

export function refreshPickers(root, hass) {
  for (const el of root.querySelectorAll(SELECTOR)) el.hass = hass;
}

export function entityName(hass, id) {
  return hass?.states?.[id]?.attributes?.friendly_name || id;
}

function selector(hass, spec, value, label, onChange) {
  const el = h(SELECTOR, { class: "picker", "aria-label": label });
  el.hass = hass;
  el.selector = spec;
  el.required = false;
  el.value = value || undefined;
  el.addEventListener("value-changed", (ev) => {
    ev.stopPropagation();
    const next = ev.detail.value ?? "";
    el.value = next || undefined;
    onChange(next || null);
  });
  return el;
}

// One entity. `onChange` gets an id or null.

export function entityPicker({ hass, value, domains, label, onChange }) {
  if (has(ENTITY)) return selector(hass, { entity: domains?.length ? { filter: { domain: domains } } : {} }, value, label, onChange);
  const id = `entities-${++serial}`;
  const ids = Object.keys(hass?.states || {}).filter((e) => !domains?.length || domains.includes(e.split(".")[0]));
  return h(
    "span",
    { class: "picker" },
    h("input", {
      type: "text",
      value: value || "",
      list: id,
      "aria-label": label,
      placeholder: "domain.object_id",
      onchange: (ev) => onChange(ev.target.value.trim() || null),
    }),
    h("datalist", { id }, ids.map((e) => option(e, entityName(hass, e)))),
  );
}

// One area. `onChange` gets an area id or null.

export function areaPicker({ hass, value, label, onChange }) {
  if (has(AREA)) return selector(hass, { area: {} }, value, label, onChange);
  const areas = Object.values(hass?.areas || {}).sort((a, b) => a.name.localeCompare(b.name));
  const known = areas.some((a) => a.area_id === value);
  return h(
    "select",
    { class: "picker", "aria-label": label, onchange: (ev) => onChange(ev.target.value || null) },
    option("", "No area", !value),
    value && !known ? option(value, value, true) : null,
    areas.map((a) => option(a.area_id, a.name, a.area_id === value)),
  );
}

// One Home Assistant floor, as a plain list.

export function floorPicker({ hass, value, label, onChange }) {
  const floors = Object.values(hass?.floors || {}).sort((a, b) => (a.level ?? 0) - (b.level ?? 0));
  const known = floors.some((f) => f.floor_id === value);
  return h(
    "select",
    { class: "picker", "aria-label": label, onchange: (ev) => onChange(ev.target.value || null) },
    option("", "Not linked", !value),
    value && !known ? option(value, value, true) : null,
    floors.map((f) => option(f.floor_id, f.name, f.floor_id === value)),
  );
}
