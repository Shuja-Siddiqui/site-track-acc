import axios from "axios";
import config from "./config";

const BASE_URL = config.BASE_URL;

export const getExtraMaterialBySiteId = async (siteId, token) => {
  try {
    const res = await axios.get(`${BASE_URL}/extraMaterial/${siteId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.data;
  } catch (err) {
    return err;
  }
};
