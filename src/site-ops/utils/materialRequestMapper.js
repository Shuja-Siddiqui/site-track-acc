const asId = (value) => {
  const s = String(value ?? "").trim();
  if (!s || s === "0" || s === "null" || s === "undefined") return "";
  return s;
};

const sameId = (a, b) => {
  const left = asId(a);
  const right = asId(b);
  return Boolean(left) && left === right;
};

const normalizeStage = (stage) => {
  const userId = asId(stage?.userId ?? stage?.user_id);
  return {
    ...stage,
    stageName: String(stage?.stageName || "").toUpperCase(),
    status: String(stage?.status || "PENDING").toUpperCase(),
    userId,
    user_id: userId,
    user_name: stage?.user?.name || stage?.user_name || "",
    user_role: stage?.user?.role || stage?.user_role || "",
    user:
      stage?.user && typeof stage.user === "object"
        ? { ...stage.user, id: asId(stage.user.id) || userId }
        : stage?.user_name || stage?.user_role
          ? {
              id: userId,
              name: stage?.user_name || "",
              role: stage?.user_role || "",
            }
          : null,
    comment: stage?.comment || "",
    imageId: Number(stage?.imageId || stage?.stageImageId || stage?.stage_image_id || 0) || null,
    stageImageId:
      Number(stage?.stageImageId || stage?.imageId || stage?.stage_image_id || 0) || null,
    forwardAt: stage?.forwardAt || stage?.forward_at || null,
    receivedAt: stage?.receivedAt || stage?.received_at || null,
  };
};

export const getStageFromRequest = (request, stageName) => {
  const found = (request?.stages || [])
    .map(normalizeStage)
    .find(
      (stage) =>
        String(stage?.stageName || "").toUpperCase() === String(stageName).toUpperCase(),
    );
  return found || null;
};

const toNumberOrNull = (value) => {
  if (value === "" || value === null || value === undefined) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

export const getReleasedQty = (request) => {
  const snake = toNumberOrNull(request?.released_qty);
  if (snake !== null) return snake;
  const camel = toNumberOrNull(request?.releasedQty);
  return camel ?? 0;
};

export const getReceivedQty = (request) => {
  const snake = toNumberOrNull(request?.received_qty);
  if (snake !== null) return snake;
  const camel = toNumberOrNull(request?.receivedQty);
  return camel ?? 0;
};

export const getReReleasedQty = (request) => {
  const snake = toNumberOrNull(request?.re_released_qty);
  if (snake !== null) return snake;
  const camel = toNumberOrNull(request?.reReleasedQty);
  return camel ?? 0;
};

export const getReReceivedQty = (request) => {
  const snake = toNumberOrNull(request?.re_received_qty);
  if (snake !== null) return snake;
  const camel = toNumberOrNull(request?.reReceivedQty);
  return camel ?? 0;
};

export const getReceivedInGoodCondition = (request) => {
  if (
    request?.receivedInGoodCondition === null ||
    request?.receivedInGoodCondition === undefined
  ) {
    if (
      request?.received_in_good_condition === null ||
      request?.received_in_good_condition === undefined
    ) {
      return null;
    }
    return Boolean(request.received_in_good_condition);
  }
  return Boolean(request.receivedInGoodCondition);
};

export const getReceivingIssueReason = (request) =>
  String(
    request?.receivingIssueReason ?? request?.receiving_issue_reason ?? "",
  ).trim();

export const hasReceivingReissueFlow = (request) => {
  if (getReceivedInGoodCondition(request) === false) return true;
  if (getReceivingIssueReason(request)) return true;
  if (getStageFromRequest(request, "PURCHASER_REISSUE")) return true;
  if (getStageFromRequest(request, "RECEIVING_REISSUE")) return true;
  return false;
};

export const toStageArrayPayload = (request) => {
  const stages = Array.isArray(request?.stages)
    ? request.stages.map(normalizeStage).filter((stage) => stage.stageName)
    : [];

  const extraStageWiseQty =
    request?.extraStageWiseQty && typeof request.extraStageWiseQty === "object"
      ? request.extraStageWiseQty
      : request?.extra_stage_wise_qty &&
          typeof request.extra_stage_wise_qty === "object"
        ? request.extra_stage_wise_qty
        : undefined;

  const receivedInGoodCondition = getReceivedInGoodCondition(request);
  const receivingIssueReason = getReceivingIssueReason(request);

  return {
    ...(request || {}),
    releasedQty: getReleasedQty(request),
    receivedQty: getReceivedQty(request),
    reReleasedQty: getReReleasedQty(request),
    reReceivedQty: getReReceivedQty(request),
    re_released_qty: getReReleasedQty(request),
    re_received_qty: getReReceivedQty(request),
    receivedInGoodCondition,
    received_in_good_condition: receivedInGoodCondition,
    receivingIssueReason,
    receiving_issue_reason: receivingIssueReason,
    ...(extraStageWiseQty ? { extraStageWiseQty, extra_stage_wise_qty: extraStageWiseQty } : {}),
    stages: stages.map((stage) => ({
      ...stage,
      // Keep UUID user ids as strings for Procure users table.
      userId: asId(stage.userId),
      user_id: asId(stage.userId),
    })),
  };
};

export { asId, sameId, normalizeStage };
