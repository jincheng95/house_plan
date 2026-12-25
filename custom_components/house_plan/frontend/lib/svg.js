// SVG element factory for the renderers and the symbols.

const NS = "http://www.w3.org/2000/svg";

// Numbers keep two decimals, which is finer than a millimetre needs.
export function num(value) {
  return Math.round(value * 100) / 100;
}

export function s(tag, attrs, ...children) {
  const el = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value === undefined || value === null || value === false) continue;
    el.setAttribute(key, typeof value === "number" ? num(value) : value);
  }
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    el.append(typeof child === "number" ? String(child) : child);
  }
  return el;
}

// The same factory under its full name, for the views.

export function g(attrs, ...children) {
  return s("g", typeof attrs === "string" ? { class: attrs } : attrs, ...children);
}

// Points as an SVG path through straight lines.
export function polyPath(points, closed = true) {
  if (!points.length) return "";
  const body = points.map((p, i) => `${i ? "L" : "M"}${num(p[0])} ${num(p[1])}`).join(" ");
  return closed ? `${body} Z` : body;
}

let counter = 0;

// A document-wide unique id for gradients and clip paths.
export function uid(prefix) {
  counter += 1;
  return `hp-${prefix}-${counter}`;
}
