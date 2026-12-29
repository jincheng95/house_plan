// Calls to the integration. Every panel read and write goes through here.

import { indexCatalogue, readSuggestions } from "./suggest.js";
import { loadDrawings } from "../symbols/index.js";

const DOMAIN = "house_plan";

export class Api {
  constructor(getHass) {
    this.getHass = getHass;
  }

  ws(type, payload = {}) {
    return this.getHass().callWS({ type: `${DOMAIN}/${type}`, ...payload });
  }

  // `{ plan, revision }`

  getPlan() {
    return this.ws("plan/get");
  }

  // Fails with code `plan_changed` when `revision` is stale.

  savePlan(plan, revision) {
    return this.ws("plan/save", { plan, revision });
  }

  // `{ errors: [{ path, message }], warnings: [...], plan }`, without storing.
  // `plan` is the checked plan with defaults filled, or null when there are errors.

  validate(plan) {
    return this.ws("plan/validate", { plan });
  }

  // `[{ revision, saved_at, floors, rooms, items }]`, newest first: the plans
  // that earlier saves replaced.

  async restorePoints() {
    return (await this.ws("history/list")).points;
  }

  // Stores a restore point's plan as a new save. `{ revision }`

  restore(revision) {
    return this.ws("history/restore", { revision });
  }

  // The catalogue with lookups added.

  async catalogue() {
    const catalogue = await this.ws("catalogue/get");
    await loadDrawings(catalogue.drawings);
    return indexCatalogue(catalogue);
  }

  // `{ entity_id: [kind id, ...] }`, best first.

  async suggest(entityIds) {
    return readSuggestions(await this.ws("suggest", { entity_ids: entityIds }));
  }

  // Calls back with `{ plan, revision }` now and after each commit. Resolves
  // to an unsubscribe function.

  subscribe(callback) {
    const connection = this.getHass()?.connection;
    if (!connection?.subscribeMessage) return Promise.resolve(() => {});
    return connection.subscribeMessage(callback, { type: `${DOMAIN}/plan/subscribe` });
  }
}

export function errorText(err) {
  if (!err) return "Unknown error";
  if (typeof err === "string") return err;
  return err.message || err.code || JSON.stringify(err);
}
