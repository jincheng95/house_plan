// Small DOM helpers. Views build plain elements with `h` and redraw by
// replacing their own children.

const PROPS = new Set([
  "value",
  "checked",
  "disabled",
  "selected",
  "min",
  "max",
  "step",
  "open",
  "indeterminate",
  "multiple",
  "readOnly",
  "hidden",
]);
const SVG_NS = "http://www.w3.org/2000/svg";

function setProps(el, props, direct) {
  for (const [key, value] of Object.entries(props || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === "class") el.setAttribute("class", value);
    else if (key.startsWith("on") && typeof value === "function") el.addEventListener(key.slice(2), value);
    else if (direct && PROPS.has(key)) el[key] = value;
    else el.setAttribute(key, value === true ? "" : String(value));
  }
}

export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  setProps(el, props, true);
  return append(el, children);
}

// An SVG element; attributes are set as written.

export function s(tag, props, ...children) {
  const el = document.createElementNS(SVG_NS, tag);
  setProps(el, props, false);
  return append(el, children);
}

export function append(el, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : String(child));
  }
  return el;
}

export function replace(el, ...children) {
  el.replaceChildren();
  return append(el, children);
}

export function debounce(fn, ms) {
  let timer = null;
  const run = (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
  run.cancel = () => clearTimeout(timer);
  return run;
}

export function fire(el, type, detail) {
  el.dispatchEvent(new CustomEvent(type, { detail, bubbles: true, composed: true }));
}

export function icon(name) {
  return h("ha-icon", { icon: name, "aria-hidden": "true" });
}

// `props.icon` adds an icon before the text.

export function button(text, onclick, variant = "", { icon: name = null, ...props } = {}) {
  return h("button", { class: `btn ${variant}`.trim(), type: "button", onclick, ...props }, name ? icon(name) : null, text);
}

// A round button that shows only an icon. `label` names it for screen readers and the tooltip.

export function iconButton(name, label, onclick, { class: extra = "", ...props } = {}) {
  const attrs = { class: `icon-button ${extra}`.trim(), type: "button", "aria-label": label, title: label, onclick, ...props };
  return h("button", attrs, icon(name));
}

export function option(value, text, selected) {
  return h("option", { value, selected: selected === true }, text ?? value);
}

export function select(values, current, onchange, props = {}) {
  return h(
    "select",
    { ...props, onchange: (ev) => onchange(ev.target.value) },
    values.map((v) => (typeof v === "object" ? option(v.value, v.text, v.value === current) : option(v, v, v === current))),
  );
}

export function field(label, control, help) {
  return h("label", { class: "field" }, h("span", { class: "field-label" }, label), control, help ? h("span", { class: "help" }, help) : null);
}

export function checkbox(checked, onchange, label, props = {}) {
  const input = h("input", { type: "checkbox", class: "toggle", checked, onchange: (ev) => onchange(ev.target.checked), ...props });
  return h("label", { class: "switch" }, input, h("span", null, label));
}

// A length typed in the user's units, with the unit named beside it.
//
// `ctx` gives `field(mm, unit) -> { text, suffix }` and `parse(text, unit)`.
// `unit` is `mm` or `m`: how the value is shown and how a bare number is
// read. `empty` allows a blank value, committed as null. `min` and `max` are
// millimetres.

export function lengthField(ctx, key, label, mm, commit, options = {}) {
  const { unit = "mm", min = null, max = null, empty = false, help = null, placeholder = null } = options;
  const shown = ctx.field(mm, unit);
  const written = (value) => `${ctx.field(value, unit).text} ${shown.suffix}`;
  const error = h("span", { class: "field-error", hidden: true });
  const problem = (raw, value) => {
    if (raw === "" && empty) return "";
    if (value === null) return `Type a length, such as ${written(unit === "m" ? 2440 : 600)}.`;
    if (min !== null && value < min) return `Use ${written(min)} or more.`;
    if (max !== null && value > max) return `Use ${written(max)} or less.`;
    return "";
  };
  const input = h("input", {
    type: "text",
    class: "length",
    "data-key": key,
    inputmode: "text",
    value: shown.text,
    placeholder,
    onchange: () => {
      const raw = input.value.trim();
      const value = raw === "" ? null : ctx.parse(raw, unit);
      const bad = problem(raw, value);
      input.classList.toggle("invalid-input", Boolean(bad));
      input.setAttribute("aria-invalid", String(Boolean(bad)));
      error.hidden = !bad;
      error.textContent = bad;
      if (!bad) commit(value);
    },
  });
  return h(
    "label",
    { class: "field" },
    h("span", { class: "field-label" }, label),
    h("span", { class: "with-unit" }, input, h("span", { class: "unit" }, shown.suffix)),
    error,
    help ? h("span", { class: "help" }, help) : null,
  );
}

export function errorBox(messages, kind = "error") {
  const list = (Array.isArray(messages) ? messages : [messages]).filter(Boolean);
  if (!list.length) return null;
  const body = list.length === 1 ? list[0] : h("ul", null, list.map((m) => h("li", null, m)));
  return h("div", { class: `banner ${kind}`, role: kind === "error" ? "alert" : "status" }, body);
}

export function download(name, text, type = "application/json") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = h("a", { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// True while the user types in a field, so single-key shortcuts stay out of the way.

export function typing(ev) {
  const el = ev.composedPath?.()[0] || ev.target;
  if (!el?.tagName) return false;
  const tag = el.tagName.toLowerCase();
  return tag === "input" || tag === "textarea" || tag === "select" || el.isContentEditable || tag.startsWith("ha-");
}
