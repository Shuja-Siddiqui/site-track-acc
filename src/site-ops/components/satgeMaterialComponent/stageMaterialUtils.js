const normalizeRole = (role) =>
  String(role || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_");

/** Roles allowed to see the Contractors block on stage total material views. */
export const canViewContractorsSection = (role) => {
  const normalized = normalizeRole(role);
  return [
    "admin",
    "super_admin",
    "qa",
    "accountant",
    "account",
    "director",
  ].includes(normalized);
};

/** Roles allowed to manually change stage-level status. */
export const canEditStageStatus = (role) => {
  const normalized = normalizeRole(role);
  return ["admin", "super_admin", "qa"].includes(normalized);
};

export const STAGE_STATUSES = {
  NOT_STARTED: "Not Started",
  IN_PROGRESS: "In Progress",
  COMPLETED: "Completed",
};

export const STAGE_STATUS_FILTER_OPTIONS = [
  { value: "all", label: "All statuses" },
  { value: STAGE_STATUSES.NOT_STARTED, label: STAGE_STATUSES.NOT_STARTED },
  { value: STAGE_STATUSES.IN_PROGRESS, label: STAGE_STATUSES.IN_PROGRESS },
  { value: STAGE_STATUSES.COMPLETED, label: STAGE_STATUSES.COMPLETED },
];

export const normalizeStageStatus = (status) => {
  const raw = String(status || "").trim();
  if (!raw) return STAGE_STATUSES.NOT_STARTED;
  const lower = raw.toLowerCase();
  if (lower === "not started" || lower === "not_started") {
    return STAGE_STATUSES.NOT_STARTED;
  }
  if (lower === "in progress" || lower === "in_progress") {
    return STAGE_STATUSES.IN_PROGRESS;
  }
  if (lower === "completed") return STAGE_STATUSES.COMPLETED;
  return raw;
};

export const getStageStatusBadgeClassName = (status) => {
  const normalized = normalizeStageStatus(status);
  if (normalized === STAGE_STATUSES.COMPLETED) {
    return "bg-green-100 text-green-700 border-green-300";
  }
  if (normalized === STAGE_STATUSES.IN_PROGRESS) {
    return "bg-yellow-100 text-yellow-700 border-yellow-300";
  }
  return "bg-gray-100 text-gray-700 border-gray-300";
};

const toQty = (value) => {
  const n = Number.parseFloat(value);
  return Number.isFinite(n) ? n : 0;
};

export const hasStageStartDate = (section) =>
  Boolean(String(section?.startDate || "").trim());

export const hasStageEndDate = (section) =>
  Boolean(String(section?.endDate || "").trim());

/** True when the stage end date is before today (date-only comparison). */
export const isStagePastEndDate = (section) => {
  const raw = String(section?.endDate || "").trim();
  if (!raw) return false;

  const end = new Date(raw);
  if (Number.isNaN(end.getTime())) return false;

  const endOnly = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  const now = new Date();
  const nowOnly = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return endOnly.getTime() < nowOnly.getTime();
};

/** In Progress and past end date → delayed. */
export const isStageDelayed = (section) =>
  isStagePastEndDate(section) &&
  resolveStageStatus(section) === STAGE_STATUSES.IN_PROGRESS;

export const isConstructionStageCompleted = (stageMaterialData, stageName) => {
  const section = stageMaterialData?.data?.[stageName];
  if (!section) return false;
  return resolveStageStatus(section) === STAGE_STATUSES.COMPLETED;
};

/** Stage names open for new material requests (excludes Completed). */
export const getRequestableStageNames = (stageMaterialData) => {
  const data = stageMaterialData?.data || {};
  return Object.keys(data).filter(
    (name) => !isConstructionStageCompleted(stageMaterialData, name),
  );
};

const parseStageWiseQty = (value) => {
  if (!value) return null;
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? parsed
        : null;
    } catch {
      return null;
    }
  }
  if (typeof value === "object" && !Array.isArray(value)) return value;
  return null;
};

/** Construction stage keys from a material request (stageWiseQty), not workflow stageName. */
export const getConstructionStageNamesFromRequest = (request) => {
  const stageWise =
    parseStageWiseQty(request?.stageWiseQty) ||
    parseStageWiseQty(request?.stage_wise_qty);
  if (stageWise && Object.keys(stageWise).length > 0) {
    return Object.keys(stageWise).filter(Boolean);
  }
  return [];
};

export const getRequestProductId = (request) =>
  String(
    request?.productId ??
      request?.product_id ??
      request?.product?.id ??
      "",
  ).trim();

export const getRequestNominalId = (request) => {
  const raw = request?.nominalId ?? request?.nominal_id;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
};

const findStageSection = (stageMaterialData, stageName) => {
  const data = stageMaterialData?.data || {};
  if (data[stageName]) return data[stageName];
  const target = String(stageName || "").toUpperCase();
  const matchedKey = Object.keys(data).find(
    (key) => String(key).toUpperCase() === target,
  );
  return matchedKey ? data[matchedKey] : null;
};

/**
 * Actual + remaining qty for a product within one or more construction stages.
 * Returns null when the product is not found in any of the given stages.
 * Includes `byStage` for multi-stage request views.
 */
export const getStageProductMaterialStats = (
  stageMaterialData,
  stageNames,
  productId,
) => {
  const pid = String(productId ?? "").trim();
  if (!pid) return null;

  const names = (Array.isArray(stageNames) ? stageNames : []).filter(Boolean);
  if (!names.length) return null;

  let qty = 0;
  let remaining = 0;
  const byStage = [];

  names.forEach((stageName) => {
    const section = findStageSection(stageMaterialData, stageName);
    const item = (section?.items || []).find(
      (row) => String(row?.productId ?? "").trim() === pid,
    );
    if (!item) return;

    const itemQty = toQty(item.qty);
    const used = toQty(item.approved_qty ?? item.used_qty);
    const itemRemaining = toQty(
      item.remaining_material ?? Math.max(itemQty - used, 0),
    );
    const itemReserved = Math.min(
      Math.max(toQty(item.reserved_qty), 0),
      itemRemaining,
    );
    const itemAvailable = toQty(
      item.available_pool ?? Math.max(itemRemaining - itemReserved, 0),
    );
    qty += itemQty;
    remaining += itemRemaining;
    byStage.push({
      stageName,
      qty: itemQty,
      quantity: itemQty,
      remaining_material: itemRemaining,
      reserved_qty: itemReserved,
      available_pool: itemAvailable,
    });
  });

  if (!byStage.length) return null;

  const reserved = byStage.reduce((sum, row) => sum + toQty(row.reserved_qty), 0);
  const availablePool = byStage.reduce(
    (sum, row) => sum + toQty(row.available_pool ?? row.remaining_material),
    0,
  );

  return {
    productId: pid,
    qty,
    quantity: qty,
    remaining_material: remaining,
    reserved_qty: reserved,
    available_pool: availablePool,
    byStage,
  };
};

const normalizeRequestStatusKey = (status) =>
  String(status || "")
    .toLowerCase()
    .trim()
    .replace(/[\s-]+/g, "_");

const isActiveMaterialRequestStatus = (status) => {
  const normalized = normalizeRequestStatusKey(status);
  return normalized === "pending" || normalized === "in_progress";
};

const isRejectedRequestStatus = (status) =>
  normalizeRequestStatusKey(status) === "rejected";

const requestOverlapsStages = (request, stageNames) => {
  const targets = new Set(
    (Array.isArray(stageNames) ? stageNames : [])
      .filter(Boolean)
      .map((name) => String(name).toUpperCase()),
  );
  if (!targets.size) return true;
  const requestStages = getConstructionStageNamesFromRequest(request);
  // Legacy / missing stageWiseQty: still reserve against the selected stages.
  if (!requestStages.length) return true;
  return requestStages.some((name) => targets.has(String(name).toUpperCase()));
};

const requestMatchesProduct = (request, productId, nominalId = null) => {
  const pid = String(productId ?? "").trim();
  const reqPid = getRequestProductId(request);
  if (pid && reqPid && reqPid === pid) return true;
  const nid = Number(nominalId);
  const reqNid = getRequestNominalId(request);
  if (Number.isFinite(nid) && nid > 0 && reqNid === nid) return true;
  return false;
};

const getRequestQtyForStage = (request, stageName) => {
  const stageWise =
    parseStageWiseQty(request?.stageWiseQty) ||
    parseStageWiseQty(request?.stage_wise_qty);
  if (stageWise) {
    const target = String(stageName || "").toUpperCase();
    const matched = Object.entries(stageWise).find(
      ([key]) => String(key).toUpperCase() === target,
    );
    if (matched) return toQty(matched[1]);
    // Explicit stage map without this stage → no demand here.
    return 0;
  }
  return toQty(request?.qty);
};

const sortRequestsByCreatedAt = (requests) =>
  [...(Array.isArray(requests) ? requests : [])].sort((a, b) => {
    const timeA = new Date(a?.createdAt || 0).getTime();
    const timeB = new Date(b?.createdAt || 0).getTime();
    if (timeA !== timeB) return timeA - timeB;
    return Number(a?.id || 0) - Number(b?.id || 0);
  });

const isFullyDoneRequestStatus = (status) => {
  const normalized = normalizeRequestStatusKey(status);
  return (
    normalized === "approved" ||
    normalized === "completed" ||
    normalized === "conflict"
  );
};

/**
 * FIFO distribute available stock across active request demands.
 *
 * Pool starts at stage remaining (Estimated QTY − Delivered QTY).
 * Only Pending / In Progress requests compete (not rejected, not fully done).
 * That way old fully-approved requests don't eat the pool again, and new sites
 * with a clean slate behave the same as old sites after usage is recalculated.
 *
 * Example (Estimated 1000, Delivered 0, remaining pool 1000):
 * - Request A demand 900 → Actual 900, Remaining 100
 * - Request B demand 200 → Actual 100, Remaining 0
 */
export const getRequestDistributedMaterialStats = ({
  stageMaterialData,
  stageNames,
  productId,
  currentRequest = null,
  siblingRequests = [],
  nominalId = null,
}) => {
  const base = getStageProductMaterialStats(
    stageMaterialData,
    stageNames,
    productId,
  );
  if (!base) return null;

  const names = (Array.isArray(stageNames) ? stageNames : []).filter(Boolean);
  const pid = String(productId ?? "").trim();
  const currentId = Number(currentRequest?.id || 0);
  const currentNominalId =
    getRequestNominalId(currentRequest) ||
    (Number(nominalId) > 0 ? Number(nominalId) : null);

  const demandRequests = sortRequestsByCreatedAt(
    (Array.isArray(siblingRequests) ? siblingRequests : []).filter((req) => {
      if (!requestMatchesProduct(req, pid, currentNominalId)) return false;
      if (isRejectedRequestStatus(req?.status)) return false;
      // Fully delivered/approved already reflected in Delivered QTY / remaining.
      if (isFullyDoneRequestStatus(req?.status)) return false;
      if (!requestOverlapsStages(req, names)) return false;
      // Active open demand only (pending / in_progress).
      return isActiveMaterialRequestStatus(req?.status);
    }),
  );

  // Current request may be missing from list briefly — still include it.
  if (
    currentId > 0 &&
    currentRequest &&
    !demandRequests.some((req) => Number(req?.id) === currentId) &&
    !isRejectedRequestStatus(currentRequest?.status) &&
    !isFullyDoneRequestStatus(currentRequest?.status) &&
    isActiveMaterialRequestStatus(currentRequest?.status || "pending")
  ) {
    demandRequests.push(currentRequest);
    demandRequests.sort((a, b) => {
      const timeA = new Date(a?.createdAt || 0).getTime();
      const timeB = new Date(b?.createdAt || 0).getTime();
      if (timeA !== timeB) return timeA - timeB;
      return Number(a?.id || 0) - Number(b?.id || 0);
    });
  }

  const currentInList =
    currentId > 0 &&
    demandRequests.some((req) => Number(req?.id) === currentId);

  const byStage = (base.byStage || []).map((row) => {
    const estimatedQty = toQty(row.qty);
    // Available pool after delivered stock (healed by backend recalculate).
    let pool = Math.max(0, toQty(row.remaining_material));
    let allocated = 0;
    let remainingAfter = pool;
    let poolBefore = pool;

    const applyShare = (demandQty) => {
      poolBefore = pool;
      const share = Math.min(Math.max(demandQty, 0), Math.max(pool, 0));
      allocated = share;
      remainingAfter = Math.max(pool - share, 0);
      return share;
    };

    for (const req of demandRequests) {
      const demandQty = getRequestQtyForStage(req, row.stageName);
      if (currentId > 0 && Number(req?.id) === currentId) {
        applyShare(demandQty);
        return {
          stageName: row.stageName,
          qty: allocated,
          quantity: allocated,
          remaining_material: remainingAfter,
          available_pool: poolBefore,
          stage_actual_total: estimatedQty,
          demand_qty: demandQty,
        };
      }
      const share = Math.min(Math.max(demandQty, 0), Math.max(pool, 0));
      pool = Math.max(pool - share, 0);
    }

    // Create form / draft: leftover after other active demands.
    if (!currentInList) {
      const draftQty = getRequestQtyForStage(
        {
          ...(currentRequest || {}),
          stageWiseQty:
            currentRequest?.stageWiseQty ||
            (names.length
              ? Object.fromEntries(
                  names.map((stageName) => [
                    stageName,
                    Number(currentRequest?.qty) || 0,
                  ]),
                )
              : null),
        },
        row.stageName,
      );
      if (draftQty > 0) {
        applyShare(draftQty);
      } else {
        poolBefore = pool;
        allocated = pool;
        remainingAfter = pool;
      }
    }

    return {
      stageName: row.stageName,
      qty: allocated,
      quantity: allocated,
      remaining_material: remainingAfter,
      available_pool: poolBefore,
      stage_actual_total: estimatedQty,
      demand_qty: 0,
    };
  });

  const actual = byStage.reduce((sum, row) => sum + toQty(row.qty), 0);
  const remaining = byStage.reduce(
    (sum, row) => sum + toQty(row.remaining_material),
    0,
  );
  const availablePool = byStage.reduce(
    (sum, row) => sum + toQty(row.available_pool ?? row.remaining_material),
    0,
  );

  return {
    productId: pid,
    qty: actual,
    quantity: actual,
    // After this request's share (used by Remaining Stock Balance bar).
    remaining_material: remaining,
    // Available stock before this request takes its share (e.g. 1000 bricks).
    available_pool: availablePool,
    byStage,
    stage_actual_total: base.qty,
    distributed: true,
  };
};

/** True if any pending/in-progress material request includes this construction stage. */
export const hasPendingMaterialRequestsForStage = (requests, stageName) => {
  const target = String(stageName || "").toUpperCase();
  if (!target) return false;
  return (Array.isArray(requests) ? requests : []).some((req) => {
    if (!isActiveMaterialRequestStatus(req?.status)) return false;
    return getConstructionStageNamesFromRequest(req).some(
      (name) => String(name).toUpperCase() === target,
    );
  });
};

/** Suggest stage status from dates and material usage (manual confirm in UI). */
export const suggestStageStatus = (section) => {
  const hasStartDate = hasStageStartDate(section);
  const hasEndDate = hasStageEndDate(section);

  if (!hasStartDate && !hasEndDate) {
    return STAGE_STATUSES.NOT_STARTED;
  }

  const items = getStageRegularItems(section);

  if (items.length === 0) {
    return hasStartDate ? STAGE_STATUSES.IN_PROGRESS : STAGE_STATUSES.NOT_STARTED;
  }

  const usage = items.map((item) => {
    const qty = toQty(item?.qty);
    const used = toQty(item?.approved_qty ?? item?.used_qty);
    const remaining = toQty(
      item?.remaining_material ?? Math.max(qty - used, 0),
    );
    return { qty, used, remaining };
  });

  const hasUsage = usage.some((row) => row.used > 0);
  const allConsumed =
    usage.length > 0 &&
    usage.every((row) => row.qty <= 0 || row.remaining <= 0);

  if (allConsumed && hasUsage) return STAGE_STATUSES.COMPLETED;
  if (hasUsage || hasStartDate) return STAGE_STATUSES.IN_PROGRESS;
  return STAGE_STATUSES.NOT_STARTED;
};

export const resolveStageStatus = (section) => {
  if (!hasStageStartDate(section) && !hasStageEndDate(section)) {
    return STAGE_STATUSES.NOT_STARTED;
  }
  return normalizeStageStatus(section?.status || suggestStageStatus(section));
};

/** Apply automatic status rules from schedule dates before save. */
export const applyStageStatusAutoRules = (section) => {
  const hasStartDate = hasStageStartDate(section);
  const hasEndDate = hasStageEndDate(section);

  if (!hasStartDate && !hasEndDate) {
    return {
      ...section,
      status: STAGE_STATUSES.NOT_STARTED,
      statusSource: "auto",
    };
  }

  if (hasStartDate) {
    const current = normalizeStageStatus(section?.status);
    if (current !== STAGE_STATUSES.COMPLETED) {
      return {
        ...section,
        status: STAGE_STATUSES.IN_PROGRESS,
        statusSource: "auto",
      };
    }
  }

  return section;
};

/** @deprecated Use applyStageStatusAutoRules */
export const applyStartDateAutoStatus = applyStageStatusAutoRules;

export const filterStageEntriesByStatus = (entries, statusFilter) => {
  const filter = String(statusFilter || "all").trim();
  if (!filter || filter === "all") return entries;
  return entries.filter(([, section]) => resolveStageStatus(section) === filter);
};

export const parseStageNumber = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number.parseInt(String(value).trim(), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
};

export const isStageNumberTaken = (sectionsObj, stageNumber, excludeStageKey = null) => {
  const target = parseStageNumber(stageNumber);
  if (target == null) return false;
  return Object.entries(sectionsObj || {}).some(([key, section]) => {
    if (excludeStageKey && key === excludeStageKey) return false;
    return parseStageNumber(section?.stageNumber) === target;
  });
};

const inferStageOrderFromName = (name) => {
  const s = String(name || "").trim().toLowerCase();
  if (!s) return null;
  if (/\bbasement\b|\bfoundation\b|\braft\b|\bexcavation\b/.test(s)) return 0;

  const wordOrdinals = [
    ["ground", 0],
    ["g.f", 0],
    ["gf ", 0],
    ["first", 1],
    ["second", 2],
    ["third", 3],
    ["fourth", 4],
    ["fifth", 5],
    ["sixth", 6],
    ["seventh", 7],
    ["eighth", 8],
    ["ninth", 9],
    ["tenth", 10],
  ];
  for (const [word, order] of wordOrdinals) {
    if (s.includes(word)) return order;
  }

  const patterns = [
    /(\d+)\s*(?:st|nd|rd|th)?\s*(?:floor|fl|f\b)/i,
    /(?:floor|fl|f\.?)\s*(\d+)/i,
    /^(\d+)(?:st|nd|rd|th)?\b/i,
    /\b(\d+)\b/,
  ];
  for (const pattern of patterns) {
    const match = s.match(pattern);
    if (match) {
      const n = Number.parseInt(match[1], 10);
      if (Number.isFinite(n)) return n;
    }
  }

  return null;
};

const compareStageEntries = ([keyA, sectionA], [keyB, sectionB]) => {
  const numA = parseStageNumber(sectionA?.stageNumber);
  const numB = parseStageNumber(sectionB?.stageNumber);

  if (numA != null && numB != null) {
    if (numA !== numB) return numA - numB;
    return String(keyA).localeCompare(String(keyB), undefined, {
      sensitivity: "base",
      numeric: true,
    });
  }
  if (numA != null) return -1;
  if (numB != null) return 1;

  const inferredA = inferStageOrderFromName(keyA);
  const inferredB = inferStageOrderFromName(keyB);
  if (inferredA != null && inferredB != null) {
    if (inferredA !== inferredB) return inferredA - inferredB;
    return String(keyA).localeCompare(String(keyB), undefined, {
      sensitivity: "base",
      numeric: true,
    });
  }
  if (inferredA != null) return -1;
  if (inferredB != null) return 1;

  return String(keyA).localeCompare(String(keyB), undefined, {
    sensitivity: "base",
    numeric: true,
  });
};

export const getSortedStageEntries = (sectionsObj) =>
  Object.entries(sectionsObj || {}).sort(compareStageEntries);

export const normalizeSectionsOrder = (sectionsObj) =>
  Object.fromEntries(getSortedStageEntries(sectionsObj));

export const prepareSectionsForSave = (sectionsObj) =>
  Object.fromEntries(
    getSortedStageEntries(sectionsObj).map(([key, section], index) => {
      const saved = parseStageNumber(section?.stageNumber);
      const withRules = applyStageStatusAutoRules(section);
      return [
        key,
        {
          ...withRules,
          stageNumber: saved ?? index + 1,
          status: resolveStageStatus(withRules),
        },
      ];
    })
  );

export const getStageExtraMaterial = (section) =>
  Array.isArray(section?.extraMaterial) ? section.extraMaterial : [];

/** Stage BOQ items only — excludes rows stored in section.extraMaterial. */
export const getStageRegularItems = (section) => {
  const items = Array.isArray(section?.items) ? section.items : [];
  const extra = getStageExtraMaterial(section);
  if (extra.length === 0) return items;

  const extraRowIds = new Set(
    extra.map((row) => row?.id).filter((id) => id != null && id !== ""),
  );
  const extraProductIds = new Set(
    extra
      .map((row) => String(row?.productId ?? ""))
      .filter((id) => id !== ""),
  );

  return items.filter((item) => {
    if (extraRowIds.size > 0 && extraRowIds.has(item?.id)) return false;
    return !extraProductIds.has(String(item?.productId ?? ""));
  });
};

export const normalizeStageSection = (section) => ({
  ...section,
  items: Array.isArray(section?.items) ? section.items : [],
  extraMaterial: getStageExtraMaterial(section),
  status: resolveStageStatus(section),
});

export const mapSectionsFromApi = (raw) => {
  const mapped = {};
  Object.entries(raw || {}).forEach(([key, section]) => {
    const n = parseStageNumber(section?.stageNumber);
    mapped[key] = normalizeStageSection({
      ...section,
      ...(n != null ? { stageNumber: n } : {}),
    });
  });
  return normalizeSectionsOrder(mapped);
};

export const getDisplayStageNumber = (section, sortedIndex) => {
  const saved = parseStageNumber(section?.stageNumber);
  if (saved != null) return saved;
  return sortedIndex + 1;
};

/** Resolve display name for the signed-in user (stage upload audit). */
export const getStageActorFromUser = (currentUser) => {
  const user = currentUser?.data?.user || currentUser?.user || currentUser || {};
  const id = Number(user?.id) || null;
  const name =
    String(user?.name || user?.fullName || user?.email || "").trim() ||
    "Unknown";
  return { id, name };
};

/**
 * Attach who last changed an item and how much qty moved.
 * On create, previousQty is 0 and qtyChanged equals the new qty.
 */
export const withQtyChangeMeta = (item, nextQty, actor, options = {}) => {
  const isCreate = Boolean(options?.isCreate);
  const previousQty = isCreate ? 0 : Number.parseFloat(item?.qty) || 0;
  const qty = Number.parseFloat(nextQty);
  const safeQty = Number.isFinite(qty) ? qty : previousQty;
  const qtyChanged = Number.parseFloat((safeQty - previousQty).toFixed(6));
  const actorMeta = actor || {};

  return {
    ...(item || {}),
    qty: safeQty,
    previousQty,
    qtyChanged,
    updatedBy: actorMeta.id ?? item?.updatedBy ?? null,
    updatedByName: actorMeta.name || item?.updatedByName || "Unknown",
    updatedAt: new Date().toISOString(),
    ...(isCreate
      ? {
          createdBy: actorMeta.id ?? item?.createdBy ?? null,
          createdByName: actorMeta.name || item?.createdByName || "Unknown",
        }
      : {}),
  };
};

/** Format qty delta for table display (+5, -2, 0, —). */
export const formatQtyChanged = (item) => {
  const delta = Number.parseFloat(item?.qtyChanged);
  if (!Number.isFinite(delta)) return "—";
  if (delta === 0) return "0";
  const rounded = Number.parseFloat(delta.toFixed(6));
  return rounded > 0 ? `+${rounded}` : `${rounded}`;
};

export const getQtyChangedClassName = (item) => {
  const delta = Number.parseFloat(item?.qtyChanged);
  if (!Number.isFinite(delta) || delta === 0) return "text-slate-600";
  if (delta > 0) return "text-emerald-700";
  return "text-rose-700";
};

/** Sort stage line items A–Z by label (typically product name). */
export const getSortedStageItems = (items, getLabel) => {
  const list = Array.isArray(items) ? [...items] : [];
  const resolve =
    typeof getLabel === "function"
      ? getLabel
      : (item) => String(item?.productId ?? item?.id ?? "");
  return list.sort((a, b) =>
    String(resolve(a)).localeCompare(String(resolve(b)), undefined, {
      sensitivity: "base",
      numeric: true,
    }),
  );
};

const getProductNameFromList = (productList, productId) => {
  const product = (productList || []).find(
    (p) => String(p?.id ?? "").trim() === String(productId ?? "").trim(),
  );
  return String(product?.name || productId || "").trim();
};

/** Sort material-total rows A–Z by product name (stage + extra total tables). */
export const sortMaterialTotalRows = (rows, productList) =>
  getSortedStageItems(rows, (row) => {
    const fromCatalog = getProductNameFromList(productList, row?.productId);
    if (fromCatalog) return fromCatalog;
    return String(row?.description || row?.productId || "").trim();
  });

/** Sort contractor rows A–Z by name. */
export const sortContractorRows = (rows) =>
  getSortedStageItems(rows, (row) => String(row?.name || "").trim());

/** Sum extraMaterial rows from all stages into site-level total rows (materialTotal shape). */
export const aggregateExtraMaterialsFromStages = (stageSections) => {
  const map = {};
  Object.values(stageSections || {}).forEach((section) => {
    getStageExtraMaterial(section).forEach((it) => {
      const productId = it?.productId;
      if (productId == null || productId === "") return;

      const qty = Number.parseFloat(it.qty) || 0;
      const usedQty = Number.parseFloat(it.used_qty) || 0;
      const purchaseQty = Number.parseFloat(it.purchase_qty) || 0;
      const rate = Number.parseFloat(it.rate) || 0;
      const amount =
        Number.parseFloat(it.amount) ||
        qty * (Number.isFinite(rate) ? rate : 0);

      if (!map[productId]) {
        map[productId] = {
          productId,
          quantity: 0,
          used_qty: 0,
          approved_qty: 0,
          purchase_qty: 0,
          rate,
          amount: 0,
        };
      }

      map[productId].quantity = Number.parseFloat(
        (map[productId].quantity + qty).toFixed(6),
      );
      map[productId].used_qty = Number.parseFloat(
        (map[productId].used_qty + usedQty).toFixed(6),
      );
      map[productId].approved_qty = map[productId].used_qty;
      map[productId].purchase_qty = Number.parseFloat(
        (map[productId].purchase_qty + purchaseQty).toFixed(6),
      );
      map[productId].amount = Number.parseFloat(
        (map[productId].amount + amount).toFixed(6),
      );
      if (it.rate !== undefined) {
        map[productId].rate = rate;
      }
    });
  });

  return Object.values(map).map((item) => ({
    productId: item.productId,
    quantity: Number.parseFloat((item.quantity || 0).toFixed(6)),
    used_qty: Number.parseFloat((item.used_qty || 0).toFixed(6)),
    approved_qty: Number.parseFloat((item.approved_qty || 0).toFixed(6)),
    rate: item.rate || 0,
    purchase_qty: Number.parseFloat((item.purchase_qty || 0).toFixed(6)),
    amount: Number.parseFloat((item.amount || 0).toFixed(6)),
  }));
};
