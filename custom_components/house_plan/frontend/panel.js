// House Plan: the integration's sidebar panel.
//
// Home Assistant sets `hass`, `narrow`, `route` and `panel` on the element.
// The shell holds one draft of the plan; every tab edits it, and Save sends
// it to the integration.

import { Api, errorText } from "./lib/api.js";
import { KindFinder } from "./lib/devices.js";
import { button, debounce, errorBox, fire, h, icon, iconButton, replace } from "./lib/dom.js";
import { loadPickers, refreshPickers } from "./lib/ha.js";
import { inDialog, typing } from "./lib/keys.js";
import { PlanStore, normalisePlan, savable, validatePlan } from "./lib/model.js";
import { loadPref, removePref, savePref } from "./lib/prefs.js";
import { LAYERS, MODES, TASKS, groundFloor, readAddress, scopeFromAddress, validScope } from "./lib/scope.js";
import { STYLES } from "./lib/styles.js";
import { SYSTEMS, formatField, formatLength, parseLength, unitSystem } from "./lib/units.js";
import DevicesView from "./views/devices.js";
import PlanView from "./views/plan.js";
import SettingsView from "./views/settings.js";

const TABS = [
  { id: "plan", title: "Plan", view: PlanView, wide: true },
  { id: "devices", title: "Devices", view: DevicesView },
  { id: "settings", title: "Settings", view: SettingsView },
];

// Paths of the 3D view when it was a tab. They open the workspace in 3D.

const SPACE_PATHS = ["space", "3d"];

// The task, the view, the layer and the scope are kept in the browser under
// this key, and the Live edit switch under the next.

const WORKSPACE_KEY = "workspace";
const LIVE_KEY = "plan.live";
const UNITS_KEY = "units";

// The unsaved draft is kept in the browser under this key, with the revision
// it was based on, so leaving the panel does not lose it.

const DRAFT_KEY = "draft";
const DRAFT_DELAY = 800;
const TOAST_MS = 4000;
const TOAST_ACTION_MS = 8000;

class HousePlanPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this.api = new Api(() => this._hass);
    this.store = new PlanStore();
    this.state = { task: "floorplan", mode: "plan", layer: "floor", scope: { floor: null, room: null }, live: loadPref(LIVE_KEY, false) };
    this._views = {};
    this._tab = "plan";
    this._startParams = {};
    this._catalogue = null;
    this._loaded = false;
    this._saving = false;
    this._onKey = (ev) => this._key(ev);
    this._saveDraftSoon = debounce(() => this._saveDraft(), DRAFT_DELAY);
    this._onBeforeUnload = (ev) => {
      this._saveDraft();
      if (this.store.dirty) {
        ev.preventDefault();
        ev.returnValue = "";
      }
    };
    this.store.subscribe(() => this._storeChanged());
  }

  set hass(hass) {
    const last = this._hass;
    this._hass = hass;
    this.toggleAttribute("dark", Boolean(hass?.themes?.darkMode));
    if (!last) {
      if (this._built) this._load();
      return;
    }
    const registries = ["entities", "devices", "areas", "floors", "locale"];
    if (registries.some((key) => last[key] !== hass[key])) refreshPickers(this.shadowRoot, hass);
    this._views[this._tab]?.hassChanged?.(hass, last);
  }

  get hass() {
    return this._hass;
  }

  set narrow(value) {
    const changed = this.hasAttribute("narrow") !== Boolean(value);
    this.toggleAttribute("narrow", Boolean(value));
    if (changed) this._views[this._tab]?.narrowChanged?.();
  }

  set route(route) {
    const id = String(route?.path || "").replace(/^\//, "").split("/")[0];
    const space = SPACE_PATHS.includes(id);
    if (!space && !TABS.some((t) => t.id === id)) return;
    this._tab = space ? "plan" : id;
    if (space) this._pathMode = "3d";
  }

  set panel(panel) {
    this._version = panel?.config?.version || "";
  }

  connectedCallback() {
    window.addEventListener("beforeunload", this._onBeforeUnload);

    // The capture phase on the window runs before Home Assistant's own
    // single-key shortcuts, which listen on the window as well.

    window.addEventListener("keydown", this._onKey, { capture: true });
    if (this._built) {
      if (!this._loaded) return;
      this._subscribe();
      if (this._pathMode || location.search !== this._search) {
        this._readWorkspace();
        this._show(this._tab, {});
      }
      return;
    }
    this._build();
    if (this._hass) this._load();
  }

  // Leaving the panel keeps the draft in the browser and ends the subscription.

  disconnectedCallback() {
    window.removeEventListener("beforeunload", this._onBeforeUnload);
    window.removeEventListener("keydown", this._onKey, { capture: true });
    this._saveDraftSoon.cancel();
    this._saveDraft();
    this._unsubscribe();
  }

  // Context shared with the views.

  get ctx() {
    return (this._ctx ||= {
      api: this.api,
      store: this.store,
      state: this.state,
      kinds: new KindFinder(this.api, () => this._catalogue),
      setScope: (scope) => this._setWorkspace({ scope: validScope(this.store.plan, scope) }),
      setWorkspace: (patch) => this._setWorkspace(patch),
      hass: () => this._hass,
      narrow: () => this.hasAttribute("narrow"),
      catalogue: () => this._catalogue,
      units: () => this._units(),
      unitChoice: () => loadPref(UNITS_KEY, "auto"),
      setUnits: (choice) => this._setUnits(choice),
      format: (mm) => formatLength(mm, this._units()),
      field: (mm, unit) => formatField(mm, this._units(), unit),
      parse: (text, unit) => parseLength(text, this._units(), unit),
      open: (tab, params) => this._show(tab, params || {}),
      moreInfo: (entityId) => fire(this, "hass-more-info", { entityId }),
      toast: (text, action) => this._toast(text, action),
      confirm: (options) => this._confirm(options),
      dialog: (title, ...body) => this._openDialog(title, ...body),
      closeDialog: () => this._dialog.close(),
      pickers: () => loadPickers(this._hass, this.shadowRoot),
      reload: () => this._reload(),
      errorText,
    });
  }

  _build() {
    this._built = true;
    this._undoBtn = iconButton("mdi:undo", "Undo (Ctrl+Z)", () => this.store.undo(), { disabled: true });
    this._redoBtn = iconButton("mdi:redo", "Redo (Ctrl+Shift+Z)", () => this.store.redo(), { disabled: true });
    this._saveBtn = button("Save", () => this._save(), "save", { disabled: true });
    const live = { class: "live-toggle", type: "button", "aria-pressed": String(this.state.live), title: "Show what your devices are doing while you edit", onclick: () => this._setLive(!this.state.live) };
    this._liveBtn = h("button", live, icon("mdi:broadcast"), h("span", null, "Live edit"));
    this._statusEl = h("span", { class: "save-status", role: "status" });
    this._tabsEl = h(
      "nav",
      { class: "tabs", role: "tablist", "aria-label": "House plan", onkeydown: (ev) => this._tabKey(ev) },
      TABS.map((t) =>
        h(
          "button",
          {
            class: "tab",
            type: "button",
            role: "tab",
            id: `tab-${t.id}`,
            "aria-controls": "tabpanel",
            "data-tab": t.id,
            "aria-selected": String(t.id === this._tab),
            tabindex: t.id === this._tab ? "0" : "-1",
            onclick: () => this._show(t.id, {}),
          },
          t.title,
        ),
      ),
    );
    this._content = h(
      "main",
      { class: "content", id: "tabpanel", role: "tabpanel", "aria-labelledby": `tab-${this._tab}` },
      h("div", { class: "loading" }, "Loading the plan…"),
    );
    this._toastEl = h("div", { class: "toast", role: "status", hidden: true });
    this._dialogTitle = h("h2", { class: "dialog-title", id: "dialog-title" });
    this._dialogBody = h("div", { class: "dialog-body" });
    this._dialog = h("dialog", { class: "dialog", "aria-labelledby": "dialog-title" }, this._dialogTitle, this._dialogBody);
    replace(
      this.shadowRoot,
      h("style", null, STYLES),
      h(
        "header",
        { class: "toolbar" },
        iconButton("mdi:menu", "Sidebar", () => fire(this, "hass-toggle-menu"), { class: "menu-button" }),
        h("div", { class: "title" }, "House plan"),
        this._tabsEl,
        h("span", { class: "grow" }),
        this._statusEl,
        this._liveBtn,
        this._undoBtn,
        this._redoBtn,
        this._saveBtn,
      ),
      this._content,
      this._dialog,
      this._toastEl,
    );
  }

  // --- What the workspace shows ---

  // The address wins over what the browser remembers. A first visit opens the ground floor.

  _readWorkspace() {
    const plan = this.store.plan;
    const saved = loadPref(WORKSPACE_KEY, {});
    const address = readAddress(location.search);
    this._search = location.search;
    const mode = this._pathMode || address.mode || saved.mode;
    const layer = address.layer || saved.layer;
    this._pathMode = null;
    this.state.task = TASKS.includes(saved.task) ? saved.task : "floorplan";
    this.state.mode = MODES.includes(mode) ? mode : "plan";
    this.state.layer = LAYERS.includes(layer) ? layer : "floor";
    this.state.scope = scopeFromAddress(plan, address) || validScope(plan, saved.scope || { floor: groundFloor(plan)?.id });

    // The floor plan shows whole floors, so a room or a ceiling in the
    // address opens the area plan.

    if (this.state.scope.room || this.state.layer === "ceiling") this.state.task = "area";
  }

  // Changes the task, the view, the layer or the scope, and remembers them.

  _setWorkspace(patch) {
    Object.assign(this.state, patch);
    const { task, mode, layer, scope } = this.state;
    savePref(WORKSPACE_KEY, { task, mode, layer, scope });
  }

  // The system lengths are shown in: this browser's choice, else Home Assistant's.

  _units() {
    return unitSystem(this._hass, loadPref(UNITS_KEY, "auto"));
  }

  _setUnits(choice) {
    savePref(UNITS_KEY, SYSTEMS.includes(choice) ? choice : "auto");
    this._views[this._tab]?.unitsChanged?.();
  }

  // Live edit draws the devices in their current state while the plan is edited.

  _setLive(on) {
    this.state.live = on;
    savePref(LIVE_KEY, on);
    this._liveBtn.setAttribute("aria-pressed", String(on));
    this._views.plan?.liveChanged();
  }

  // Reads the plan and the catalogue, then opens the first tab.

  async _load() {
    try {
      const [answer, catalogue] = await Promise.all([this.api.getPlan(), this.api.catalogue()]);
      const draft = loadPref(DRAFT_KEY, null);
      this._catalogue = catalogue;
      this._draftOffered = Boolean(draft);
      this.store.reset(normalisePlan(answer.plan, catalogue), answer.revision);
      this._loaded = true;
      this._readWorkspace();
      this._show(this._tab, this._startParams);
      this._subscribe();
      this._offerDraft(draft, answer.revision);
    } catch (err) {
      const again = button("Try again", () => this._load(), "primary");
      replace(this._content, h("div", { class: "page" }, errorBox(`The plan did not load: ${errorText(err)}`), again));
    }
  }

  _subscribe() {
    this._subscription ||= this.api.subscribe((message) => this._remote(message)).catch(() => null);
  }

  _unsubscribe() {
    const subscription = this._subscription;
    this._subscription = null;
    subscription?.then((off) => off?.());
  }

  // A commit made elsewhere replaces a clean draft. A draft with unsaved
  // changes stays; saving it then asks what to do.

  _remote(message) {
    if (!message || message.revision === this.store.revision || this._saving) return;
    if (this.store.dirty) return;
    this.store.reset(normalisePlan(message.plan, this._catalogue), message.revision);
    this._toast("The plan was changed elsewhere and has been reloaded.");
  }

  async _reload() {
    const answer = await this.api.getPlan();
    this._dropDraft();
    this.store.reset(normalisePlan(answer.plan, this._catalogue), answer.revision);
  }

  // --- The draft kept in the browser ---

  // Stores the draft while it has unsaved changes. A kept draft that the
  // user has not answered for stays until the plan is edited again.

  _saveDraft() {
    if (!this._loaded) return;
    if (this.store.dirty) {
      this._draftOffered = false;
      savePref(DRAFT_KEY, { plan: this.store.plan, revision: this.store.revision, at: Date.now() });
    } else if (!this._draftOffered) removePref(DRAFT_KEY);
  }

  _dropDraft() {
    this._saveDraftSoon.cancel();
    this._draftOffered = false;
    removePref(DRAFT_KEY);
  }

  // Offers a draft left by an earlier visit, when it was based on the stored
  // plan or an older revision of it.

  _offerDraft(draft, revision) {
    if (!draft) return;
    const usable = Array.isArray(draft.plan?.floors) && draft.revision <= revision;
    const plan = usable ? normalisePlan(draft.plan, this._catalogue) : null;
    if (!plan || JSON.stringify({ ...plan, revision }) === JSON.stringify(this.store.plan)) return this._dropDraft();
    const when = new Date(draft.at).toLocaleString(this._hass?.locale?.language, { dateStyle: "medium", timeStyle: "short" });
    const older = draft.revision < revision;
    const restore = () => {
      this._dialog.close();
      this.store.replace(plan);
      this.store.revision = draft.revision;
      this._storeChanged();
    };
    const discard = () => {
      this._dialog.close();
      this._dropDraft();
    };
    this._openDialog(
      "Unsaved changes",
      h("p", null, `You have unsaved changes from ${when}.`),
      older ? h("p", { class: "muted" }, "The stored plan has changed since then. Saving restored changes will ask which version to keep.") : null,
      h("div", { class: "row dialog-actions" }, button("Discard", discard, "danger"), button("Restore", restore, "primary")),
    );
  }

  _storeChanged() {
    if (!this._built) return;
    const problems = this.store.dirty ? validatePlan(this.store.plan) : [];
    this._problems = problems;
    this._undoBtn.disabled = !this.store.canUndo;
    this._redoBtn.disabled = !this.store.canRedo;
    this._saveBtn.disabled = !this.store.dirty || problems.length > 0 || this._saving;
    this._saveBtn.classList.toggle("dirty", this.store.dirty);
    this._saveBtn.title = problems[0]?.message || (this.store.dirty ? "Save the plan (Ctrl+S)" : "Nothing to save");
    this._statusEl.textContent = problems.length ? problems[0].message : this.store.dirty ? "Unsaved changes" : "";
    this._statusEl.classList.toggle("problem", problems.length > 0);
    if (!this._loaded) return;
    this._saveDraftSoon();
    this._views[this._tab]?.storeChanged?.();
  }

  async _save(force = false) {
    if (this._saveBtn.disabled && !force) return;
    this._saving = true;
    this._storeChanged();
    try {
      const sent = JSON.stringify(this.store.plan);
      const answer = await this.api.savePlan(savable(this.store.plan, this.store.revision), this.store.revision);
      if (JSON.stringify(this.store.plan) === sent) {
        this.store.markSaved(answer.revision);
        this._dropDraft();
      } else this.store.revision = answer.revision;
      this._toast("Plan saved.");
    } catch (err) {
      if (err?.code === "plan_changed") this._offerReload();
      else if (err?.code === "invalid_format") this._showProblems(err);
      else this._toast(`The plan was not saved: ${errorText(err)}`);
    } finally {
      this._saving = false;
      this._storeChanged();
    }
  }

  // A refused save names one problem; the dry run lists them all.

  async _showProblems(err) {
    let problems = [{ path: "", message: errorText(err) }];
    try {
      const answer = await this.api.validate(savable(this.store.plan, this.store.revision));
      if (answer.errors?.length) problems = answer.errors;
    } catch {
      // The first problem is still worth showing.
    }
    this._openDialog(
      "The plan was not saved",
      h("p", null, "Home Assistant refused the plan. Fix these and save again:"),
      errorBox(problems.map((p) => (p.path ? `${p.path}: ${p.message}` : p.message))),
      h("div", { class: "row dialog-actions" }, button("Close", () => this._dialog.close(), "primary")),
    );
  }

  // The stored plan moved on since this draft was read.

  _offerReload() {
    const close = () => this._dialog.close();
    const mine = async () => {
      close();
      this.store.revision = (await this.api.getPlan()).revision;
      this._save(true);
    };
    const theirs = async () => {
      close();
      await this._reload().catch((err) => this._toast(errorText(err)));
    };
    this._openDialog(
      "The plan changed elsewhere",
      h("p", null, "Someone, or another integration, saved the plan after you opened it. Keep editing, save yours over it, or reload it to see their version."),
      h(
        "div",
        { class: "row dialog-actions" },
        button("Reload and lose my changes", theirs, "danger"),
        button("Save mine over it", mine),
        button("Keep editing", close, "primary"),
      ),
    );
  }

  // --- Dialogs ---

  _openDialog(title, ...body) {
    if (this._dialog.open) this._dialog.close();
    this._dialogTitle.textContent = title;
    replace(this._dialogBody, body);
    this._dialog.showModal();
  }

  // Asks a yes-or-no question. Resolves true when the user picks the action.

  _confirm({ title, text, action = "OK", danger = false }) {
    return new Promise((resolve) => {
      let answer = false;
      const pick = (value) => () => {
        answer = value;
        this._dialog.close();
      };
      this._openDialog(
        title,
        h("p", null, text),
        h("div", { class: "row dialog-actions" }, button("Cancel", pick(false)), button(action, pick(true), danger ? "danger" : "primary")),
      );
      this._dialog.addEventListener("close", () => resolve(answer), { once: true });
    });
  }

  // Every key press on the page passes here first. A key the panel uses goes no further.

  _key(ev) {
    if (!this._loaded || this._dialog.open || inDialog(ev)) return;
    if (!this._shellKey(ev) && !this._views[this._tab]?.keyDown?.(ev)) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
  }

  // Undo, redo and save. Only save works from a text field. True when the key was used.

  _shellKey(ev) {
    if (!(ev.ctrlKey || ev.metaKey) || ev.altKey) return false;
    const key = ev.key.toLowerCase();
    if (key === "s" && !ev.shiftKey) this._save();
    else if (typing(ev)) return false;
    else if (key === "z" && !ev.shiftKey) this.store.undo();
    else if (key === "y" || (key === "z" && ev.shiftKey)) this.store.redo();
    else return false;
    return true;
  }

  // Arrow keys, Home and End move between tabs and open the one they reach.

  _tabKey(ev) {
    const ids = TABS.map((t) => t.id);
    const at = ids.indexOf(this._tab);
    const next = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: ids.length - 1 }[ev.key];
    if (next === undefined) return;
    ev.preventDefault();
    this._show(ids[(next + ids.length) % ids.length], {});
    this._tabsEl.querySelector(`[data-tab="${this._tab}"]`)?.focus();
  }

  // Opens a tab. The draft is shared, so nothing is lost by switching.

  async _show(tab, params) {
    const spec = TABS.find((t) => t.id === tab);
    if (!spec) return;
    this._tab = tab;
    if (!this._loaded) {
      this._startParams = params;
      return;
    }
    for (const btn of this._tabsEl.children) {
      btn.setAttribute("aria-selected", String(btn.dataset.tab === tab));
      btn.setAttribute("tabindex", btn.dataset.tab === tab ? "0" : "-1");
    }
    this._content.setAttribute("aria-labelledby", `tab-${tab}`);
    this._content.classList.toggle("wide", Boolean(spec.wide));
    this._liveBtn.hidden = tab !== "plan";
    this._views[tab] ||= new spec.view(this.ctx);
    const view = this._views[tab];
    replace(this._content, view.el);
    try {
      await view.show(params);
    } catch (err) {
      this._toast(errorText(err));
    }
  }

  // A short message. `action` adds a button: `{ label, run }`.

  _toast(text, action = null) {
    const run = () => {
      this._toastEl.hidden = true;
      action.run();
    };
    replace(this._toastEl, h("span", null, text), action ? button(action.label, run, "small") : null);
    this._toastEl.hidden = false;
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => (this._toastEl.hidden = true), action ? TOAST_ACTION_MS : TOAST_MS);
  }
}

if (!customElements.get("house-plan-panel")) customElements.define("house-plan-panel", HousePlanPanel);
