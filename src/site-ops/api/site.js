import axios from "axios";
import config from "./config";
import { catchApiError, withSignal } from "./httpOptions";

const BASE_URL = config.BASE_URL;

/**
 * Prefer live Procure accessToken over an explicit/stale page-closure token.
 * Access JWTs expire in ~15m; closures would keep sending the expired value.
 */
const resolveAccessToken = (explicit) => {
  const normalize = (val) => {
    if (val == null) return null;
    const s = String(val).trim();
    if (!s || s === "null" || s === "undefined") return null;
    return s;
  };
  try {
    if (typeof window !== "undefined") {
      const live =
        normalize(window.localStorage.getItem("accessToken")) ||
        normalize(window.localStorage.getItem("token"));
      if (live) return live;
    }
  } catch {
    /* ignore */
  }
  return normalize(explicit);
};

const authHeaders = (token) => {
  const resolved = resolveAccessToken(token);
  return resolved ? { Authorization: `Bearer ${resolved}` } : {};
};

export const getAllSites = async (token, params = {}, axiosConfig = {}) => {
  try {
    const res = await axios.get(
      `${BASE_URL}/site/`,
      withSignal(
        {
          headers: { ...authHeaders(token) },
          params,
        },
        axiosConfig?.signal,
      ),
    );
    return res?.data;
  } catch (err) {
    return catchApiError(err);
  }
};
export const getAllSitesWithName = async (token, axiosConfig = {}) => {
  try {
    const res = await axios.get(
      `${BASE_URL}/site/site-names`,
      withSignal(
        {
          headers: { ...authHeaders(token) },
        },
        axiosConfig?.signal,
      ),
    );
    return res?.data;
  } catch (err) {
    return catchApiError(err);
  }
};
export const getSiteById = async (id, token, options = {}) => {
  try {
    const params = {};
    if (options?.lite) params.lite = 1;
    const res = await axios.get(
      `${BASE_URL}/site/${id}`,
      withSignal(
        {
          headers: { ...authHeaders(token) },
          params,
        },
        options?.signal,
      ),
    );
    return res.data;
  } catch (err) {
    return catchApiError(err);
  }
};

export const getSiteAssignableUsers = async (token, axiosConfig = {}) => {
  try {
    const res = await axios.get(
      `${BASE_URL}/site/assignees`,
      withSignal(
        {
          headers: { ...authHeaders(token) },
        },
        axiosConfig?.signal,
      ),
    );
    return res.data;
  } catch (err) {
    return catchApiError(err);
  }
};


/** Purchasers are company-scoped in Procure — never send site purchaser assignees. */
const withoutSitePurchasers = (data) => {
  if (!data || typeof data !== "object") return data;
  const { purchasers: _ignored, ...rest } = data;
  return rest;
};

export const createSite = async (data, token) => {
  try {
    const res = await axios.post(`${BASE_URL}/site/`, withoutSitePurchasers(data), {
      headers: { ...authHeaders(token) },
    });
    return res.data;
  } catch (err) {
    return catchApiError(err);
  }
};

export const updateSite = async (id, data, token) => {
  try {
    const res = await axios.put(`${BASE_URL}/site/${id}`, withoutSitePurchasers(data), {
      headers: { ...authHeaders(token) },
    });
    return res.data;
  } catch (err) {
    return catchApiError(err);
  }
};

export const updateSiteCurrentStage = async (id, currentStage, token) => {
  try {
    const res = await axios.patch(
      `${BASE_URL}/site/${id}/current-stage`,
      { currentStage },
      {
        headers: { ...authHeaders(token) },
      },
    );
    return res.data;
  } catch (err) {
    return err?.response?.data || err;
  }
};

export const deleteSite = async (id, token) => {
  try {
    const res = await axios.delete(`${BASE_URL}/site/${id}`, {
      headers: { ...authHeaders(token) },
    });
    return res.data;
  } catch (err) {
    return err;
  }
};

