import React, { useEffect, useMemo, useState } from "react";
import { getStageMaterialById } from "../../api/stageMaterial";
import { toast } from "../../lib/toast";
import {
  getDailySiteProgressBySiteAndDate,
  upsertDailySiteProgress,
} from "../../api/dailyUpdate";
import { formatDate, formatDateTimeString } from "../../utils/dateFormat";
import { useLiveTableUpdates } from "../../hooks/useLiveTableUpdates";

export const DailySiteProgressSection = ({
  selectedSite,
  date,
  token,
  refreshRef,
}) => {
  const defaultStageOptions = [
    "Excavation",
    "Foundation",
    "Plinth",
    "RCC",
    "Brick Work",
    "Plaster",
    "Finishing",
  ];
  const currentSiteStage = String(selectedSite?.currentStage || "").trim();
  const [fetchedStageOptions, setFetchedStageOptions] = useState([]);
  const [loadingProgress, setLoadingProgress] = useState(false);
  const [savingProgress, setSavingProgress] = useState(false);
  const [savedProgressRows, setSavedProgressRows] = useState([]);
  const [isViewModalOpen, setIsViewModalOpen] = useState(false);
  const [progressData, setProgressData] = useState({
    stage: "",
    workSummary: "",
  });

  const stageOptions = useMemo(() => {
    // Prefer API stages for this site. Use defaults only when API has no stages.
    if (fetchedStageOptions.length > 0) {
      const apiStages = fetchedStageOptions
        .map((item) => String(item || "").trim())
        .filter(Boolean);
      return Array.from(new Set(apiStages));
    }
    const fallbackStages = [
      ...(currentSiteStage ? [currentSiteStage] : []),
      ...defaultStageOptions,
    ]
      .map((item) => String(item || "").trim())
      .filter(Boolean);
    return Array.from(new Set(fallbackStages));
  }, [fetchedStageOptions, currentSiteStage]);

  const handleChange = (field, value) => {
    setProgressData((prev) => ({ ...prev, [field]: value }));
  };

  const extractStageNamesFromResponse = (res) => {
    const payload = res?.data;
    if (!payload || typeof payload !== "object") return [];

    // API shape usually has site metadata + nested stage map in payload.data
    // Example: { id, siteId, createdAt, data: { "Stage A": {...}, ... } }
    const nestedStageMap =
      payload?.data && typeof payload.data === "object" && !Array.isArray(payload.data)
        ? payload.data
        : null;
    if (nestedStageMap) {
      return Object.keys(nestedStageMap).filter(Boolean);
    }

    // Fallback: if payload itself is already the stage map.
    const ignoredTopLevelKeys = new Set([
      "id",
      "siteId",
      "sitelId",
      "createdAt",
      "updatedAt",
      "status",
      "message",
    ]);
    return Object.keys(payload).filter((key) => Boolean(key) && !ignoredTopLevelKeys.has(key));
  };

  useEffect(() => {
    let isMounted = true;
    const fetchSiteStages = async () => {
      if (!selectedSite?.id || !token) return;
      try {
        const res = await getStageMaterialById(selectedSite.id, token);
        const stageKeys = extractStageNamesFromResponse(res);
        if (isMounted) {
          setFetchedStageOptions(stageKeys);
        }
      } catch (error) {
        if (isMounted) {
          setFetchedStageOptions([]);
        }
      }
    };
    fetchSiteStages();
    return () => {
      isMounted = false;
    };
  }, [selectedSite?.id, token]);

  const fetchProgress = async (options = {}) => {
    const { silent = false } = options;
    if (!selectedSite?.id || !date || !token) return;
    if (!silent) setLoadingProgress(true);
    try {
      const res = await getDailySiteProgressBySiteAndDate(
        selectedSite.id,
        date,
        token,
      );
      if (res?.status === 200 && res?.data) {
        const normalizedSavedRow = {
          stage: String(res.data.stage || "").trim(),
          workSummary: String(res.data.workSummary || ""),
          updatedByName: String(res.data.updatedByName || ""),
          updatedAt: res.data.updatedAt || null,
        };
        setProgressData((prev) => ({
          ...prev,
          stage: String(res.data.stage || prev.stage || "").trim(),
          workSummary: String(res.data.workSummary || ""),
        }));
        setSavedProgressRows(
          normalizedSavedRow.stage || normalizedSavedRow.workSummary
            ? [normalizedSavedRow]
            : [],
        );
      }
    } catch (error) {
      // Keep local draft when fetch fails.
    } finally {
      if (!silent) setLoadingProgress(false);
    }
  };

  const refreshProgressSection = async () => {
    if (!selectedSite?.id || !token) return;
    try {
      const res = await getStageMaterialById(selectedSite.id, token);
      setFetchedStageOptions(extractStageNamesFromResponse(res));
    } catch (error) {
      setFetchedStageOptions([]);
    }
    await fetchProgress({ silent: true });
  };

  useEffect(() => {
    fetchProgress();
  }, [selectedSite?.id, date, token]);

  useEffect(() => {
    if (!refreshRef) return undefined;
    refreshRef.current = refreshProgressSection;
    return () => {
      refreshRef.current = null;
    };
  }, [refreshRef, selectedSite?.id, date, token]);

  useLiveTableUpdates({
    refresh: refreshProgressSection,
    channelKey: `daily-site-progress-${selectedSite?.id || "none"}`,
    postgresWatch:
      Number.isFinite(Number(selectedSite?.id)) && Number(selectedSite?.id) > 0
        ? [
            {
              schema: "public",
              table:
                process.env.REACT_APP_SUPABASE_DAILY_PROGRESS_TABLE ||
                "DailySiteProgressUpdate",
            },
          ]
        : [],
    tables: [],
    enabled: Boolean(selectedSite?.id && date && token),
    dependencies: [selectedSite?.id, date, token],
  });

  useEffect(() => {
    if (stageOptions.length === 0) return;
    if (!progressData.stage || !stageOptions.includes(progressData.stage)) {
      setProgressData((prev) => ({ ...prev, stage: stageOptions[0] }));
    }
  }, [progressData.stage, stageOptions]);

  const handleSaveSiteProgress = async () => {
    if (!selectedSite?.id || !date || !token) return;
    if (!String(progressData.stage || "").trim()) {
      toast.error("Stage is required");
      return;
    }
    setSavingProgress(true);
    try {
      const payload = {
        siteId: selectedSite.id,
        date,
        stage: progressData.stage,
        workSummary: progressData.workSummary,
      };
      const res = await upsertDailySiteProgress(payload, token);
      if (res?.status === 200) {
        toast.success("Daily site progress saved successfully");
        setSavedProgressRows([
          {
            stage: payload.stage,
            workSummary: payload.workSummary,
            updatedByName: String(res?.data?.updatedByName || ""),
            updatedAt: res?.data?.updatedAt || new Date().toISOString(),
          },
        ]);
      } else {
        toast.error(res?.message || "Failed to save daily site progress");
      }
    } catch (error) {
      toast.error("Failed to save daily site progress");
    } finally {
      setSavingProgress(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-800 md:text-sm">
        Update site progress for <span className="font-semibold">{selectedSite?.name || "-"}</span> on{" "}
        <span className="font-semibold">{date || "-"}</span>.
      </div>

      <div className="grid grid-cols-1 gap-3 rounded-lg border border-gray-200 bg-white p-4">
        {loadingProgress && (
          <p className="text-xs text-gray-500 md:text-sm">Loading site progress...</p>
        )}
        <div>
          <label className="mb-1 block text-xs font-medium text-gray-700 md:text-sm">
            Stage
          </label>
          <select
            value={progressData.stage}
            onChange={(e) => handleChange("stage", e.target.value)}
            className="w-full rounded-md border border-gray-300 px-3 py-2 text-xs md:text-sm"
          >
            {stageOptions.map((stage) => (
              <option key={stage} value={stage}>
                {stage}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-gray-700 md:text-sm">
            Work Summary
          </label>
          <textarea
            value={progressData.workSummary}
            onChange={(e) => handleChange("workSummary", e.target.value)}
            rows={3}
            placeholder="Describe today's completed work..."
            className="w-full rounded-md border border-gray-300 px-3 py-2 text-xs md:text-sm"
          />
        </div>
        <div className="flex justify-end">
          <button
            type="button"
            onClick={handleSaveSiteProgress}
            disabled={savingProgress || loadingProgress}
            className="rounded-md bg-[var(--theme-color)] px-4 py-2 text-xs text-white disabled:opacity-60 md:text-sm"
          >
            {savingProgress ? "Saving..." : "Save Site Progress"}
          </button>
        </div>

      </div>
      <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
        <div className="border-b border-gray-200 px-4 py-3 text-sm font-semibold text-gray-800">
          Saved Site Progress
        </div>
        <table className="min-w-[760px] w-full text-xs md:text-sm">
          <thead>
            <tr className="border-b border-[#EAECF0] bg-gray-50">
              <th className="px-4 py-3 text-left">Stage</th>
              <th className="px-4 py-3 text-left">Updated By</th>
              <th className="px-4 py-3 text-left">Updated At</th>
              <th className="px-4 py-3 text-left">Action</th>
            </tr>
          </thead>
          <tbody>
            {savedProgressRows.length > 0 ? (
              savedProgressRows.map((row, index) => (
                <tr key={`saved-progress-row-${index}`} className="border-b border-gray-200">
                  <td className="px-4 py-3 text-gray-700">{row?.stage || "-"}</td>
                  <td className="px-4 py-3 text-gray-700">{row?.updatedByName || "-"}</td>
                  <td className="px-4 py-3 text-gray-700">
                    {row?.updatedAt ? formatDateTimeString(row.updatedAt) : "-"}
                  </td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => setIsViewModalOpen(true)}
                      className="rounded-md bg-[var(--theme-color)] px-3 py-1.5 text-xs font-medium text-white hover:opacity-90"
                    >
                      View
                    </button>
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={4} className="px-4 py-4 text-center text-gray-500">
                  No site progress data found for selected date.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {isViewModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3">
          <div className="w-full max-w-3xl rounded-xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-gray-200 px-4 py-3">
              <h3 className="text-sm font-semibold text-gray-900">
                Site Progress Details - {date ? formatDate(date) : "-"}
              </h3>
              <button
                type="button"
                onClick={() => setIsViewModalOpen(false)}
                className="rounded-md border border-gray-300 px-3 py-1.5 text-xs text-gray-700 hover:bg-gray-50"
              >
                Close
              </button>
            </div>
            <div className="max-h-[70vh] overflow-auto p-3">
              <table className="min-w-[760px] w-full text-xs md:text-sm">
                <thead>
                  <tr className="border-b border-[#EAECF0] bg-gray-50">
                    <th className="px-4 py-3 text-left">Stage</th>
                    <th className="px-4 py-3 text-left">Work Summary</th>
                    <th className="px-4 py-3 text-left">Updated By</th>
                    <th className="px-4 py-3 text-left">Updated At</th>
                  </tr>
                </thead>
                <tbody>
                  {savedProgressRows.map((row, index) => (
                    <tr key={`saved-progress-view-${index}`} className="border-b border-gray-200">
                      <td className="px-4 py-3 text-gray-700">{row?.stage || "-"}</td>
                      <td className="px-4 py-3 text-gray-700">{row?.workSummary || "-"}</td>
                      <td className="px-4 py-3 text-gray-700">{row?.updatedByName || "-"}</td>
                      <td className="px-4 py-3 text-gray-700">
                        {row?.updatedAt ? formatDateTimeString(row.updatedAt) : "-"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
