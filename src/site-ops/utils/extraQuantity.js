/**
 * Helpers for Material Request over-purchase (extra quantity) allocation.
 */

const toQty = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

export const getExtraQty = (request) => {
  const requested = toQty(request?.qty);
  const released = toQty(
    request?.released_qty ?? request?.releasedQty ?? 0,
  );
  const received = toQty(
    request?.received_qty ?? request?.receivedQty ?? 0,
  );
  const purchased = received > 0 ? received : released;
  return Number(Math.max(purchased - requested, 0).toFixed(6));
};

export const getExtraStageWiseQty = (request) => {
  if (
    request?.extraStageWiseQty &&
    typeof request.extraStageWiseQty === "object"
  ) {
    return request.extraStageWiseQty;
  }
  if (
    request?.extra_stage_wise_qty &&
    typeof request.extra_stage_wise_qty === "object"
  ) {
    return request.extra_stage_wise_qty;
  }
  return null;
};

export const sumStageQtyMap = (map) => {
  if (!map || typeof map !== "object") return 0;
  return Object.values(map).reduce((sum, qty) => sum + toQty(qty), 0);
};

/** Construction stages on the site BOQ that include this product. */
export const getStagesWithProduct = (stageMaterialData, productId) => {
  const pid = String(productId ?? "").trim();
  if (!pid) return [];
  const data = stageMaterialData?.data || {};
  return Object.entries(data)
    .filter(([, section]) =>
      (section?.items || []).some(
        (item) => String(item?.productId ?? "").trim() === pid,
      ),
    )
    .map(([stageName]) => stageName);
};

/**
 * Stages that use this material but are NOT already on the MR stageWiseQty.
 */
export const getOtherStagesWithProduct = (
  stageMaterialData,
  productId,
  requestStageNames = [],
) => {
  const requestSet = new Set(
    (Array.isArray(requestStageNames) ? requestStageNames : [])
      .filter(Boolean)
      .map((name) => String(name).toUpperCase()),
  );
  return getStagesWithProduct(stageMaterialData, productId).filter(
    (stageName) => !requestSet.has(String(stageName).toUpperCase()),
  );
};

/**
 * Allocate extra qty across MR stages proportionally to requested amounts.
 * Falls back to putting all extra on the first stage.
 */
export const allocateExtraToRequestStages = (stageWiseQty, extraQty) => {
  const amount = toQty(extraQty);
  if (amount <= 0) return null;
  const entries = Object.entries(stageWiseQty || {}).filter(([stage]) =>
    Boolean(stage),
  );
  if (!entries.length) return null;

  const totalRequested = entries.reduce(
    (sum, [, qty]) => sum + toQty(qty),
    0,
  );
  if (totalRequested <= 0 || entries.length === 1) {
    return { [entries[0][0]]: amount };
  }

  const allocated = {};
  let remaining = amount;
  entries.forEach(([stage, qty], index) => {
    if (index === entries.length - 1) {
      allocated[stage] = Number(remaining.toFixed(6));
      return;
    }
    const share = Number(
      ((toQty(qty) / totalRequested) * amount).toFixed(6),
    );
    allocated[stage] = share;
    remaining = Number((remaining - share).toFixed(6));
  });
  return allocated;
};

export const isExtraFullyAllocated = (extraStageWiseQty, extraQty) => {
  const needed = toQty(extraQty);
  if (needed <= 0) return true;
  const allocated = sumStageQtyMap(extraStageWiseQty);
  return Math.abs(allocated - needed) < 0.0001;
};

const stageNamesMatch = (a, b) =>
  String(a || "")
    .trim()
    .toUpperCase() ===
  String(b || "")
    .trim()
    .toUpperCase();

/**
 * Requests that contributed extra purchased qty for a product on a construction stage.
 */
export const findRequestsWithExtraQtyForStage = (
  requests,
  productId,
  stageName,
) => {
  const pid = String(productId ?? "").trim();
  if (!pid || !stageName) return [];
  const list = Array.isArray(requests) ? requests : [];

  return list.filter((req) => {
    if (String(req?.productId ?? req?.product?.id ?? "").trim() !== pid) return false;

    const extraMap = getExtraStageWiseQty(req);
    if (extraMap && typeof extraMap === "object") {
      const stageExtra = Object.entries(extraMap).find(
        ([stage, qty]) => stageNamesMatch(stage, stageName) && toQty(qty) > 0,
      );
      if (stageExtra) return true;
    }

    const overage = getExtraQty(req);
    if (overage <= 0) return false;

    const stageWise =
      req?.stageWiseQty && typeof req.stageWiseQty === "object"
        ? req.stageWiseQty
        : req?.stage_wise_qty && typeof req.stage_wise_qty === "object"
          ? req.stage_wise_qty
          : null;
    if (!stageWise) return false;
    return Object.keys(stageWise).some((stage) =>
      stageNamesMatch(stage, stageName),
    );
  });
};

export const getRequestExtraQtyForStage = (request, stageName) => {
  const extraMap = getExtraStageWiseQty(request);
  if (extraMap && typeof extraMap === "object") {
    const hit = Object.entries(extraMap).find(([stage]) =>
      stageNamesMatch(stage, stageName),
    );
    if (hit) return toQty(hit[1]);
  }
  return getExtraQty(request);
};
