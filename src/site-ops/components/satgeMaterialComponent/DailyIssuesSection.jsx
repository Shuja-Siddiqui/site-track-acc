import React, { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "../../lib/toast";
import { ImagePlus, Loader2, X } from "lucide-react";
import {
  deleteDailyUpdatePhoto,
  getDailyIssuesBySiteAndDate,
  getDailyIssuesHistoryBySite,
  getDailyUpdatePhotoUrl,
  getDailyUpdatePhotos,
  uploadDailyUpdatePhotos,
  upsertDailyIssues,
} from "../../api/dailyUpdate";
import { prepareUploadFile } from "../../utils/imageCompress";
import { useLiveTableUpdates } from "../../hooks/useLiveTableUpdates";
import { getSortedStageItems } from "./stageMaterialUtils";
import { formatDate, formatDateTimeString } from "../../utils/dateFormat";

const makeIssueId = () =>
  `iss_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

const IssuePhotoThumb = ({
  photoId,
  previewUrl,
  token,
  fileName,
  onRemove,
  onClick,
  removing = false,
  sizeClass = "h-16 w-16",
}) => {
  const [src, setSrc] = useState(previewUrl || "");
  const [loading, setLoading] = useState(!previewUrl && Boolean(photoId));

  useEffect(() => {
    if (previewUrl) {
      setSrc(previewUrl);
      setLoading(false);
      return undefined;
    }
    let objectUrl = "";
    let cancelled = false;
    const load = async () => {
      if (!photoId || !token) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const response = await fetch(getDailyUpdatePhotoUrl(photoId), {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok || cancelled) {
          if (!cancelled) setLoading(false);
          return;
        }
        const blob = await response.blob();
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setSrc(objectUrl);
      } catch {
        // ignore
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [photoId, previewUrl, token]);

  return (
    <div
      className={`relative ${sizeClass} overflow-hidden rounded-lg border border-slate-200 bg-slate-100 ${
        onClick ? "cursor-pointer" : ""
      }`}
      onClick={onClick}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={
        onClick
          ? (event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onClick();
              }
            }
          : undefined
      }
    >
      {loading || removing ? (
        <div className="flex h-full w-full items-center justify-center bg-slate-200">
          {removing ? <Loader2 size={14} className="animate-spin text-slate-500" /> : null}
        </div>
      ) : src ? (
        <img
          src={src}
          alt={fileName || "Issue photo"}
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-[10px] text-slate-400">
          N/A
        </div>
      )}
      {onRemove && !removing ? (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onRemove();
          }}
          className="absolute right-0.5 top-0.5 rounded-full bg-black/70 p-0.5 text-white"
          aria-label="Remove image"
          title="Remove image"
        >
          <X size={12} />
        </button>
      ) : null}
    </div>
  );
};

export const DailyIssuesSection = ({
  selectedSite,
  date,
  token,
  refreshRef,
  materialIssuePrefill = null,
  onMaterialIssuePrefillConsumed,
}) => {
  const toDateKey = (value) => {
    if (!value) return "";
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return String(value).slice(0, 10);
    return parsed.toISOString().slice(0, 10);
  };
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
  const canResolveIssue = [
    "admin",
    "super_admin",
    "supervisor",
    "site_engineer",
    "site_enginner",
  ].includes(normalizedRole);
  const showStatusColumn = true;
  const canManageIssues = canResolveIssue;
  const getDefaultIssueRow = () => ({
    id: Date.now() + Math.floor(Math.random() * 1000),
    issueId: makeIssueId(),
    issueType: "labour_issue",
    explanation: "",
    reason: "",
    remainingQty: "",
    requestQty: "",
    materialName: "",
    productId: null,
    stageNames: [],
    unit: "",
    fieldsLocked: false,
    status: "open",
    photoIds: [],
    pendingPhotos: [], // { localId, file, previewUrl, fileName }
  });
  const [issues, setIssues] = useState([
    getDefaultIssueRow(),
  ]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [preparingIssueId, setPreparingIssueId] = useState(null);
  const [removingPhotoKey, setRemovingPhotoKey] = useState("");
  const issueFileInputRefs = useRef({});
  const [savedIssues, setSavedIssues] = useState([]);
  const [savedIssueUpdatedAt, setSavedIssueUpdatedAt] = useState("");
  const [savedIssueUpdatedByName, setSavedIssueUpdatedByName] = useState("");
  const [savedIssueHistory, setSavedIssueHistory] = useState([]);
  const [savedFilterDate, setSavedFilterDate] = useState("");
  const [savedFilterType, setSavedFilterType] = useState("");
  const [savedFilterStatus, setSavedFilterStatus] = useState("");
  const [isViewModalOpen, setIsViewModalOpen] = useState(false);
  const [modalIssueRows, setModalIssueRows] = useState([]);
  const [modalIssueDate, setModalIssueDate] = useState("");
  const [modalAllIssueRows, setModalAllIssueRows] = useState([]);
  const [modalSelectedIssueIndex, setModalSelectedIssueIndex] = useState(null);
  const [modalPhotosByIssueId, setModalPhotosByIssueId] = useState({});
  const [modalPhotosLoading, setModalPhotosLoading] = useState(false);
  const [viewImagePreview, setViewImagePreview] = useState(null);
  const issueAutoRefreshEnabled = Boolean(selectedSite?.id && date && token);
  const draftContextRef = React.useRef("");
  const getStatusFieldClassName = (status) => {
    const normalizedStatus = String(status || "").toLowerCase();
    if (normalizedStatus === "resolved") {
      return "w-full rounded border border-green-300 bg-green-50 px-2 py-1.5 text-green-800";
    }
    if (normalizedStatus === "in_progress") {
      return "w-full rounded border border-amber-300 bg-amber-50 px-2 py-1.5 text-amber-800";
    }
    return "w-full rounded border border-blue-300 bg-blue-50 px-2 py-1.5 text-blue-800";
  };
  const formatIssueType = (value) =>
    String(value || "")
      .replace(/_/g, " ")
      .replace(/\b\w/g, (char) => char.toUpperCase())
      .trim();
  const filteredSavedIssueRows = useMemo(() => {
    const filtered = savedIssueHistory.flatMap((record, index) => {
      const recordRows = Array.isArray(record?.rows) ? record.rows : [];
      return recordRows
        .map((issueRow, rowIndex) => ({ record, issueRow, index, rowIndex }))
        .filter(({ record: rec, issueRow: issue }) => {
          const recordDate = rec?.date
            ? new Date(rec.date).toISOString().slice(0, 10)
            : "";
          const issueType = String(issue?.issueType || "").toLowerCase();
          const issueStatus = String(issue?.status || "").toLowerCase();
          const matchesDate = !savedFilterDate || recordDate === savedFilterDate;
          const matchesType =
            !savedFilterType || issueType === savedFilterType.toLowerCase();
          const matchesStatus =
            !savedFilterStatus || issueStatus === savedFilterStatus.toLowerCase();
          return matchesDate && matchesType && matchesStatus;
        });
    });
    return getSortedStageItems(filtered, ({ issueRow }) => {
      const type = formatIssueType(issueRow?.issueType);
      const explanation = String(issueRow?.explanation || "").trim();
      return `${type} ${explanation}`.trim();
    });
  }, [
    savedIssueHistory,
    savedFilterDate,
    savedFilterType,
    savedFilterStatus,
  ]);

  const updateIssue = (id, field, value) => {
    if (field === "status" && value === "resolved" && !canResolveIssue) {
      toast.warning("Only Admin, Super Admin, Supervisor, or Site Engineer can resolve issues");
      return;
    }
    setIssues((prev) =>
      prev.map((issue) => {
        if (issue.id !== id) return issue;
        const next = { ...issue, [field]: value };
        if (field === "issueType" && value !== "material_issue") {
          next.fieldsLocked = false;
          if (!issue.fieldsLocked) {
            next.remainingQty = "";
            next.requestQty = "";
            next.materialName = "";
            next.productId = null;
            next.stageNames = [];
            next.unit = "";
            next.reason = "";
          }
        }
        return next;
      }),
    );
  };

  useEffect(() => {
    if (!materialIssuePrefill) return;
    const remainingQty = Number(materialIssuePrefill.remainingQty ?? 0);
    const requestQty = Number(materialIssuePrefill.requestQty ?? 0);
    const materialName = String(materialIssuePrefill.materialName || "").trim();
    const description = String(
      materialIssuePrefill.description ||
        `Requested quantity (${requestQty}) is greater than remaining stock (${remainingQty}) for ${
          materialName || "material"
        }.`,
    ).trim();
    setIssues([
      {
        ...getDefaultIssueRow(),
        issueType: "material_issue",
        explanation: description,
        reason: "",
        remainingQty,
        requestQty,
        materialName,
        productId: materialIssuePrefill.productId ?? null,
        stageNames: Array.isArray(materialIssuePrefill.stageNames)
          ? materialIssuePrefill.stageNames
          : [],
        unit: String(materialIssuePrefill.unit || ""),
        fieldsLocked: true,
      },
    ]);
    onMaterialIssuePrefillConsumed?.();
  }, [materialIssuePrefill, onMaterialIssuePrefillConsumed]);

  const revokePendingPhotos = (pendingList = []) => {
    (pendingList || []).forEach((item) => {
      if (item?.previewUrl) URL.revokeObjectURL(item.previewUrl);
    });
  };

  /** Add images locally; they upload as damage_report when the issue is saved. */
  const handleIssueImageSelect = async (issue, fileList) => {
    if (!canManageIssues) {
      toast.warning("Only Supervisor, Site Engineer, Admin, or Super Admin can add issue images");
      return;
    }
    const selected = Array.from(fileList || []).filter((file) =>
      String(file.type || "").toLowerCase().startsWith("image/"),
    );
    if (!selected.length) {
      toast.error("Please select image files only");
      return;
    }

    setPreparingIssueId(issue.id);
    try {
      const nextPending = [];
      for (const file of selected) {
        const result = await prepareUploadFile(file);
        nextPending.push({
          localId: `local_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          file: result.file,
          previewUrl: URL.createObjectURL(result.file),
          fileName: result.fileName || result.file?.name || file.name,
        });
      }
      setIssues((prev) =>
        prev.map((row) => {
          if (row.id !== issue.id) return row;
          return {
            ...row,
            pendingPhotos: [
              ...(Array.isArray(row.pendingPhotos) ? row.pendingPhotos : []),
              ...nextPending,
            ],
          };
        }),
      );
      toast.success(
        `${nextPending.length} image(s) added. Save the issue to store them as Damage Report.`,
      );
    } catch (error) {
      console.error(error);
      toast.error(error?.message || "Failed to prepare images");
    } finally {
      setPreparingIssueId(null);
    }
  };

  const removePendingPhoto = (issueRowId, localId) => {
    setIssues((prev) =>
      prev.map((row) => {
        if (row.id !== issueRowId) return row;
        const pending = Array.isArray(row.pendingPhotos) ? row.pendingPhotos : [];
        const target = pending.find((item) => item.localId === localId);
        if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
        return {
          ...row,
          pendingPhotos: pending.filter((item) => item.localId !== localId),
        };
      }),
    );
  };

  /** Remove a saved damage image from the issue and delete it from storage. */
  const removeSavedIssuePhoto = async (issueRowId, photoId) => {
    if (!canManageIssues || !token || !photoId) return;
    const key = `${issueRowId}-${photoId}`;
    setRemovingPhotoKey(key);
    try {
      const res = await deleteDailyUpdatePhoto(photoId, token);
      if (res?.status !== 200 && res?.status !== 204) {
        toast.error(res?.message || "Failed to remove image");
        return;
      }
      setIssues((prev) =>
        prev.map((row) => {
          if (row.id !== issueRowId) return row;
          return {
            ...row,
            photoIds: (Array.isArray(row.photoIds) ? row.photoIds : []).filter(
              (id) => Number(id) !== Number(photoId),
            ),
          };
        }),
      );
      toast.success("Image removed");
    } catch (error) {
      console.error(error);
      toast.error("Failed to remove image");
    } finally {
      setRemovingPhotoKey("");
    }
  };

  const fetchIssues = React.useCallback(async (options = {}) => {
    const { silent = false } = options;
    if (!selectedSite?.id || !date || !token) return;
    if (!silent) {
      setLoading(true);
    }
    try {
      const res = await getDailyIssuesBySiteAndDate(selectedSite.id, date, token);
      if (res?.status === 200) {
        const rows = Array.isArray(res?.data?.rows) ? res.data.rows : [];
        setSavedIssues(rows);
        setSavedIssueUpdatedAt(String(res?.data?.updatedAt || ""));
        setSavedIssueUpdatedByName(String(res?.data?.updatedByName || ""));
      }
    } catch (error) {
      setSavedIssues([]);
      setSavedIssueUpdatedAt("");
      setSavedIssueUpdatedByName("");
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, [selectedSite?.id, date, token]);

  React.useEffect(() => {
    const nextContextKey = `${selectedSite?.id || ""}_${toDateKey(date)}`;
    if (draftContextRef.current !== nextContextKey) {
      draftContextRef.current = nextContextKey;
      // Reset input rows only when switching site/date context.
      setIssues((prev) => {
        prev.forEach((row) => revokePendingPhotos(row.pendingPhotos));
        return [getDefaultIssueRow()];
      });
    }
  }, [selectedSite?.id, date]);

  React.useEffect(() => {
    fetchIssues();
  }, [fetchIssues]);

  const fetchIssueHistory = React.useCallback(async () => {
    if (!selectedSite?.id || !token) return;
    try {
      const res = await getDailyIssuesHistoryBySite(selectedSite.id, token, 30);
      const records = Array.isArray(res?.data) ? res.data : [];
      setSavedIssueHistory(records);
    } catch (error) {
      setSavedIssueHistory([]);
    }
  }, [selectedSite?.id, token]);

  React.useEffect(() => {
    fetchIssueHistory();
  }, [fetchIssueHistory]);

  const refreshIssuesSection = React.useCallback(
    async (options = {}) => {
      await Promise.all([fetchIssues(options), fetchIssueHistory()]);
    },
    [fetchIssues, fetchIssueHistory],
  );

  const issuesResetPollingRef = React.useRef(null);

  React.useEffect(() => {
    if (!refreshRef) return undefined;
    refreshRef.current = async () => {
      await refreshIssuesSection({ silent: true });
      issuesResetPollingRef.current?.();
    };
    return () => {
      refreshRef.current = null;
    };
  }, [refreshRef, refreshIssuesSection]);

  useLiveTableUpdates({
    refresh: refreshIssuesSection,
    channelKey: `daily-issues-section-${selectedSite?.id || "none"}`,
    postgresWatch:
      Number.isFinite(Number(selectedSite?.id)) && Number(selectedSite?.id) > 0
        ? [
            {
              schema: "public",
              table:
                process.env.REACT_APP_SUPABASE_DAILY_ISSUES_TABLE ||
                "DailyIssueUpdate",
              filter: `siteId=eq.${Number(selectedSite.id)}`,
            },
          ]
        : [],
    tables: [],
    enabled: issueAutoRefreshEnabled,
    dependencies: [selectedSite?.id, date, token],
    resetPollingRef: issuesResetPollingRef,
  });

  const handleSaveIssues = async () => {
    if (!selectedSite?.id || !date || !token) return;
    if (!canManageIssues) {
      toast.warning("Only Supervisor, Site Engineer, Admin, or Super Admin can update issues");
      return;
    }
    const draftRows = issues
      .map((row) => ({
        ...row,
        issueId: String(row?.issueId || "").trim() || makeIssueId(),
        explanation: String(row?.explanation || "").trim(),
        reason: String(row?.reason || "").trim(),
        remainingQty:
          row?.remainingQty === "" || row?.remainingQty == null
            ? null
            : Number(row.remainingQty),
        requestQty:
          row?.requestQty === "" || row?.requestQty == null
            ? null
            : Number(row.requestQty),
        materialName: String(row?.materialName || "").trim(),
        productId: row?.productId ?? null,
        stageNames: Array.isArray(row?.stageNames) ? row.stageNames : [],
        unit: String(row?.unit || "").trim(),
        photoIds: Array.isArray(row?.photoIds)
          ? row.photoIds
              .map((photoId) => Number(photoId))
              .filter((photoId) => Number.isFinite(photoId) && photoId > 0)
          : [],
        pendingPhotos: Array.isArray(row?.pendingPhotos) ? row.pendingPhotos : [],
      }))
      .filter((row) => row.explanation);
    if (draftRows.length === 0) {
      toast.warning("Please add at least one issue before saving");
      return;
    }
    const materialMissingReason = draftRows.find(
      (row) =>
        String(row.issueType || "").toLowerCase() === "material_issue" &&
        !row.reason,
    );
    if (materialMissingReason) {
      toast.warning("Please enter a reason for the Material Issue");
      return;
    }
    setSaving(true);
    try {
      // Upload pending damage images first, then attach ids to each issue.
      const normalizedRows = [];
      for (const row of draftRows) {
        let photoIds = [...row.photoIds];
        if (row.pendingPhotos.length > 0) {
          const files = row.pendingPhotos.map((item) => item.file).filter(Boolean);
          const uploadRes = await uploadDailyUpdatePhotos(
            {
              siteId: selectedSite.id,
              date,
              category: "damage_report",
              caption: row.explanation || "Damage report",
              issueId: row.issueId,
              files,
            },
            token,
          );
          if (uploadRes?.status !== 201 && uploadRes?.status !== 200) {
            toast.error(
              uploadRes?.message ||
                "Failed to save damage images. Issue was not saved.",
            );
            return;
          }
          const uploaded = Array.isArray(uploadRes?.data) ? uploadRes.data : [];
          const newIds = uploaded
            .map((photo) => Number(photo?.id))
            .filter((id) => Number.isFinite(id) && id > 0);
          photoIds = [...new Set([...photoIds, ...newIds])];
          revokePendingPhotos(row.pendingPhotos);
        }
        normalizedRows.push({
          issueId: row.issueId,
          issueType: row.issueType,
          explanation: row.explanation,
          reason: row.reason || "",
          remainingQty: Number.isFinite(row.remainingQty)
            ? row.remainingQty
            : null,
          requestQty: Number.isFinite(row.requestQty) ? row.requestQty : null,
          materialName: row.materialName || "",
          productId: row.productId ?? null,
          stageNames: row.stageNames || [],
          unit: row.unit || "",
          status: row.status,
          photoIds,
        });
      }

      const mergedRows = [...savedIssues, ...normalizedRows];
      const payload = {
        siteId: selectedSite.id,
        date,
        rows: mergedRows,
      };
      const res = await upsertDailyIssues(payload, token);
      if (res?.status === 200) {
        toast.success("Daily issues and damage images saved successfully");
        const serverRows = Array.isArray(res?.data?.rows) ? res.data.rows : mergedRows;
        setSavedIssues(serverRows);
        issues.forEach((row) => revokePendingPhotos(row.pendingPhotos));
        setIssues([getDefaultIssueRow()]);
        setSavedIssueUpdatedAt(String(res?.data?.updatedAt || new Date().toISOString()));
        setSavedIssueUpdatedByName(String(res?.data?.updatedByName || ""));
        const normalizedDate = toDateKey(date);
        setSavedIssueHistory((prev) => {
          const nextRecord = {
            siteId: selectedSite.id,
            date: normalizedDate,
            rows: serverRows,
            updatedAt: String(res?.data?.updatedAt || new Date().toISOString()),
            updatedByName: String(res?.data?.updatedByName || ""),
          };
          const filtered = prev.filter(
            (record) => toDateKey(record?.date) !== normalizedDate,
          );
          return [nextRecord, ...filtered];
        });
      } else {
        toast.error(res?.message || "Failed to save daily issues");
      }
    } catch (error) {
      console.error(error);
      toast.error("Failed to save daily issues");
    } finally {
      setSaving(false);
    }
  };

  const handleModalIssueStatusChange = (index, value) => {
    if (value === "resolved" && !canResolveIssue) {
      toast.warning("Only Admin, Super Admin, Supervisor, or Site Engineer can resolve issues");
      return;
    }
    setModalIssueRows((prev) =>
      prev.map((issue, issueIndex) =>
        issueIndex === index ? { ...issue, status: value } : issue,
      ),
    );
  };

  const closeViewImagePreview = () => {
    if (viewImagePreview?.objectUrl) URL.revokeObjectURL(viewImagePreview.objectUrl);
    setViewImagePreview(null);
  };

  const openViewImagePreview = async (photoId) => {
    if (!photoId || !token) return;
    try {
      const response = await fetch(getDailyUpdatePhotoUrl(photoId), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error("Failed to load image");
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      setViewImagePreview((prev) => {
        if (prev?.objectUrl) URL.revokeObjectURL(prev.objectUrl);
        return { photoId, objectUrl };
      });
    } catch (error) {
      console.error(error);
      toast.error("Unable to open image");
    }
  };

  const resolveIssuePhotos = (issue, dayPhotos = []) => {
    const photoIdSet = new Set(
      (Array.isArray(issue?.photoIds) ? issue.photoIds : [])
        .map((id) => Number(id))
        .filter((id) => Number.isFinite(id) && id > 0),
    );
    const issueId = String(issue?.issueId || "").trim();
    const matched = (dayPhotos || []).filter((photo) => {
      const id = Number(photo?.id);
      if (photoIdSet.has(id)) return true;
      if (issueId && String(photo?.issueId || "").trim() === issueId) return true;
      return false;
    });
    // Keep stable unique list by photo id.
    const byId = new Map();
    matched.forEach((photo) => {
      const id = Number(photo?.id);
      if (Number.isFinite(id) && id > 0) byId.set(id, photo);
    });
    photoIdSet.forEach((id) => {
      if (!byId.has(id)) byId.set(id, { id });
    });
    return Array.from(byId.values());
  };

  const openIssueViewModal = async ({ record, issueRow, rowIndex }) => {
    const recordRows = Array.isArray(record?.rows) ? record.rows : [];
    const recordDate = toDateKey(record?.date);
    setModalIssueDate(String(record?.date || ""));
    setSavedIssueUpdatedAt(String(record?.updatedAt || ""));
    setSavedIssueUpdatedByName(String(record?.updatedByName || ""));
    setModalAllIssueRows(recordRows);
    setModalSelectedIssueIndex(rowIndex);
    setModalIssueRows([
      {
        ...getDefaultIssueRow(),
        ...issueRow,
        id: issueRow?.id || Date.now(),
        photoIds: Array.isArray(issueRow?.photoIds) ? issueRow.photoIds : [],
        pendingPhotos: [],
      },
    ]);
    setModalPhotosByIssueId({});
    setModalPhotosLoading(true);
    setIsViewModalOpen(true);

    if (!selectedSite?.id || !token || !recordDate) {
      setModalPhotosLoading(false);
      return;
    }
    try {
      const res = await getDailyUpdatePhotos(
        selectedSite.id,
        recordDate,
        token,
      );
      const dayPhotos =
        res?.status === 200 && Array.isArray(res?.data) ? res.data : [];
      const issueKey = String(issueRow?.issueId || `idx-${rowIndex}`);
      setModalPhotosByIssueId({
        [issueKey]: resolveIssuePhotos(issueRow, dayPhotos),
      });
    } catch (error) {
      console.error(error);
      setModalPhotosByIssueId({});
    } finally {
      setModalPhotosLoading(false);
    }
  };

  const handleSaveModalIssues = async () => {
    const saveDate = toDateKey(modalIssueDate) || toDateKey(date);
    if (!selectedSite?.id || !saveDate || !token) return;
    if (!canManageIssues) {
      toast.warning("Only Supervisor, Site Engineer, Admin, or Super Admin can update issues");
      return;
    }
    const normalizedRows = modalIssueRows
      .map(({ id, pendingPhotos, ...rest }) => ({
        ...rest,
        explanation: String(rest?.explanation || "").trim(),
        photoIds: Array.isArray(rest?.photoIds)
          ? rest.photoIds
              .map((photoId) => Number(photoId))
              .filter((photoId) => Number.isFinite(photoId) && photoId > 0)
          : [],
      }))
      .filter((row) => row.explanation);
    if (normalizedRows.length === 0) {
      toast.warning("Please add at least one issue before saving");
      return;
    }
    setSaving(true);
    try {
      const payloadRows =
        Number.isInteger(modalSelectedIssueIndex) &&
        modalSelectedIssueIndex >= 0 &&
        Array.isArray(modalAllIssueRows) &&
        modalAllIssueRows.length > 0
          ? modalAllIssueRows.map((row, index) =>
              index === modalSelectedIssueIndex
                ? { ...row, ...normalizedRows[0] }
                : row,
            )
          : normalizedRows;
      const payload = {
        siteId: selectedSite.id,
        date: saveDate,
        rows: payloadRows,
      };
      const res = await upsertDailyIssues(payload, token);
      if (res?.status === 200) {
        toast.success("Daily issues saved successfully");
        const serverRows = Array.isArray(res?.data?.rows) ? res.data.rows : payloadRows;
        setSavedIssues(serverRows);
        setIssues(
          serverRows.map((row, index) => ({
            ...getDefaultIssueRow(),
            ...row,
            id: row?.id || Date.now() + index,
          })),
        );
        setModalIssueRows(
          normalizedRows.map((row, index) => ({
            ...getDefaultIssueRow(),
            ...row,
            id: row?.id || Date.now() + index,
          })),
        );
        setSavedIssueUpdatedAt(String(res?.data?.updatedAt || new Date().toISOString()));
        setSavedIssueUpdatedByName(String(res?.data?.updatedByName || ""));
        setSavedIssueHistory((prev) => {
          const normalizedDate = toDateKey(date);
          const nextRecord = {
            siteId: selectedSite.id,
            date: normalizedDate,
            rows: serverRows,
            updatedAt: String(res?.data?.updatedAt || new Date().toISOString()),
            updatedByName: String(res?.data?.updatedByName || ""),
          };
          const filtered = prev.filter(
            (record) => toDateKey(record?.date) !== normalizedDate,
          );
          return [nextRecord, ...filtered];
        });
      } else {
        toast.error(res?.message || "Failed to save daily issues");
      }
    } catch (error) {
      toast.error("Failed to save daily issues");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 md:text-sm">
        Track day-wise issues for <span className="font-semibold">{selectedSite?.name || "-"}</span> on{" "}
        <span className="font-semibold">{date || "-"}</span>.
      </div>

      <div className="rounded-lg border border-gray-200 bg-white p-4">
        {loading && (
          <div className="mb-3 rounded border border-gray-200 p-3 text-xs text-gray-500 md:text-sm">
            Loading issues...
          </div>
        )}
        <div className="space-y-4">
          {issues.map((issue, index) => (
            <div key={issue.id} className="rounded-lg border border-gray-200 bg-gray-50 p-3">
              <p className="mb-3 text-xs font-medium text-gray-600 md:text-sm">Issue #{index + 1}</p>
              <div className="grid grid-cols-1 gap-3">
                <div className={`grid grid-cols-1 gap-3 ${showStatusColumn ? "md:grid-cols-2" : ""}`}>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-gray-700 md:text-sm">
                      Issue Type
                    </label>
                    <select
                      value={issue.issueType}
                      onChange={(e) =>
                        updateIssue(issue.id, "issueType", e.target.value)
                      }
                      className="w-full rounded border border-gray-300 px-2 py-1.5"
                    >
                      <option value="labour_issue">Labour Issue</option>
                      <option value="site_issue">Site Issue</option>
                      <option value="material_issue">Material Issue</option>
                      <option value="equipment_issue">Equipment Issue</option>
                      <option value="safety_issue">Safety Issue</option>
                      <option value="other_issue">Other Issue</option>
                    </select>
                  </div>
                  {showStatusColumn && (
                    <div>
                      <label className="mb-1 block text-xs font-medium text-gray-700 md:text-sm">
                        Status
                      </label>
                      <select
                        value={issue.status}
                        onChange={(e) => updateIssue(issue.id, "status", e.target.value)}
                        className={getStatusFieldClassName(issue.status)}
                        disabled={
                          (!canResolveIssue && issue.status === "resolved")
                        }
                      >
                        <option value="open">Open</option>
                        <option value="in_progress">In Progress</option>
                        {canResolveIssue && <option value="resolved">Resolved</option>}
                        {!canResolveIssue && issue.status === "resolved" && (
                          <option value="resolved">Resolved</option>
                        )}
                      </select>
                    </div>
                  )}
                </div>
                {String(issue.issueType || "").toLowerCase() ===
                "material_issue" ? (
                  <div className="space-y-3 rounded-lg border border-[var(--theme-color)]/20 bg-[var(--theme-color)]/5 p-3">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                      Material section
                    </p>
                    {issue.materialName ? (
                      <div>
                        <label className="mb-1 block text-xs font-medium text-gray-700 md:text-sm">
                          Material
                        </label>
                        <input
                          type="text"
                          value={issue.materialName}
                          readOnly
                          className="w-full rounded border border-gray-300 bg-slate-50 px-2 py-1.5 text-slate-700"
                        />
                      </div>
                    ) : null}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-medium text-gray-700 md:text-sm">
                          Remaining Qty
                        </label>
                        <input
                          type="number"
                          value={issue.remainingQty ?? ""}
                          onChange={(e) =>
                            updateIssue(issue.id, "remainingQty", e.target.value)
                          }
                          readOnly={Boolean(issue.fieldsLocked)}
                          className={`w-full rounded border border-gray-300 px-2 py-1.5 ${
                            issue.fieldsLocked ? "bg-slate-50 text-slate-700" : ""
                          }`}
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-gray-700 md:text-sm">
                          Request Qty
                        </label>
                        <input
                          type="number"
                          value={issue.requestQty ?? ""}
                          onChange={(e) =>
                            updateIssue(issue.id, "requestQty", e.target.value)
                          }
                          readOnly={Boolean(issue.fieldsLocked)}
                          className={`w-full rounded border border-gray-300 px-2 py-1.5 ${
                            issue.fieldsLocked ? "bg-slate-50 text-slate-700" : ""
                          }`}
                        />
                      </div>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-gray-700 md:text-sm">
                        Description
                      </label>
                      <textarea
                        value={issue.explanation}
                        onChange={(e) =>
                          updateIssue(issue.id, "explanation", e.target.value)
                        }
                        readOnly={Boolean(issue.fieldsLocked)}
                        placeholder="Enter description..."
                        rows={3}
                        className={`w-full rounded border border-gray-300 px-2 py-1.5 ${
                          issue.fieldsLocked ? "bg-slate-50 text-slate-700" : ""
                        }`}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-gray-700 md:text-sm">
                        Reason <span className="text-rose-500">*</span>
                      </label>
                      <textarea
                        value={issue.reason || ""}
                        onChange={(e) =>
                          updateIssue(issue.id, "reason", e.target.value)
                        }
                        placeholder="Enter your reason for requesting additional material..."
                        rows={3}
                        className="w-full rounded border border-gray-300 px-2 py-1.5"
                      />
                    </div>
                  </div>
                ) : (
                  <div>
                    <label className="mb-1 block text-xs font-medium text-gray-700 md:text-sm">
                      Description
                    </label>
                    <textarea
                      value={issue.explanation}
                      onChange={(e) =>
                        updateIssue(issue.id, "explanation", e.target.value)
                      }
                      placeholder="Enter description..."
                      rows={4}
                      className="w-full rounded border border-gray-300 px-2 py-1.5"
                    />
                  </div>
                )}
                <div>
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                    <label className="block text-xs font-medium text-gray-700 md:text-sm">
                      Damage Report Images
                    </label>
                    <button
                      type="button"
                      disabled={
                        !canManageIssues ||
                        preparingIssueId === issue.id ||
                        saving ||
                        loading
                      }
                      onClick={() =>
                        issueFileInputRefs.current[issue.id]?.click()
                      }
                      className="inline-flex items-center gap-1.5 rounded-md border border-[var(--theme-color)] bg-white px-2.5 py-1.5 text-xs font-semibold text-[var(--theme-color)] disabled:opacity-60"
                    >
                      {preparingIssueId === issue.id ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <ImagePlus size={14} />
                      )}
                      {preparingIssueId === issue.id
                        ? "Preparing..."
                        : "Add Image"}
                    </button>
                    <input
                      ref={(el) => {
                        issueFileInputRefs.current[issue.id] = el;
                      }}
                      type="file"
                      accept="image/*"
                      multiple
                      className="sr-only"
                      tabIndex={-1}
                      onChange={(e) => {
                        handleIssueImageSelect(issue, e.target.files);
                        e.target.value = "";
                      }}
                    />
                  </div>
                  {(Array.isArray(issue.pendingPhotos) &&
                    issue.pendingPhotos.length > 0) ||
                  (Array.isArray(issue.photoIds) && issue.photoIds.length > 0) ? (
                    <div className="flex flex-wrap gap-2">
                      {(issue.pendingPhotos || []).map((pending) => (
                        <IssuePhotoThumb
                          key={pending.localId}
                          previewUrl={pending.previewUrl}
                          fileName={pending.fileName}
                          onRemove={
                            canManageIssues
                              ? () => removePendingPhoto(issue.id, pending.localId)
                              : undefined
                          }
                        />
                      ))}
                      {(issue.photoIds || []).map((photoId) => (
                        <IssuePhotoThumb
                          key={`${issue.id}-${photoId}`}
                          photoId={photoId}
                          token={token}
                          removing={removingPhotoKey === `${issue.id}-${photoId}`}
                          onRemove={
                            canManageIssues
                              ? () => removeSavedIssuePhoto(issue.id, photoId)
                              : undefined
                          }
                        />
                      ))}
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-400">
                      Add images now, then Save Issue to store them as Damage Report
                      linked to this issue. You can remove an image anytime with ×.
                    </p>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="flex justify-end">
        <button
          type="button"
          onClick={handleSaveIssues}
          disabled={saving || loading || !canManageIssues}
          className="rounded-md border border-[var(--theme-color)] bg-white px-4 py-2 text-xs text-[var(--theme-color)] disabled:opacity-60 md:text-sm"
        >
          {saving ? "Saving..." : "Save Issue"}
        </button>
      </div>

      <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
        <div className="border-b border-gray-200 px-4 py-3 text-sm font-semibold text-gray-800">
          Saved Issues
        </div>
        <div className="grid grid-cols-1 gap-2 border-b border-gray-200 px-4 py-3 md:grid-cols-3">
          <input
            type="date"
            value={savedFilterDate}
            onChange={(e) => setSavedFilterDate(e.target.value)}
            className="rounded border border-gray-300 px-2 py-1.5 text-xs md:text-sm"
          />
          <select
            value={savedFilterType}
            onChange={(e) => setSavedFilterType(e.target.value)}
            className="rounded border border-gray-300 px-2 py-1.5 text-xs md:text-sm"
          >
            <option value="">All issue types</option>
            <option value="labour_issue">Labour Issue</option>
            <option value="site_issue">Site Issue</option>
            <option value="material_issue">Material Issue</option>
            <option value="equipment_issue">Equipment Issue</option>
            <option value="safety_issue">Safety Issue</option>
            <option value="other_issue">Other Issue</option>
          </select>
          <select
            value={savedFilterStatus}
            onChange={(e) => setSavedFilterStatus(e.target.value)}
            className="rounded border border-gray-300 px-2 py-1.5 text-xs md:text-sm"
          >
            <option value="">All statuses</option>
            <option value="open">Open</option>
            <option value="in_progress">In Progress</option>
            <option value="resolved">Resolved</option>
          </select>
        </div>
        <table className="min-w-[760px] w-full text-xs md:text-sm">
          <thead>
            <tr className="border-b border-[#EAECF0] bg-gray-50">
              <th className="px-4 py-3 text-left">Date</th>
              <th className="px-4 py-3 text-left">Issue Type</th>
              {showStatusColumn && <th className="px-4 py-3 text-left">Status</th>}
              <th className="px-4 py-3 text-left">Created By</th>
              <th className="px-4 py-3 text-left">Updated By</th>
              <th className="px-4 py-3 text-left">Resolved By</th>
              <th className="px-4 py-3 text-left">Updated At</th>
              <th className="px-4 py-3 text-left">Action</th>
            </tr>
          </thead>
          <tbody>
            {filteredSavedIssueRows.length > 0 ? (
              filteredSavedIssueRows.map(({ record, issueRow, index, rowIndex }) => {
                const recordRows = Array.isArray(record?.rows) ? record.rows : [];
                return (
                <tr key={`saved-issues-history-${index}-${rowIndex}`} className="border-b border-gray-200">
                  <td className="px-4 py-3 text-gray-700">
                    {record?.date ? formatDate(record.date) : "-"}
                  </td>
                  <td className="px-4 py-3 text-gray-700">{formatIssueType(issueRow?.issueType) || "-"}</td>
                  {showStatusColumn && (
                    <td className="px-4 py-3">
                      <span className={getStatusFieldClassName(issueRow?.status || "open")}>
                        {String(issueRow?.status || "open")
                          .replace(/_/g, " ")
                          .replace(/\b\w/g, (char) => char.toUpperCase())}
                      </span>
                    </td>
                  )}
                  <td className="px-4 py-3 text-gray-700">{issueRow?.createdByName || issueRow?.createdBy || "-"}</td>
                  <td className="px-4 py-3 text-gray-700">{issueRow?.updatedByName || issueRow?.updatedBy || record?.updatedByName || record?.updatedBy || "-"}</td>
                  <td className="px-4 py-3 text-gray-700">{issueRow?.resolvedByName || issueRow?.resolvedBy || "-"}</td>
                  <td className="px-4 py-3 text-gray-700">
                    {issueRow?.updatedAt
                      ? formatDateTimeString(issueRow.updatedAt)
                      : record?.updatedAt
                        ? formatDateTimeString(record.updatedAt)
                        : "-"}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-col items-start gap-1">
                      {Array.isArray(issueRow?.photoIds) &&
                      issueRow.photoIds.length > 0 ? (
                        <span className="text-[10px] font-medium text-slate-500">
                          {issueRow.photoIds.length} image
                          {issueRow.photoIds.length > 1 ? "s" : ""}
                        </span>
                      ) : null}
                      <button
                        type="button"
                        onClick={() =>
                          openIssueViewModal({ record, issueRow, rowIndex })
                        }
                        className="rounded-md bg-[var(--theme-color)] px-3 py-1.5 text-xs font-medium text-white hover:opacity-90"
                      >
                        View
                      </button>
                    </div>
                  </td>
                </tr>
              )})
            ) : (
              <tr>
                <td colSpan={8} className="px-4 py-4 text-center text-gray-500">
                  No saved issues found for selected filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {isViewModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
          <div
            className="absolute inset-0 bg-slate-900/50 backdrop-blur-[1px]"
            onClick={() => {
              setIsViewModalOpen(false);
              setModalSelectedIssueIndex(null);
              setModalAllIssueRows([]);
              setModalPhotosByIssueId({});
              closeViewImagePreview();
            }}
            aria-hidden
          />
          <div
            role="dialog"
            aria-modal="true"
            className="relative z-10 flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 bg-gradient-to-r from-[var(--theme-color)]/10 via-white to-white px-4 py-3.5 sm:px-5">
              <div className="min-w-0">
                <div className="mb-1 flex items-center gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--theme-color)]/15 text-[var(--theme-color)]">
                    <ImagePlus size={16} />
                  </span>
                  <h3 className="truncate text-base font-bold text-slate-900">
                    Issue details
                  </h3>
                </div>
                <p className="text-xs text-slate-500">
                  {modalIssueDate ? formatDate(modalIssueDate) : "—"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsViewModalOpen(false);
                  setModalSelectedIssueIndex(null);
                  setModalAllIssueRows([]);
                  setModalPhotosByIssueId({});
                  closeViewImagePreview();
                }}
                className="rounded-xl border border-slate-200 bg-white p-2 text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-800"
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2 border-b border-slate-100 bg-slate-50/80 px-4 py-3 text-xs text-slate-600 sm:grid-cols-3 sm:px-5">
              <div className="rounded-xl border border-slate-100 bg-white px-3 py-2">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  Updated by
                </p>
                <p className="mt-0.5 font-medium text-slate-800">
                  {savedIssueUpdatedByName || "—"}
                </p>
              </div>
              <div className="rounded-xl border border-slate-100 bg-white px-3 py-2">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  Updated at
                </p>
                <p className="mt-0.5 font-medium text-slate-800">
                  {savedIssueUpdatedAt
                    ? formatDateTimeString(savedIssueUpdatedAt)
                    : "—"}
                </p>
              </div>
              <div className="rounded-xl border border-slate-100 bg-white px-3 py-2">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  Resolved by
                </p>
                <p className="mt-0.5 font-medium text-slate-800">
                  {modalIssueRows?.[0]?.resolvedByName || "—"}
                </p>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
              {modalPhotosLoading && modalIssueRows.length === 0 ? (
                <IssueViewModalSkeleton />
              ) : (
                <div className="space-y-4">
                  {modalIssueRows.map((issue, index) => {
                    const issueKey = String(issue?.issueId || `idx-${index}`);
                    const linkedPhotos =
                      modalPhotosByIssueId[issueKey] ||
                      resolveIssuePhotos(issue, []);
                    return (
                      <div
                        key={`saved-issue-view-${index}`}
                        className="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-sm"
                      >
                        <div className="border-b border-slate-100 bg-slate-50/60 px-4 py-3">
                          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                            <div>
                              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                                Issue type
                              </p>
                              <p className="mt-1 text-sm font-semibold text-slate-900">
                                {formatIssueType(issue?.issueType) || "—"}
                              </p>
                            </div>
                            {showStatusColumn && (
                              <div>
                                <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                                  Status
                                </label>
                                <select
                                  value={issue?.status || "open"}
                                  onChange={(e) =>
                                    handleModalIssueStatusChange(
                                      index,
                                      e.target.value,
                                    )
                                  }
                                  className={getStatusFieldClassName(issue?.status)}
                                >
                                  <option value="open">Open</option>
                                  <option value="in_progress">In Progress</option>
                                  {canResolveIssue && (
                                    <option value="resolved">Resolved</option>
                                  )}
                                  {!canResolveIssue &&
                                    issue?.status === "resolved" && (
                                      <option value="resolved">Resolved</option>
                                    )}
                                </select>
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="space-y-4 p-4">
                          <p className="text-xs text-slate-500">
                            <span className="font-semibold text-slate-700">
                              Created by:
                            </span>{" "}
                            {issue?.createdByName || issue?.createdBy || "—"}
                          </p>
                          {String(issue?.issueType || "").toLowerCase() ===
                          "material_issue" ? (
                            <div className="space-y-3 rounded-xl border border-slate-100 bg-slate-50/60 p-3">
                              {issue?.materialName ? (
                                <div>
                                  <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                                    Material
                                  </p>
                                  <p className="text-sm font-medium text-slate-800">
                                    {issue.materialName}
                                  </p>
                                </div>
                              ) : null}
                              <div className="grid grid-cols-2 gap-2 text-xs">
                                <div>
                                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                                    Remaining qty
                                  </p>
                                  <p className="mt-0.5 font-semibold text-slate-800">
                                    {issue?.remainingQty != null &&
                                    issue?.remainingQty !== ""
                                      ? Number(issue.remainingQty).toLocaleString()
                                      : "—"}
                                    {issue?.unit ? ` ${issue.unit}` : ""}
                                  </p>
                                </div>
                                <div>
                                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                                    Request qty
                                  </p>
                                  <p className="mt-0.5 font-semibold text-slate-800">
                                    {issue?.requestQty != null &&
                                    issue?.requestQty !== ""
                                      ? Number(issue.requestQty).toLocaleString()
                                      : "—"}
                                    {issue?.unit ? ` ${issue.unit}` : ""}
                                  </p>
                                </div>
                              </div>
                              <div>
                                <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                                  Description
                                </p>
                                <div className="max-h-36 overflow-y-auto rounded-xl border border-slate-100 bg-white px-3 py-2.5 text-xs leading-relaxed text-slate-700 sm:text-sm">
                                  {issue?.explanation || "—"}
                                </div>
                              </div>
                              <div>
                                <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                                  Reason
                                </p>
                                <div className="max-h-36 overflow-y-auto rounded-xl border border-slate-100 bg-white px-3 py-2.5 text-xs leading-relaxed text-slate-700 sm:text-sm">
                                  {issue?.reason || "—"}
                                </div>
                              </div>
                            </div>
                          ) : (
                            <div>
                              <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                                Description
                              </p>
                              <div className="max-h-36 overflow-y-auto rounded-xl border border-slate-100 bg-slate-50/80 px-3 py-2.5 text-xs leading-relaxed text-slate-700 sm:text-sm">
                                {issue?.explanation || "—"}
                              </div>
                            </div>
                          )}
                          <div>
                            <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                              Damage report images
                            </p>
                            {modalPhotosLoading ? (
                              <IssueImagesSkeleton count={4} />
                            ) : linkedPhotos.length === 0 ? (
                              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3 py-6 text-center text-xs text-slate-400">
                                No images linked to this issue.
                              </div>
                            ) : (
                              <div className="flex flex-wrap gap-2.5">
                                {linkedPhotos.map((photo) => (
                                  <IssuePhotoThumb
                                    key={`modal-${issueKey}-${photo.id}`}
                                    photoId={photo.id}
                                    token={token}
                                    fileName={photo.fileName}
                                    sizeClass="h-20 w-20"
                                    onClick={() =>
                                      openViewImagePreview(photo.id)
                                    }
                                  />
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {canManageIssues && modalIssueRows.length > 0 && (
              <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50/80 px-4 py-3 sm:px-5">
                <button
                  type="button"
                  onClick={() => {
                    setIsViewModalOpen(false);
                    setModalSelectedIssueIndex(null);
                    setModalAllIssueRows([]);
                    setModalPhotosByIssueId({});
                    closeViewImagePreview();
                  }}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 sm:text-sm"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={handleSaveModalIssues}
                  disabled={saving || modalPhotosLoading}
                  className="rounded-xl bg-[var(--theme-color)] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:opacity-90 disabled:opacity-60 sm:text-sm"
                >
                  {saving ? "Saving..." : "Save Status"}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {viewImagePreview && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-4">
          <div
            className="absolute inset-0 bg-slate-900/60 backdrop-blur-[1px]"
            onClick={closeViewImagePreview}
            aria-hidden
          />
          <div className="relative z-10 max-h-[90vh] w-full max-w-3xl overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 bg-gradient-to-r from-[var(--theme-color)]/10 via-white to-white px-4 py-3">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--theme-color)]/15 text-[var(--theme-color)]">
                  <ImagePlus size={14} />
                </span>
                <p className="text-sm font-semibold text-slate-900">
                  Damage report image
                </p>
              </div>
              <button
                type="button"
                onClick={closeViewImagePreview}
                className="rounded-xl border border-slate-200 bg-white p-2 text-slate-500 hover:bg-slate-50 hover:text-slate-800"
              >
                <X size={16} />
              </button>
            </div>
            <div className="flex max-h-[80vh] items-center justify-center bg-slate-50 p-4">
              <img
                src={viewImagePreview.objectUrl}
                alt="Issue damage report"
                className="max-h-[75vh] max-w-full rounded-xl object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const IssueImagesSkeleton = ({ count = 4 }) => (
  <div className="flex flex-wrap gap-2.5">
    {Array.from({ length: count }).map((_, index) => (
      <div
        key={`issue-image-skel-${index}`}
        className="h-20 w-20 animate-pulse rounded-lg bg-slate-200"
      />
    ))}
  </div>
);

const IssueViewModalSkeleton = () => (
  <div className="animate-pulse space-y-4">
    <div className="overflow-hidden rounded-2xl border border-slate-100 bg-white">
      <div className="space-y-3 border-b border-slate-100 bg-slate-50/60 px-4 py-3">
        <div className="h-3 w-24 rounded bg-slate-200" />
        <div className="h-4 w-40 rounded bg-slate-200" />
        <div className="h-9 w-full rounded-lg bg-slate-200 md:w-1/2" />
      </div>
      <div className="space-y-3 p-4">
        <div className="h-3 w-32 rounded bg-slate-200" />
        <div className="h-24 w-full rounded-xl bg-slate-200" />
        <div className="h-3 w-36 rounded bg-slate-200" />
        <IssueImagesSkeleton count={4} />
      </div>
    </div>
  </div>
);
