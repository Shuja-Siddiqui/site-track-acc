/**
 * Site-ops API config for Vite / Procure.
 * BASE_URL must end with `/api/v1` so helpers hit `/api/v1/site`, etc.
 */
const trimSlash = (value) => String(value || "").replace(/\/+$/, "");

const envBase = trimSlash(import.meta.env.VITE_API_URL || "");

/** Origin from env, or empty for same-origin Vite proxy. */
const origin = envBase;

const BASE_URL = origin ? `${origin}/api/v1` : "/api/v1";

/** Frontend origin for shareable links (materials deep links, etc.). */
const APP_URL =
  trimSlash(import.meta.env.VITE_APP_URL) ||
  (typeof window !== "undefined" ? window.location.origin : "");

const config = {
  BASE_URL,
  APP_URL,
};

export default config;
