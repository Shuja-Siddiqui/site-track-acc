import axios from "axios";
import config from "./config";
import { withSignal, catchApiError } from "./httpOptions";

const BASE_URL = config.BASE_URL;

export const getStageMaterialById = async (id, token, options = {}) => {
  try {
    const params = {};
    if (options?.skipRecalc || options?.summary || options?.dashboard) {
      params.skipRecalc = 1;
    }
    const res = await axios.get(
      `${BASE_URL}/stageMaterial/${id}`,
      withSignal(
        {
          headers: { Authorization: `Bearer ${token}` },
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

/** Bulk fetch stage materials for many sites (one round-trip). */
export const getStageMaterialsBulk = async (siteIds, token, options = {}) => {
  try {
    const ids = (Array.isArray(siteIds) ? siteIds : [])
      .map((id) => Number(id))
      .filter((id) => Number.isFinite(id) && id > 0);
    const res = await axios.post(
      `${BASE_URL}/stageMaterial/bulk`,
      {
        siteIds: ids,
        skipRecalc: options?.skipRecalc !== false,
      },
      withSignal(
        {
          headers: { Authorization: `Bearer ${token}` },
        },
        options?.signal,
      ),
    );
    return res.data;
  } catch (err) {
    return catchApiError(err);
  }
};

export const createStageMaterial = async (data, token) => {
  try {
    const res = await axios.post(`${BASE_URL}/stageMaterial/`, data, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.data;
  } catch (err) {
    return err;
  }
};
