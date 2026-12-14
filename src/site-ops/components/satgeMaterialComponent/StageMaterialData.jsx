import React, { useEffect, useMemo, useState } from "react";
import {
  Building,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Loader2,
  Plus,
  X,
} from "lucide-react";
import { useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import { ExtraMaterialSection } from "./ExtraMaterialSection";
import { StageStatusBadge } from "./StageStatusBadge";
import { StageStatusFilter } from "./StageStatusFilter";
import {
  STAGE_STATUSES,
  filterStageEntriesByStatus,
  getDisplayStageNumber,
  getSortedStageEntries,
  getSortedStageItems,
  getStageExtraMaterial,
  getStageRegularItems,
  resolveStageStatus,
  suggestStageStatus,
} from "./stageMaterialUtils";
import { formatDate } from "../../utils/dateFormat";
import { StageCardsSkeleton } from "../TableSkeleton";
import { getRequestBySiteId } from "../../api/request";
import {
  findRequestsWithExtraQtyForStage,
  getExtraQty,
  getRequestExtraQtyForStage,
} from "../../utils/extraQuantity";

export const StageMaterialData = ({
  stageMaterialData,
  selectedSite,
  handelUpdateSiteById,
  isLoading = false,
}) => {
  const navigate = useNavigate();
  const [currentStage, setCurrentStage] = useState(selectedSite?.currentStage || "");
  const [expandedStages, setExpandedStages] = useState({});
  const [statusFilter, setStatusFilter] = useState("all");
  const [isUpdatingCurrentStage, setIsUpdatingCurrentStage] = useState(false);
  const [siteRequests, setSiteRequests] = useState([]);
  const [extraRequestPicker, setExtraRequestPicker] = useState(null);
  const materialDescriptions = useSelector((state) => state?.product?.list);
  const role = String(JSON.parse(localStorage.getItem("role")) || "").toLowerCase();
  const isSiteSupervisor =
    role === "site supervisor" || role === "supervisor" || role === "site_supervisor";
  const canChangeCurrentStage =
    role === "admin" || role === "super_admin" || isSiteSupervisor;
  const token = localStorage.getItem("token");
  const siteId = Number(selectedSite?.id || 0);

  const toDateOnly = (value) => {
    if (!value) return null;
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return null;
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  };

  const getScheduleMeta = (startDate, endDate) => {
    const startOnly = toDateOnly(startDate);
    const endOnly = toDateOnly(endDate);
    const nowOnly = toDateOnly(new Date());

    if (!endOnly || !nowOnly) {
      return {
        label: "-",
        isCritical: false,
        isOverdue: false,
      };
    }

    const daysLeft = Math.ceil(
      (endOnly.getTime() - nowOnly.getTime()) / (1000 * 60 * 60 * 24),
    );
    const isOverdue = daysLeft < 0;
    const label = isOverdue
      ? `${Math.abs(daysLeft)} days overdue`
      : `${daysLeft} days left`;

    let isCritical = isOverdue;
    if (!isOverdue && startOnly) {
      const totalDays = Math.max(
        1,
        Math.ceil(
          (endOnly.getTime() - startOnly.getTime()) / (1000 * 60 * 60 * 24),
        ),
      );
      // Critical when 20% or less of the schedule remains.
      isCritical = daysLeft / totalDays <= 0.2;
    } else if (!isOverdue) {
      isCritical = daysLeft <= 3;
    }

    return { label, isCritical, isOverdue, daysLeft };
  };

  const getProductDetailsById = (id) => {
    const key = String(id ?? "").trim();
    const product = materialDescriptions?.find(
      (p) => String(p?.id ?? "").trim() === key,
    );
    if (product) {
      return {
        name: product.name,
        unit: product.unit,
      };
    }
    return {
      name: "",
      unit: "",
    };
  };

  useEffect(() => {
    setCurrentStage(selectedSite?.currentStage || "");
  }, [selectedSite?.id, selectedSite?.currentStage]);

  useEffect(() => {
    let cancelled = false;
    const loadRequests = async () => {
      if (!Number.isFinite(siteId) || siteId <= 0 || !token) {
        setSiteRequests([]);
        return;
      }
      try {
        const res = await getRequestBySiteId(siteId, token);
        const rows = Array.isArray(res?.data)
          ? res.data
          : Array.isArray(res)
            ? res
            : [];
        if (!cancelled) setSiteRequests(rows);
      } catch (error) {
        console.error("Failed to load site requests for extra qty links:", error);
        if (!cancelled) setSiteRequests([]);
      }
    };
    loadRequests();
    return () => {
      cancelled = true;
    };
  }, [siteId, token]);

  const openMaterialRequest = (request) => {
    const requestId = Number(request?.id || request?.siteRequestId || 0);
    if (!Number.isFinite(requestId) || requestId <= 0 || !siteId) return;
    setExtraRequestPicker(null);
    navigate(`/site-ops/${siteId}/materials?requestId=${requestId}`);
  };

  const handleViewExtraRequests = (stageName, productId, productName) => {
    const matched = findRequestsWithExtraQtyForStage(
      siteRequests,
      productId,
      stageName,
    );
    if (!matched.length) {
      setExtraRequestPicker({
        stageName,
        productName,
        requests: [],
      });
      return;
    }
    if (matched.length === 1) {
      openMaterialRequest(matched[0]);
      return;
    }
    setExtraRequestPicker({
      stageName,
      productName,
      requests: matched,
    });
  };

  const toggleStage = (stage) => {
    // Expand/collapse only — does not change selected current stage
    setExpandedStages((prev) => ({
      ...prev,
      [stage]: !prev[stage],
    }));
  };

  const handleSelectCurrentStage = async (value) => {
    if (!canChangeCurrentStage || isUpdatingCurrentStage) return;
    const previousStage = currentStage;
    setCurrentStage(value);
    if (typeof handelUpdateSiteById !== "function" || !value) return;

    setIsUpdatingCurrentStage(true);
    try {
      await handelUpdateSiteById(value);
    } catch (error) {
      console.error("Failed to update current stage:", error);
      setCurrentStage(previousStage);
    } finally {
      setIsUpdatingCurrentStage(false);
    }
  };

  const sortedStageEntries = useMemo(
    () => getSortedStageEntries(stageMaterialData?.data || {}),
    [stageMaterialData]
  );

  const filteredStageEntries = useMemo(
    () => filterStageEntriesByStatus(sortedStageEntries, statusFilter),
    [sortedStageEntries, statusFilter],
  );

  const currentStageSection = stageMaterialData?.data?.[currentStage];
  const isCurrentStageCompleted =
    currentStage &&
    resolveStageStatus(currentStageSection) === STAGE_STATUSES.COMPLETED;

  return (
    <div>
      {canChangeCurrentStage &&
        (isLoading ? (
          <div className="mb-3 animate-pulse rounded-md border border-gray-200 bg-white p-3">
            <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
              <div className="h-4 w-36 rounded bg-slate-200" />
              <div className="h-8 w-full rounded-md bg-slate-200 md:w-44" />
            </div>
          </div>
        ) : (
          sortedStageEntries.length > 0 && (
            <div
              className={`mb-3 flex flex-col gap-2 rounded-md border p-3 md:flex-row md:items-center md:justify-between ${
                isCurrentStageCompleted
                  ? "border-green-300 bg-green-50"
                  : "border-gray-200 bg-white"
              }`}
            >
              <p
                className={`text-xs font-medium md:text-sm ${
                  isCurrentStageCompleted ? "text-green-800" : "text-gray-700"
                }`}
              >
                Select Current Stage
              </p>
              <div className="relative flex w-full min-w-0 items-center gap-2 md:w-auto">
                <select
                  value={currentStage || ""}
                  onChange={(e) => handleSelectCurrentStage(e.target.value)}
                  disabled={isUpdatingCurrentStage}
                  className={`w-full min-w-0 rounded-md border px-2 py-1.5 text-xs md:min-w-[180px] md:w-auto md:text-sm ${
                    isCurrentStageCompleted
                      ? "border-green-400 bg-green-100 text-green-900"
                      : "border-gray-300 bg-white text-gray-700"
                  } ${isUpdatingCurrentStage ? "pr-8 opacity-70 cursor-wait" : ""}`}
                >
                  <option value="" disabled>
                    Choose a stage
                  </option>
                  {sortedStageEntries.map(([stage]) => (
                    <option key={stage} value={stage}>
                      {stage}
                    </option>
                  ))}
                </select>
                {isUpdatingCurrentStage && (
                  <Loader2
                    className={`absolute right-2 h-4 w-4 shrink-0 animate-spin pointer-events-none ${
                      isCurrentStageCompleted
                        ? "text-green-700"
                        : "text-gray-500"
                    }`}
                    aria-label="Updating current stage"
                  />
                )}
              </div>
            </div>
          )
        ))}
      {!isLoading && sortedStageEntries.length > 0 && (
        <StageStatusFilter
          className="mb-4"
          value={statusFilter}
          onChange={setStatusFilter}
        />
      )}
      <div className="space-y-6">
        {isLoading && filteredStageEntries.length === 0 ? (
          <StageCardsSkeleton cards={3} />
        ) : filteredStageEntries.length === 0 ? (
          <div className="text-center py-8 text-sm text-gray-500">
            No stages match this status filter.
          </div>
        ) : (
          filteredStageEntries.map(([stage, section], sortedIndex) => {
            const displayStageNumber = getDisplayStageNumber(section, sortedIndex);
            const isSelectedStage = currentStage === stage;
            const items = getStageRegularItems(section);
            const extraMaterial = getStageExtraMaterial(section);
            const stageStatus = resolveStageStatus(section);
            const suggestedStatus = suggestStageStatus(section);
            const showSuggestion =
              suggestedStatus !== stageStatus &&
              suggestedStatus === "Completed";
            const extraTotalAmount = extraMaterial.reduce(
              (sum, item) =>
                sum +
                (Number(item?.amount) ||
                  Number(item.qty || 0) * Number(item.rate || 0)),
              0,
            );
            const isExpanded = expandedStages[stage];
            const isDisabled = false;
            const isCompletedStage =
              stageStatus === STAGE_STATUSES.COMPLETED;

            return (
              <div
                key={stage}
                className={`relative overflow-hidden rounded-xl shadow-sm border-2 transition-all duration-200 group ${
                  isCompletedStage
                    ? isSelectedStage
                      ? "border-green-500 bg-green-50 shadow-lg stage-current-selected-completed"
                      : "border-green-300 bg-green-50"
                    : isSelectedStage
                      ? "border-blue-500 bg-blue-50 shadow-lg stage-current-selected"
                      : isDisabled
                        ? "border-gray-200 bg-gray-50 opacity-50 hover:opacity-60"
                        : "border-gray-300 bg-white"
                }`}
              >
                {/* Stage Header */}
                <div
                  className={`border-b px-3 py-3 sm:px-6 sm:py-4 transition-colors duration-200 ${
                    isCompletedStage
                      ? "border-green-200 cursor-pointer hover:bg-green-100"
                      : isSelectedStage
                        ? "border-blue-200 cursor-pointer hover:bg-blue-100"
                        : isDisabled
                          ? "border-gray-200 cursor-not-allowed"
                          : "border-gray-200 cursor-pointer hover:bg-gray-50"
                  }`}
                  onClick={() => toggleStage(stage)}
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 items-start sm:items-center gap-2 sm:gap-3">
                      <span
                        className={`inline-flex shrink-0 items-center justify-center min-w-[2rem] h-8 sm:min-w-[2.25rem] sm:h-9 px-2 rounded-lg text-sm font-bold shadow-sm ${
                          isCompletedStage
                            ? "bg-green-600 text-white"
                            : "bg-[var(--theme-color)] text-white"
                        }`}
                        title={`Stage ${displayStageNumber}`}
                      >
                        {displayStageNumber}
                      </span>
                      <div
                        className={`rounded-lg p-1.5 sm:p-2 shrink-0 ${
                          isCompletedStage
                            ? "bg-green-200"
                            : isSelectedStage
                              ? "bg-blue-200"
                              : "bg-gray-200"
                        }`}
                      >
                        <Building
                          className={`h-4 w-4 sm:h-5 sm:w-5 ${
                            isCompletedStage
                              ? "text-green-700"
                              : isSelectedStage
                                ? "text-blue-700"
                                : "text-gray-500"
                          }`}
                        />
                      </div>
                      <div className="min-w-0">
                        <h3
                          className={`truncate font-bold text-base sm:text-xl ${
                            isCompletedStage
                              ? "text-green-900"
                              : isSelectedStage
                                ? "text-blue-900"
                                : "text-gray-600"
                          }`}
                        >
                          {stage}
                        </h3>
                        <p
                          className={`text-xs sm:text-sm font-medium ${
                            isCompletedStage
                              ? "text-green-700"
                              : isSelectedStage
                                ? "text-blue-600"
                                : "text-gray-500"
                          }`}
                        >
                          {items?.length} items{" "}
                          {isSelectedStage ? "Currently Selected" : ""}
                        </p>
                        {(() => {
                          const schedule = getScheduleMeta(
                            section?.startDate,
                            section?.endDate,
                          );
                          return (
                            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] sm:text-xs">
                              <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 px-1.5 py-0.5 font-medium text-emerald-800">
                                <span className="text-emerald-600">Start:</span>
                                {formatDate(section?.startDate)}
                              </span>
                              <span className="inline-flex items-center gap-1 rounded-md bg-sky-100 px-1.5 py-0.5 font-medium text-sky-800">
                                <span className="text-sky-600">End:</span>
                                {formatDate(section?.endDate)}
                              </span>
                              <span
                                className={`inline-flex items-center rounded-md px-1.5 py-0.5 font-semibold ${
                                  schedule.isCritical
                                    ? "bg-red-100 text-red-700"
                                    : "bg-amber-100 text-amber-800"
                                }`}
                              >
                                {schedule.label}
                              </span>
                            </div>
                          );
                        })()}
                      </div>
                    </div>
                    <div className="flex items-center justify-between sm:justify-end gap-2 sm:gap-4">
                      <div className="flex flex-col items-end gap-1">
                        <StageStatusBadge section={section} />
                        {showSuggestion && (
                          <span className="text-[10px] sm:text-xs text-amber-700 font-medium">
                            Suggested: {suggestedStatus}
                          </span>
                        )}
                      </div>
                      <button
                        className={`rounded-full p-1 transition-colors ${
                          isCompletedStage
                            ? "text-green-600 hover:text-green-800 hover:bg-green-200"
                            : isSelectedStage
                              ? "text-blue-600 hover:text-blue-800 hover:bg-blue-200"
                              : "text-gray-400 cursor-not-allowed"
                        }`}
                        disabled={isDisabled}
                      >
                        {isExpanded ? (
                          <ChevronUp size={20} />
                        ) : (
                          <ChevronDown size={20} />
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Table + Extra Material (Extra outside scroll so mobile doesn't overlap) */}
                {isExpanded && (
                  <div className="w-full">
                    <div className="overflow-x-auto">
                      <table className="min-w-[640px] w-full divide-y divide-slate-200 sm:min-w-[760px]">
                        <thead className="bg-slate-50">
                          <tr>
                            <th className="px-3 sm:px-6 py-2.5 sm:py-3 text-left text-[11px] sm:text-xs font-medium text-slate-500 uppercase tracking-wider">
                              Description
                            </th>
                            <th className="px-3 sm:px-6 py-2.5 sm:py-3 text-left text-[11px] sm:text-xs font-medium text-slate-500 uppercase tracking-wider">
                              Unit
                            </th>
                            {!isSiteSupervisor && (
                              <th className="px-3 sm:px-6 py-2.5 sm:py-3 text-left text-[11px] sm:text-xs font-medium text-slate-500 uppercase tracking-wider">
                                Estimated QTY
                              </th>
                            )}
                            <th className="px-3 sm:px-6 py-2.5 sm:py-3 text-left text-[11px] sm:text-xs font-medium text-slate-500 uppercase tracking-wider">
                              Delivered QTY
                            </th>
                            {!isSiteSupervisor && (
                              <th
                                className="px-3 sm:px-6 py-2.5 sm:py-3 text-left text-[11px] sm:text-xs font-medium text-slate-500 uppercase tracking-wider"
                                title="Held by open pending / in-progress requests"
                              >
                                Reserved
                              </th>
                            )}
                            {!isSiteSupervisor && (
                              <th
                                className="px-3 sm:px-6 py-2.5 sm:py-3 text-left text-[11px] sm:text-xs font-medium text-slate-500 uppercase tracking-wider"
                                title="Estimated − delivered − reserved (available for next request)"
                              >
                                Available
                              </th>
                            )}
                            {!isSiteSupervisor && (
                              <th className="px-3 sm:px-6 py-2.5 sm:py-3 text-left text-[11px] sm:text-xs font-medium text-slate-500 uppercase tracking-wider">
                                Extra Qty
                              </th>
                            )}
                          </tr>
                        </thead>
                        <tbody className="bg-white divide-y divide-slate-200">
                          {items?.length === 0 ? (
                            <tr>
                              <td
                                colSpan={isSiteSupervisor ? 3 : 7}
                                className="px-4 sm:px-6 py-10 sm:py-12 text-center"
                              >
                                <div className="text-slate-400">
                                  <Plus className="mx-auto mb-2 h-7 w-7 sm:h-8 sm:w-8" />
                                  <p className="text-xs sm:text-sm">
                                    Data not found
                                  </p>
                                </div>
                              </td>
                            </tr>
                          ) : (
                            getSortedStageItems(items, (item) =>
                              getProductDetailsById(item.productId).name ||
                              String(item.productId ?? ""),
                            ).map((item, index) => {
                              const estimatedQty = Number(item.qty ?? 0) || 0;
                              const deliveredQty =
                                Number(
                                  item.approved_qty ?? item.used_qty ?? 0,
                                ) || 0;
                              const remainingAfterDelivered = Number(
                                Math.max(estimatedQty - deliveredQty, 0).toFixed(
                                  6,
                                ),
                              );
                              const reservedQty = Number(
                                Math.min(
                                  Math.max(Number(item.reserved_qty ?? 0) || 0, 0),
                                  remainingAfterDelivered,
                                ).toFixed(6),
                              );
                              const availableQty = Number(
                                (
                                  Number.isFinite(Number(item.available_pool))
                                    ? Number(item.available_pool)
                                    : Math.max(
                                        remainingAfterDelivered - reservedQty,
                                        0,
                                      )
                                ).toFixed(6),
                              );
                              const extraQty = Number(
                                Math.max(deliveredQty - estimatedQty, 0).toFixed(
                                  6,
                                ),
                              );
                              return (
                              <tr
                                key={item.id}
                                className={
                                  index % 2 === 0 ? "bg-white" : "bg-slate-25"
                                }
                              >
                                <td className="px-3 sm:px-6 py-3.5 sm:py-4 text-xs sm:text-sm text-slate-900">
                                  {getProductDetailsById(item.productId).name}
                                </td>
                                <td className="px-3 sm:px-6 py-3.5 sm:py-4 text-xs sm:text-sm text-slate-600">
                                  {getProductDetailsById(item.productId).unit ||
                                    "—"}
                                </td>
                                {!isSiteSupervisor && (
                                  <td className="px-3 sm:px-6 py-3.5 sm:py-4 text-xs sm:text-sm text-slate-600">
                                    {item.qty}
                                  </td>
                                )}
                                <td className="px-3 sm:px-6 py-3.5 sm:py-4 text-xs sm:text-sm font-medium text-slate-900">
                                  {deliveredQty}
                                </td>
                                {!isSiteSupervisor && (
                                  <td className="px-3 sm:px-6 py-3.5 sm:py-4 text-xs sm:text-sm font-medium text-slate-900">
                                    {reservedQty > 0 ? (
                                      <span className="inline-flex items-center rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-800">
                                        {reservedQty}
                                      </span>
                                    ) : (
                                      <span className="text-slate-400">0</span>
                                    )}
                                  </td>
                                )}
                                {!isSiteSupervisor && (
                                  <td className="px-3 sm:px-6 py-3.5 sm:py-4 text-xs sm:text-sm font-medium text-slate-900">
                                    {availableQty}
                                  </td>
                                )}
                                {!isSiteSupervisor && (
                                  <td className="px-3 sm:px-6 py-3.5 sm:py-4 text-xs sm:text-sm font-medium text-slate-900">
                                    {extraQty > 0 ? (
                                      <div className="flex flex-col items-start gap-1.5">
                                        <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                                          +{extraQty}
                                        </span>
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleViewExtraRequests(
                                              stage,
                                              item.productId,
                                              getProductDetailsById(
                                                item.productId,
                                              ).name,
                                            );
                                          }}
                                          className="inline-flex items-center gap-1 rounded-md border border-[var(--theme-color)]/30 bg-[var(--theme-color)]/10 px-2 py-0.5 text-[10px] font-semibold text-[var(--theme-color)] transition hover:bg-[var(--theme-color)]/15"
                                          title="View material request that added this extra qty"
                                        >
                                          <ExternalLink className="h-3 w-3" />
                                          View request
                                        </button>
                                      </div>
                                    ) : (
                                      <span className="text-slate-400">0</span>
                                    )}
                                  </td>
                                )}
                              </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                    <ExtraMaterialSection
                      stage={stage}
                      extraMaterial={extraMaterial}
                      extraTotalAmount={extraTotalAmount}
                      canEdit={false}
                      getProductDetailsById={getProductDetailsById}
                      onAddItem={() => {}}
                      onEdit={() => {}}
                      onDelete={() => {}}
                    />
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {extraRequestPicker ? (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-4">
          <div
            className="absolute inset-0 bg-slate-900/50 backdrop-blur-[1px]"
            onClick={() => setExtraRequestPicker(null)}
            aria-hidden
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="extra-request-picker-title"
            className="relative z-10 w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-4 py-3.5 sm:px-5">
              <div>
                <h3
                  id="extra-request-picker-title"
                  className="text-base font-semibold text-slate-900"
                >
                  Extra Qty Requests
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  {extraRequestPicker.productName || "Material"} ·{" "}
                  {extraRequestPicker.stageName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setExtraRequestPicker(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-[60vh] space-y-2 overflow-y-auto px-4 py-4 sm:px-5">
              {(extraRequestPicker.requests || []).length === 0 ? (
                <p className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-xs text-slate-600">
                  No linked material request found for this extra quantity yet.
                  Extra may come from older deliveries before request tracking.
                </p>
              ) : (
                (extraRequestPicker.requests || []).map((req) => {
                  const reqExtra = getRequestExtraQtyForStage(
                    req,
                    extraRequestPicker.stageName,
                  );
                  const labelId = req?.siteRequestId || req?.id;
                  return (
                    <button
                      key={req?.id || labelId}
                      type="button"
                      onClick={() => openMaterialRequest(req)}
                      className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-left transition hover:border-[var(--theme-color)]/40 hover:bg-[var(--theme-color)]/5"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900">
                          Request #{labelId}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Extra +{reqExtra || getExtraQty(req)} ·{" "}
                          {String(req?.status || "").replace(/_/g, " ")}
                        </p>
                      </div>
                      <ExternalLink className="h-4 w-4 shrink-0 text-[var(--theme-color)]" />
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};
