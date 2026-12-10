import axios from "axios";
import config from "./config";

const BASE_URL = config.BASE_URL;

export const getTotalMaterialById = async (id, token, options = {}) => {
  try {
    const params = {};
    if (options?.limit) params.limit = options.limit;
    const res = await axios.get(`${BASE_URL}/materialTotal/${id}`, {
      headers: { Authorization: `Bearer ${token}` },
      params,
    });
    return res.data;
  } catch (err) {
    return err;
  }
};

export const createTotalMaterial = async ( data, token) => {
  try {
    const res = await axios.post(`${BASE_URL}/materialTotal/`, data, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.data;
  } catch (err) {
    return err;
  }
};

