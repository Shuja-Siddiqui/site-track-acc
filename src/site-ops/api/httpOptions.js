import { isAbortError } from "../utils/isAbortError";

/** Merge optional AbortSignal into an axios config object. */
export const withSignal = (config = {}, signal) => {
  if (!signal) return config || {};
  return { ...(config || {}), signal };
};

/**
 * On abort: rethrow so cache-first sessions can ignore stale responses.
 * On other errors: return response payload (legacy API style).
 */
export const catchApiError = (err) => {
  if (isAbortError(err)) throw err;
  return err?.response?.data || err;
};
