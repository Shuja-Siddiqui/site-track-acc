import config from "./config";
import axios from "axios";

const BASE_URL = config.BASE_URL;
const getAuthHeaders = () => {
  const token =
    localStorage.getItem("accessToken") || localStorage.getItem("token");
  return {
    Authorization: `Bearer ${token || ""}`,
    "Content-Type": "application/json",
  };
};

export const getNotifiactionByUserId = async (userId) => {
  try {
    const res = await axios.get(`${BASE_URL}/notification/${userId}`, {
      headers: getAuthHeaders(),
    });
    return res?.data;
  } catch (err) {
    return err;
  }
};

export const getLastNotifiactionByUserId = async (userId) => {
  try {
    const res = await axios.get(`${BASE_URL}/notification/last-notification/${userId}`, {
      headers: getAuthHeaders(),
    });
    return res?.data;
  } catch (err) {
    return err;
  }
};

export const getNotifiactionLengthByUserId = async (userId) => {
  try {
    const res = await axios.get(`${BASE_URL}/notification/notification-length/${userId}`, {
      headers: getAuthHeaders(),
    });
    return res?.data;
  } catch (err) {
    return err;
  }
};

// ✅ NEW: Mark single notification as read
export const markNotificationAsRead = async (notificationId, userId) => {
  try {
    const res = await axios.put(
      `${BASE_URL}/notification/mark-read/${notificationId}`,
      { userId },
      { headers: getAuthHeaders() }
    );
    return res?.data;
  } catch (err) {
    console.error("Error marking notification as read:", err);
    return err;
  }
};

// ✅ NEW: Mark all notifications as read for a user
export const markAllNotificationsAsRead = async (userId) => {
  try {
    const res = await axios.put(`${BASE_URL}/notification/mark-all-read/${userId}`, null, {
      headers: getAuthHeaders(),
    });
    return res?.data;
  } catch (err) {
    console.error("Error marking all notifications as read:", err);
    return err;
  }
};

// ✅ NEW: Clear all notifications for a user
export const clearAllNotifications = async (userId) => {
  try {
    const res = await axios.delete(`${BASE_URL}/notification/clear-all/${userId}`, {
      headers: getAuthHeaders(),
    });
    return res?.data;
  } catch (err) {
    console.error("Error clearing all notifications:", err);
    return err;
  }
};

export const sendPushNotificationByUser = async (userId, role, payload) => {
  try {
    console.log("[Notification][UploadFile] sender:", userId, "role:", role);
    const headers = { ...getAuthHeaders(), "X-WNS-Type": "wns/raw" };

    const response = await axios.post(
      `${BASE_URL}/notification/user-notifications`,
      {
        userId,
        role,
        payload,
      },
      {
        headers: headers,
      }
    );

    if (!response.ok) {
      console.error("Failed to send notification.");
    }
  } catch (error) {
    console.error(
      "Error sending notification:",
      error.response?.data || error.message
    );
  }
};

export const sendPushNotificationByUserSendMessage = async ({
  userId,
  role,
  message,
}) => {
  try {
    const groupRecipients = Array.isArray(message?.group?.members)
      ? message.group.members
          .map((m) => Number(m?.userId))
          .filter((id) => Number.isFinite(id) && id > 0 && id !== Number(userId))
      : [];
    console.log(
      "[Notification][ChatMessage] sender:",
      userId,
      "recipients:",
      groupRecipients.length ? [...new Set(groupRecipients)] : "resolved on backend"
    );

    const headers = { ...getAuthHeaders(), "X-WNS-Type": "wns/raw" };

    const response = await axios.post(
      `${BASE_URL}/notification/messages-notifications`,
      {
        userId,
        role,
        message,
      },
      {
        headers: headers,
      }
    );
  } catch (error) {
    console.error(
      "Error sending notification:",
      error.response?.data || error.message
    );
  }
};

export const sendPushNotificationByUserSiteCreate = async ({
  userId,
  payload,
  action,
}) => {
  try {
    const recipients = [
      ...(Array.isArray(payload?.site?.supervisors)
        ? payload.site.supervisors.map((s) => s?.userId)
        : []),
      ...(Array.isArray(payload?.site?.purchasers)
        ? payload.site.purchasers.map((p) => p?.userId)
        : []),
    ]
      .map((id) => Number(id))
      .filter((id) => Number.isFinite(id) && id > 0 && id !== Number(userId));
    console.log(
      "[Notification][SiteUpdate] sender:",
      userId,
      "action:",
      action,
      "recipients:",
      recipients.length ? [...new Set(recipients)] : "resolved on backend"
    );

    const headers = { ...getAuthHeaders(), "X-WNS-Type": "wns/raw" };

    const response = await axios.post(
      `${BASE_URL}/notification/site-create`,
      {
        userId,
        payload,
        action,
      },
      {
        headers: headers,
      }
    );
  } catch (error) {
    console.error(
      "Error sending notification:",
      error.response?.data || error.message
    );
  }
};

export const sendPushNotificationByUserRequestCreate = async ({
  userId,
  payload,
  role,
  action,
  approvalRole,
}) => {
  try {
    const recipientIds = [
      ...(Array.isArray(payload?.stages)
        ? payload.stages.map((stage) => stage?.userId || stage?.user_id)
        : []),
    ]
      .map((id) => Number(id))
      .filter((id) => Number.isFinite(id) && id > 0);
    console.log(
      "[Notification][MaterialRequest] sender:",
      userId,
      "recipients:",
      recipientIds.length ? [...new Set(recipientIds)] : "none"
    );

    const headers = { ...getAuthHeaders(), "X-WNS-Type": "wns/raw" };

    const response = await axios.post(
      `${BASE_URL}/notification/request-create`,
      {
        userId,
        payload,
        role,
        action,
        approvalRole,
      },
      {
        headers: headers,
      }
    );
  } catch (error) {
    console.error(
      "Error sending notification:",
      error.response?.data || error.message
    );
  }
};

export const sendPushNotification = async ({
  userId,
  role,
  parentId,
  payload,
}) => {
  try {
    const body = JSON.stringify({
      userId,
      role,
      parentId,
      payload,
    });

    const headers = { ...getAuthHeaders(), "X-WNS-Type": "wns/raw" };
    const response = await fetch(
      `${BASE_URL}/notification/send-create-push-notification-to-user`,
      {
        method: "POST",
        headers: headers,
        body: body,
      }
    );

    if (!response.ok) {
      console.error("Failed to send notification.");
    }
  } catch (error) {
    console.error("Error sending notification:", error);
  }
};

export const sendStageNotification = async (payload) => {
  try {
    const body = JSON.stringify(payload);

    const headers = { ...getAuthHeaders(), "X-WNS-Type": "wns/raw" };
    const response = await fetch(`${BASE_URL}/notification/stage`, {
      method: "POST",
      headers: headers,
      body: body,
    });

    if (!response.ok) {
      console.error("Failed to send notification.");
    }
  } catch (error) {
    console.error("Error sending notification:", error);
  }
};

export const sendUpdatePushNotification = async (
  payload,
  userId,
  role,
  agreementId,
  parentId
) => {
  try {
    const body = JSON.stringify({
      payload,
      userId,
      role,
      agreementId,
      parentId,
    });
    const headers = { ...getAuthHeaders(), "X-WNS-Type": "wns/raw" };
    const response = await fetch(
      `${BASE_URL}/notification/send-update-push-notification-to-user`,
      {
        method: "POST",
        headers: headers,
        body: body,
      }
    );

    if (!response.ok) {
      console.error("Failed to send notification.");
    }
  } catch (error) {
    console.error("Error sending notification:", error);
  }
};

export const sendDeletePushNotification = async (
  payload,
  userId,
  agreementId
) => {
  try {
    const body = JSON.stringify({
      payload,
      userId,
      agreementId,
    });
    const headers = { ...getAuthHeaders(), "X-WNS-Type": "wns/raw" };
    const response = await fetch(
      `${BASE_URL}/notification/send-delete-push-notification-to-user`,
      {
        method: "POST",
        headers: headers,
        body: body,
      }
    );

    if (!response.ok) {
      console.error("Failed to send notification.");
    }
  } catch (error) {
    console.error("Error sending notification:", error);
  }
};

export const clearUserNotifications = async (userId) => {
  try {
    // Construct the request payload
    const body = JSON.stringify({
      userId, // User ID to identify the user
      notifications: {
        endpoint: "",
        keys: {
          p256dh: "",
          auth: "",
        },
      },
    });

    // Set the headers for the request
    const headers = getAuthHeaders();

    // Send the request to the backend endpoint
    const response = await fetch(
      `${BASE_URL}/notification/clear-user-notifications`,
      {
        method: "POST",
        headers: headers,
        body: body,
      }
    );

    if (!response.ok) {
      console.error("Failed to clear user notifications.");
    }
  } catch (error) {
    console.error("Error clearing user notifications:", error);
  }
};
