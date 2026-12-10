import axios from "axios";
import config from "./config";
import { catchApiError, withSignal } from "./httpOptions";

const BASE_URL = config.BASE_URL;

export const getAllProduct = async (token, axiosConfig = {}) => {
  try {
    const res = await axios.get(
      `${BASE_URL}/product/`,
      withSignal(
        {
          headers: { Authorization: `Bearer ${token}` },
        },
        axiosConfig?.signal,
      ),
    );
    return res?.data;
  } catch (err) {
    return catchApiError(err);
  }
};

export const getProductNominals = async (token, axiosConfig = {}) => {
  try {
    const res = await axios.get(
      `${BASE_URL}/product/nominals`,
      withSignal(
        {
          headers: { Authorization: `Bearer ${token}` },
        },
        axiosConfig?.signal,
      ),
    );
    return res?.data;
  } catch (err) {
    return catchApiError(err);
  }
};

export const getProductNominalSkus = async (nominalId, token, axiosConfig = {}) => {
  try {
    const res = await axios.get(
      `${BASE_URL}/product/nominals/${nominalId}/skus`,
      withSignal(
        {
          headers: { Authorization: `Bearer ${token}` },
        },
        axiosConfig?.signal,
      ),
    );
    return res?.data;
  } catch (err) {
    return catchApiError(err);
  }
};

/** Procure company/purchaser wall → site-ops product_nominal ids. */
export const getProcureNominalScope = async (token, axiosConfig = {}) => {
  try {
    const res = await axios.get(
      `${BASE_URL}/product/procure-nominal-scope`,
      withSignal(
        {
          headers: { Authorization: `Bearer ${token}` },
        },
        axiosConfig?.signal,
      ),
    );
    return res?.data;
  } catch (err) {
    return catchApiError(err);
  }
};

export const getProductByBillId = async (billId, token) => {
  try {
    const res = await axios.get(`${BASE_URL}/product/bill-products/${billId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.data;
  } catch (err) {
    return err;
  }
};

export const getPaidProductsBySiteAndProduct = async (
  siteId,
  productId,
  token
) => {
  try {
    const res = await axios.get(
      `${BASE_URL}/product/paid-products/${siteId}/${productId}`,
      {
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    return res.data;
  } catch (err) {
    return err;
  }
};

export const createProduct = async (data, token) => {
  try {
    const res = await axios.post(`${BASE_URL}/product/`, data, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.data;
  } catch (err) {
    return err;
  }
};

export const updateProduct = async (id, data, token) => {
  try {
    const res = await axios.put(`${BASE_URL}/product/${id}`, data, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.data;
  } catch (err) {
    return err;
  }
};

export const deleteProduct = async (id, token) => {
  try {
    const res = await axios.delete(`${BASE_URL}/product/${id}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.data;
  } catch (err) {
    return err;
  }
};
export const getLastPurchasedProduct = async (siteId, productId, token) => {
  try {
    const res = await axios.get(
      `${BASE_URL}/product/last-purchased/${siteId}/${productId}`,
      {
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    return res.data;
  } catch (err) {
    return err;
  }
};
