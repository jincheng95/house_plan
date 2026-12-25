// Decides whether a key press belongs to the workspace. The panel listens on
// the window, ahead of Home Assistant's own single-key shortcuts, so a press
// counts wherever the focus is, except in a text field or a dialog.

const NOT_TEXT = new Set(["checkbox", "radio", "button", "submit", "reset", "range", "color", "file", "image"]);
const TEXT_ROLES = new Set(["textbox", "searchbox", "combobox", "listbox", "option"]);
const PRESSABLE = new Set(["button", "a", "summary", "input"]);

const tagOf = (el) => (el?.tagName || "").toLowerCase();
const roleOf = (el) => el?.getAttribute?.("role") || "";
const pathOf = (ev) => ev.composedPath?.() || (ev.target ? [ev.target] : []);

// True while the user types in a field or works a picker.

export function typing(ev) {
  const path = pathOf(ev);
  const [el] = path;
  const tag = tagOf(el);
  if (tag === "input") return !NOT_TEXT.has((el.type || "text").toLowerCase());
  if (tag === "textarea" || tag === "select" || el?.isContentEditable || TEXT_ROLES.has(roleOf(el))) return true;
  return path.some((node) => tagOf(node) === "ha-selector");
}

// True when the press happens inside a dialog, the panel's own or one of
// Home Assistant's.

export function inDialog(ev) {
  return pathOf(ev).some((node) => /(^|-)dialog($|-)|quick-bar/.test(tagOf(node)) || /dialog$/.test(roleOf(node)));
}

// What has the focus: `text`, `dialog`, `canvas`, `device` (a drawn device),
// `control` (a button or a link) or `page`.

export function keyPlace(ev, isCanvas = () => false) {
  if (inDialog(ev)) return "dialog";
  if (typing(ev)) return "text";
  const path = pathOf(ev);
  if (isCanvas(path[0])) return "canvas";
  for (const node of path) {
    if (roleOf(node) === "button" && node.getAttribute?.("data-id")) return "device";
    if (PRESSABLE.has(tagOf(node)) || ["button", "tab", "menuitem", "link", "slider"].includes(roleOf(node))) return "control";
  }
  return "page";
}

// Keys that work the focused control itself.

const CONTROL_KEYS = new Set(["Enter", " ", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "Tab"]);

// True when the workspace may use the key with the focus where it is.

export function mayUse(ev, place) {
  if (place === "text" || place === "dialog") return false;
  if (place === "control") return !CONTROL_KEYS.has(ev.key);
  if (place === "device") return !CONTROL_KEYS.has(ev.key) && ev.key !== "Escape";
  return true;
}
