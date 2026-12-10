import { createDataCache } from "./dataCache";
import { isAbortError, markAborted } from "./isAbortError";

/**
 * Cache-first fetch session with request-id + AbortController race protection.
 *
 * Rapid pagination example (1 → 2 → 3): only generation 3 may apply results;
 * older in-flight responses are aborted / ignored.
 *
 * @param {string} namespace
 * @param {{ ttlMs?: number, maxEntries?: number }} [cacheOptions]
 */
export const createCacheFirstSession = (namespace, cacheOptions = {}) => {
  const cache = createDataCache(namespace, cacheOptions);
  let generation = 0;
  /** @type {AbortController|null} */
  let controller = null;

  const beginRequest = () => {
    generation += 1;
    const requestId = generation;
    if (controller) {
      try {
        controller.abort();
      } catch {
        /* ignore */
      }
    }
    controller = new AbortController();
    const { signal } = controller;
    return {
      requestId,
      signal,
      isLatest: () => requestId === generation && !signal.aborted,
    };
  };

  return {
    namespace,
    cache,

    invalidate() {
      cache.invalidate();
    },

    getCached(keyParts) {
      return cache.get(keyParts);
    },

    abort() {
      if (controller) {
        try {
          controller.abort();
        } catch {
          /* ignore */
        }
      }
      generation += 1;
    },

    /**
     * @param {object} options
     * @param {object} options.keyParts - cache key (page, filters, search, …)
     * @param {(ctx: { signal: AbortSignal, requestId: number }) => Promise<any>} options.fetcher
     * @param {(data: any, meta: { fromCache: boolean, requestId: number }) => void} options.apply
     * @param {boolean} [options.silent] - skip loading UI
     * @param {boolean} [options.force] - skip reading cache
     * @param {(loading: boolean) => void} [options.setLoading] - table skeleton
     * @param {(err: any) => void} [options.onError]
     * @returns {Promise<{ data: any, fromCache: boolean, aborted: boolean, stale: boolean }>}
     */
    async run({
      keyParts = {},
      fetcher,
      apply,
      silent = false,
      force = false,
      setLoading,
      onError,
    }) {
      const { requestId, signal, isLatest } = beginRequest();

      const cached = !force ? cache.get(keyParts) : null;
      const hasCache = cached != null;

      if (hasCache && isLatest()) {
        try {
          apply(cached, { fromCache: true, requestId });
        } catch (err) {
          console.error(`[cacheFirst:${namespace}] apply(cache) failed`, err);
        }
        if (!silent && typeof setLoading === "function") {
          setLoading(false);
        }
      } else if (!silent && typeof setLoading === "function" && isLatest()) {
        setLoading(true);
      }

      try {
        const data = await fetcher({ signal, requestId });

        if (!isLatest()) {
          return { data: null, fromCache: hasCache, aborted: true, stale: true };
        }

        if (data !== undefined && data !== null) {
          cache.set(keyParts, data);
          apply(data, { fromCache: false, requestId });
        }

        return {
          data,
          fromCache: false,
          aborted: false,
          stale: false,
        };
      } catch (err) {
        if (isAbortError(err) || signal.aborted || !isLatest()) {
          return { data: null, fromCache: hasCache, aborted: true, stale: true };
        }
        if (typeof onError === "function") {
          onError(err);
        } else {
          console.error(`[cacheFirst:${namespace}] fetch failed`, err);
        }
        return {
          data: null,
          fromCache: hasCache,
          aborted: false,
          stale: false,
          error: err,
        };
      } finally {
        // Always clear loading for the latest request — including silent.
        // Otherwise a silent refresh that aborted a visible fetch leaves the
        // skeleton stuck forever (data applied, UI still "loading").
        if (isLatest() && typeof setLoading === "function") {
          setLoading(false);
        }
      }
    },
  };
};

/**
 * Wrap an axios-style API call so aborts rethrow instead of returning error payloads.
 * Use inside session.fetcher.
 */
export const guardAborted = async (promise) => {
  try {
    return await promise;
  } catch (err) {
    if (isAbortError(err)) throw err;
    throw err;
  }
};

export { isAbortError, markAborted };
