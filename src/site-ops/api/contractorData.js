import axios from "axios";
import config from "./config";

const BASE_URL = config.BASE_URL;

export const getContractorDataBySiteId = async (id, token) => {
  try {
    const res = await axios.get(`${BASE_URL}/contractorData/${id}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.data;
  } catch (err) {
    return err;
  }
};

export const createOrUpdateContractorData = async (payload, token) => {
  try {
    const res = await axios.post(`${BASE_URL}/contractorData`, payload, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.data;
  } catch (err) {
    return err;
  }
};
