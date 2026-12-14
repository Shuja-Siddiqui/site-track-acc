import axios from "axios";
import config from "./config";
import { catchApiError, withSignal } from "./httpOptions";

const BASE_URL = config.BASE_URL;

const asUserId = (value) => {
  const s = String(value ?? "").trim();
  if (!s || s === "0" || s === "null" || s === "undefined") return "";
  return s;
};

const normalizeStage = (stage) => ({
  ...stage,
  status: String(stage?.status || "pending").toLowerCase(),
  userId: asUserId(stage?.userId || stage?.user_id),
  user_id: asUserId(stage?.userId || stage?.user_id),
  comment: stage?.comment || "",
  forwardAt: stage?.forwardAt || stage?.forward_at || null,
  receivedAt: stage?.receivedAt || stage?.received_at || null,
});

const normalizeRequestShape = (request) => {
  if (!request || typeof request !== "object") return request;
  return {
    ...request,
    status: String(request.status || "pending").toLowerCase(),
    released_qty: request.released_qty ?? request.releasedQty ?? 0,
    received_qty: request.received_qty ?? request.receivedQty ?? 0,
    re_released_qty: request.re_released_qty ?? request.reReleasedQty ?? 0,
    re_received_qty: request.re_received_qty ?? request.reReceivedQty ?? 0,
    reReleasedQty: request.reReleasedQty ?? request.re_released_qty ?? 0,
    reReceivedQty: request.reReceivedQty ?? request.re_received_qty ?? 0,
    receivedInGoodCondition:
      request.receivedInGoodCondition ?? request.received_in_good_condition ?? null,
    received_in_good_condition:
      request.received_in_good_condition ?? request.receivedInGoodCondition ?? null,
    receivingIssueReason:
      request.receivingIssueReason ?? request.receiving_issue_reason ?? "",
    receiving_issue_reason:
      request.receiving_issue_reason ?? request.receivingIssueReason ?? "",
    extraStageWiseQty:
      request.extraStageWiseQty ?? request.extra_stage_wise_qty ?? null,
    extra_stage_wise_qty:
      request.extra_stage_wise_qty ?? request.extraStageWiseQty ?? null,
    stages: Array.isArray(request.stages) ? request.stages.map(normalizeStage) : [],
  };
};

const normalizeApiResponse = (responseData) => {
  if (!responseData || typeof responseData !== "object") return responseData;
  const payload = responseData.data;
  if (Array.isArray(payload)) {
    return {
      ...responseData,
      data: payload.map(normalizeRequestShape),
    };
  }
  if (payload && typeof payload === "object" && Array.isArray(payload.items)) {
    return {
      ...responseData,
      data: {
        ...payload,
        items: payload.items.map(normalizeRequestShape),
      },
    };
  }
  return { ...responseData, data: normalizeRequestShape(payload) };
};

const toApiPayload = (payload = {}) => {
  const base = { ...payload };
  if (base.released_qty !== undefined) base.releasedQty = base.released_qty;
  if (base.received_qty !== undefined) base.receivedQty = base.received_qty;
  if (base.re_released_qty !== undefined) base.reReleasedQty = base.re_released_qty;
  if (base.re_received_qty !== undefined) base.reReceivedQty = base.re_received_qty;
  if (base.received_in_good_condition !== undefined) {
    base.receivedInGoodCondition = base.received_in_good_condition;
  }
  if (base.receiving_issue_reason !== undefined) {
    base.receivingIssueReason = base.receiving_issue_reason;
  }
  if (base.extra_stage_wise_qty !== undefined) {
    base.extraStageWiseQty = base.extra_stage_wise_qty;
  }
  return base;
};

export const getAllRequest = async (token, params = {}, axiosConfig = {}) => {
  try {
    const res = await axios.get(
      `${BASE_URL}/request/`,
      withSignal(
        {
          headers: { Authorization: `Bearer ${token}` },
          params,
        },
        axiosConfig?.signal,
      ),
    );
    return normalizeApiResponse(res?.data);
  } catch (err) {
    return catchApiError(err);
  }
};

export const getRequestById = async (id, token, siteId) => {
  try {
    const params = {};
    if (siteId) params.siteId = siteId;
    const res = await axios.get(`${BASE_URL}/request/${id}`, {
      headers: { Authorization: `Bearer ${token}` },
      params,
    });
    return normalizeApiResponse(res.data);
  } catch (err) {
    return err?.response?.data || err;
  }
};
export const getRequestBySiteId = async (id, token, options = {}) => {
  try {
    const params = {};
    if (options?.summary) params.summary = 1;
    if (options?.limit) params.limit = options.limit;
    const res = await axios.get(`${BASE_URL}/request/site/${id}`, {
      headers: { Authorization: `Bearer ${token}` },
      params,
    });
    return normalizeApiResponse(res.data);
  } catch (err) {
    return err?.response?.data || err;
  }
};

export const createRequest = async (data, token) => {
  try {
    const res = await axios.post(`${BASE_URL}/request/`, toApiPayload(data), {
      headers: { Authorization: `Bearer ${token}` },
    });
    return normalizeApiResponse(res.data);
  } catch (err) {
    return err?.response?.data || { status: 500, message: err?.message || "Request failed" };
  }
};

export const uploadSanitaryImage = async (file, token) => {
  try {
    const body = new FormData();
    body.append("image", file);
    const res = await axios.post(`${BASE_URL}/request/upload-sanitary-image`, body, {
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "multipart/form-data",
      },
    });
    return res?.data;
  } catch (err) {
    return (
      err?.response?.data || {
        status: err?.response?.status || 500,
        message: err?.message || "Image upload failed",
      }
    );
  }
};

export const updateRequest = async (id, data, token) => {
  try {
    const res = await axios.put(`${BASE_URL}/request/${id}`, toApiPayload(data), {
      headers: { Authorization: `Bearer ${token}` },
    });
    return normalizeApiResponse(res.data);
  } catch (err) {
    return (
      err?.response?.data || {
        status: err?.response?.status || 500,
        message: err?.message || "Request update failed",
      }
    );
  }
};

export const deleteRequest = async (id, token) => {
  try {
    const res = await axios.delete(`${BASE_URL}/request/${id}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.data;
  } catch (err) {
    return err;
  }
};
export const getRequestsByStage = async (data, token, axiosConfig = {}) => {
  try {
    const res = await axios.post(
      `${BASE_URL}/request/by-stage`,
      data,
      withSignal(
        {
          headers: { Authorization: `Bearer ${token}` },
        },
        axiosConfig?.signal,
      ),
    );
    return normalizeApiResponse(res.data);
  } catch (err) {
    return catchApiError(err);
  }
};

export const getRequestFulfillments = async (id, token) => {
  try {
    const res = await axios.get(`${BASE_URL}/request/${id}/fulfillments`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return res?.data;
  } catch (err) {
    return err?.response?.data || err;
  }
};

export const getRequestDispatchContext = async (id, token) => {
  try {
    const res = await axios.get(`${BASE_URL}/request/${id}/dispatch-context`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return res?.data;
  } catch (err) {
    return err?.response?.data || err;
  }
};

/** Link a Direct Delivery purchase to this MR and auto-approve ACCOUNT. */
export const completeRequestFulfillment = async (id, data, token) => {
  try {
    const res = await axios.post(
      `${BASE_URL}/request/${id}/fulfillments/complete`,
      data,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    return res?.data;
  } catch (err) {
    return (
      err?.response?.data || {
        status: err?.response?.status || 500,
        message: err?.message || "Failed to link Direct Delivery",
      }
    );
  }
};

