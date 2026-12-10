import axios from "axios";
import config from "./config";
import { createTotalMaterial } from "./totalMaterial";

const BASE_URL = config.BASE_URL;

export const getAllFile = async (token) => {
  try {
    const res = await axios.get(`${BASE_URL}/file/`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return res?.data;
  } catch (err) {
    return err;
  }
};

/**
 * Legacy ST Excel upload endpoint was retired (410).
 * Site-ops upload UI falls back here — forward to materialTotal instead.
 */
export const createFile = async (data, token) => {
  try {
    return await createTotalMaterial(data, token);
  } catch (err) {
    return err;
  }
};
