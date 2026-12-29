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

  /* Measurements. Each kind has its own colour and its own dash. */

  --hp-gap-line: color-mix(in srgb, var(--accent-color, var(--primary-color)) 72%, var(--primary-text-color));
  --hp-height-line: var(--purple-color, var(--info-color));
  --hp-tape-line: var(--teal-color, var(--success-color));
  --hp-guide: var(--pink-color, var(--error-color));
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
  font-size: var(--ha-font-size-xl); font-weight: var(--ha-font-weight-normal); flex: 0 1 auto; min-width: 0;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding: 0 var(--ha-space-3) 0 var(--ha-space-1);
}
.live-toggle {
  display: inline-flex; align-items: center; gap: var(--ha-space-1); flex: none;
  min-height: var(--hp-target); padding: 0 var(--ha-space-3); cursor: pointer;
  border: 1px solid color-mix(in srgb, var(--app-header-text-color) 55%, transparent);
  border-radius: var(--ha-border-radius-pill, var(--md-sys-shape-corner-full));
  background: none; color: var(--app-header-text-color);
  font: inherit; font-weight: var(--ha-font-weight-medium); white-space: nowrap;
  --mdc-icon-size: var(--ha-space-5);
}
.live-toggle[aria-pressed="true"] { background: var(--app-header-text-color); color: var(--app-header-background-color); border-color: var(--app-header-text-color); }
:host([narrow]) .live-toggle { padding: 0; width: var(--hp-target); justify-content: center; }
:host([narrow]) .live-toggle > span { display: none; }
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

/* The tabs sit in the header. A narrow screen gives them a row of their own. */

.tabs { flex: none; align-self: stretch; display: flex; gap: var(--ha-space-1); overflow-x: auto; scrollbar-width: none; }
.tab {
  flex: none; border: none; background: none; cursor: pointer;
  padding: 0 var(--ha-space-4); min-height: var(--hp-target);
  color: color-mix(in srgb, var(--app-header-text-color) 72%, transparent);
  font: inherit; font-weight: var(--ha-font-weight-medium);
  border-block: 3px solid transparent;
}
.tab[aria-selected="true"] { color: var(--app-header-text-color); border-bottom-color: currentColor; }
.tab:hover { background: color-mix(in srgb, var(--app-header-text-color) 12%, transparent); }
:host([narrow]) .toolbar { flex-wrap: wrap; height: auto; min-height: var(--header-height, 56px); }
:host([narrow]) .toolbar .title { flex: 1 1 0; font-size: var(--ha-font-size-l); padding-right: 0; }
:host([narrow]) .toolbar > .grow { display: none; }
:host([narrow]) .tabs { order: 1; flex: 1 0 100%; }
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
  font: inherit; font-weight: var(--ha-font-weight-medium); color: color-mix(in srgb, var(--secondary-text-color) 70%, var(--primary-text-color));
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
.floorbar { flex: none; display: flex; flex-direction: column; background: var(--hp-card); border-bottom: 1px solid var(--divider-color); }
.bar-row {
  display: flex; flex-wrap: wrap; align-items: center; gap: var(--ha-space-2) var(--ha-space-4); min-width: 0;
  padding: var(--ha-space-2) var(--ha-space-3);
}
.bar-scope { border-top: 1px solid var(--divider-color); padding-block: var(--ha-space-1); }
.segments.task .segment { white-space: nowrap; display: inline-flex; align-items: center; gap: var(--ha-space-2); --mdc-icon-size: var(--ha-space-5); }
.segments.task .segment[aria-pressed="true"] { background: var(--primary-color); color: var(--text-primary-color); }
.scope-group { display: flex; align-items: center; gap: var(--ha-space-2); min-width: 0; }
.scope-label { flex: none; color: var(--secondary-text-color); font-size: var(--ha-font-size-s); }
.scope-pick { display: flex; align-items: center; gap: var(--ha-space-1); flex: 1 1 0; min-width: 0; }
.scope-pick select { flex: 1; min-width: 0; padding-inline: var(--ha-space-2); text-overflow: ellipsis; }
.scope-group .segment { padding-inline: var(--ha-space-3); }
.view-buttons {
  position: absolute; top: var(--ha-space-2); right: var(--ha-space-2); display: flex;
  background: var(--hp-card); border: 1px solid var(--divider-color);
  border-radius: var(--ha-border-radius-pill, var(--md-sys-shape-corner-full));
}
.view-options {
  position: absolute; z-index: 1; top: calc(var(--hp-target) + var(--ha-space-4)); right: var(--ha-space-2);
  display: flex; flex-direction: column; padding: var(--ha-space-2) var(--ha-space-4);
  background: var(--hp-card); border: 1px solid var(--divider-color); border-radius: var(--hp-radius);
  box-shadow: var(--ha-box-shadow-m, none);
}
.sp-slider {
  display: flex; align-items: center; justify-content: space-between; gap: var(--ha-space-3);
  min-height: var(--hp-target); white-space: nowrap; cursor: pointer;
}
.sp-slider input { accent-color: var(--primary-color); width: calc(var(--ha-space-10) * 2.5); height: var(--hp-target); margin: 0; cursor: pointer; }
.toggle-button[aria-pressed="true"] { background: var(--hp-wash-primary); color: var(--hp-ink-primary); }
.workspace { flex: 1; min-height: 0; display: grid; grid-template-columns: auto minmax(0, 1fr) minmax(280px, 340px); }

.rail-wrap { position: relative; display: flex; min-height: 0; min-width: 0; }
.rail-cue { position: absolute; top: 0; bottom: 0; height: auto; width: var(--ha-space-8); border-radius: 0; color: var(--primary-text-color); }
.rail-cue.start { left: 0; background: linear-gradient(to right, var(--hp-card) 55%, transparent); justify-content: flex-start; }
.rail-cue.end { right: 0; background: linear-gradient(to left, var(--hp-card) 55%, transparent); justify-content: flex-end; }
.rail-cue:hover:not(:disabled) { background-color: transparent; }
.tool.keys { margin-top: auto; }
.rail-rule { flex: none; align-self: stretch; height: 1px; margin: var(--ha-space-1) var(--ha-space-2); background: var(--divider-color); }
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
.canvas[data-tool="item"] .overlay, .canvas[data-tool="device"] .overlay, .canvas[data-tool="strip"] .overlay { pointer-events: none; }

/* The floor plan shows what stands in the rooms faintly, and does not pick it. */

.canvas[data-task="floorplan"] [data-type="item"], .canvas[data-task="floorplan"] [data-type="zone"] { pointer-events: none; opacity: 0.35; }
.canvas[data-task="area"][data-tool="select"] [data-type="room"] { cursor: grab; }

/* Rulers, in screen pixels over the plan. */

.rulers { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; font-size: var(--ha-font-size-xs); }
.ru-band { fill: color-mix(in srgb, var(--hp-card) 92%, transparent); }
.ru-tick { stroke: var(--secondary-text-color); stroke-width: 1px; }
.ru-edge { stroke: var(--divider-color); stroke-width: 1px; }
.ru-corner { fill: var(--hp-card); }
.ru-text { fill: var(--secondary-text-color); dominant-baseline: central; font-variant-numeric: tabular-nums; }
.ru-text.unit, .ru-text.value { text-anchor: middle; }
.ru-span { fill: color-mix(in srgb, var(--primary-color) 32%, transparent); }
.ru-cursor { stroke: var(--primary-color); stroke-width: 2px; }
.ru-readout rect { fill: var(--primary-color); }
.ru-readout .ru-text { fill: var(--text-primary-color); font-weight: var(--ha-font-weight-medium); }
.ru-readout.edge rect { fill: var(--hp-card); stroke: var(--primary-color); stroke-width: 1px; }
.ru-readout.edge .ru-text { fill: var(--primary-text-color); }
.unit-button { font-size: var(--ha-font-size-s); font-weight: var(--ha-font-weight-medium); }
.stage.ruled .view-buttons { top: calc(22px + var(--ha-space-2)); }
.stage.ruled .view-options { top: calc(22px + var(--hp-target) + var(--ha-space-4)); }
.stage.ruled .stage-warning { top: calc(22px + var(--ha-space-2)); left: calc(22px + var(--ha-space-2)); }
.canvas.choosing [data-type] { pointer-events: none; }
.sp-stage {
  position: absolute; inset: 0; overflow: hidden; touch-action: none; cursor: grab;
  background: var(--primary-background-color); color: var(--primary-text-color);
}
.sp-stage:focus-visible { outline: 2px solid var(--primary-color); outline-offset: -2px; }
.sp-stage.sp-drag { cursor: grabbing; }
.sp-stage.sp-place { cursor: crosshair; }
.sp-stage.sp-place .overlay { pointer-events: none; }
.sp-stage .hp-picked[data-type="item"] { cursor: move; }
.sp-stage .hp-ghost { opacity: 0.85; pointer-events: none; }
.sp-stage svg { position: absolute; inset: 0; width: 100%; height: 100%; display: block; user-select: none; -webkit-user-select: none; }
.sp-empty {
  position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: var(--ha-space-3); padding: var(--ha-space-4); color: var(--secondary-text-color); text-align: center;
}
.gap-field {
  position: absolute; z-index: 2; display: flex; align-items: center; gap: var(--ha-space-2);
  width: 150px; padding: 0 var(--ha-space-2) 0 0;
  background: var(--hp-card); border: 1px solid var(--primary-color); border-radius: var(--ha-border-radius-sm);
  box-shadow: var(--ha-box-shadow-m, none);
}
.gap-field input[type="text"] { flex: 1; min-width: 0; font-variant-numeric: tabular-nums; }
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
.points { list-style: none; margin: 0; padding: 0; }
.point { display: flex; align-items: center; justify-content: space-between; gap: var(--ha-space-3); padding: var(--ha-space-2) 0; border-top: 1px solid var(--divider-color); }
.route-row { display: grid; grid-template-columns: 1.2em repeat(3, minmax(0, 1fr)) var(--hp-target); gap: var(--ha-space-1); align-items: end; }
.route-row + .route-row .field-label { display: none; }
.route-index { color: var(--secondary-text-color); padding-bottom: var(--ha-space-2); }
.lockable, .beside { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: var(--ha-space-1); align-items: end; }
.field-label.with-lock { display: flex; align-items: center; justify-content: space-between; gap: var(--ha-space-1); }
.lock-toggle { color: var(--secondary-text-color); width: 1.5rem; height: 1.5rem; min-width: 0; padding: 0; --mdc-icon-size: 0.875rem; }
.lock-toggle.on { color: var(--primary-color); background: color-mix(in srgb, var(--primary-color) 14%, transparent); }
.lockable input:disabled, .lock-field input:disabled { color: var(--secondary-text-color); -webkit-text-fill-color: var(--secondary-text-color); opacity: 1; cursor: not-allowed; }
.ov-fit { fill: color-mix(in srgb, var(--success-color) 16%, transparent); stroke: var(--success-color); stroke-width: 2px; vector-effect: non-scaling-stroke; pointer-events: none; }
.ov-fit.ov-clash { fill: color-mix(in srgb, var(--error-color) 18%, transparent); stroke: var(--error-color); stroke-dasharray: 6 4; }
.ov-trace { pointer-events: none; }
.warn-list { list-style: none; margin: var(--ha-space-2) 0 0; padding: 0; max-height: 14rem; overflow: auto; }
.warn-row { display: flex; align-items: center; gap: var(--ha-space-2); padding: var(--ha-space-1) 0; }
.warn-row > span { flex: 1; min-width: 0; }
.stage-warning summary { cursor: pointer; font-weight: var(--ha-font-weight-medium); }
.ov-under path { fill: none; stroke: var(--accent-color); stroke-width: 1.5px; stroke-dasharray: 6 4; vector-effect: non-scaling-stroke; pointer-events: none; }
.pair { display: grid; grid-template-columns: 1fr 1fr; gap: var(--ha-space-2); }
.triple { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--ha-space-2); align-items: end; }
.readout { font-variant-numeric: tabular-nums; }
.segment-head, .segment-row {
  display: grid; grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--ha-space-1); align-items: center; margin-bottom: var(--ha-space-1);
}
.strip-segment { border-top: 1px solid var(--divider-color); padding-top: var(--ha-space-2); margin-top: var(--ha-space-2); }
.segment-name { display: grid; grid-template-columns: minmax(0, 1fr) var(--hp-target); gap: var(--ha-space-1); align-items: center; margin-bottom: var(--ha-space-1); }
.segment-row input.count { padding-inline: var(--ha-space-1); text-align: center; }
.role-row {
  display: grid; grid-template-columns: 6em minmax(0, 1fr) var(--hp-target); gap: var(--ha-space-1);
  align-items: center; margin-bottom: var(--ha-space-1);
}

.measure .field-label::before {
  content: ""; display: inline-block; width: var(--ha-space-4); margin-right: var(--ha-space-1);
  vertical-align: middle; border-top: 2px dashed var(--hp-gap-line);
}
.measure.height .field-label::before { border-top: 3px dotted var(--hp-height-line); }

.area-list { padding-bottom: var(--ha-space-3); margin-bottom: var(--ha-space-3); border-bottom: 1px solid var(--divider-color); }
.area-list .group-title { margin-top: 0; }
.device-pick { border: 1px solid transparent; padding-block: var(--ha-space-1); }
.device-pick .tile-symbol, .device-pick .icon-box { flex: none; width: var(--ha-space-9); height: var(--ha-space-9); }
.device-pick .device-name .sub { font-family: inherit; font-size: var(--ha-font-size-s); }
.device-pick[aria-pressed="true"] { background: var(--hp-wash-primary); border-color: var(--primary-color); }
.with-swatch { display: flex; align-items: center; gap: var(--ha-space-2); }
.swatch { flex: none; width: var(--ha-space-5); height: var(--ha-space-5); }
.swatch-fill { fill: var(--hp-t2); stroke: var(--hp-line); stroke-width: 1.5px; }
.palette-group.folded > summary { min-height: var(--hp-target); margin: 0; cursor: pointer; list-style: none; }
.palette-group.folded > summary::-webkit-details-marker { display: none; }
.palette-group.folded > summary::after { content: ""; width: var(--ha-space-2); height: var(--ha-space-2); margin-right: var(--ha-space-1); border: solid currentColor; border-width: 0 2px 2px 0; transform: rotate(45deg); }
.palette-group.folded[open] > summary::after { transform: rotate(-135deg); }
.group-count { margin-left: auto; font-weight: var(--ha-font-weight-normal); }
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
:host([narrow]) .bar-row { gap: var(--ha-space-1) var(--ha-space-2); padding: var(--ha-space-1) var(--ha-space-2); }
:host([narrow]) .bar-views .segments { padding: 0; }
:host([narrow]) .bar-views .segments:not(.task) .segment[aria-pressed="true"] { background: var(--hp-wash-primary); }
:host([narrow]) .bar-views > .grow { display: none; }
:host([narrow]) .bar-views { flex-wrap: nowrap; justify-content: space-between; }
:host([narrow]) .bar-views .segment { padding-inline: var(--ha-space-2); }
:host([narrow]) .bar-views .segments.task .segment > :not(span) { display: none; }
:host([narrow]) .bar-scope { flex-wrap: nowrap; gap: var(--ha-space-3); }
:host([narrow]) .bar-scope .segment { padding-inline: var(--ha-space-3); }
:host([narrow]) .stage.ruled .view-buttons { top: auto; }
:host([narrow]) .stage.ruled .view-options { top: auto; }
:host([narrow]) .stage-hint { display: none; }
:host([narrow]) .rail-wrap { flex: none; }
:host([narrow]) .tool.keys { margin-top: 0; }
:host([narrow]) .side-head { cursor: pointer; }
:host([narrow]) .side-title { flex: none; }
:host([narrow]) .side-name { display: block; }
:host([narrow]) .view-buttons { top: auto; bottom: var(--ha-space-2); }
:host([narrow]) .view-options { top: auto; bottom: calc(var(--hp-target) + var(--ha-space-4)); }
:host([narrow]) .stage-warning { max-width: calc(100% - var(--ha-space-4)); }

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
.ov-edge { cursor: move; }
.ov-hit-line { stroke: transparent; pointer-events: stroke; }
.ov-edge:hover .ov-hit-line { stroke: color-mix(in srgb, var(--primary-color) 30%, transparent); }

/* The cursor is a picture of its own, so it takes system colours. */

.ov-grip.ov-rotate {
  cursor: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' fill='none' stroke-linecap='round' stroke-linejoin='round'%3E%3Cg id='a' stroke='Canvas' stroke-width='5'%3E%3Cpath d='M5.5 15.5A7.5 7.5 0 1 1 18.5 15.5M20.5 11.5L18.5 15.7L14.2 14.2'/%3E%3C/g%3E%3Cpath stroke='CanvasText' stroke-width='2' d='M5.5 15.5A7.5 7.5 0 1 1 18.5 15.5M20.5 11.5L18.5 15.7L14.2 14.2'/%3E%3C/svg%3E") 12 12, grab;
}
.ov-stem { stroke: var(--primary-color); stroke-width: 2px; pointer-events: none; }
.ov-knob { fill: var(--hp-card); stroke: var(--primary-color); stroke-width: 2px; }
.ov-knob-arrow { fill: none; stroke: var(--primary-text-color); stroke-width: 2px; stroke-linecap: round; stroke-linejoin: round; vector-effect: non-scaling-stroke; pointer-events: none; }
.ov-rotate:hover .ov-knob { fill: var(--hp-wash-primary); }
.ov-body { cursor: move; }
.ov-grip.ov-lift { cursor: ns-resize; }
.ov-lift:hover .ov-knob { fill: var(--hp-wash-primary); }
.ov-plane {
  fill: color-mix(in srgb, var(--hp-guide) 10%, transparent); stroke: var(--hp-guide);
  stroke-width: 1.5px; stroke-dasharray: 4 4; pointer-events: none;
}
.ov-guide { stroke: var(--hp-guide); stroke-width: 1px; stroke-dasharray: 4 4; pointer-events: none; }
.ov-snap { fill: none; stroke: var(--hp-guide); stroke-width: 2px; pointer-events: none; }
.ov-draft.cut { fill: color-mix(in srgb, var(--error-color) 18%, transparent); stroke: var(--error-color); stroke-dasharray: 3 3; }
.ov-draft.add { fill: color-mix(in srgb, var(--success-color) 20%, transparent); stroke: var(--success-color); }

.ov-gap { stroke: var(--hp-gap-line); stroke-width: 1.5px; stroke-dasharray: 6 4; pointer-events: none; }
.ov-gap-end { fill: none; stroke: var(--hp-gap-line); stroke-width: 2px; stroke-linecap: round; pointer-events: none; }
.ov-height { fill: none; stroke: var(--hp-height-line); stroke-width: 2.5px; stroke-dasharray: 0.1 5; stroke-linecap: round; pointer-events: none; }
.ov-height-end { fill: var(--hp-height-line); stroke: none; pointer-events: none; }
.ov-measure { stroke: var(--hp-tape-line); stroke-width: 2.5px; stroke-dasharray: 16 5; pointer-events: none; }
.ov-measure-end { fill: var(--hp-card); stroke: var(--hp-tape-line); stroke-width: 2.5px; pointer-events: none; }
.ov-pill { pointer-events: none; }
.ov-pill.cue rect { fill: var(--primary-color); stroke: none; }
.ov-pill.segment rect { stroke: var(--primary-color); }
.ov-tick { fill: var(--primary-color); stroke: var(--hp-card); stroke-width: 1.5px; pointer-events: none; }
.ov-pill.cue text { fill: var(--text-primary-color); }
.ov-pill rect { fill: var(--hp-card); stroke: var(--divider-color); stroke-width: 1.5px; }
.ov-pill text { fill: var(--primary-text-color); font-weight: var(--ha-font-weight-medium); font-variant-numeric: tabular-nums; }
.ov-pill.gap rect { stroke: var(--hp-gap-line); }
.ov-pill.height rect { stroke: var(--hp-height-line); stroke-dasharray: 1 3; stroke-linecap: round; }
.ov-pill.tape rect { stroke: var(--hp-tape-line); }
.ov-pill.angle rect { stroke: var(--primary-color); }
.ov-pill.live { pointer-events: all; cursor: text; }
.ov-pill.live:hover rect { fill: var(--hp-hover); }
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
