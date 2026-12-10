import axios from "axios";
import { clearAllDataCaches } from "../utils/dataCache";
import { resolveSiteOpsToken } from "../shims/authBridge";
import { refreshAccessToken } from "@/lib/queryClient";

const AUTH_STORAGE_KEYS = [
  "user",
  "token",
  "role",
  "push_subscription_endpoint",
  "push_subscription_user",
  "isEdit",
  "accessToken",
  "refreshToken",
];

export const clearAuthStorage = () => {
  AUTH_STORAGE_KEYS.forEach((key) => localStorage.removeItem(key));
  clearAllDataCaches();
};

const isPublicAuthRequest = (config) => {
  const url = String(config?.url || "");
  return (
    url.includes("/user/login") ||
    url.includes("/auth/login") ||
    url.includes("/auth/refresh") ||
    url.includes("/user/forgot-password") ||
    url.includes("/user/verify-reset-code") ||
    url.includes("/user/reset-password")
  );
};

let interceptorsAttached = false;

/**
 * Attach Bearer token on every request.
 * On 401: refresh access token (same as Procure queryClient) and retry once.
 * Only hard-logout if refresh fails — avoids Site Tracking bouncing to /login
 * every ~15m when the JWT expires.
 */
export const setupAxiosAuth = () => {
  if (interceptorsAttached) return;
  interceptorsAttached = true;

  axios.interceptors.request.use((config) => {
    if (isPublicAuthRequest(config)) return config;

    // Always prefer live accessToken over stale Bearer from page closures
    // (many ST pages capture localStorage.token once at mount).
    const token = resolveSiteOpsToken();
    if (token) {
      config.headers = config.headers || {};
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  });

  axios.interceptors.response.use(
    (response) => response,
    async (error) => {
      const status = error?.response?.status;
      const config = error?.config;

      if (status !== 401 || !config || isPublicAuthRequest(config)) {
        return Promise.reject(error);
      }

      // Already retried after refresh — give up.
      if (config.__siteOpsAuthRetry) {
        clearAuthStorage();
        if (window.location.pathname !== "/login") {
          window.location.assign("/login");
        }
        return Promise.reject(error);
      }

      try {
        const newToken = await refreshAccessToken();
        if (!newToken) {
          clearAuthStorage();
          if (window.location.pathname !== "/login") {
            window.location.assign("/login");
          }
          return Promise.reject(error);
        }

        config.__siteOpsAuthRetry = true;
        config.headers = config.headers || {};
        config.headers.Authorization = `Bearer ${newToken}`;
        return axios(config);
      } catch (refreshErr) {
        clearAuthStorage();
        if (window.location.pathname !== "/login") {
          window.location.assign("/login");
        }
        return Promise.reject(refreshErr);
      }
    },
  );
};
