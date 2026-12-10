import { useCallback, useEffect, useMemo, useState } from "react";
import { useSelector } from "react-redux";
import { useCountUp } from "../../hooks/useCountUp";
import { useLiveTableUpdates } from "../../hooks/useLiveTableUpdates";
import {
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  Bar,
  BarChart,
  XAxis,
  YAxis,
  CartesianGrid,
} from "recharts";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ClipboardList,
  Images,
  Layers,
  Package,
  TrendingUp,
} from "lucide-react";
import { getStageMaterialById } from "../../api/stageMaterial";
import { getTotalMaterialById } from "../../api/totalMaterial";
import {
  getDailyIssuesHistoryBySite,
  getDailySiteProgressBySiteAndDate,
  getDailySiteProgressHistoryBySite,
  getDailyUpdatePhotoUrl,
  getSiteGalleryPhotos,
} from "../../api/dailyUpdate";
import { getRequestBySiteId } from "../../api/request";
import { formatDate, parseDate } from "../../utils/dateFormat";
import {
  STAGE_STATUSES,
  getSortedStageEntries,
  getStageRegularItems,
  resolveStageStatus,
} from "../satgeMaterialComponent/stageMaterialUtils";

const GALLERY_CATEGORY_LABELS = {
  delivery_slip: "Delivery Proof",
  damage_report: "Damage Report",
  site_progress: "Site Progress",
  other: "Other",
};

const isGalleryImage = (mimeType) =>
  String(mimeType || "")
    .toLowerCase()
    .startsWith("image/");

const GalleryThumb = ({
  photo,
  token,
  onOpen,
  className = "",
  showMeta = true,
}) => {
  const [src, setSrc] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let objectUrl = "";
    let cancelled = false;

    const load = async () => {
      if (!isGalleryImage(photo?.mimeType)) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const response = await fetch(
          photo.url || getDailyUpdatePhotoUrl(photo.id),
          { headers: { Authorization: `Bearer ${token}` } },
        );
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
  }, [photo?.id, photo?.url, photo?.mimeType, token]);

  return (
    <button
      type="button"
      onClick={() => onOpen?.(photo, src)}
      className={`group relative overflow-hidden rounded-xl border border-slate-100 bg-slate-100 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-color)] ${className}`}
    >
      {loading ? (
        <div className="h-full w-full animate-pulse bg-slate-200" />
      ) : src ? (
        <img
          src={src}
          alt={photo.fileName || "Site photo"}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-slate-300">
          <Images className="h-6 w-6" />
        </div>
      )}
      {showMeta ? (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/55 to-transparent px-2 pb-1.5 pt-6 opacity-0 transition-opacity group-hover:opacity-100 sm:opacity-100">
          <p className="truncate text-[10px] font-semibold text-white">
            {GALLERY_CATEGORY_LABELS[photo.category] ||
              photo.category ||
              "Photo"}
          </p>
          {photo.date ? (
            <p className="truncate text-[9px] text-white/80">
              {formatDate(photo.date)}
            </p>
          ) : null}
        </div>
      ) : null}
    </button>
  );
};

const formatIssueType = (value) =>
  String(value || "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase())
    .trim();

const formatStatusLabel = (value) =>
  String(value || "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase())
    .trim() || "—";

const getRequestStatusClass = (status) => {
  const current = String(status || "").toLowerCase();
  if (current === "approved" || current === "completed" || current === "received") {
    return "border-emerald-200 bg-emerald-50 text-emerald-800";
  }
  if (current === "rejected" || current === "cancelled") {
    return "border-rose-200 bg-rose-50 text-rose-800";
  }
  if (current === "in_progress" || current === "forwarded" || current === "partial") {
    return "border-amber-200 bg-amber-50 text-amber-800";
  }
  return "border-slate-200 bg-slate-50 text-slate-700";
};

const getIssueStatusClass = (status) => {
  const current = String(status || "").toLowerCase();
  if (current === "resolved") {
    return "border-emerald-200 bg-emerald-50 text-emerald-800";
  }
  if (current === "in_progress") {
    return "border-amber-200 bg-amber-50 text-amber-800";
  }
  return "border-blue-200 bg-blue-50 text-blue-800";
};

const getRequestStageLabel = (request) => {
  // Construction stage(s) — same source as Material Request page
  if (
    request?.stageWiseQty &&
    typeof request.stageWiseQty === "object" &&
    Object.keys(request.stageWiseQty).length > 0
  ) {
    return Object.keys(request.stageWiseQty).filter(Boolean).join(", ");
  }
  if (request?.stageName) return String(request.stageName);
  return "";
};

const themeColor = () => {
  if (typeof window === "undefined") return "#D9772B";
  return (
    getComputedStyle(document.documentElement)
      .getPropertyValue("--theme-color")
      .trim() || "#D9772B"
  );
};

const MetricCard = ({
  title,
  value,
  subtitle,
  icon: Icon,
  tone = "primary",
  isLoading,
  animDelay = "",
  mark = "",
  playEnter = false,
}) => {
  const tones = {
    primary: "bg-[var(--theme-color)]/10 text-[var(--theme-color)]",
    amber: "bg-amber-100 text-amber-800",
    green: "bg-emerald-100 text-emerald-800",
    slate: "bg-slate-100 text-slate-600",
  };
  const markClass = mark ? `card-mark-${mark}` : "";
  const [countToken, setCountToken] = useState(0);

  useEffect(() => {
    if (isLoading) return;
    setCountToken((n) => n + 1);
  }, [isLoading]);

  const { display: countedValue, canCount } = useCountUp(value, {
    trigger: isLoading ? 0 : countToken,
    duration: 750,
  });

  if (isLoading) {
    return (
      <div
        className={`anim-card min-h-[110px] animate-pulse rounded-2xl border border-slate-100 bg-white p-3 shadow-sm sm:p-4 ${animDelay}`}
      >
        <div className="mb-3 flex justify-between">
          <div className="h-3 w-16 rounded bg-slate-200" />
          <div className="h-8 w-8 rounded-xl bg-slate-100" />
        </div>
        <div className="h-7 w-12 rounded bg-slate-200" />
        <div className="mt-3 h-2.5 w-24 rounded bg-slate-100" />
      </div>
    );
  }

  return (
    <div
      className={`anim-card ${markClass} flex min-h-[110px] h-full flex-col justify-between rounded-2xl border border-slate-100 bg-white p-3 shadow-sm sm:p-4 ${animDelay} ${
        playEnter ? "anim-card-enter" : ""
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-[9px] font-semibold uppercase tracking-wider text-slate-500 sm:text-[10px]">
          {title}
        </span>
        <div
          className={`anim-icon flex h-8 w-8 shrink-0 items-center justify-center rounded-xl sm:h-9 sm:w-9 ${tones[tone]} ${
            playEnter ? "anim-icon-enter" : ""
          }`}
        >
          <Icon className="h-4 w-4" />
        </div>
      </div>
      <div>
        <p className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl tabular-nums">
          {canCount ? countedValue : value}
        </p>
        {subtitle ? (
          <p className="mt-1 truncate text-[10px] text-slate-500 sm:text-xs">
            {subtitle}
          </p>
        ) : null}
      </div>
    </div>
  );
};

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const monthLabel = (value) => {
  const d = parseDate(value);
  if (!d) return "—";
  return d.toLocaleDateString(undefined, { month: "short", year: "numeric" });
};

export const SiteDashboard = ({
  selectedSite,
  token,
  onViewMaterials,
  onViewDaily,
  onViewTotal,
  onViewRequests,
  onOpenRequest,
  onViewIssues,
  onViewGallery,
  onOpenGalleryPhoto,
}) => {
  const products = useSelector((state) => state?.product?.list) || [];
  const [isLoading, setIsLoading] = useState(true);
  const [isSecondaryLoading, setIsSecondaryLoading] = useState(true);
  const [stageMaterialData, setStageMaterialData] = useState(null);
  const [totalMaterialData, setTotalMaterialData] = useState(null);
  const [progressHistory, setProgressHistory] = useState([]);
  const [todayProgress, setTodayProgress] = useState(null);
  const [materialRequests, setMaterialRequests] = useState([]);
  const [issueRows, setIssueRows] = useState([]);
  const [galleryPhotos, setGalleryPhotos] = useState([]);
  const [playEnter, setPlayEnter] = useState(false);
  const [progressFillKey, setProgressFillKey] = useState(0);
  const [materialChartKey, setMaterialChartKey] = useState(0);
  const [displayStagePct, setDisplayStagePct] = useState(0);
  const [statusActiveIndex, setStatusActiveIndex] = useState(null);

  const siteId = selectedSite?.id;

  useEffect(() => {
    if (isLoading) {
      setPlayEnter(false);
      return undefined;
    }
    setPlayEnter(true);
    setProgressFillKey((k) => k + 1);
    setMaterialChartKey((k) => k + 1);
    const timer = window.setTimeout(() => setPlayEnter(false), 1000);
    return () => window.clearTimeout(timer);
  }, [isLoading, siteId]);
  const primary = themeColor();
  const normalizedRole = (() => {
    try {
      const roleValue = JSON.parse(localStorage.getItem("role"));
      return String(roleValue || "")
        .trim()
        .toLowerCase()
        .replace(/\s+/g, "_");
    } catch {
      return String(localStorage.getItem("role") || "")
        .trim()
        .toLowerCase()
        .replace(/\s+/g, "_");
    }
  })();
  const isSupervisor = normalizedRole === "supervisor";
  const canViewActualMaterial = !isSupervisor;

  const getProduct = (rowOrId) => {
    const productId =
      typeof rowOrId === "object" && rowOrId !== null
        ? rowOrId.productId ?? rowOrId.product?.id
        : rowOrId;
    const row = typeof rowOrId === "object" && rowOrId !== null ? rowOrId : null;
    const found = (products || []).find(
      (p) => String(p?.id ?? "") === String(productId ?? ""),
    );
    const name =
      found?.name ||
      row?.product?.name ||
      row?.name ||
      row?.description ||
      row?.material_name ||
      "";
    return {
      name: name || "Unknown material",
      unit: found?.unit || row?.product?.unit || row?.unit || "",
    };
  };

  const applySecondaryPayloads = useCallback(
    ({
      historyRes,
      progressRes,
      requestsRes,
      issuesRes,
      photosRes,
    } = {}) => {
      const historyPayload = historyRes?.data ?? historyRes ?? [];
      setProgressHistory(Array.isArray(historyPayload) ? historyPayload : []);
      setTodayProgress(progressRes?.data ?? progressRes ?? null);

      const requestPayload = requestsRes?.data ?? requestsRes ?? [];
      const requestList = Array.isArray(requestPayload)
        ? requestPayload
        : Array.isArray(requestPayload?.data)
          ? requestPayload.data
          : [];
      setMaterialRequests(requestList);

      const issueRecords = Array.isArray(issuesRes?.data)
        ? issuesRes.data
        : Array.isArray(issuesRes)
          ? issuesRes
          : [];
      const flattenedIssues = issueRecords.flatMap((record) => {
        const rows = Array.isArray(record?.rows) ? record.rows : [];
        return rows.map((issue, issueIndex) => ({
          key: `${record?.date || "na"}-${issue?.issueId || issueIndex}`,
          date: record?.date || "",
          updatedAt: issue?.updatedAt || record?.updatedAt || "",
          issueType: String(issue?.issueType || ""),
          status: String(issue?.status || "open"),
          explanation: String(issue?.explanation || ""),
          createdByName: String(
            issue?.createdByName || issue?.createdBy || "",
          ),
          updatedByName: String(
            issue?.updatedByName ||
              record?.updatedByName ||
              issue?.updatedBy ||
              "",
          ),
        }));
      });
      setIssueRows(
        flattenedIssues.sort(
          (a, b) =>
            new Date(b?.updatedAt || b?.date || 0) -
            new Date(a?.updatedAt || a?.date || 0),
        ),
      );

      const photoList =
        photosRes?.status === 200 && Array.isArray(photosRes?.data)
          ? photosRes.data
          : Array.isArray(photosRes?.data)
            ? photosRes.data
            : Array.isArray(photosRes)
              ? photosRes
              : [];
      setGalleryPhotos(
        photoList
          .filter((photo) => isGalleryImage(photo?.mimeType))
          .slice(0, 12),
      );
    },
    [],
  );

  const loadDashboardData = useCallback(
    async (options = {}) => {
      const { silent = false } = options;
      if (!siteId || !token) return;
      if (!silent) {
        setIsLoading(true);
        setIsSecondaryLoading(true);
      }
      try {
        // Phase 1: KPI / charts — skip stage recalc and trim total materials.
        const [stageRes, totalRes] = await Promise.all([
          getStageMaterialById(siteId, token, { skipRecalc: true }),
          getTotalMaterialById(siteId, token, { limit: 8 }),
        ]);
        setStageMaterialData(stageRes?.data ?? stageRes ?? null);
        setTotalMaterialData(totalRes?.data ?? totalRes ?? null);
        if (!silent) setIsLoading(false);

        // Phase 2: lower-fold panels with slim payloads.
        const [
          historyRes,
          progressRes,
          requestsRes,
          issuesRes,
          photosRes,
        ] = await Promise.all([
          getDailySiteProgressHistoryBySite(siteId, token, 4),
          getDailySiteProgressBySiteAndDate(siteId, todayIso(), token),
          getRequestBySiteId(siteId, token, { summary: true }),
          getDailyIssuesHistoryBySite(siteId, token, 10),
          getSiteGalleryPhotos(siteId, token, {
            limit: 12,
            imagesOnly: true,
          }),
        ]);
        applySecondaryPayloads({
          historyRes,
          progressRes,
          requestsRes,
          issuesRes,
          photosRes,
        });
      } catch (err) {
        console.error("Failed to load site dashboard:", err);
        if (!silent) setIsLoading(false);
      } finally {
        if (!silent) setIsSecondaryLoading(false);
        else setIsSecondaryLoading(false);
      }
    },
    [siteId, token, applySecondaryPayloads],
  );

  useEffect(() => {
    loadDashboardData();
  }, [loadDashboardData]);

  const dashboardPostgresWatch = useMemo(() => {
    if (!Number.isFinite(Number(siteId)) || Number(siteId) <= 0) return [];
    return [
      {
        schema: "public",
        table: process.env.REACT_APP_SUPABASE_REQUESTS_TABLE || "Request",
      },
      {
        schema: "public",
        table:
          process.env.REACT_APP_SUPABASE_REQUEST_STAGES_TABLE || "RequestStage",
      },
      {
        schema: "public",
        table:
          process.env.REACT_APP_SUPABASE_STAGE_MATERIALS_TABLE || "StageMaterial",
      },
      {
        schema: "public",
        table:
          process.env.REACT_APP_SUPABASE_TOTAL_MATERIALS_TABLE || "MaterialTotal",
      },
      {
        schema: "public",
        table:
          process.env.REACT_APP_SUPABASE_DAILY_ISSUES_TABLE || "DailyIssueUpdate",
      },
      {
        schema: "public",
        table:
          process.env.REACT_APP_SUPABASE_DAILY_PROGRESS_TABLE ||
          "DailySiteProgressUpdate",
      },
      {
        schema: "public",
        table:
          process.env.REACT_APP_SUPABASE_DAILY_PHOTOS_TABLE || "DailyUpdatePhoto",
      },
    ];
  }, [siteId]);

  useLiveTableUpdates({
    refresh: loadDashboardData,
    channelKey: `site-dashboard-${siteId || "none"}`,
    postgresWatch: dashboardPostgresWatch,
    tables: [],
    enabled: Boolean(siteId && token),
    dependencies: [siteId, token],
  });

  const stageSections = useMemo(() => {
    const raw =
      stageMaterialData?.data && typeof stageMaterialData.data === "object"
        ? stageMaterialData.data
        : {};
    return getSortedStageEntries(raw);
  }, [stageMaterialData]);

  const stageEntries = useMemo(
    () =>
      stageSections.map(([name, section]) => ({
        name,
        section,
        status: resolveStageStatus(section),
        items: getStageRegularItems(section),
        startDate: section?.startDate,
        endDate: section?.endDate,
      })),
    [stageSections],
  );

  const currentStageName =
    selectedSite?.currentStage ||
    stageEntries.find((s) => s.status === STAGE_STATUSES.IN_PROGRESS)?.name ||
    stageEntries[0]?.name ||
    "Not set";

  const normalizeSiteStatus = (status) => {
    const current = String(status || "").toLowerCase();
    if (current === "pending") return "Data Uploading";
    if (current === "in progress" || current === "in-progress")
      return "In Progress";
    if (current === "completed") return "Completed";
    return status || "Active";
  };

  const getDateProgress = (startValue, endValue) => {
    const start = parseDate(startValue);
    const end = parseDate(endValue);
    if (!start || !end || end <= start) return null;
    const pct =
      ((Date.now() - start.getTime()) / (end.getTime() - start.getTime())) * 100;
    return Math.max(0, Math.min(100, Math.round(pct)));
  };

  /** Material usage ratio for a stage (0–100). */
  const getMaterialProgress = (items = []) => {
    const withQty = (items || []).filter((i) => Number(i?.qty || i?.quantity || 0) > 0);
    if (!withQty.length) return null;
    const sum = withQty.reduce((acc, item) => {
      const qty = Number(item.qty || item.quantity || 0);
      const used = Number(item.approved_qty ?? item.used_qty ?? 0);
      return acc + Math.max(0, Math.min(100, (used / qty) * 100));
    }, 0);
    return Math.round(sum / withQty.length);
  };

  const getStageProgressPct = (stage) => {
    if (!stage) return 0;
    if (stage.status === STAGE_STATUSES.COMPLETED) return 100;
    if (stage.status === STAGE_STATUSES.NOT_STARTED) {
      // Still show partial progress if materials were used early
      const materialPct = getMaterialProgress(stage.items);
      return materialPct ?? 0;
    }

    const materialPct = getMaterialProgress(stage.items);
    if (materialPct != null) return materialPct;

    const datePct = getDateProgress(stage.startDate, stage.endDate);
    if (datePct != null) return datePct;

    // In progress with no qty/dates yet — show a small active baseline
    return stage.status === STAGE_STATUSES.IN_PROGRESS ? 5 : 0;
  };

  const currentStageProgress = useMemo(() => {
    const stage = stageEntries.find(
      (s) =>
        String(s.name).toLowerCase() === String(currentStageName).toLowerCase(),
    );
    return getStageProgressPct(stage);
  }, [stageEntries, currentStageName]);

  const projectProgress = useMemo(() => {
    // Prefer real construction progress from stages (not only calendar elapsed time).
    if (stageEntries.length > 0) {
      const total = stageEntries.reduce(
        (sum, stage) => sum + getStageProgressPct(stage),
        0,
      );
      return Math.round(total / stageEntries.length);
    }

    const siteStatus = String(selectedSite?.status || "").toLowerCase();
    // Data-uploading / pending with no stages should not look "in progress"
    if (siteStatus === "pending" || siteStatus === "data uploading") {
      return 0;
    }

    const datePct = getDateProgress(
      selectedSite?.startDate,
      selectedSite?.endDate,
    );
    return datePct ?? 0;
  }, [stageEntries, selectedSite]);

  const stageChartData = useMemo(() => {
    const siteStatus = String(selectedSite?.status || "").toLowerCase();
    const isDataUploading =
      siteStatus === "pending" ||
      siteStatus === "data uploading" ||
      siteStatus.includes("upload");

    if (isDataUploading) {
      return [{ name: "Data Uploading", value: 1, color: "#f59e0b" }];
    }

    let completed = 0;
    let inProgress = 0;
    let notStarted = 0;

    stageEntries.forEach((stage) => {
      const isCurrent =
        String(stage.name).toLowerCase() ===
        String(currentStageName).toLowerCase();
      if (stage.status === STAGE_STATUSES.COMPLETED) {
        completed += 1;
      } else if (
        isCurrent ||
        stage.status === STAGE_STATUSES.IN_PROGRESS
      ) {
        inProgress += 1;
      } else {
        notStarted += 1;
      }
    });

    if (!stageEntries.length) {
      if (siteStatus.includes("progress")) {
        return [{ name: "In Progress", value: 1, color: primary }];
      }
      if (siteStatus.includes("complete")) {
        return [{ name: "Completed", value: 1, color: "#10b981" }];
      }
      return [{ name: "Not Started", value: 1, color: "#94a3b8" }];
    }

    return [
      { name: "Completed", value: completed, color: "#10b981" },
      { name: "In Progress", value: inProgress, color: primary },
      { name: "Not Started", value: notStarted, color: "#94a3b8" },
    ].filter((d) => d.value > 0);
  }, [stageEntries, currentStageName, primary, selectedSite]);

  const materialBarData = useMemo(() => {
    const rows = Array.isArray(totalMaterialData)
      ? totalMaterialData
      : Array.isArray(totalMaterialData?.data)
        ? totalMaterialData.data
        : [];
    return rows.slice(0, 6).map((row) => {
      const product = getProduct(row);
      const demand = Number(row.quantity || row.qty || 0);
      const received = Number(row.approved_qty ?? row.used_qty ?? 0);
      return {
        name:
          String(product.name).length > 10
            ? `${String(product.name).slice(0, 10)}…`
            : product.name,
        fullName: product.name,
        demand,
        received,
      };
    });
  }, [totalMaterialData, products]);

  const requestedQtyByProductId = useMemo(() => {
    const map = new Map();
    (materialRequests || []).forEach((request) => {
      const productId = String(request?.productId ?? request?.product?.id ?? "");
      if (!Number.isFinite(productId) || productId <= 0) return;
      const qty = Number(request?.qty ?? request?.quantity ?? 0);
      if (!Number.isFinite(qty) || qty <= 0) return;
      map.set(productId, (map.get(productId) || 0) + qty);
    });
    return map;
  }, [materialRequests]);

  const materialRows = useMemo(() => {
    const rows = Array.isArray(totalMaterialData)
      ? totalMaterialData
      : Array.isArray(totalMaterialData?.data)
        ? totalMaterialData.data
        : [];
    return rows.slice(0, 5).map((row) => {
      const product = getProduct(row);
      const productId = String(row?.productId ?? row?.product?.id ?? row?.id ?? "");
      const demand = Number(row.quantity || row.qty || 0);
      const received = Number(row.approved_qty ?? row.used_qty ?? 0);
      const requested = Number.isFinite(productId)
        ? requestedQtyByProductId.get(productId) || 0
        : 0;
      const requestRemaining = Math.max(0, requested - received);
      const remaining = Math.max(0, demand - received);
      return {
        id: row.id || row.productId,
        name: product.name,
        unit: product.unit,
        demand,
        received,
        requested,
        requestRemaining,
        remaining,
        ok: demand > 0 && received >= demand,
      };
    });
  }, [totalMaterialData, products, requestedQtyByProductId]);

  const activities = useMemo(() => {
    if (todayProgress?.data && typeof todayProgress.data === "object") {
      return Object.entries(todayProgress.data)
        .slice(0, 4)
        .map(([stage, row]) => ({
          title: row?.workSummary || stage,
          status: "Active",
        }));
    }
    return (progressHistory || []).slice(0, 4).map((row) => ({
      title:
        row?.workSummary ||
        row?.summary ||
        (row?.data && typeof row.data === "object"
          ? Object.values(row.data)?.[0]?.workSummary
          : null) ||
        "Site progress update",
      status: "Logged",
      date: row?.date || row?.createdAt,
    }));
  }, [todayProgress, progressHistory]);

  const latestRequests = useMemo(() => {
    return [...(materialRequests || [])]
      .sort(
        (a, b) =>
          new Date(b?.createdAt || b?.updatedAt || 0) -
          new Date(a?.createdAt || a?.updatedAt || 0),
      )
      .slice(0, 5)
      .map((request) => {
        const product = getProduct(request);
        return {
          id: request?.id || request?.siteRequestId,
          siteRequestId: request?.siteRequestId || request?.id,
          name: product.name,
          unit: product.unit,
          qty: request?.qty ?? request?.quantity ?? 0,
          stage: getRequestStageLabel(request) || "—",
          status: request?.status || "pending",
          priority: request?.priority || "",
          createdAt: request?.createdAt || request?.updatedAt,
        };
      });
  }, [materialRequests, products]);

  const latestIssues = useMemo(() => issueRows.slice(0, 5), [issueRows]);
  const openIssueCount = useMemo(
    () =>
      issueRows.filter((row) => {
        const status = String(row?.status || "").toLowerCase();
        return status !== "resolved";
      }).length,
    [issueRows],
  );

  const completedStages = stageEntries.filter(
    (s) => s.status === STAGE_STATUSES.COMPLETED,
  ).length;

  const chartTotal = stageChartData.reduce((s, d) => s + d.value, 0) || 1;

  useEffect(() => {
    if (isLoading || progressFillKey === 0) {
      if (!isLoading) setDisplayStagePct(currentStageProgress);
      return undefined;
    }
    const target = Math.max(0, Math.min(100, currentStageProgress || 0));
    setDisplayStagePct(0);
    let frameId = 0;
    const start = performance.now();
    const duration = 700;
    const tick = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - (1 - t) ** 3;
      setDisplayStagePct(Math.round(target * eased));
      if (t < 1) frameId = requestAnimationFrame(tick);
      else setDisplayStagePct(target);
    };
    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [progressFillKey, currentStageProgress, isLoading]);

  return (
    <div className="relative flex flex-col gap-4 sm:gap-5">
      <div className="pointer-events-none absolute -top-4 left-1/4 h-24 w-64 rounded-full bg-[var(--theme-color)]/10 blur-3xl" />

      {/* Current stage banner */}
      <div
        className={`anim-panel relative overflow-hidden rounded-2xl border border-slate-100 bg-white p-4 shadow-sm sm:p-5 ${
          playEnter ? "anim-panel-enter" : ""
        }`}
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Current Stage
            </p>
            <h2 className="mt-0.5 truncate text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
              {currentStageName}
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              {selectedSite?.name || "Site"} ·{" "}
              {normalizeSiteStatus(selectedSite?.status)} ·{" "}
              {monthLabel(selectedSite?.startDate)} –{" "}
              {monthLabel(selectedSite?.endDate)}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="text-right">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Stage Progress
              </p>
              <p className="text-2xl font-extrabold text-[var(--theme-color)] tabular-nums">
                {isLoading ? "—" : `${displayStagePct}%`}
              </p>
            </div>
            <button
              type="button"
              onClick={onViewMaterials}
              className="rounded-lg bg-[var(--theme-color)] px-3 py-2 text-xs font-semibold text-white shadow-sm"
            >
              Open Stage
            </button>
          </div>
        </div>
        <div className="anim-progress-track mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
          <div
            key={progressFillKey}
            className={`anim-progress-bar row-progress-bar h-full rounded-full bg-[var(--theme-color)] ${
              progressFillKey > 0 ? "is-filling anim-progress-fill" : ""
            }`}
            style={{ width: `${isLoading ? 0 : currentStageProgress}%` }}
          />
        </div>
      </div>

      {/* KPI cards */}
      <div className="relative grid grid-cols-2 gap-3 xl:grid-cols-4">
        <MetricCard
          title="Project Progress"
          value={isLoading ? "—" : `${projectProgress}%`}
          subtitle="Overall timeline"
          icon={TrendingUp}
          tone="primary"
          isLoading={isLoading}
          mark="spark"
          playEnter={playEnter}
          animDelay="anim-delay-1"
        />
        <MetricCard
          title="Current Stage"
          value={
            isLoading
              ? "—"
              : String(currentStageName).length > 12
                ? `${String(currentStageName).slice(0, 12)}…`
                : currentStageName
          }
          subtitle={`${currentStageProgress}% complete`}
          icon={Layers}
          tone="amber"
          isLoading={isLoading}
          mark="stream"
          playEnter={playEnter}
          animDelay="anim-delay-2"
        />
        <MetricCard
          title="Stages Done"
          value={isLoading ? "—" : completedStages}
          subtitle={`${stageEntries.length} total stages`}
          icon={CheckCircle2}
          tone="green"
          isLoading={isLoading}
          mark="health"
          playEnter={playEnter}
          animDelay="anim-delay-3"
        />
        <MetricCard
          title="Materials"
          value={
            isLoading
              ? "—"
              : Number(totalMaterialData?.totalCount) || materialRows.length
          }
          subtitle="Tracked products"
          icon={Package}
          tone="slate"
          isLoading={isLoading}
          mark="progress"
          playEnter={playEnter}
          animDelay="anim-delay-4"
        />
      </div>

      {/* Charts row */}
      <div className="relative grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-stretch">
        <div
          className={`anim-panel flex flex-col rounded-2xl border border-slate-100 bg-white p-3 shadow-sm sm:p-5 lg:col-span-5 lg:min-h-[300px] anim-delay-5 ${
            playEnter ? "anim-panel-enter" : ""
          }`}
        >
          <div className="mb-1.5 flex items-center justify-between gap-2 sm:mb-2">
            <h3 className="text-sm font-semibold text-slate-900 sm:text-base">
              Stage Status
            </h3>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
              {stageEntries.length} stages
            </span>
          </div>

          {isLoading ? (
            <div className="flex min-h-0 animate-pulse flex-row items-center gap-2.5 py-1 sm:flex-1 sm:gap-5 sm:py-4">
              <div className="relative h-24 w-24 shrink-0 rounded-full bg-slate-200 sm:h-40 sm:w-40">
                <div className="absolute inset-[22%] rounded-full bg-white" />
              </div>
              <div className="flex min-w-0 flex-1 flex-col gap-2 sm:gap-3">
                <div className="h-9 rounded-xl bg-slate-100 sm:h-14" />
                <div className="h-9 rounded-xl bg-slate-100 sm:h-14" />
              </div>
            </div>
          ) : (
            <div className="flex min-h-0 flex-row items-center gap-2.5 py-0.5 sm:flex-1 sm:gap-5 sm:py-2">
              <div className="group relative h-24 w-24 shrink-0 cursor-pointer sm:h-44 sm:w-44">
                <div
                  className={`pie-ring h-full w-full ${
                    playEnter ? "pie-ring-enter" : ""
                  }`}
                >
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={stageChartData}
                        cx="50%"
                        cy="50%"
                        innerRadius="62%"
                        outerRadius="88%"
                        dataKey="value"
                        strokeWidth={0}
                        paddingAngle={2}
                        isAnimationActive
                        animationBegin={80}
                        animationDuration={900}
                        animationEasing="ease-out"
                        onMouseEnter={(_, index) => setStatusActiveIndex(index)}
                        onMouseLeave={() => setStatusActiveIndex(null)}
                      >
                        {stageChartData.map((entry, index) => (
                          <Cell
                            key={entry.name}
                            fill={entry.color}
                            style={{
                              opacity:
                                statusActiveIndex === null ||
                                statusActiveIndex === index
                                  ? 1
                                  : 0.45,
                              transition: "opacity 0.25s ease",
                              cursor: "pointer",
                            }}
                          />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(value, name) => [value, name]}
                        contentStyle={{
                          backgroundColor: "white",
                          border: "1px solid #e2e8f0",
                          borderRadius: "10px",
                          boxShadow: "0 8px 15px rgba(0, 0, 0, 0.08)",
                          fontSize: "12px",
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div
                  className={`pie-center pointer-events-none absolute inset-0 flex flex-col items-center justify-center ${
                    playEnter ? "pie-center-enter" : ""
                  }`}
                >
                  <span className="text-lg font-bold leading-none text-slate-900 sm:text-2xl">
                    {projectProgress}%
                  </span>
                  <span className="mt-0.5 text-[7px] uppercase tracking-wider text-slate-500 sm:mt-1 sm:text-[10px]">
                    Project
                  </span>
                </div>
              </div>
              <div className="flex min-w-0 flex-1 flex-col gap-1.5 sm:gap-2.5">
                {stageChartData.map((item, index) => {
                  const delayClass = [
                    "anim-delay-1",
                    "anim-delay-2",
                    "anim-delay-3",
                    "anim-delay-4",
                  ][Math.min(index, 3)];
                  return (
                    <div
                      key={item.name}
                      onMouseEnter={() => setStatusActiveIndex(index)}
                      onMouseLeave={() => setStatusActiveIndex(null)}
                      className={`anim-card flex items-center justify-between gap-2 rounded-lg p-1.5 sm:rounded-xl sm:p-2.5 cursor-pointer ${delayClass} ${
                        playEnter ? "anim-card-enter" : ""
                      } ${
                        statusActiveIndex === index
                          ? "bg-white shadow-sm ring-1 ring-slate-200 -translate-y-0.5"
                          : "bg-slate-50"
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full transition-transform duration-200 sm:h-2.5 sm:w-2.5 ${
                            statusActiveIndex === index ? "scale-125" : ""
                          }`}
                          style={{ backgroundColor: item.color }}
                        />
                        <p className="truncate text-[11px] font-semibold text-slate-900 sm:text-sm">
                          {item.name}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <span className="text-[11px] font-bold text-slate-900 sm:text-sm">
                          {item.value}
                        </span>
                        <span className="ml-0.5 text-[9px] text-slate-500 sm:ml-1 sm:text-[10px]">
                          ({Math.round((item.value / chartTotal) * 100)}%)
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div
          className={`anim-panel flex min-h-[300px] flex-col rounded-2xl border border-slate-100 bg-white p-4 shadow-sm sm:p-5 lg:col-span-7 anim-delay-6 ${
            playEnter ? "anim-panel-enter" : ""
          }`}
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-slate-900">
              {canViewActualMaterial
                ? "Actual Material vs Received"
                : "Material Received"}
            </h3>
            <button
              type="button"
              onClick={onViewTotal}
              className="text-[11px] font-semibold text-[var(--theme-color)] hover:underline"
            >
              View All
            </button>
          </div>
          {isLoading ? (
            <div className="flex flex-1 animate-pulse items-end gap-2 px-2 py-6">
              {[40, 70, 55, 85, 45, 60].map((h, i) => (
                <div
                  key={i}
                  className="flex-1 rounded-t bg-slate-100"
                  style={{ height: `${h}%` }}
                />
              ))}
            </div>
          ) : materialBarData.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center text-sm text-slate-400">
              <Building2 className="mb-2 h-8 w-8 text-slate-200" />
              No material data yet
            </div>
          ) : (
            <div className="min-h-0 flex-1 pt-2">
              <ResponsiveContainer width="100%" height={220}>
                <BarChart
                  key={materialChartKey}
                  data={materialBarData}
                  barGap={4}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 10, fill: "#64748b" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 10, fill: "#64748b" }}
                    axisLine={false}
                    tickLine={false}
                    width={32}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "white",
                      border: "1px solid #e2e8f0",
                      borderRadius: "10px",
                      fontSize: "12px",
                    }}
                    labelFormatter={(_, payload) =>
                      payload?.[0]?.payload?.fullName || ""
                    }
                  />
                  {canViewActualMaterial ? (
                    <Bar
                      dataKey="demand"
                      name="Actual Material"
                      fill="#c7c4d7"
                      radius={[4, 4, 0, 0]}
                      isAnimationActive
                      animationBegin={80}
                      animationDuration={850}
                      animationEasing="ease-out"
                    />
                  ) : null}
                  <Bar
                    dataKey="received"
                    name="Received"
                    fill={primary}
                    radius={[4, 4, 0, 0]}
                    isAnimationActive
                    animationBegin={160}
                    animationDuration={850}
                    animationEasing="ease-out"
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Gallery — directly below Stage Status / charts row */}
      <div
        className={`anim-panel overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-sm anim-delay-8 ${
          playEnter ? "anim-panel-enter" : ""
        }`}
      >
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2">
            <span className="anim-icon anim-icon-enter flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--theme-color)]/10 text-[var(--theme-color)]">
              <Images className="h-4 w-4" />
            </span>
            <h3 className="text-base font-semibold text-slate-900">Gallery</h3>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
              {galleryPhotos.length} photos
            </span>
          </div>
          {onViewGallery || onViewDaily ? (
            <button
              type="button"
              onClick={onViewGallery || onViewDaily}
              className="text-[11px] font-semibold text-[var(--theme-color)] hover:underline"
            >
              View All
            </button>
          ) : null}
        </div>

        {isSecondaryLoading ? (
          <div className="grid grid-cols-3 gap-2 p-3 sm:grid-cols-4 sm:gap-3 sm:p-4 md:grid-cols-6">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="aspect-[4/3] animate-pulse rounded-xl bg-slate-100"
              />
            ))}
          </div>
        ) : galleryPhotos.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-4 py-8 text-center sm:py-10">
            <Images className="mb-2 h-8 w-8 text-slate-200" />
            <p className="text-sm text-slate-400">No site photos yet</p>
            <p className="mt-1 text-[11px] text-slate-400">
              Photos uploaded in Daily Update will appear here
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2 p-3 sm:grid-cols-4 sm:gap-3 sm:p-4 md:grid-cols-6">
            {galleryPhotos.map((photo) => (
              <GalleryThumb
                key={photo.id}
                photo={photo}
                token={token}
                className="aspect-[4/3]"
                onOpen={(item) => {
                  if (onOpenGalleryPhoto) onOpenGalleryPhoto(item);
                  else if (onViewGallery) onViewGallery();
                  else onViewDaily?.();
                }}
              />
            ))}
          </div>
        )}
      </div>

      {/* Materials table + activities */}
      <div className="relative grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-stretch animate-fade-in-up anim-delay-7">
        <div className="anim-panel overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-sm lg:col-span-7">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 sm:px-5">
            <h3 className="text-base font-semibold text-slate-900">
              Material Tracking
            </h3>
            <button
              type="button"
              onClick={onViewTotal}
              className="text-[11px] font-semibold text-[var(--theme-color)] hover:underline"
            >
              View All
            </button>
          </div>
          {isLoading ? (
            <div className="space-y-2 p-4 animate-pulse">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-10 rounded-lg bg-slate-100" />
              ))}
            </div>
          ) : materialRows.length === 0 ? (
            <p className="p-6 text-center text-sm text-slate-400">
              No materials tracked for this site
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-600">
                <thead className="bg-slate-50/80 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-4 py-2.5">Material</th>
                    {canViewActualMaterial ? (
                      <th className="px-3 py-2.5">Estimated QTY</th>
                    ) : null}
                    {isSupervisor ? (
                      <th className="px-3 py-2.5">Requested</th>
                    ) : null}
                    <th className="px-3 py-2.5">Delivered QTY</th>
                    <th className="px-3 py-2.5">Remaining</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {materialRows.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-2.5">
                        <p className="font-semibold text-slate-900">{row.name}</p>
                        {row.unit ? (
                          <p className="text-[10px] text-slate-400">{row.unit}</p>
                        ) : null}
                      </td>
                      {canViewActualMaterial ? (
                        <td className="px-3 py-2.5">{row.demand}</td>
                      ) : null}
                      {isSupervisor ? (
                        <td className="px-3 py-2.5 font-semibold text-slate-900">
                          {row.requested}
                        </td>
                      ) : null}
                      <td className="px-3 py-2.5">{row.received}</td>
                      <td className="px-3 py-2.5 font-semibold text-slate-900">
                        {isSupervisor ? row.requestRemaining : row.remaining}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="anim-panel overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-sm lg:col-span-5">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 sm:px-5">
            <h3 className="text-base font-semibold text-slate-900">
              Recent Activity
            </h3>
            <button
              type="button"
              onClick={onViewDaily}
              className="text-[11px] font-semibold text-[var(--theme-color)] hover:underline"
            >
              Daily Update
            </button>
          </div>
          {isSecondaryLoading ? (
            <div className="space-y-2 p-4 animate-pulse">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-12 rounded-lg bg-slate-100" />
              ))}
            </div>
          ) : activities.length === 0 ? (
            <p className="p-6 text-center text-sm text-slate-400">
              No site progress logged yet
            </p>
          ) : (
            <div className="space-y-2 p-3 sm:p-4">
              {activities.map((activity, index) => (
                <div
                  key={`${activity.title}-${index}`}
                  className="rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-semibold text-slate-800 line-clamp-2">
                      {activity.title}
                    </p>
                    <span className="shrink-0 rounded-full bg-[var(--theme-color)]/10 px-2 py-0.5 text-[9px] font-bold uppercase text-[var(--theme-color)]">
                      {activity.status}
                    </span>
                  </div>
                  {activity.date ? (
                    <p className="mt-1 text-[10px] text-slate-400">
                      {formatDate(activity.date)}
                    </p>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Latest material requests + issues */}
      <div className="relative grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-stretch animate-fade-in-up anim-delay-8">
        <div className="anim-panel overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-sm lg:col-span-7">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 sm:px-5">
            <div className="flex items-center gap-2">
              <span className="anim-icon anim-icon-enter flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--theme-color)]/10 text-[var(--theme-color)]">
                <ClipboardList className="h-4 w-4" />
              </span>
              <h3 className="text-base font-semibold text-slate-900">
                Latest Material Requests
              </h3>
            </div>
            {onViewRequests ? (
              <button
                type="button"
                onClick={onViewRequests}
                className="text-[11px] font-semibold text-[var(--theme-color)] hover:underline"
              >
                View All
              </button>
            ) : null}
          </div>
          {isSecondaryLoading ? (
            <div className="space-y-2 p-4 animate-pulse">
              {[1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="h-10 rounded-lg bg-slate-100" />
              ))}
            </div>
          ) : latestRequests.length === 0 ? (
            <p className="p-6 text-center text-sm text-slate-400">
              No material requests for this site yet
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-600">
                <thead className="bg-slate-50/80 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-4 py-2.5">Material</th>
                    <th className="px-3 py-2.5">Qty</th>
                    <th className="hidden px-3 py-2.5 sm:table-cell">Stage</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="hidden px-3 py-2.5 md:table-cell">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {latestRequests.map((request) => {
                    const openId =
                      Number(request.siteRequestId) || Number(request.id) || 0;
                    const canOpen =
                      typeof onOpenRequest === "function" &&
                      Number.isFinite(openId) &&
                      openId > 0;
                    return (
                      <tr
                        key={request.id}
                        role={canOpen ? "button" : undefined}
                        tabIndex={canOpen ? 0 : undefined}
                        onClick={() => {
                          if (canOpen) onOpenRequest(openId, request);
                        }}
                        onKeyDown={(e) => {
                          if (!canOpen) return;
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            onOpenRequest(openId, request);
                          }
                        }}
                        className={
                          canOpen
                            ? "cursor-pointer transition hover:bg-[var(--theme-color)]/5"
                            : "hover:bg-slate-50/60"
                        }
                      >
                        <td className="px-4 py-2.5">
                          <p className="font-semibold text-slate-900 line-clamp-1">
                            {request.name}
                          </p>
                          {request.siteRequestId ? (
                            <p className="text-[10px] text-slate-400">
                              #{request.siteRequestId}
                            </p>
                          ) : null}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          {request.qty}
                          {request.unit ? ` ${request.unit}` : ""}
                        </td>
                        <td className="hidden px-3 py-2.5 sm:table-cell">
                          <span className="line-clamp-1 rounded bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                            {request.stage}
                          </span>
                        </td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${getRequestStatusClass(
                              request.status,
                            )}`}
                          >
                            {formatStatusLabel(request.status)}
                          </span>
                        </td>
                        <td className="hidden px-3 py-2.5 whitespace-nowrap text-slate-500 md:table-cell">
                          {request.createdAt
                            ? formatDate(request.createdAt)
                            : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="anim-panel overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-sm lg:col-span-5">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 sm:px-5">
            <div className="flex items-center gap-2">
              <span className="anim-icon anim-icon-enter flex h-7 w-7 items-center justify-center rounded-lg bg-amber-100 text-amber-700">
                <AlertTriangle className="h-4 w-4" />
              </span>
              <h3 className="text-base font-semibold text-slate-900">
                Issues
              </h3>
              <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                {openIssueCount} open
              </span>
            </div>
            {onViewIssues ? (
              <button
                type="button"
                onClick={onViewIssues}
                className="text-[11px] font-semibold text-[var(--theme-color)] hover:underline"
              >
                View All
              </button>
            ) : null}
          </div>
          {isSecondaryLoading ? (
            <div className="space-y-2 p-4 animate-pulse">
              {[1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="h-12 rounded-lg bg-slate-100" />
              ))}
            </div>
          ) : latestIssues.length === 0 ? (
            <p className="p-6 text-center text-sm text-slate-400">
              No issues logged for this site
            </p>
          ) : (
            <div className="space-y-2 p-3 sm:p-4">
              {latestIssues.map((issue) => (
                <div
                  key={issue.key}
                  className="rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-800">
                        {formatIssueType(issue.issueType) || "Issue"}
                      </p>
                      {issue.explanation ? (
                        <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-500">
                          {issue.explanation}
                        </p>
                      ) : null}
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase ${getIssueStatusClass(
                        issue.status,
                      )}`}
                    >
                      {formatStatusLabel(issue.status)}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between gap-2 text-[10px] text-slate-400">
                    <span className="truncate">
                      {issue.updatedByName ||
                        issue.createdByName ||
                        "—"}
                    </span>
                    <span className="shrink-0">
                      {issue.updatedAt || issue.date
                        ? formatDate(issue.updatedAt || issue.date)
                        : "—"}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
