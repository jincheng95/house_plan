// Catalogue lookups, and the reader for the backend's kind suggestions.

// Adds `byId` and kinds grouped by category to the catalogue as loaded.

export function indexCatalogue(catalogue) {
  const kinds = catalogue?.kinds || [];
  const byId = Object.fromEntries(kinds.map((k) => [k.id, k]));
  const categories = (catalogue?.categories || []).map((c) => ({ ...c, kinds: kinds.filter((k) => k.category === c.id) }));
  return { ...catalogue, kinds, byId, categories };
}

// The backend's answer in one shape: `{ entity_id: [kind id, ...] }`. The
// backend sends `{ suggestions: { entity_id: { kinds: [{ kind, label, score }] } } }`.

export function readSuggestions(answer) {
  const raw = answer?.suggestions || answer || {};
  const out = {};
  for (const [entityId, entry] of Object.entries(raw)) {
    const list = Array.isArray(entry) ? entry : entry?.kinds;
    if (!Array.isArray(list)) continue;
    out[entityId] = list.map((one) => (typeof one === "string" ? one : one?.kind || one?.id)).filter(Boolean);
  }
  return out;
}
