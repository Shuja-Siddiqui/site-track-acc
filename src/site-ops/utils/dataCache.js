/**
 * Central in-memory data cache for lists, pages, filters, and dropdowns.
 * Keyed by namespace + stable filter/page parts.
 */

const namespaceStores = new Map();

const DEFAULT_TTL_MS = 5 * 60 * 1000;
const DEFAULT_MAX_ENTRIES = 60;

export const CACHE_NS = {
  SITES: "sites",
  SITE_MANAGEMENT: "site-management",
  USERS: "users",
  MATERIAL_REQUESTS: "material-requests",
  PRODUCTS: "products",
  VENDORS: "vendors",
  STAGES: "stages",
  TASKS: "tasks",
  HOME_SITES: "home-sites",
  HOME_REQUESTS: "home-requests",
  HOME_GALLERY: "home-gallery",
  HOME_DAILY: "home-daily",
  DROPDOWN_SITE_NAMES: "dropdown:site-names",
  DROPDOWN_ASSIGNEES: "dropdown:assignees",
  DROPDOWN_PRODUCTS: "dropdown:products",
  DROPDOWN_PLOT_SIZES: "dropdown:plot-sizes",
  DROPDOWN_STAGES: "dropdown:stages",
  PAYMENTS: "payments",
};

export const stableCacheKey = (parts = {}) => {
  const normalized = {};
  Object.keys(parts || {})
    .sort()
    .forEach((key) => {
      const value = parts[key];
      if (value == null || value === "") return;
      if (typeof value === "object") {
        normalized[key] = JSON.stringify(value);
        return;
      }
      normalized[key] = String(value);
    });
  return JSON.stringify(normalized);
};

/**
 * @param {string} namespace
 * @param {{ ttlMs?: number, maxEntries?: number }} [options]
 */
export const createDataCache = (
  namespace,
  { ttlMs = DEFAULT_TTL_MS, maxEntries = DEFAULT_MAX_ENTRIES } = {},
) => {
  const ns = String(namespace || "default");
  if (!namespaceStores.has(ns)) {
    namespaceStores.set(ns, new Map());
  }
  const store = namespaceStores.get(ns);

  return {
    namespace: ns,

    key(parts) {
      return stableCacheKey(parts);
    },

    /** @returns {any|null} */
    get(parts) {
      const key = stableCacheKey(parts);
      const entry = store.get(key);
      if (!entry) return null;
      if (ttlMs > 0 && Date.now() - entry.savedAt > ttlMs) {
        store.delete(key);
        return null;
      }
      store.delete(key);
      store.set(key, entry);
      return entry.data;
    },

    set(parts, data) {
      const key = stableCacheKey(parts);
      if (store.has(key)) store.delete(key);
      store.set(key, { data, savedAt: Date.now() });
      while (store.size > maxEntries) {
        const oldestKey = store.keys().next().value;
        store.delete(oldestKey);
      }
    },

    invalidate() {
      store.clear();
    },

    size() {
      return store.size;
    },
  };
};

/** Invalidate one or more namespaces (after create/update/delete). */
export const invalidateDataCaches = (...namespaces) => {
  namespaces.flat().forEach((ns) => {
    const store = namespaceStores.get(String(ns));
    if (store) store.clear();
  });
};

/** Clear every data cache (logout / hard reset). */
export const clearAllDataCaches = () => {
  namespaceStores.forEach((store) => store.clear());
};

/** Related site list caches that must stay in sync. */
export const invalidateSiteListCaches = () => {
  invalidateDataCaches(CACHE_NS.SITES, CACHE_NS.SITE_MANAGEMENT, CACHE_NS.HOME_SITES, CACHE_NS.DROPDOWN_SITE_NAMES);
};
