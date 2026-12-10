/**
 * Backward-compatible re-exports for page-table caching.
 * Prefer `dataCache` + `cacheFirstSession` for new code.
 */

import {
  createDataCache,
  clearAllDataCaches,
  invalidateDataCaches,
  CACHE_NS,
} from "./dataCache";

export const createPageTableCache = createDataCache;
export const clearAllPageTableCaches = clearAllDataCaches;
export const invalidatePageTableCaches = invalidateDataCaches;
export { CACHE_NS, clearAllDataCaches, invalidateDataCaches };
