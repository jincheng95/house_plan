// Panel stylesheet. Theme variables only: HA variables first, then
// --md-sys-* where HA has none. Washes mix a state colour into the card
// background and keep text on --primary-text-color.

export const STYLES = `
:host {
  display: flex; flex-direction: column;
  height: 100vh; height: 100dvh;
  background: var(--primary-background-color);
  color: var(--primary-text-color);
  font-family: var(--ha-font-family-body, var(--paper-font-body1_-_font-family, inherit));
  font-size: var(--ha-font-size-m);
  line-height: var(--ha-line-height-normal);
  --hp-gap: var(--ha-space-4);
  --hp-radius: var(--ha-border-radius-md);
  --hp-card: var(--ha-card-background, var(--card-background-color));
  --hp-ink-primary: color-mix(in srgb, var(--primary-color) 45%, var(--primary-text-color));
  --hp-hover: color-mix(in srgb, var(--primary-text-color) 8%, var(--hp-card));
  --hp-wash-primary: color-mix(in srgb, var(--primary-color) 18%, var(--hp-card));
  --hp-wash-warning: color-mix(in srgb, var(--warning-color) 22%, var(--hp-card));
  --hp-wash-error: color-mix(in srgb, var(--error-color) 18%, var(--hp-card));
  --hp-wash-success: color-mix(in srgb, var(--success-color) 18%, var(--hp-card));
  --hp-ink-error: color-mix(in srgb, var(--error-color) 55%, var(--primary-text-color));
  --hp-mono: var(--ha-font-family-code, monospace);
  --hp-target: var(--ha-space-10);
  --hp-guide: var(--accent-color, var(--primary-color));
}
* { box-sizing: border-box; }
[hidden] { display: none !important; }

/* --- Shell --- */

.toolbar {
  flex: none; z-index: 2;
  display: flex; align-items: center; gap: var(--ha-space-1);
  height: var(--header-height, 56px);
  padding: 0 var(--ha-space-3);
  background: var(--app-header-background-color);
  color: var(--app-header-text-color);
  border-bottom: var(--app-header-border-bottom, none);
}
.toolbar .title {
  font-size: var(--ha-font-size-xl); font-weight: var(--ha-font-weight-normal); flex: 1; min-width: 0;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding-left: var(--ha-space-1);
}
.save-status {
  font-size: var(--ha-font-size-s); opacity: 0.85; white-space: nowrap; overflow: hidden;
  text-overflow: ellipsis; min-width: 0; flex: 0 1 auto; padding: 0 var(--ha-space-2);
}
.save-status.problem { opacity: 1; font-weight: var(--ha-font-weight-medium); }
:host([narrow]) .save-status:not(.problem) { display: none; }
:host([narrow]) .save-status.problem { max-width: 9em; }

.icon-button {
  display: inline-flex; align-items: center; justify-content: center; flex: none;
  width: var(--hp-target); height: var(--hp-target); padding: 0;
  border: none; border-radius: var(--md-sys-shape-corner-full, var(--ha-border-radius-circle));
  background: none; color: inherit; cursor: pointer;
  --mdc-icon-size: var(--ha-space-6);
}
.icon-button:hover:not(:disabled) { background: color-mix(in srgb, currentColor 14%, var(--hp-card) 0%); }
:host(:not([narrow])) .menu-button { display: none; }

.tabs {
  flex: none; z-index: 1;
  display: flex; gap: var(--ha-space-1); overflow-x: auto;
  padding: 0 var(--ha-space-2);
  background: var(--hp-card);
  border-bottom: 1px solid var(--divider-color);
  scrollbar-width: none;
}
.tab {
  flex: none; border: none; background: none; cursor: pointer;
  padding: var(--ha-space-3) var(--ha-space-4); min-height: var(--hp-target);
  color: var(--secondary-text-color);
  font: inherit; font-weight: var(--ha-font-weight-medium);
  border-bottom: 2px solid var(--hp-card);
}
.tab[aria-selected="true"] { color: var(--hp-ink-primary); border-bottom-color: var(--primary-color); }
.tab:hover { background: var(--hp-hover); }
:host([narrow]) .tab { padding-inline: var(--ha-space-2); flex: 1 0 auto; text-align: center; }

.content { flex: 1; min-height: 0; overflow: auto; }
.content.wide { overflow: hidden; display: flex; }
.content.wide > * { flex: 1; min-width: 0; min-height: 0; }
.page { padding: var(--hp-gap); max-width: 1100px; margin: 0 auto; }
:host([narrow]) .page { padding: var(--ha-space-2); }
.loading { padding: var(--ha-space-6); text-align: center; color: var(--secondary-text-color); }

/* --- Common parts --- */

.card {
  background: var(--hp-card);
  border-radius: var(--ha-card-border-radius, var(--hp-radius));
  box-shadow: var(--ha-card-box-shadow, none);
  border: var(--ha-card-border-width, 1px) solid var(--ha-card-border-color, var(--divider-color));
  padding: var(--ha-space-4);
  margin-bottom: var(--hp-gap);
}
h2, h3 { margin: 0 0 var(--ha-space-3); font-weight: var(--ha-font-weight-medium); }
h2 { font-size: var(--ha-font-size-l); }
h3 { font-size: var(--ha-font-size-m); margin-top: var(--ha-space-4); }
p { margin: 0 0 var(--ha-space-3); }
.muted, .help { color: var(--secondary-text-color); font-size: var(--ha-font-size-s); }
.help { display: block; margin-top: var(--ha-space-1); }

.row { display: flex; flex-wrap: wrap; align-items: center; gap: var(--ha-space-2); }
.row.spread { justify-content: space-between; }
.row.tight { flex-wrap: nowrap; }
.row.bottom { align-items: flex-end; }
.row.bottom > .field { margin-bottom: 0; }
.row.bottom { margin-bottom: var(--ha-space-3); }
.grow { flex: 1; min-width: 0; }
.grid { display: grid; gap: var(--ha-space-3); grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); }
.stack > * + * { margin-top: var(--ha-space-3); }

.field { display: block; margin-bottom: var(--ha-space-3); min-width: 0; }
.field-label { display: block; font-size: var(--ha-font-size-s); color: var(--secondary-text-color); margin-bottom: var(--ha-space-1); }
input[type="text"], input[type="number"], input[type="search"], select, textarea {
  font: inherit; color: var(--primary-text-color);
  background: var(--input-fill-color, var(--secondary-background-color));
  border: 1px solid var(--input-idle-line-color, var(--divider-color));
  border-radius: var(--ha-border-radius-sm);
  padding: var(--ha-space-2) var(--ha-space-3);
  min-height: var(--hp-target);
  width: 100%; max-width: 100%;
}
input[type="file"] { font: inherit; color: inherit; max-width: 100%; min-height: var(--hp-target); }
input:focus-visible, select:focus-visible, textarea:focus-visible, button:focus-visible, .canvas:focus-visible {
  outline: 2px solid var(--primary-color); outline-offset: 1px;
}
.toolbar button:focus-visible { outline-color: currentColor; }
textarea { resize: vertical; }
textarea.paste { font-family: var(--hp-mono); font-size: var(--ha-font-size-s); }
.invalid-input { border-color: var(--error-color) !important; }
.field-error { display: block; color: var(--hp-ink-error); font-size: var(--ha-font-size-s); margin-top: var(--ha-space-1); }
.picker { display: block; width: 100%; }

button.btn {
  display: inline-flex; align-items: center; justify-content: center; gap: var(--ha-space-1);
  font: inherit; font-weight: var(--ha-font-weight-medium);
  border-radius: var(--ha-border-radius-pill, var(--md-sys-shape-corner-full));
  padding: var(--ha-space-2) var(--ha-space-4);
  min-height: var(--hp-target);
  cursor: pointer;
  border: 1px solid var(--divider-color);
  background: var(--hp-card); color: var(--primary-text-color);
  --mdc-icon-size: var(--ha-space-5);
}
button.btn:hover:not(:disabled) { background: var(--hp-hover); }
button.btn.primary { background: var(--primary-color); color: var(--text-primary-color); border-color: var(--primary-color); }
button.btn.primary:hover:not(:disabled) { background: color-mix(in srgb, var(--primary-color) 88%, var(--primary-text-color)); }
button.btn.danger { color: var(--hp-ink-error); border-color: color-mix(in srgb, var(--error-color) 50%, var(--divider-color)); }
button.btn.small { padding: var(--ha-space-1) var(--ha-space-3); font-size: var(--ha-font-size-s); }
button:disabled { opacity: 0.5; cursor: default; }
.toolbar button.btn.save {
  position: relative; margin-left: var(--ha-space-1);
  background: var(--app-header-text-color); color: var(--app-header-background-color); border-color: var(--app-header-text-color);
}
.toolbar button.btn.save:disabled {
  opacity: 1; background: none; color: var(--app-header-text-color);
  border-color: color-mix(in srgb, var(--app-header-text-color) 55%, transparent);
}
:host([narrow]) .toolbar button.btn.save.dirty::after {
  content: ""; position: absolute; top: calc(var(--ha-space-1) * -1); right: calc(var(--ha-space-1) * -1);
  width: var(--ha-space-3); height: var(--ha-space-3); border-radius: var(--ha-border-radius-circle, 50%);
  background: var(--warning-color); border: 2px solid var(--app-header-background-color);
}
button.btn.outline {
  background: none; color: var(--hp-ink-primary);
  border-color: color-mix(in srgb, var(--primary-color) 60%, var(--divider-color));
}

.banner {
  border-radius: var(--hp-radius); padding: var(--ha-space-3) var(--ha-space-4);
  margin-bottom: var(--ha-space-3); color: var(--primary-text-color); overflow-wrap: anywhere;
}
.banner ul { margin: 0; padding-left: var(--ha-space-5); }
.banner.error { background: var(--hp-wash-error); border-left: 4px solid var(--error-color); }
.banner.warning { background: var(--hp-wash-warning); border-left: 4px solid var(--warning-color); }
.banner.success { background: var(--hp-wash-success); border-left: 4px solid var(--success-color); }

.chip {
  display: inline-flex; align-items: center; gap: var(--ha-space-1);
  padding: 0 var(--ha-space-2); min-height: var(--ha-space-6);
  border-radius: var(--ha-border-radius-pill, var(--md-sys-shape-corner-full));
  font-size: var(--ha-font-size-xs); font-weight: var(--ha-font-weight-medium);
  background: var(--hp-hover); color: var(--primary-text-color); white-space: nowrap;
}
.chip.primary { background: var(--hp-wash-primary); }

.list { list-style: none; margin: 0; padding: 0; }
.list-item {
  display: flex; align-items: center; gap: var(--ha-space-2);
  width: 100%; min-height: var(--hp-target); text-align: left; font: inherit; color: inherit;
  padding: var(--ha-space-2) var(--ha-space-3);
  border: none; border-radius: var(--ha-border-radius-sm);
  background: none; cursor: pointer;
}
.list-item:hover { background: var(--hp-hover); }
.group-title {
  margin: var(--ha-space-4) 0 var(--ha-space-2); font-size: var(--ha-font-size-xs);
  font-weight: var(--ha-font-weight-bold); color: var(--secondary-text-color); text-transform: uppercase;
  letter-spacing: 0.06em;
}

.switch { display: inline-flex; align-items: center; gap: var(--ha-space-2); cursor: pointer; min-height: var(--hp-target); }
input.toggle {
  appearance: none; -webkit-appearance: none; margin: 0; flex: none; cursor: pointer;
  width: var(--ha-space-9); height: var(--ha-space-5);
  border-radius: var(--ha-border-radius-pill, var(--md-sys-shape-corner-full));
  background-color: var(--switch-unchecked-track-color, var(--disabled-text-color));
  background-image: radial-gradient(
    circle calc(var(--ha-space-2) - 1px) at calc(var(--ha-space-5) / 2) 50%,
    var(--switch-unchecked-button-color, var(--hp-card)) 98%,
    var(--switch-unchecked-track-color, var(--disabled-text-color))
  );
  transition: background-color 0.15s;
}
input.toggle:checked {
  background-color: var(--switch-checked-track-color, var(--primary-color));
  background-image: radial-gradient(
    circle calc(var(--ha-space-2) - 1px) at calc(100% - var(--ha-space-5) / 2) 50%,
    var(--switch-checked-button-color, var(--text-primary-color)) 98%,
    var(--switch-checked-track-color, var(--primary-color))
  );
}
input.toggle:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; }

.segments {
  display: inline-flex; align-items: center; gap: var(--ha-space-1); padding: var(--ha-space-1);
  border-radius: var(--ha-border-radius-pill, var(--md-sys-shape-corner-full));
  background: var(--hp-hover);
}
.segments.flush { flex-wrap: wrap; border-radius: var(--ha-border-radius-lg, var(--hp-radius)); }
.segment {
  border: none; background: none; cursor: pointer;
  font: inherit; font-weight: var(--ha-font-weight-medium); color: var(--secondary-text-color);
  padding: var(--ha-space-1) var(--ha-space-4); min-height: var(--hp-target);
  border-radius: var(--ha-border-radius-pill, var(--md-sys-shape-corner-full));
}
.segment[aria-pressed="true"] { background: var(--hp-card); color: var(--hp-ink-primary); }

.icon-box {
  display: inline-flex; align-items: center; justify-content: center; flex: none; width: var(--ha-space-6);
  height: var(--ha-space-6); color: var(--secondary-text-color); --mdc-icon-size: var(--ha-space-6);
}

.dialog {
  padding: var(--ha-space-5); border: none;
  width: min(520px, calc(100vw - var(--ha-space-8)));
  border-radius: var(--ha-card-border-radius, var(--hp-radius));
  background: var(--hp-card); color: var(--primary-text-color);
  box-shadow: var(--ha-box-shadow-l, none);
}
.dialog::backdrop { background: color-mix(in srgb, var(--primary-text-color) 55%, transparent); }
:host([dark]) .dialog::backdrop { background: color-mix(in srgb, var(--primary-background-color) 72%, transparent); }
.keys-list { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: var(--ha-space-2) var(--ha-space-4); margin: 0 0 var(--ha-space-4); }
.keys-list dt { font-family: var(--hp-mono); font-size: var(--ha-font-size-s); white-space: nowrap; }
.keys-list dd { margin: 0; color: var(--secondary-text-color); }
.dialog-title { font-size: var(--ha-font-size-l); }
.dialog-actions { justify-content: flex-end; }

.toast {
  position: fixed; left: 50%; bottom: var(--ha-space-6); transform: translateX(-50%);
  z-index: 10; max-width: min(90vw, 560px);
  padding: var(--ha-space-3) var(--ha-space-4);
  border-radius: var(--hp-radius);
  background: var(--md-sys-color-inverse-surface, var(--primary-text-color));
  color: var(--md-sys-color-inverse-on-surface, var(--primary-background-color));
  box-shadow: var(--ha-box-shadow-m, none);
  display: flex; align-items: center; gap: var(--ha-space-3);
}
.toast button.btn { flex: none; background: none; color: inherit; border-color: currentColor; }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }

.with-unit { display: flex; align-items: center; gap: var(--ha-space-1); }
.with-unit input { flex: 1; min-width: 0; padding-inline: var(--ha-space-2); font-variant-numeric: tabular-nums; }
.triple .with-unit input { padding-inline: var(--ha-space-1); }
.unit { flex: none; color: var(--secondary-text-color); font-size: var(--ha-font-size-s); white-space: nowrap; }
.advanced { border-top: 1px solid var(--divider-color); margin-top: var(--ha-space-3); }
.advanced > summary { cursor: pointer; padding: var(--ha-space-3) 0; font-weight: var(--ha-font-weight-medium); color: var(--secondary-text-color); }
.advanced > .side-section:first-of-type { border-top: none; margin-top: 0; }

/* --- Plan editor --- */

.editor { flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; }
.floorbar {
  flex: none; display: flex; flex-wrap: wrap; align-items: center; gap: var(--ha-space-2);
  padding: var(--ha-space-2) var(--ha-space-3);
  background: var(--hp-card); border-bottom: 1px solid var(--divider-color);
}
.view-buttons {
  position: absolute; top: var(--ha-space-2); right: var(--ha-space-2); display: flex;
  background: var(--hp-card); border: 1px solid var(--divider-color);
  border-radius: var(--ha-border-radius-pill, var(--md-sys-shape-corner-full));
}
.toggle-button[aria-pressed="true"] { background: var(--hp-wash-primary); color: var(--hp-ink-primary); }
.workspace { flex: 1; min-height: 0; display: grid; grid-template-columns: auto minmax(0, 1fr) minmax(280px, 340px); }

.rail-wrap { position: relative; display: flex; min-height: 0; min-width: 0; }
.rail-cue { position: absolute; top: 0; bottom: 0; height: auto; width: var(--ha-space-8); border-radius: 0; color: var(--primary-text-color); }
.rail-cue.start { left: 0; background: linear-gradient(to right, var(--hp-card) 55%, transparent); justify-content: flex-start; }
.rail-cue.end { right: 0; background: linear-gradient(to left, var(--hp-card) 55%, transparent); justify-content: flex-end; }
.rail-cue:hover:not(:disabled) { background-color: transparent; }
.tool.keys { margin-top: auto; }
.rail {
  flex: 1; min-width: 0;
  display: flex; flex-direction: column; gap: var(--ha-space-1);
  padding: var(--ha-space-2); overflow: auto; scrollbar-width: none;
  background: var(--hp-card); border-right: 1px solid var(--divider-color);
}
.tool {
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; flex: none;
  width: calc(var(--hp-target) + var(--ha-space-4)); min-height: calc(var(--hp-target) + var(--ha-space-2));
  border: none; border-radius: var(--hp-radius); background: none; cursor: pointer;
  color: var(--secondary-text-color); font: inherit; font-size: var(--ha-font-size-xs);
  --mdc-icon-size: var(--ha-space-6);
}
.tool:hover { background: var(--hp-hover); }
.tool[aria-pressed="true"] { background: var(--hp-wash-primary); color: var(--hp-ink-primary); }
.tool-name { line-height: 1.2; white-space: nowrap; }

.stage { position: relative; min-width: 0; min-height: 0; overflow: hidden; background: var(--primary-background-color); }
.canvas { display: block; width: 100%; height: 100%; touch-action: none; user-select: none; -webkit-user-select: none; cursor: crosshair; }
.canvas:focus-visible { outline-offset: -2px; }
.canvas[data-tool="select"] { cursor: grab; }
.canvas[data-tool="select"] [data-type] { cursor: pointer; }
.stage-hint {
  position: absolute; left: var(--ha-space-2); bottom: var(--ha-space-2); max-width: calc(100% - var(--ha-space-4));
  padding: var(--ha-space-1) var(--ha-space-3); border-radius: var(--hp-radius);
  background: var(--hp-card); border: 1px solid var(--divider-color);
  color: var(--secondary-text-color); font-size: var(--ha-font-size-s); pointer-events: none;
}
.stage-warning {
  position: absolute; left: var(--ha-space-2); top: var(--ha-space-2); max-width: calc(100% - 14rem);
  padding: var(--ha-space-2) var(--ha-space-3); border-radius: var(--hp-radius);
  background: var(--hp-wash-warning); border-left: 4px solid var(--warning-color);
  font-size: var(--ha-font-size-s); pointer-events: none;
}
.empty-state {
  position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
  padding: var(--ha-space-4); background: var(--primary-background-color); overflow: auto;
}
.empty-card { max-width: 520px; margin: 0; }

.side { display: flex; flex-direction: column; min-height: 0; min-width: 0; background: var(--hp-card); border-left: 1px solid var(--divider-color); }
.side-head {
  flex: none; display: flex; align-items: center; gap: var(--ha-space-2);
  padding: var(--ha-space-2) var(--ha-space-2) var(--ha-space-2) var(--ha-space-4);
  border-bottom: 1px solid var(--divider-color); min-height: calc(var(--hp-target) + var(--ha-space-4));
}
.side-title { flex: 1; margin: 0; }
.side-name {
  display: none; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  color: var(--secondary-text-color);
}
textarea.notes { min-height: calc(var(--hp-target) * 1.5); }
.side-body { flex: 1; min-height: 0; overflow: auto; padding: var(--ha-space-4); }
.side-section { border-top: 1px solid var(--divider-color); margin-top: var(--ha-space-3); }
.side-actions { margin-top: var(--ha-space-4); }
.pair { display: grid; grid-template-columns: 1fr 1fr; gap: var(--ha-space-2); }
.triple { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--ha-space-2); align-items: end; }
.readout { font-variant-numeric: tabular-nums; }
.segment-head, .segment-row {
  display: grid; grid-template-columns: 3.5em 4.5em 4.5em minmax(0, 1fr) var(--hp-target);
  gap: var(--ha-space-1); align-items: center; margin-bottom: var(--ha-space-1);
}
.segment-row input.count { padding-inline: var(--ha-space-1); text-align: center; }
.role-row {
  display: grid; grid-template-columns: 6em minmax(0, 1fr) var(--hp-target); gap: var(--ha-space-1);
  align-items: center; margin-bottom: var(--ha-space-1);
}

.palette-search { margin-bottom: var(--ha-space-2); }
.palette-tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(88px, 1fr)); gap: var(--ha-space-1); }
.tile {
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--ha-space-1);
  min-height: calc(var(--hp-target) + var(--ha-space-6)); padding: var(--ha-space-2) var(--ha-space-1);
  border: 1px solid var(--divider-color); border-radius: var(--hp-radius);
  background: none; color: var(--primary-text-color); font: inherit; font-size: var(--ha-font-size-s); line-height: 1.2; text-align: center;
  cursor: grab; --mdc-icon-size: var(--ha-space-6);
}
.tile-symbol {
  flex: none; width: calc(var(--ha-space-10) + var(--ha-space-1));
  height: calc(var(--ha-space-10) + var(--ha-space-1)); overflow: visible; pointer-events: none;
}
.tile:hover { background: var(--hp-hover); }
.tile[aria-pressed="true"] { background: var(--hp-wash-primary); border-color: var(--primary-color); }

:host([narrow]) .workspace { display: flex; flex-direction: column; }
:host([narrow]) .rail {
  flex: 1; flex-direction: row; border-right: none; border-bottom: 1px solid var(--divider-color);
  padding: var(--ha-space-1) var(--ha-space-2);
}
:host([narrow]) .tool { width: auto; min-width: calc(var(--hp-target) + var(--ha-space-2)); padding: 0 var(--ha-space-1); }
:host([narrow]) .stage { flex: 1; }
:host([narrow]) .side {
  flex: none; max-height: 46%; border-left: none; border-top: 1px solid var(--divider-color);
  box-shadow: var(--ha-box-shadow-m, none);
}
:host([narrow]) .side.closed .side-body { display: none; }
:host([narrow]) .side-head { min-height: var(--hp-target); padding-block: 0; }
:host([narrow]) .side-body { padding: var(--ha-space-3); }
:host([narrow]) .floorbar { padding: var(--ha-space-1) var(--ha-space-2); }
:host([narrow]) .floorbar .segment { padding-inline: var(--ha-space-3); }
:host([narrow]) .stage-hint { display: none; }
:host([narrow]) .rail-wrap { flex: none; }
:host([narrow]) .tool.keys { margin-top: 0; }
:host([narrow]) .side-head { cursor: pointer; }
:host([narrow]) .side-title { flex: none; }
:host([narrow]) .side-name { display: block; }
:host([narrow]) .view-buttons { top: auto; bottom: var(--ha-space-2); }
:host([narrow]) .stage-warning { max-width: calc(100% - var(--ha-space-4)); }
.floor-select { width: auto; max-width: 60%; }

/* --- Editor overlay, in plan millimetres --- */

.overlay line, .overlay polygon, .overlay polyline, .overlay rect, .overlay circle { vector-effect: non-scaling-stroke; }
.ov-outline { fill: none; stroke: var(--primary-color); stroke-width: 2px; pointer-events: none; }
.ov-outline.zone { stroke-dasharray: 6 4; }
.ov-outline.thick, .ov-draft.thick { stroke-width: 6px; stroke-linecap: round; }
.ov-draft {
  fill: color-mix(in srgb, var(--primary-color) 14%, var(--primary-background-color) 0%);
  stroke: var(--primary-color); stroke-width: 2px; stroke-dasharray: 6 4; pointer-events: none;
}
.ov-draft.open, .ov-outline.open { fill: none; }
.ov-draft.thick { stroke-dasharray: none; }
.ov-handle { fill: var(--hp-card); stroke: var(--primary-color); stroke-width: 2px; }
.ov-handle.ring { fill: var(--primary-color); stroke: var(--hp-card); }
.ov-hit { fill: none; stroke: none; pointer-events: all; }
.ov-grip.active .ov-handle { fill: var(--primary-color); stroke: var(--hp-card); }
.ov-add { cursor: copy; }
.ov-handle.add { stroke-width: 1.5px; }
.ov-plus { stroke: var(--primary-color); stroke-width: 2px; stroke-linecap: round; pointer-events: none; }
.ov-focus { fill: none; stroke: var(--hp-guide); stroke-width: 3px; stroke-dasharray: 8 4; pointer-events: none; }
.ov-overlap {
  fill: color-mix(in srgb, var(--warning-color) 45%, transparent);
  stroke: var(--warning-color); stroke-width: 2px; stroke-dasharray: 5 3; pointer-events: none;
}
.ov-grip { cursor: move; }
.ov-grip.ov-rotate { cursor: grab; }
.ov-stem { stroke: var(--primary-color); stroke-width: 1.5px; pointer-events: none; }
.ov-guide { stroke: var(--hp-guide); stroke-width: 1px; stroke-dasharray: 4 4; pointer-events: none; }
.ov-snap { fill: none; stroke: var(--hp-guide); stroke-width: 2px; pointer-events: none; }
.ov-measure { stroke: var(--hp-guide); stroke-width: 2px; pointer-events: none; }
.ov-label {
  fill: var(--primary-text-color); stroke: var(--primary-background-color); paint-order: stroke; stroke-linejoin: round;
  font-family: inherit; font-weight: var(--ha-font-weight-medium); font-variant-numeric: tabular-nums; pointer-events: none;
}

/* --- Devices --- */

.filter-bar {
  display: flex; flex-wrap: wrap; align-items: center; gap: var(--ha-space-2); position: sticky; top: 0; z-index: 1;
  background: linear-gradient(var(--hp-card), var(--hp-card)), var(--primary-background-color);
}
.filter-bar select { width: auto; }
.filter-bar input[type="search"] { flex: 1 1 12em; width: auto; }
.area-head h2 { margin-bottom: var(--ha-space-1); }
.area-note { margin: 0; }
.device-row {
  display: flex; flex-wrap: wrap; align-items: center; gap: var(--ha-space-2);
  padding: var(--ha-space-2) 0; border-top: 1px solid var(--divider-color);
}
.device-actions { flex: none; max-width: 100%; }
.link-pick { width: 15em; max-width: 100%; }
.device-help { flex-basis: 100%; margin: 0 0 0 var(--ha-space-8); }
.device-rows { margin-top: var(--ha-space-3); }
.device-name { min-width: 8em; }
.device-name .name, .device-name .sub { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.device-name .sub { color: var(--secondary-text-color); font-size: var(--ha-font-size-xs); font-family: var(--hp-mono); }
.kind-pick { width: 11em; flex: none; }
:host([narrow]) .device-name { flex-basis: calc(100% - var(--ha-space-10)); }
:host([narrow]) .kind-pick { flex: 1 1 100%; width: auto; margin-left: var(--ha-space-8); }
:host([narrow]) .device-actions { flex: 1 1 100%; min-width: 0; margin-left: var(--ha-space-8); }
:host([narrow]) .link-pick { flex: 1; min-width: 0; width: auto; }

/* --- Settings --- */

.floor-row {
  display: grid; gap: var(--ha-space-2); align-items: end;
  grid-template-columns: minmax(8em, 1.4fr) minmax(8em, 1.4fr) 5em minmax(6em, 1fr) minmax(6em, 1fr) auto;
  padding: var(--ha-space-3) 0; border-top: 1px solid var(--divider-color);
}
.floor-row:first-child { border-top: none; }
.floor-row .field { margin-bottom: 0; }
.floor-actions { flex-wrap: nowrap; gap: 0; }
:host([narrow]) .floor-row { grid-template-columns: 1fr 1fr; }
:host([narrow]) .floor-actions { grid-column: 1 / -1; justify-content: flex-end; }
.import-result { margin-top: var(--ha-space-3); }
`;
