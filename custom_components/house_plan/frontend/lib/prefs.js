// Panel preferences in localStorage, read synchronously so a view applies
// them before its first paint. A browser without storage gets the fallback.

const PREFIX = "house_plan.";

export function loadPref(key, fallback, storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(PREFIX + key);
    return raw === null || raw === undefined ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function savePref(key, value, storage = globalThis.localStorage) {
  try {
    storage?.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Private mode or a full quota: the choice lasts until reload.
  }
}

export function removePref(key, storage = globalThis.localStorage) {
  try {
    storage?.removeItem(PREFIX + key);
  } catch {
    // Nothing was stored.
  }
}
