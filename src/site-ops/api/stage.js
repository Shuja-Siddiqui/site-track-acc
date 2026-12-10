import axios from "axios";
import config from "./config";
import { catchApiError, withSignal } from "./httpOptions";

const BASE_URL = config.BASE_URL;

const normalizeAxiosError = (err) =>
  err?.response?.data || {
    status: err?.response?.status || 500,
    message: err?.message || "Request failed",
  };

export const getAllStages = async (token, params = {}, axiosConfig = {}) => {
  try {
    const query = {};
    if (params?.plotSizeId) query.plotSizeId = params.plotSizeId;
    if (params?.plot_size) query.plot_size = params.plot_size;
    const res = await axios.get(
      `${BASE_URL}/stage/`,
      withSignal(
        {
          headers: { Authorization: `Bearer ${token}` },
          params: query,
        },
        axiosConfig?.signal || params?.signal,
      ),
    );
    return res.data;
  } catch (err) {
    if (err?.name === "AbortError" || err?.code === "ERR_CANCELED") throw err;
    return normalizeAxiosError(err);
  }
};

export const getPlotSizes = async (token, axiosConfig = {}) => {
  try {
    const res = await axios.get(
      `${BASE_URL}/stage/plot-sizes`,
      withSignal(
        {
          headers: { Authorization: `Bearer ${token}` },
        },
        axiosConfig?.signal,
      ),
    );
    return res.data;
  } catch (err) {
    return catchApiError(err);
  }
};

export const createPlotSize = async (data, token) => {
  try {
    const res = await axios.post(`${BASE_URL}/stage/plot-sizes`, data, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.data;
  } catch (err) {
    return normalizeAxiosError(err);
  }
};

export const updatePlotSize = async (id, data, token) => {
  try {
    const res = await axios.put(`${BASE_URL}/stage/plot-sizes/${id}`, data, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.data;
  } catch (err) {
    return normalizeAxiosError(err);
  }
};

export const deletePlotSize = async (id, token) => {
  try {
    const res = await axios.delete(`${BASE_URL}/stage/plot-sizes/${id}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.data;
  } catch (err) {
    return normalizeAxiosError(err);
  }
};

export const createStage = async (data, token) => {
  try {
    const res = await axios.post(`${BASE_URL}/stage/`, data, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.data;
  } catch (err) {
    return normalizeAxiosError(err);
  }
};

export const updateStage = async (id, data, token) => {
  try {
    const res = await axios.put(`${BASE_URL}/stage/${id}`, data, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.data;
  } catch (err) {
    return normalizeAxiosError(err);
  }
};

export const deleteStage = async (id, token) => {
  try {
    const res = await axios.delete(`${BASE_URL}/stage/${id}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.data;
  } catch (err) {
    return normalizeAxiosError(err);
  }
};

export const createStageItem = async (stageId, data, token) => {
  try {
    const res = await axios.post(`${BASE_URL}/stage/${stageId}/items`, data, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.data;
  } catch (err) {
    return normalizeAxiosError(err);
  }
};

export const createStageItemsBulk = async (stageId, data, token) => {
  try {
    const res = await axios.post(`${BASE_URL}/stage/${stageId}/items/bulk`, data, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.data;
  } catch (err) {
    return normalizeAxiosError(err);
  }
};

export const updateStageItem = async (stageId, itemId, data, token) => {
  try {
    const res = await axios.put(
      `${BASE_URL}/stage/${stageId}/items/${itemId}`,
      data,
      {
        headers: { Authorization: `Bearer ${token}` },
      },
    );
    return res.data;
  } catch (err) {
    return normalizeAxiosError(err);
  }
};

export const deleteStageItem = async (stageId, itemId, token) => {
  try {
    const res = await axios.delete(`${BASE_URL}/stage/${stageId}/items/${itemId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.data;
  } catch (err) {
    return normalizeAxiosError(err);
  }
};
