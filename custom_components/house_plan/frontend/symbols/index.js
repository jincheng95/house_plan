// Symbol registry. A catalogue kind names its symbol; an unknown name falls
// back to a labelled box.

import { s, g } from "../lib/svg.js";
import { centredRect, text } from "./kit.js";
import * as lighting from "./lighting.js";
import * as controls from "./controls.js";
import * as sensors from "./sensors.js";
import * as climate from "./climate.js";
import * as media from "./media.js";
import * as appliances from "./appliances.js";
import * as furniture from "./furniture.js";
import * as fixtures from "./fixtures.js";
import * as structure from "./structure.js";

const SYMBOLS = {
  ...lighting, ...controls, ...sensors, ...climate, ...media, ...appliances, ...furniture, ...fixtures, ...structure,
  box: furniture.box_symbol,
};

export const SYMBOL_NAMES = Object.keys(SYMBOLS).filter((name) => name !== "box_symbol");

function kindOf(kindId, catalogue) {
  if (catalogue && catalogue.byId) return catalogue.byId[kindId] || null;
  return ((catalogue && catalogue.kinds) || []).find((k) => k.id === kindId) || null;
}

function fallback(label) {
  return {
    top(item, state, env) {
      const [w, d] = item.size;
      return g(null, centredRect(w, d, 12, "hp-b hp-dash"), text(label, 0, 0, env));
    },
  };
}

// Wraps a drawing so every symbol carries the same state classes. `face`
// marks a wall device whose drawing is its front, not its plan view.
function wrap(symbol) {
  const classes = (state, env) => `hp-sym${state.available ? "" : " hp-unavail"}${env && env.selected ? " hp-selected" : ""}`;
  const out = {
    top: (item, state, env = {}) => s("g", { class: classes(state, env) }, symbol.top(item, state, { scale: 0.1, ...env })),
  };
  if (symbol.face) out.face = true;
  if (symbol.iso) out.iso = (item, state, env) => s("g", { class: classes(state, env) }, symbol.iso(item, state, env));
  return out;
}

const cache = new Map();

export function symbolFor(kindId, catalogue) {
  const kind = kindOf(kindId, catalogue);
  const name = kind ? kind.symbol : null;
  const key = name && SYMBOLS[name] ? name : `?${kind ? kind.label : kindId}`;
  if (!cache.has(key)) cache.set(key, wrap(SYMBOLS[name] || fallback(kind ? kind.label : String(kindId || "?"))));
  return cache.get(key);
}
