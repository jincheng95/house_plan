// Lovelace card `custom:house-plan-card`. Draws one floor or one room of the
// house plan, flat or in 3D, with live device states.
//
//   type: custom:house-plan-card
//   floor: <floor id, name or HA floor id>     optional, the first floor otherwise
//   area: <HA area id>                         optional, draws that room only
//   view: 2d | 3d
//   live: true | false
//   tap: more-info | none
//   title: <text>                              optional
//
// Home Assistant loads this file on every page, so it holds only the
// element's shell. The drawing code in `card-view.js` loads when a card is
// first put on a page.

const DEFAULTS = { view: "2d", live: true, tap: "more-info" };

class HousePlanCard extends HTMLElement {
  constructor() {
    super();
    this._config = { ...DEFAULTS };
    this._hass = null;
    this._view = null;
    this._loading = null;
  }

  static getStubConfig() {
    return { view: "2d", live: true };
  }

  setConfig(config) {
    if (config.view && !["2d", "3d"].includes(config.view)) throw new Error("view must be 2d or 3d");
    if (config.tap && !["more-info", "none"].includes(config.tap)) throw new Error("tap must be more-info or none");
    this._config = { ...DEFAULTS, ...config };
    if (this._view) this._view.configChanged();
  }

  get config() {
    return this._config;
  }

  getCardSize() {
    return 5;
  }

  getGridOptions() {
    return { columns: 12, rows: 5, min_columns: 6, min_rows: 3 };
  }

  set hass(hass) {
    this._hass = hass;
    if (this._view) this._view.hassChanged(hass);
  }

  get hass() {
    return this._hass;
  }

  connectedCallback() {
    if (this._view) {
      this._view.connected();
      return;
    }
    this._loading ||= import("./card-view.js")
      .then((module) => {
        this._view = new module.CardView(this);
        if (this.isConnected) this._view.connected();
      })
      .catch((err) => {
        this._loading = null;
        console.error("house-plan-card: the drawing code did not load", err);
      });
  }

  disconnectedCallback() {
    if (this._view) this._view.disconnected();
  }
}

if (!customElements.get("house-plan-card")) customElements.define("house-plan-card", HousePlanCard);

window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === "house-plan-card")) {
  window.customCards.push({
    type: "house-plan-card",
    name: "House Plan",
    description: "A floor or a room of the house plan with live device states.",
    preview: false,
  });
}
