// Symbol registry. A catalogue kind names its symbol, and an unknown name
// falls back to a labelled box. An item whose `model` is in the catalogue's
// list of models takes that model's drawings in place of the kind's. Products
// and their drawings are the house's own and load from outside this package.
// A model from a furniture pack carries its `parts` and is drawn from them.
//
// Every symbol answers three calls. All take `(item, state, env)` and return
// one SVG group in millimetres:
//   top    the plan view, centred on 0,0 and unrotated
//   solid  the 3D body, drawn through `env.P` (see iso.js)
//   thumb  the palette picture. It fits a square of the item's longer
//          footprint side and shows no reach, such as a camera's view
//
// A symbol module gives `top` and `solid`, and `thumb` where `top` makes a
// poor picture. `face: true` says that `top` is the device's front, drawn
// width by height, because its true plan view is a sliver. A symbol without
// a `solid` is a thin slab that carries its plan view. That suits rugs and
// floor vents and nothing taller.

import { s, g } from "../lib/svg.js";
import * as kit from "./kit.js";
import * as iso from "./iso.js";
import * as bodies from "./bodies.js";
import * as shared from "./shared.js";
import * as lighting from "./lighting.js";
import * as controls from "./controls.js";
import * as sensors from "./sensors.js";
import * as climate from "./climate.js";
import * as media from "./media.js";
import * as appliances from "./appliances.js";
import * as furniture from "./furniture.js";
import * as fixtures from "./fixtures.js";
import * as structure from "./structure.js";
import { packDrawing } from "./pack.js";

const SYMBOLS = {
  ...lighting, ...controls, ...sensors, ...climate, ...media, ...appliances, ...furniture, ...fixtures, ...structure,
  box: furniture.box_symbol,
};

export const SYMBOL_NAMES = Object.keys(SYMBOLS).filter((name) => name !== "box_symbol");

const { centredRect, text } = kit;
const { build, onTop } = iso;

// The helpers a product drawing is built from.
export const TOOLKIT = { ...kit, ...iso, ...bodies, ...shared };

const models = {};
const loaded = new Map();

// Adds product drawings by name: `{ name: { top, solid } }`.
export function addDrawings(drawings) {
  Object.assign(models, drawings);
}

export const drawingNames = () => Object.keys(models);

// Loads the house's drawings from `url`, a module whose default export takes
// the toolkit and returns drawings by name. A module that fails to load
// leaves every product with its kind's drawing.
export function loadDrawings(url) {
  if (!url) return Promise.resolve();
  if (!loaded.has(url)) {
    loaded.set(
      url,
      import(url)
        .then((module) => addDrawings(module.default(TOOLKIT)))
        .catch((err) => console.warn("House Plan could not load the product drawings.", err)),
    );
  }
  return loaded.get(url);
}

function kindOf(kindId, catalogue) {
  if (catalogue && catalogue.byId) return catalogue.byId[kindId] || null;
  return ((catalogue && catalogue.kinds) || []).find((k) => k.id === kindId) || null;
}

const plain = (name) => String(name || "").trim().toLowerCase();

// The catalogue's entry for a product, or null. `kindId` must match too: a
// bulb's model says nothing about the lamp that holds it.
export function modelFor(kindId, model, catalogue) {
  const name = plain(model);
  if (!name) return null;
  return ((catalogue && catalogue.models) || []).find((m) => m.kind === kindId && m.names.some((n) => plain(n) === name)) || null;
}

function fallback(label) {
  return {
    top(item, state, env) {
      const [w, d] = item.size;
      return g(null, centredRect(w, d, 12, "hp-b hp-dash"), text(label, 0, 0, env));
    },
    solid: furniture.box_symbol.solid,
  };
}

// A slab as thick as the item, with its plan view on top.
function slab(symbol) {
  return (item, state, env) => {
    const [w, d, h] = item.size;
    const b = build(env);
    if (h > 5) b.box([-w / 2, -d / 2, 0], [w / 2, d / 2, h], "hp-b");
    return b.done(onTop(env, h, symbol.top(item, state, env)));
  };
}

// The scale that fits a face-on drawing into the square a tile shows.
function faceScale([w, d, h]) {
  return Math.max(w, d) / Math.max(w, d, h);
}

// Adds the state classes to a kind's drawings and picks the model's own.
function wrap(symbol, kindId, catalogue) {
  const group = (state, env, node) => s("g", { class: `hp-sym${state.available ? "" : " hp-unavail"}${env.selected ? " hp-selected" : ""}` }, node);
  const drawing = (item) => {
    const model = item.model ? modelFor(kindId, item.model, catalogue) : null;
    const own = model && (models[model.drawing] || (model.parts ? packDrawing(model) : null));
    return { ...symbol, ...(own || {}) };
  };

  return {
    top: (item, state, env = {}) => group(state, env, drawing(item).top(item, state, { scale: 0.1, ...env })),

    solid(item, state, env) {
      const own = drawing(item);
      return group(state, env, (own.solid || slab(own))(item, state, env));
    },

    thumb(item, state, env = {}) {
      const own = drawing(item);
      const bare = { scale: 0.1, ...env, overlays: false };
      if (own.thumb) return group(state, env, own.thumb(item, state, bare));
      const node = own.top(item, state, bare);
      return group(state, env, own.face ? g({ transform: `scale(${faceScale(item.size).toFixed(3)})` }, node) : node);
    },

    // True for a kind with a body of its own, false for a slab.
    body: Boolean(symbol.solid),
  };
}

const caches = new WeakMap();
const NO_CATALOGUE = {};

export function symbolFor(kindId, catalogue) {
  const owner = catalogue || NO_CATALOGUE;
  if (!caches.has(owner)) caches.set(owner, new Map());
  const cache = caches.get(owner);
  if (!cache.has(kindId)) {
    const kind = kindOf(kindId, catalogue);
    cache.set(kindId, wrap((kind && SYMBOLS[kind.symbol]) || fallback(kind ? kind.label : String(kindId || "?")), kindId, catalogue));
  }
  return cache.get(kindId);
}
