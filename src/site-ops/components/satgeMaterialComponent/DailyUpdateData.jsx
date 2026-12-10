import React, { useEffect, useMemo, useRef, useState } from "react";
import { useSelector } from "react-redux";
import {
  getDailyUpdateBySiteAndDate,
  getDailyUpdateHistoryBySite,
  upsertDailyUpdate,
} from "../../api/dailyUpdate";
import { toast } from "../../lib/toast";
import { DailyIssuesSection } from "./DailyIssuesSection";
import { DailySiteProgressSection } from "./DailySiteProgressSection";
import { DailyUpdatePhotosSection } from "./DailyUpdatePhotosSection";
import { getSortedStageItems } from "./stageMaterialUtils";
import { formatDate, formatTime } from "../../utils/dateFormat";
import { TableSkeleton } from "../TableSkeleton";
import { useLiveTableUpdates } from "../../hooks/useLiveTableUpdates";

const todayString = () => {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const toDateOnly = (value) => {
  if (!value) return "";
  const raw = String(value);
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const toNumber = (value) => {
  const parsed = parseFloat(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const normalizeProductId = (value) => String(value ?? "").trim();
const getPreviousRemainingQty = (row) =>
  toNumber(row?.prev_remaining_qty ?? row?.opening_qty ?? 0);
const getReceivedQty = (row) => toNumber(row?.received_qty);
const isFutureDate = (value) => {
  if (!value) return false;
  return value > todayString();
};
const getDailyUsedQty = (row) => {
  const received = getReceivedQty(row);
  const remainingOnSite = toNumber(row?.closing_qty);
  return parseFloat((received - remainingOnSite).toFixed(6));
};

export const DailyUpdateData = ({
  selectedSite,
  token,
  dailySection = "material_updated",
  refreshRef,
  filesFocus = null,
  onFilesFocusConsumed,
  materialIssuePrefill = null,
  onMaterialIssuePrefillConsumed,
}) => {
  const materialDescriptions = useSelector((state) => state?.product?.list);
  const users = useSelector((state) => state?.user?.list || []);
  const normalizedRole = (() => {
    try {
      const roleValue = JSON.parse(localStorage.getItem("role"));
      return String(roleValue || "")
        .trim()
        .toLowerCase()
        .replace(/\s+/g, "_");
    } catch (error) {
      return String(localStorage.getItem("role") || "")
        .trim()
        .toLowerCase()
        .replace(/\s+/g, "_");
    }
  })();
  const canAccessDailyUpdate = [
    "admin",
    "supervisor",
    "super_admin",
    "site_engineer",
    "site_enginner",
    "sr_engineer",
    "director",
  ].includes(normalizedRole);
  const [date, setDate] = useState(todayString());
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [selectedHistoryDate, setSelectedHistoryDate] = useState("");
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
  const [pendingPhotoFocus, setPendingPhotoFocus] = useState(null);
  const sectionLabelMap = {
    material_updated: "Material Request",
    file_upload: "Image Upload",
    issues: "Issues",
    site_progress: "Site Progress",
  };
  const selectedSectionLabel =
    sectionLabelMap[dailySection] || sectionLabelMap.material_updated;
  const isMaterialUpdatedSection = dailySection === "material_updated";
  const isFileUploadSection = dailySection === "file_upload";
  const issuesRefreshRef = useRef(null);
  const progressRefreshRef = useRef(null);
  const photosRefreshRef = useRef(null);

  const productNameMap = useMemo(() => {
    const map = new Map();
    (materialDescriptions || []).forEach((item) => {
      map.set(normalizeProductId(item.id), {
        name: item.name,
        unit: item.unit,
      });
    });
    return map;
  }, [materialDescriptions]);

  const getRowProductLabel = (row) => {
    const normalizedProductId = normalizeProductId(
      row?.productId ?? row?.product_id,
    );
    const product = productNameMap.get(normalizedProductId) || {};
    return String(product.name || "").trim();
  };

  const sortedRows = useMemo(
    () => getSortedStageItems(rows, getRowProductLabel),
    [rows, productNameMap],
  );

  const fetchDailyData = async (options = {}) => {
    const { silent = false } = options;
    if (!selectedSite?.id || !date || !canAccessDailyUpdate) return;
    if (!silent) setLoading(true);
    try {
      const res = await getDailyUpdateBySiteAndDate(
        selectedSite.id,
        date,
        token,
      );
      if (res?.status === 200) {
        const fetchedRows = Array.isArray(res?.data?.rows) ? res.data.rows : [];
        setRows(fetchedRows);
      } else {
        setRows([]);
      }
    } catch (error) {
      console.error("Failed to fetch daily update:", error);
      setRows([]);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  const formatDateLabel = (value) => formatDate(value);

  const fetchHistory = async (options = {}) => {
    const { silent = false } = options;
    if (!selectedSite?.id || !canAccessDailyUpdate) return;
    if (!silent) setHistoryLoading(true);
    try {
      const res = await getDailyUpdateHistoryBySite(selectedSite.id, token, 10);
      const records = Array.isArray(res?.data) ? res.data : [];
      setHistory(records);
      if (!selectedHistoryDate && records.length > 0) {
        setSelectedHistoryDate(records[0]?.date || "");
      }
    } catch (error) {
      console.error("Failed to fetch daily update history:", error);
      setHistory([]);
    } finally {
      if (!silent) setHistoryLoading(false);
    }
  };

  const refreshMaterialUpdatedSection = async (options = {}) => {
    await Promise.all([
      fetchDailyData({ silent: true, ...options }),
      fetchHistory({ silent: true, ...options }),
    ]);
  };

  useLiveTableUpdates({
    refresh: refreshMaterialUpdatedSection,
    channelKey: `daily-material-update-${selectedSite?.id || "none"}`,
    postgresWatch:
      Number.isFinite(Number(selectedSite?.id)) && Number(selectedSite?.id) > 0
        ? [
            {
              schema: "public",
              table:
                process.env.REACT_APP_SUPABASE_DAILY_MATERIAL_TABLE ||
                "DailyMaterialUpdate",
            },
          ]
        : [],
    tables: [],
    enabled:
      Boolean(selectedSite?.id && date && token && canAccessDailyUpdate) &&
      isMaterialUpdatedSection,
    dependencies: [selectedSite?.id, date, token, isMaterialUpdatedSection],
  });

  useEffect(() => {
    if (!isMaterialUpdatedSection) return;
    fetchDailyData();
  }, [selectedSite?.id, date, isMaterialUpdatedSection]);

  // Image Upload section: uploads always use today's date; list shows all site images.
  useEffect(() => {
    if (!isFileUploadSection) return;
    setDate(todayString());
  }, [isFileUploadSection, selectedSite?.id]);

  useEffect(() => {
    if (!filesFocus?.openFiles && !filesFocus?.photoId) return;
    // Keep upload date on today; only pass photo id for preview focus.
    setDate(todayString());
    if (filesFocus?.photoId) {
      const rawFocusDate = String(filesFocus?.date || "");
      const nextDate = /^\d{4}-\d{2}-\d{2}/.test(rawFocusDate)
        ? rawFocusDate.slice(0, 10)
        : toDateOnly(filesFocus?.date);
      setPendingPhotoFocus({
        photoId: filesFocus.photoId,
        date: nextDate || todayString(),
      });
    } else {
      setPendingPhotoFocus(null);
    }
    onFilesFocusConsumed?.();
  }, [filesFocus]);

  useEffect(() => {
    if (!isMaterialUpdatedSection) return;
    fetchHistory();
  }, [selectedSite?.id, isMaterialUpdatedSection]);

  useEffect(() => {
    if (!refreshRef) return undefined;
    refreshRef.current = async () => {
      if (dailySection === "material_updated") {
        await Promise.all([fetchDailyData(), fetchHistory()]);
        return;
      }
      if (dailySection === "file_upload") {
        await photosRefreshRef.current?.();
        return;
      }
      if (dailySection === "issues") {
        await issuesRefreshRef.current?.();
        return;
      }
      if (dailySection === "site_progress") {
        await progressRefreshRef.current?.();
      }
    };
    return () => {
      refreshRef.current = null;
    };
  }, [refreshRef, dailySection, selectedSite?.id, date, token]);

  const handleChange = (productId, field, value) => {
    setRows((prev) =>
      prev.map((row) => {
        const rowProductId = row.productId ?? row.product_id;
        if (normalizeProductId(rowProductId) !== normalizeProductId(productId))
          return row;

        const next = { ...row, [field]: value };
        if (field === "closing_qty") {
          if (value !== "" && Number.isFinite(parseFloat(value))) {
            const maxRemaining = getReceivedQty(next);
            const nextRemaining = toNumber(value);
            if (nextRemaining > maxRemaining) {
              next.closing_qty = String(maxRemaining);
            }
            if (nextRemaining < 0) {
              next.closing_qty = "0";
            }
          }
        }
        const dailyUsed = getDailyUsedQty(next);
        next.site_used_qty = dailyUsed;

        return next;
      }),
    );
  };

  const handleSave = async () => {
    if (!selectedSite?.id || !date || !canAccessDailyUpdate) return;
    if (isFutureDate(date)) {
      toast.error("Future date is not allowed");
      return;
    }
    const hasInvalidRemainingQty = rows.some(
      (row) => toNumber(row?.closing_qty) > getReceivedQty(row),
    );
    if (hasInvalidRemainingQty) {
      toast.error("Remaining on site cannot be greater than received");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        siteId: selectedSite.id,
        date,
        rows,
      };
      const res = await upsertDailyUpdate(payload, token);
      if (res?.status === 200) {
        toast.success("Daily update saved successfully");
        fetchDailyData();
        fetchHistory();
      } else {
        toast.error(res?.message || "Failed to save daily update");
      }
    } catch (error) {
      console.error("Failed to save daily update:", error);
      toast.error("Failed to save daily update");
    } finally {
      setSaving(false);
    }
  };

  const selectedHistoryRecord = history.find(
    (record) => String(record?.date) === String(selectedHistoryDate),
  );
  const selectedHistoryRows = Array.isArray(selectedHistoryRecord?.rows)
    ? selectedHistoryRecord.rows
    : [];

  const sortedHistoryRows = useMemo(
    () => getSortedStageItems(selectedHistoryRows, getRowProductLabel),
    [selectedHistoryRows, productNameMap],
  );

  const handleViewHistoryRecord = (recordDate) => {
    setSelectedHistoryDate(recordDate);
    setIsHistoryModalOpen(true);
  };

  const formatDatePart = (value) => formatDate(value);
  const formatTimePart = (value) => formatTime(value);

  const getUserNameById = (userId) => {
    const matchedUser = users.find((user) => String(user?.id) === String(userId));
    return matchedUser?.name || "-";
  };

  const getUpdatedUserName = (record) => {
    if (record?.updatedByName) return record.updatedByName;
    return getUserNameById(record?.updatedBy);
  };

  if (!canAccessDailyUpdate) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        Access denied. Only admin, supervisor, super admin, site engineer, and
        director can view, create, or edit Daily Updates.
      </div>
    );
  }

  if (isFileUploadSection) {
    return (
      <div className="space-y-4">
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="bg-slate-50/30 p-3 sm:p-5 md:p-6">
            <DailyUpdatePhotosSection
              selectedSite={selectedSite}
              token={token}
              refreshRef={photosRefreshRef}
              embedded
              focusPhotoId={pendingPhotoFocus?.photoId}
              focusPhotoDate={pendingPhotoFocus?.date}
              onFocusPhotoHandled={() => setPendingPhotoFocus(null)}
            />
          </div>
        </div>
      </div>
    );
  }

  if (!isMaterialUpdatedSection) {
    return (
      <div className="space-y-4">
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-4 border-b border-slate-200 p-5 md:flex-row md:items-center md:justify-between md:p-6">
            <div>
              <h2 className="text-xl font-bold text-slate-900">
                Daily {selectedSectionLabel}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">
                Manage {selectedSectionLabel.toLowerCase()} for this site.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-xs font-medium text-slate-600 sm:text-sm">
                Date
              </span>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                max={todayString()}
                className="w-36 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 sm:text-sm"
              />
            </div>
          </div>
          <div className="p-4">
            {dailySection === "issues" ? (
              <DailyIssuesSection
                selectedSite={selectedSite}
                date={date}
                token={token}
                refreshRef={issuesRefreshRef}
                materialIssuePrefill={materialIssuePrefill}
                onMaterialIssuePrefillConsumed={onMaterialIssuePrefillConsumed}
              />
            ) : (
              <DailySiteProgressSection
                selectedSite={selectedSite}
                date={date}
                token={token}
                refreshRef={progressRefreshRef}
              />
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <main className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-3 sm:gap-4 sm:p-5 md:flex-row md:items-center md:justify-between md:p-6">
          <div>
            <h2 className="text-lg font-bold text-slate-900 sm:text-xl">
              Daily Material Request
            </h2>
            <p className="mt-0.5 hidden text-xs text-slate-500 sm:block sm:text-sm">
              Log site stock base and daily material quantities.
            </p>
          </div>
          <div className="flex items-center gap-2 sm:gap-3">
            <div className="flex min-w-0 flex-1 items-center gap-2 sm:flex-initial">
              <span className="shrink-0 text-xs font-medium text-slate-600 sm:text-sm">
                Date
              </span>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                max={todayString()}
                className="min-w-0 flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 sm:w-36 sm:flex-initial sm:px-3 sm:text-sm"
              />
            </div>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving || loading}
              className="inline-flex shrink-0 items-center justify-center rounded-lg bg-[#4942e4] px-3 py-1.5 text-xs font-medium text-white shadow-sm transition-colors hover:bg-[#3f38cf] disabled:opacity-60 sm:px-4 sm:py-2 sm:text-sm"
            >
              {saving ? "Saving..." : "Save Update"}
            </button>
          </div>
        </div>

        <div className="border-b border-indigo-100 bg-indigo-50/40 p-3 sm:p-5">
          <div className="flex items-center gap-2 text-xs text-slate-700 sm:text-sm">
            <svg
              className="h-4 w-4 shrink-0 text-indigo-600"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
              />
            </svg>
            <span>
              Site stock base is mapped from{" "}
              <strong>Used Site Material</strong> in Total Material.
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          {loading && (!rows || rows.length === 0) ? (
            <TableSkeleton rows={5} />
          ) : rows?.length > 0 ? (
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs sm:text-sm">
              <thead className="bg-slate-50/70 font-semibold text-slate-800">
                <tr>
                  <th className="px-4 py-3.5" scope="col">
                    Description
                  </th>
                  <th className="px-3 py-3.5" scope="col">
                    Unit
                  </th>
                  <th className="px-3 py-3.5" scope="col">
                    Delivered QTY
                  </th>
                  <th className="min-w-[110px] px-3 py-3.5" scope="col">
                    Remaining on site
                  </th>
                  <th className="min-w-[110px] px-3 py-3.5" scope="col">
                    Damaged
                  </th>
                  <th className="px-3 py-3.5" scope="col">
                    Used on site
                  </th>
                  <th className="px-3 py-3.5" scope="col">
                    Previous Remaining qty
                  </th>
                  <th className="min-w-[140px] px-4 py-3.5" scope="col">
                    Remarks
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white font-medium text-slate-700">
                {sortedRows.map((row) => {
                  const normalizedProductId = normalizeProductId(
                    row.productId ?? row.product_id,
                  );
                  const product =
                    productNameMap.get(normalizedProductId) || {};
                  return (
                    <tr
                      key={normalizedProductId || row.remarks}
                      className="transition-colors hover:bg-slate-50/50"
                    >
                      <td className="px-4 py-3 font-bold tracking-wide text-slate-900">
                        {product.name || "-"}
                      </td>
                      <td className="px-3 py-3 text-slate-500">
                        {product.unit || "-"}
                      </td>
                      <td className="px-3 py-3 text-slate-600">
                        {toNumber(row.received_qty ?? row.system_site_qty)}
                      </td>
                      <td className="px-3 py-3">
                        <input
                          type="number"
                          value={row.closing_qty ?? ""}
                          min="0"
                          onChange={(e) =>
                            handleChange(
                              row.productId ?? row.product_id,
                              "closing_qty",
                              e.target.value,
                            )
                          }
                          className="w-20 rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-800 focus:border-indigo-500 focus:ring-indigo-500 sm:text-sm"
                        />
                      </td>
                      <td className="px-3 py-3">
                        <input
                          type="number"
                          value={row.damaged_qty ?? ""}
                          min="0"
                          onChange={(e) =>
                            handleChange(
                              row.productId ?? row.product_id,
                              "damaged_qty",
                              e.target.value,
                            )
                          }
                          className="w-20 rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-800 focus:border-indigo-500 focus:ring-indigo-500 sm:text-sm"
                        />
                      </td>
                      <td className="px-3 py-3 text-slate-600">
                        {row.site_used_qty}
                      </td>
                      <td className="px-3 py-3 text-slate-600">
                        {getPreviousRemainingQty(row)}
                      </td>
                      <td className="px-4 py-3">
                        <input
                          type="text"
                          value={row.remarks || ""}
                          onChange={(e) =>
                            handleChange(
                              row.productId ?? row.product_id,
                              "remarks",
                              e.target.value,
                            )
                          }
                          placeholder="Add remark..."
                          className="w-full rounded-md border border-slate-200 px-2 py-1 text-xs focus:border-indigo-500 focus:ring-indigo-500 sm:text-sm"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <div className="p-6 text-center font-medium text-red-600">
              No material data found
            </div>
          )}
        </div>
      </main>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 p-5 md:p-6">
          <h2 className="text-xl font-bold text-slate-900">
            Daily Update Records
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">
            View recent saved daily-update records below.
          </p>
        </div>
        <div className="overflow-x-auto">
          {historyLoading ? (
            <div className="p-4 text-sm text-slate-500">Loading records...</div>
          ) : history.length > 0 ? (
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs sm:text-sm">
              <thead className="bg-slate-50/70 font-semibold text-slate-800">
                <tr>
                  <th className="px-6 py-3.5" scope="col">
                    Date
                  </th>
                  <th className="px-6 py-3.5" scope="col">
                    User Name
                  </th>
                  <th className="px-6 py-3.5" scope="col">
                    Updated Date
                  </th>
                  <th className="px-6 py-3.5" scope="col">
                    Updated Time
                  </th>
                  <th className="px-6 py-3.5 text-right" scope="col">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white font-medium text-slate-700">
                {history.map((record) => (
                  <tr
                    key={String(record?.date)}
                    className="transition-colors hover:bg-slate-50/60"
                  >
                    <td className="px-6 py-3 font-semibold text-slate-900">
                      {formatDateLabel(record?.date)}
                    </td>
                    <td className="px-6 py-3 text-slate-600">
                      {getUpdatedUserName(record)}
                    </td>
                    <td className="px-6 py-3 text-slate-600">
                      {formatDatePart(record?.updatedAt)}
                    </td>
                    <td className="px-6 py-3 text-slate-600">
                      {formatTimePart(record?.updatedAt)}
                    </td>
                    <td className="px-6 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleViewHistoryRecord(record?.date)}
                        className="inline-flex items-center rounded-lg bg-[#4942e4] px-4 py-1.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-[#3d36cd]"
                      >
                        View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="p-4 text-sm text-slate-500">No records found yet.</div>
          )}
        </div>
      </section>

      {isHistoryModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div
            className="absolute inset-0 bg-black/40"
            onClick={() => setIsHistoryModalOpen(false)}
          />
          <div className="relative z-10 max-h-[85vh] w-11/12 overflow-auto rounded-xl bg-white shadow-lg md:w-4/5">
            <div className="flex items-center justify-between border-b border-slate-200 p-4">
              <h4 className="text-sm font-semibold text-slate-800 md:text-base">
                Record Details - {formatDateLabel(selectedHistoryRecord?.date)}
              </h4>
              <button
                type="button"
                onClick={() => setIsHistoryModalOpen(false)}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-[920px] w-full text-xs md:text-sm">
                <thead>
                  <tr className="border-b border-[#EAECF0] bg-slate-50">
                    <th className="px-4 py-3 text-left">Description</th>
                    <th className="px-4 py-3 text-left">Unit</th>
                    <th className="px-4 py-3 text-left">Delivered QTY</th>
                    <th className="px-4 py-3 text-left">Remaining on site</th>
                    <th className="px-4 py-3 text-left">Damaged</th>
                    <th className="px-4 py-3 text-left">Used on site</th>
                    <th className="px-4 py-3 text-left">Previous Remaining qty</th>
                    <th className="px-4 py-3 text-left">Remarks</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedHistoryRows.map((row) => {
                    const normalizedProductId = normalizeProductId(
                      row.productId ?? row.product_id,
                    );
                    const product =
                      productNameMap.get(normalizedProductId) || {};
                    return (
                      <tr
                        key={`history-${selectedHistoryDate}-${normalizedProductId}`}
                        className="border-b border-slate-200"
                      >
                        <td className="px-4 py-3 font-medium">
                          {product.name || "-"}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {product.unit || "-"}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {toNumber(row.received_qty)}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {toNumber(row.closing_qty)}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {toNumber(row.damaged_qty)}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {toNumber(row.site_used_qty)}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {getPreviousRemainingQty(row)}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {row.remarks || "-"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
