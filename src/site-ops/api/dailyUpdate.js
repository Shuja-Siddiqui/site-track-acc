import axios from "axios";
import config from "./config";

const BASE_URL = config.BASE_URL;

export const getDailyUpdateBySiteAndDate = async (siteId, date, token) => {
  try {
    const res = await axios.get(`${BASE_URL}/dailyUpdate/${siteId}`, {
      params: { date },
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.data;
  } catch (err) {
    return err;
  }
};

export const upsertDailyUpdate = async (data, token) => {
  try {
    const res = await axios.post(`${BASE_URL}/dailyUpdate`, data, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.data;
  } catch (err) {
    return err;
  }
};

export const getDailyUpdateHistoryBySite = async (siteId, token, limit = 7) => {
  try {
    const res = await axios.get(`${BASE_URL}/dailyUpdate/${siteId}/history`, {
      params: { limit },
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.data;
  } catch (err) {
    return err;
  }
};

export const getDailyIssuesBySiteAndDate = async (siteId, date, token) => {
  try {
    const res = await axios.get(`${BASE_URL}/dailyUpdate/issues/${siteId}`, {
      params: { date },
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.data;
  } catch (err) {
    return err;
  }
};

export const upsertDailyIssues = async (data, token) => {
  try {
    const res = await axios.post(`${BASE_URL}/dailyUpdate/issues`, data, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.data;
  } catch (err) {
    return err;
  }
};

export const getDailyIssuesHistoryBySite = async (siteId, token, limit = 30) => {
  try {
    const res = await axios.get(`${BASE_URL}/dailyUpdate/issues/${siteId}/history`, {
      params: { limit },
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.data;
  } catch (err) {
    return err;
  }
};

export const getAllDailyIssuesHistory = async (
  token,
  { limit = 50, siteIds = [] } = {},
) => {
  try {
    const res = await axios.get(`${BASE_URL}/dailyUpdate/issues/history`, {
      params: {
        limit,
        ...(Array.isArray(siteIds) && siteIds.length > 0
          ? { siteIds: siteIds.join(",") }
          : {}),
      },
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.data;
  } catch (err) {
    return err;
  }
};

export const getDailySiteProgressBySiteAndDate = async (siteId, date, token) => {
  try {
    const res = await axios.get(`${BASE_URL}/dailyUpdate/site-progress/${siteId}`, {
      params: { date },
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.data;
  } catch (err) {
    return err;
  }
};

export const upsertDailySiteProgress = async (data, token) => {
  try {
    const res = await axios.post(`${BASE_URL}/dailyUpdate/site-progress`, data, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.data;
  } catch (err) {
    return err;
  }
};

export const getDailySiteProgressHistoryBySite = async (siteId, token, limit = 30) => {
  try {
    const res = await axios.get(`${BASE_URL}/dailyUpdate/site-progress/${siteId}/history`, {
      params: { limit },
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.data;
  } catch (err) {
    return err;
  }
};

export const getAllDailySiteProgressHistory = async (
  token,
  { limit = 50, siteIds = [] } = {},
) => {
  try {
    const res = await axios.get(`${BASE_URL}/dailyUpdate/site-progress/history`, {
      params: {
        limit,
        ...(Array.isArray(siteIds) && siteIds.length > 0
          ? { siteIds: siteIds.join(",") }
          : {}),
      },
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.data;
  } catch (err) {
    return err;
  }
};

export const getDailyUpdatePhotos = async (siteId, date, token, options = {}) => {
  try {
    const params = {};
    if (date) params.date = date;
    if (options?.limit) params.limit = options.limit;
    const res = await axios.get(`${BASE_URL}/dailyUpdate/photos/${siteId}`, {
      params,
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.data;
  } catch (err) {
    return (
      err?.response?.data || {
        status: err?.response?.status || 500,
        message: err?.message || "Failed to fetch photos",
      }
    );
  }
};

/** Site gallery — all uploaded images for a site (no date filter). */
export const getSiteGalleryPhotos = async (siteId, token, options = {}) => {
  try {
    const params = {};
    if (options?.all) params.all = 1;
    else if (options?.limit) params.limit = options.limit;
    if (options?.imagesOnly) params.imagesOnly = 1;
    const res = await axios.get(
      `${BASE_URL}/dailyUpdate/photos/site/${siteId}`,
      {
        params,
        headers: { Authorization: `Bearer ${token}` },
      },
    );
    return res.data;
  } catch (err) {
    return (
      err?.response?.data || {
        status: err?.response?.status || 500,
        message: err?.message || "Failed to fetch site gallery photos",
      }
    );
  }
};

/** Main dashboard gallery — recent images across all sites. */
export const getAllGalleryPhotos = async (token, options = {}) => {
  try {
    const params = {};
    if (options?.limit) params.limit = options.limit;
    if (options?.dashboard || options?.lite) params.dashboard = 1;
    const res = await axios.get(`${BASE_URL}/dailyUpdate/photos/gallery`, {
      params,
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.data;
  } catch (err) {
    return (
      err?.response?.data || {
        status: err?.response?.status || 500,
        message: err?.message || "Failed to fetch gallery photos",
      }
    );
  }
};

export const uploadDailyUpdatePhotos = async (
  { siteId, date, category, caption, issueId, files },
  token,
) => {
  try {
    const body = new FormData();
    body.append("siteId", String(siteId));
    body.append("date", String(date));
    if (category) body.append("category", String(category));
    if (caption) body.append("caption", String(caption));
    if (issueId) body.append("issueId", String(issueId));
    (files || []).forEach((file) => {
      body.append("photos", file);
    });

    const res = await axios.post(`${BASE_URL}/dailyUpdate/photos`, body, {
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "multipart/form-data",
      },
    });
    return res.data;
  } catch (err) {
    return (
      err?.response?.data || {
        status: err?.response?.status || 500,
        message: err?.message || "Failed to upload photos",
      }
    );
  }
};

export const updateDailyUpdatePhotoNote = async (photoId, caption, token) => {
  try {
    const res = await axios.patch(
      `${BASE_URL}/dailyUpdate/photos/${photoId}/note`,
      { caption },
      { headers: { Authorization: `Bearer ${token}` } },
    );
    return res.data;
  } catch (err) {
    return (
      err?.response?.data || {
        status: err?.response?.status || 500,
        message: err?.message || "Failed to update note",
      }
    );
  }
};

export const deleteDailyUpdatePhoto = async (photoId, token) => {
  try {
    const res = await axios.delete(`${BASE_URL}/dailyUpdate/photos/${photoId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.data;
  } catch (err) {
    return (
      err?.response?.data || {
        status: err?.response?.status || 500,
        message: err?.message || "Failed to delete photo",
      }
    );
  }
};

export const getDailyUpdatePhotoUrl = (photoId) =>
  `${BASE_URL}/dailyUpdate/photos/file/${photoId}`;
