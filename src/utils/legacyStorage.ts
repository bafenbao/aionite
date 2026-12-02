/**
 * localStorage access for aioNite settings.
 *
 * Settings are stored under the `aionite_*` key prefix. Users upgrading from the
 * predecessor build still have their values under the legacy `openplay_*` prefix,
 * so every read falls back to the legacy key and re-persists the value under the
 * new name (one-way migration). The legacy key is never deleted, so downgrading
 * or running both builds side by side keeps working.
 */

const PREFIX = "aionite_";
const LEGACY_PREFIX = "openplay_";

function getStore(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    // Private mode / disabled storage / non-browser test environment.
    return null;
  }
}

/** Derives the legacy key for a new-style key, or null when the key is not prefixed. */
function legacyKeyFor(key: string): string | null {
  return key.startsWith(PREFIX) ? LEGACY_PREFIX + key.slice(PREFIX.length) : null;
}

/**
 * Reads a setting, migrating a legacy value to the new key when it is still the
 * only one present. Returns null when neither key holds a value.
 */
export function readSetting(key: string): string | null {
  const store = getStore();
  if (!store) return null;

  try {
    const current = store.getItem(key);
    if (current !== null) return current;

    const legacyKey = legacyKeyFor(key);
    if (!legacyKey) return null;

    const legacyValue = store.getItem(legacyKey);
    if (legacyValue === null) return null;

    // Rewrite under the new name; keep the legacy key intact for rollback.
    store.setItem(key, legacyValue);
    return legacyValue;
  } catch {
    return null;
  }
}

/** Writes a setting under its new-style key. */
export function writeSetting(key: string, value: string): void {
  try {
    getStore()?.setItem(key, value);
  } catch {
    // Quota exceeded or storage unavailable: settings are non-critical.
  }
}

/**
 * Removes a setting. Both keys are cleared so an explicit reset cannot be undone
 * by the legacy fallback on the next read.
 */
export function removeSetting(key: string): void {
  const store = getStore();
  if (!store) return;

  try {
    store.removeItem(key);
    const legacyKey = legacyKeyFor(key);
    if (legacyKey) store.removeItem(legacyKey);
  } catch {
    // Ignore: nothing to clear.
  }
}
