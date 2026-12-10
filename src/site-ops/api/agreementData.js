import axios from "axios";
import config from "./config";

const BASE_URL = config.BASE_URL;

export const getAgreementFileUrl = (fileId) =>
  `${BASE_URL}/agreementData/file/${fileId}`;

export const getAgreementDataBySiteId = async (id, token) => {
  try {
    const res = await axios.get(`${BASE_URL}/agreementData/${id}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.data;
  } catch (err) {
    return err;
  }
};

export const createOrUpdateAgreementData = async (payload, token) => {
  try {
    const res = await axios.post(`${BASE_URL}/agreementData`, payload, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.data;
  } catch (err) {
    return err;
  }
};

export const deleteAgreementDataBySiteId = async (id, token) => {
  try {
    const res = await axios.delete(`${BASE_URL}/agreementData/${id}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.data;
  } catch (err) {
    return err;
  }
};

export const deleteAgreementFileBySiteId = async (id, fileId, token, fileName) => {
  try {
    const res = await axios.delete(`${BASE_URL}/agreementData/${id}/file`, {
      headers: { Authorization: `Bearer ${token}` },
      data: { fileId, fileName },
    });
    return res.data;
  } catch (err) {
    return err;
  }
};
