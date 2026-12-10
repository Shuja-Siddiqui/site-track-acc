import React, { useEffect, useMemo, useRef, useState } from "react";
import { Outlet, useLocation, useNavigate, useParams } from "react-router-dom";
import {
  getSiteAssignableUsers,
  getSiteById,
  updateSiteCurrentStage,
} from "../api/site";
import { useDispatch, useSelector } from "react-redux";
import { setSiteName } from "../redux/siteSlice";
import { getTotalMaterialById } from "../api/totalMaterial";
import { useTranslation } from "react-i18next";
import { hideLoader, showLoader } from "../redux/loaderSlice";
import { toast } from "../lib/toast";
import { setMaterialList } from "../redux/totalMaterialSlice";
import { TotalMaterialData } from "../components/satgeMaterialComponent/TotalMaterialData";
import { StageMaterialData } from "../components/satgeMaterialComponent/StageMaterialData";
import { getStageMaterialById } from "../api/stageMaterial";
import { ExtraMaterialData } from "../components/satgeMaterialComponent/ExtraMaterialData";
import { getExtraMaterialBySiteId } from "../api/extraMaterial";
import {
  ArrowRight,
  CloudUpload,
  ExternalLink,
  FileText,
  MapPin,
  Package,
  Phone,
} from "lucide-react";
import { formatDate } from "../utils/dateFormat";
import { DailyUpdateData } from "../components/satgeMaterialComponent/DailyUpdateData";
import { SiteDashboard } from "../components/siteDashboard/SiteDashboard";
import { useLiveTableUpdates } from "../hooks/useLiveTableUpdates";
import { useAgreementLifecycle } from "../hooks/useAgreementLifecycle";
import { AgreementFilesGrid } from "../components/agreement/AgreementFilesGrid";
import { AgreementPreviewModal } from "../components/agreement/AgreementPreviewModal";
import { AgreementDeleteModal } from "../components/agreement/AgreementDeleteModal";
import { RefreshWithHelp } from "../components/RefreshWithHelp";
import {
  DataTableSkeleton,
  SiteDetailSkeleton,
} from "../components/TableSkeleton";
import { Breadcrumbs } from "../components/Breadcrumbs";

export const SitiesPage = () => {
  const [extraMaterialData, setExtraMaterialData] = useState();
  const [stageMaterialData, setStageMaterialDate] = useState();
  const [activeTab, setActiveTab] = useState("dashboard");
  const [dailySection, setDailySection] = useState("material_updated");
  const [dailyFilesFocus, setDailyFilesFocus] = useState(null);
  const [materialIssuePrefill, setMaterialIssuePrefill] = useState(null);
  const [fileFilterCategory, setFileFilterCategory] = useState("agreement");
  const [assignableUsers, setAssignableUsers] = useState([]);
  const [isSectionRefreshing, setIsSectionRefreshing] = useState(false);
  const sectionResetPollingRef = useRef(null);
  const dailyRefreshRef = useRef(null);
  const { t } = useTranslation();
  const [active, setActive] = useState("a");
  const navigate = useNavigate();
  const { id } = useParams();
  const token = localStorage.getItem("token");
  const siteId = parseInt(id);
  const dispatch = useDispatch();
  const [selectedSite, setSelectedSite] = useState(null);
  const [isSiteLoading, setIsSiteLoading] = useState(true);
  const [totalMaterialData, setTotalMaterialData] = useState(null);
  const [isTotalMaterialLoading, setIsTotalMaterialLoading] = useState(false);
  const [isStageMaterialLoading, setIsStageMaterialLoading] = useState(false);
  const [isExtraMaterialLoading, setIsExtraMaterialLoading] = useState(false);
  const location = useLocation();
  const role = JSON.parse(localStorage.getItem("role"));
  const normalizedRole = String(role || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_");
  const hasAccess =
    role === "super_admin" ||
    role === "admin" ||
    role === "account" ||
    role === "accountant" ||
    role === "director";
  // Same roles as ST Sidebar `canUpload` — Material Data Upload / add stages.
  const canUpload =
    normalizedRole === "super_admin" ||
    normalizedRole === "admin" ||
    normalizedRole === "qa" ||
    normalizedRole === "director";
  const canAccessDailyUpdate = [
    "admin",
    "supervisor",
    "super_admin",
    "site_engineer",
    "site_enginner",
    "sr_engineer",
    "director",
  ].includes(normalizedRole);

  useEffect(() => {
    const navState = location.state;
    if (!navState?.openDailySection || !canAccessDailyUpdate) return;
    setDailySection(String(navState.openDailySection));
    setActiveTab("daily");
    setActive("a");
    if (navState.materialIssuePrefill) {
      setMaterialIssuePrefill(navState.materialIssuePrefill);
    }
    if (navState.photoId) {
      setDailyFilesFocus({
        openFiles: true,
        photoId: navState.photoId,
        date: navState.photoDate || null,
      });
    } else if (navState.openDailySection === "file_upload") {
      setDailyFilesFocus({ openFiles: true });
    }
    navigate(location.pathname, { replace: true, state: {} });
  }, [location.state, location.pathname, canAccessDailyUpdate, navigate]);
  const canDeleteAgreement = false;
  const canViewAgreementSection = true;
  const agreementLifecycle = useAgreementLifecycle({
    siteId,
    token,
    enabled: activeTab === "info",
    canUpload: false,
    canDelete: false,
  });

  const getCategoryFilterClass = (categoryKey) =>
    `rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all duration-200 ${
      fileFilterCategory === categoryKey
        ? "sidebar-tab-active bg-[var(--theme-color)] text-white shadow-sm"
        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
    }`;

  const InfoField = ({ label, children, className = "" }) => (
    <div
      className={`rounded-xl bg-slate-50 px-3.5 py-2.5 ${className}`}
    >
      <div className="text-[11px] font-medium text-slate-400">{label}</div>
      <div className="mt-1 text-sm font-semibold text-slate-800">{children}</div>
    </div>
  );

  const avatarPalette = [
    "bg-[var(--theme-color)]",
    "bg-[var(--theme-color)]",
    "bg-emerald-500",
    "bg-orange-500",
    "bg-sky-500",
    "bg-rose-500",
  ];

  const PersonChip = ({ name, colorIndex = 0 }) => {
    const display = name && name !== "-" ? name : "Unassigned";
    const initial = String(display).charAt(0).toUpperCase();
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 py-0.5 pl-0.5 pr-2.5">
        <span
          className={`flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold text-white ${
            avatarPalette[colorIndex % avatarPalette.length]
          }`}
        >
          {initial}
        </span>
        <span className="text-xs font-medium text-slate-700">{display}</span>
      </span>
    );
  };

  const filteredAgreementFiles = useMemo(() => {
    const allFiles = agreementLifecycle.files || [];
    return allFiles.filter(
      (file) =>
        String(file?.category || "agreement").toLowerCase() ===
        fileFilterCategory,
    );
  }, [agreementLifecycle.files, fileFilterCategory]);

  const agreementFileCounts = useMemo(() => {
    const allFiles = agreementLifecycle.files || [];
    return allFiles.reduce(
      (acc, file) => {
        const category =
          String(file?.category || "agreement").toLowerCase() === "design"
            ? "design"
            : "agreement";
        acc[category] += 1;
        return acc;
      },
      { agreement: 0, design: 0 },
    );
  }, [agreementLifecycle.files]);

  const hasDirectorAccess = useSelector((state) => state?.edit?.isEdit);
  const dailySectionOptions = [
    { value: "material_updated", label: "Material Request" },
    { value: "file_upload", label: "Image Upload" },
    { value: "issues", label: "Issues" },
    { value: "site_progress", label: "Site Progress" },
  ];

  const fetchSite = async (options = {}) => {
    const { silent = false, lite = false } = options;
    if (!silent) {
      setIsSiteLoading(true);
      dispatch(showLoader());
    }
    try {
      const res = await getSiteById(siteId, token, { lite });
      if (res?.status === 403) {
        toast.error(
          res?.message || "You do not have access to this site");
        return;
      }
      if (res?.status === 200) {
        setSelectedSite(res.data);
        dispatch(setSiteName(res.data));
      }
    } catch (err) {
      console.error("Failed to fetch site:", err);
      setSelectedSite(null);
    } finally {
      if (!silent) {
        setIsSiteLoading(false);
        dispatch(hideLoader());
      }
    }
  };

  const fetchAssignableUsers = async () => {
    try {
      const res = await getSiteAssignableUsers(token);
      if (res?.status === 200) {
        setAssignableUsers(res.data || []);
      }
    } catch (err) {
      setAssignableUsers([]);
    }
  };

  // Overview/header only needs a lite site payload.
  useEffect(() => {
    fetchSite({ lite: true });
  }, [siteId]);

  // Full site + assignees only when Info tab is opened.
  useEffect(() => {
    if (activeTab !== "info") return;
    fetchSite({ silent: true, lite: false });
    fetchAssignableUsers();
  }, [activeTab, siteId]);


  const getAssigneeName = (assignee) => {
    if (assignee?.user?.name) return assignee.user.name;
    const userId = Number(assignee?.userId ?? assignee?.ids ?? assignee?.id);
    if (!Number.isFinite(userId)) return "-";
    const user = assignableUsers?.find((u) => Number(u.id) === userId);
    return user?.name || `User #${userId}`;
  };


  const fetchStageMaterial = async (options = {}) => {
    const { silent = false } = options;
    if (!silent) {
      setIsStageMaterialLoading(true);
      dispatch(showLoader());
    }
    try {
      const res = await getStageMaterialById(siteId, token);
      setStageMaterialDate(res.data);
    } catch (error) {
      console.error("Failed to fetch stage materials:", error);
    } finally {
      if (!silent) {
        setIsStageMaterialLoading(false);
        dispatch(hideLoader());
      }
    }
  };

  const fetchTotalMaterial = async (options = {}) => {
    const { silent = false } = options;
    if (!silent) {
      setIsTotalMaterialLoading(true);
      dispatch(showLoader());
    }
    try {
      const res = await getTotalMaterialById(siteId, token);
      if (res?.status === 200) {
        setTotalMaterialData(res.data);
        dispatch(setMaterialList(res.data));
      } else {
        setTotalMaterialData({ data: [] });
      }
    } catch (err) {
      console.error("Failed to fetch site:", err);
      setTotalMaterialData({ data: [] });
    } finally {
      if (!silent) {
        setIsTotalMaterialLoading(false);
        dispatch(hideLoader());
      }
    }
  };
  const fetchExtraMaterial = async (options = {}) => {
    const { silent = false } = options;
    if (!silent) {
      setIsExtraMaterialLoading(true);
      dispatch(showLoader());
    }
    try {
      const res = await getExtraMaterialBySiteId(siteId, token);
      if (res?.status === 200) {
        setExtraMaterialData(res.data);
      } else {
        setExtraMaterialData([]);
      }
    } catch (err) {
      console.error("Failed to fetch site:", err);
    } finally {
      if (!silent) {
        setIsExtraMaterialLoading(false);
        dispatch(hideLoader());
      }
    }
  };
  useEffect(() => {
    // Fetch only data needed for the active tab to avoid extra API load.
    if (location.pathname !== `/site-ops/${siteId}`) return;
    if (activeTab === "dashboard") {
      // SiteDashboard loads its own materials / daily data.
      return;
    }
    if (activeTab === "stage") {
      fetchStageMaterial();
      return;
    }
    if (activeTab === "extra") {
      fetchExtraMaterial();
      return;
    }
    if (activeTab === "total") {
      const loadTotalTab = async () => {
        setIsTotalMaterialLoading(true);
        dispatch(showLoader());
        try {
          await Promise.all([
            fetchTotalMaterial({ silent: true }),
            fetchStageMaterial({ silent: true }),
          ]);
        } finally {
          setIsTotalMaterialLoading(false);
          dispatch(hideLoader());
        }
      };
      loadTotalTab();
      return;
    }
    if (activeTab === "info" || activeTab === "daily") return;
    fetchTotalMaterial();
  }, [siteId, location.pathname, activeTab]);

  const refreshSitiesPageData = async (options = {}) => {
    if (!siteId) return;
    // Only refresh the active tab's data — avoid extra site/agreement/users calls.
    if (activeTab === "stage") {
      await fetchStageMaterial(options);
      return;
    }
    if (activeTab === "extra") {
      await fetchExtraMaterial(options);
      return;
    }
    if (activeTab === "total") {
      await Promise.all([
        fetchTotalMaterial(options),
        fetchStageMaterial(options),
      ]);
      return;
    }
  };

  const sitePostgresWatch = useMemo(() => {
    if (!Number.isFinite(siteId) || siteId <= 0) return [];

    const siteFilterField = (tableName) =>
      tableName === "Site" ? `id=eq.${siteId}` : `siteId=eq.${siteId}`;

    if (activeTab === "stage") {
      const stageMaterialTable =
        process.env.REACT_APP_SUPABASE_STAGE_MATERIALS_TABLE || "StageMaterial";
      return [
        {
          schema: "public",
          table: stageMaterialTable,
          filter: siteFilterField(stageMaterialTable),
        },
      ];
    }

    if (activeTab === "extra") {
      const extraMaterialTable =
        process.env.REACT_APP_SUPABASE_EXTRA_MATERIALS_TABLE || "ExtraMaterial";
      return [
        {
          schema: "public",
          table: extraMaterialTable,
          filter: siteFilterField(extraMaterialTable),
        },
      ];
    }

    if (activeTab === "total") {
      const materialTotalTable =
        process.env.REACT_APP_SUPABASE_TOTAL_MATERIALS_TABLE || "MaterialTotal";
      const stageMaterialTable =
        process.env.REACT_APP_SUPABASE_STAGE_MATERIALS_TABLE || "StageMaterial";
      return [
        {
          schema: "public",
          table: materialTotalTable,
          filter: siteFilterField(materialTotalTable),
        },
        {
          schema: "public",
          table: stageMaterialTable,
          filter: siteFilterField(stageMaterialTable),
        },
      ];
    }

    return [];
  }, [siteId, activeTab]);

  const isMaterialTab =
    activeTab === "stage" || activeTab === "extra" || activeTab === "total";

  useLiveTableUpdates({
    refresh: refreshSitiesPageData,
    channelKey: `sities-page-${siteId}-${activeTab}`,
    postgresWatch: sitePostgresWatch,
    tables: [],
    dependencies: [token, siteId, activeTab, location.pathname],
    enabled: Boolean(
      siteId &&
        location.pathname === `/site-ops/${siteId}` &&
        isMaterialTab,
    ),
    resetPollingRef: sectionResetPollingRef,
  });

  const handleSectionRefresh = async () => {
    if (isSectionRefreshing) return;
    setIsSectionRefreshing(true);
    try {
      if (activeTab === "info") {
        await Promise.all([
          fetchSite({ silent: true, lite: false }),
          fetchAssignableUsers(),
          agreementLifecycle.loadFiles(),
        ]);
      } else if (activeTab === "daily") {
        await dailyRefreshRef.current?.();
      } else {
        await refreshSitiesPageData({ silent: true });
        sectionResetPollingRef.current?.();
      }
    } finally {
      setIsSectionRefreshing(false);
    }
  };

  const sectionHelpMessage =
    activeTab === "info" || activeTab === "daily"
      ? "Use Refresh anytime to update this section now."
      : "This section auto-refreshes every two minutes. Use Refresh anytime to update now.";

  useEffect(() => {
    const path = location.pathname;

    // Handle known routes to set activeLink properly
    if (path.includes("materials")) {
      setActive("request");
    } else if (path.includes("upload-file")) {
      setActive("upload-file");
    } else if (path.includes("invoice")) {
      setActive("invoice");
    } else if (path.includes("receipt")) {
      setActive("receipt");
    } else if (path.includes("bills")) {
      setActive("bills");
    } else if (path.includes("payment")) {
      setActive("payment");
    } else if (path.includes("report")) {
      setActive("report");
    } else {
      setActive("a");
    }
  }, [location]);

  if (isSiteLoading) {
    return <SiteDetailSkeleton />;
  }

  if (!selectedSite) {
    return <div className="p-4 text-red-600 font-bold">Data not found</div>;
  }

  const handleViewMaterials = () => {
    if (selectedSite.currentStage) {
      navigate(`/site-ops/${id}/materials`);
      setActive("request");
    } else {
      //  alert(`file is not upload`);
      toast.warning(`${t("Add and select the stage ")}`);
    }
  };

  const handelUpdateSiteById = async (value) => {
    const response = await updateSiteCurrentStage(siteId, value, token);
    if (response?.status !== 200) {
      throw new Error(response?.message || "Failed to update current stage");
    }
    setSelectedSite((prev) =>
      prev
        ? {
            ...prev,
            currentStage: response?.data?.currentStage ?? value,
          }
        : prev,
    );
    return response;
  };

  const nestedRoutePath = String(location.pathname || "");
  const showNestedOutlet =
    nestedRoutePath.includes("materials") ||
    nestedRoutePath.includes("upload-file") ||
    nestedRoutePath.includes("invoice") ||
    nestedRoutePath.includes("receipt") ||
    nestedRoutePath.includes("bills") ||
    nestedRoutePath.includes("payment") ||
    nestedRoutePath.includes("report");
  if (showNestedOutlet) {
    return (
      <>
        <Outlet />
      </>
    );
  }
  const normalizeSiteStatus = (status) => {
    const current = String(status || "").toLowerCase();
    if (current === "pending") return "data uploading";
    if (current === "in progress") return "in-progress";
    if (current === "completed") return "completed";
    return current || "data uploading";
  };

  const getStatusLabel = (status) => {
    const current = normalizeSiteStatus(status);
    if (current === "data uploading") return "Data Uploading";
    if (current === "in-progress") return "In Progress";
    if (current === "completed") return "Completed";
    return current;
  };
  const selectedDailySectionLabel =
    dailySectionOptions.find((option) => option.value === dailySection)?.label ||
    "Material Request";

  const tabClass = (isActive) =>
    `shrink-0 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
      isActive
        ? "sidebar-tab-active bg-[var(--theme-color)] text-white shadow-sm ring-1 ring-[var(--theme-color)]"
        : "border border-slate-200 bg-white font-medium text-slate-600 hover:bg-slate-50"
    }`;

  return (
    <div className="min-h-full bg-slate-50 p-3 md:p-6">
      {/* Desktop title / status — mobile uses the sticky header instead */}
      <div className="mb-4 hidden flex-col gap-2 md:flex">
        <Breadcrumbs
          items={[
            { label: "Home", to: "/" },
            { label: "Sites", to: "/site-ops" },
            { label: selectedSite?.name || `Site ${siteId}` },
          ]}
        />
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <h1 className="mb-0 text-2xl font-bold text-gray-900">
            Site {selectedSite?.name}
          </h1>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium md:text-base">Status:</span>
            <span
              className={`${
                normalizeSiteStatus(selectedSite?.status) === "completed"
                  ? "bg-green-600 text-white"
                  : normalizeSiteStatus(selectedSite?.status) === "in-progress"
                    ? "bg-blue-600 text-white"
                    : "bg-orange-300 text-black"
              } rounded-full px-2 py-1 text-xs font-medium md:text-sm`}
            >
              {getStatusLabel(selectedSite?.status)}
            </span>
            <button
              type="button"
              onClick={() => navigate(`/site-ops/${siteId}/materials`)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Package className="h-3.5 w-3.5" />
              Material Request
            </button>
            {canUpload && (
              <button
                type="button"
                onClick={() => navigate(`/site-ops/${siteId}/upload-file`)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--theme-color)] px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:opacity-90"
              >
                <CloudUpload className="h-3.5 w-3.5" />
                Material Data Upload
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="mb-4 mt-1 flex flex-col gap-3 md:mt-0">
        <div className="flex flex-wrap items-center gap-2 md:hidden">
          <button
            type="button"
            onClick={() => navigate(`/site-ops/${siteId}/materials`)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
          >
            <Package className="h-3.5 w-3.5" />
            Material Request
          </button>
          {canUpload && (
            <button
              type="button"
              onClick={() => navigate(`/site-ops/${siteId}/upload-file`)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--theme-color)] px-3 py-1.5 text-xs font-semibold text-white"
            >
              <CloudUpload className="h-3.5 w-3.5" />
              Material Data Upload
            </button>
          )}
        </div>
        <div className="flex flex-col gap-2 md:flex-row md:flex-wrap md:items-center md:justify-between">
          <div
            className="-mx-3 flex items-center gap-2 overflow-x-auto px-3 py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:mx-0 md:flex-wrap md:overflow-visible md:px-0"
            data-purpose="section-tabs"
          >
            <button
              type="button"
              className={tabClass(activeTab === "dashboard")}
              onClick={() => setActiveTab("dashboard")}
            >
              Dashboard
            </button>
            <button
              type="button"
              className={tabClass(activeTab === "stage")}
              onClick={() => setActiveTab("stage")}
            >
              Stage Material
            </button>
            <button
              type="button"
              className={tabClass(activeTab === "info")}
              onClick={() => setActiveTab("info")}
            >
              Site Info
            </button>
            <button
              type="button"
              className={tabClass(activeTab === "total")}
              onClick={() => setActiveTab("total")}
            >
              Total Material
            </button>
            {extraMaterialData?.length > 0 && hasAccess && (
              <button
                type="button"
                className={tabClass(activeTab === "extra")}
                onClick={() => setActiveTab("extra")}
              >
                Extra Material
              </button>
            )}
            {canAccessDailyUpdate && (
              <button
                type="button"
                className={tabClass(activeTab === "daily")}
                onClick={() => {
                  setDailySection("material_updated");
                  setActiveTab("daily");
                }}
              >
                Daily Update
              </button>
            )}
          </div>
          <div className="hidden md:block">
            <RefreshWithHelp
              onRefresh={handleSectionRefresh}
              isRefreshing={isSectionRefreshing}
              helpMessage={sectionHelpMessage}
            />
          </div>
        </div>
      </div>
      {activeTab === "daily" && canAccessDailyUpdate && (
        <div className="mb-3 rounded-md border border-gray-200 bg-white p-3">
          <p className="mb-2 text-xs font-medium text-gray-700 md:text-sm">
            Selected Field:{" "}
            <span className="font-semibold text-gray-900">
              {selectedDailySectionLabel}
            </span>
          </p>
          <div
            className="grid grid-cols-2 gap-2 sm:grid-cols-4"
            role="tablist"
            aria-label="Daily update sections"
          >
            {dailySectionOptions.map((option) => {
              const active = dailySection === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setDailySection(option.value)}
                  className={`rounded-xl border px-2.5 py-2.5 text-left text-[11px] font-bold leading-tight transition-all sm:px-3 sm:text-sm ${
                    active
                      ? "border-[#4942e4] bg-[#4942e4]/5 text-[#4942e4] shadow-sm ring-1 ring-[#4942e4]/25"
                      : "border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-white"
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>
      )}
      {activeTab === "dashboard" ? (
        <SiteDashboard
          selectedSite={selectedSite}
          token={token}
          onViewMaterials={() => setActiveTab("stage")}
          onViewTotal={() => setActiveTab("total")}
          onViewDaily={() => {
            if (canAccessDailyUpdate) {
              setDailySection("site_progress");
              setActiveTab("daily");
            }
          }}
          onViewRequests={() => navigate(`/site-ops/${siteId}/materials`)}
          onOpenRequest={(requestId) => {
            const id = Number(requestId);
            if (!Number.isFinite(id) || id <= 0) {
              navigate(`/site-ops/${siteId}/materials`);
              return;
            }
            navigate(`/site-ops/${siteId}/materials?requestId=${id}`);
          }}
          onViewIssues={() => {
            if (canAccessDailyUpdate) {
              setDailySection("issues");
              setActiveTab("daily");
            }
          }}
          onViewGallery={() => {
            if (!canAccessDailyUpdate) return;
            setDailySection("file_upload");
            setDailyFilesFocus({ openFiles: true });
            setActiveTab("daily");
          }}
          onOpenGalleryPhoto={(photo) => {
            if (!canAccessDailyUpdate || !photo?.id) return;
            const photoDate = String(photo?.date || "").slice(0, 10);
            setDailySection("file_upload");
            setDailyFilesFocus({
              openFiles: true,
              photoId: photo.id,
              date: /^\d{4}-\d{2}-\d{2}$/.test(photoDate) ? photoDate : null,
            });
            setActiveTab("daily");
          }}
        />
      ) : activeTab === "info" ? (
        <div className="space-y-4">
          {/* Full Site Information */}
          <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm md:p-6">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-[var(--theme-color)]" />
                <h3 className="text-base font-bold text-slate-900 md:text-lg">
                  Full Site Information
                </h3>
              </div>
              <span className="text-[11px] font-medium text-slate-400">
                Master Record Database
              </span>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              {/* Column 1: General & Client */}
              <div className="space-y-3">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-[var(--theme-color)]">
                  General & Client Details
                </h4>
                <InfoField label="Site Name">
                  {selectedSite?.name || "—"}
                </InfoField>
                <InfoField label="Client Name">
                  {selectedSite?.client_name || "—"}
                </InfoField>
                <InfoField label="Current Stage">
                  {selectedSite?.currentStage ? (
                    <span className="inline-flex rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-semibold text-sky-700">
                      {selectedSite.currentStage}
                    </span>
                  ) : (
                    "—"
                  )}
                </InfoField>
                <InfoField label="Operational Status">
                  <span
                    className={`text-sm font-bold ${
                      normalizeSiteStatus(selectedSite?.status) === "completed"
                        ? "text-emerald-600"
                        : normalizeSiteStatus(selectedSite?.status) ===
                            "in-progress"
                          ? "text-blue-600"
                          : "text-orange-500"
                    }`}
                  >
                    {getStatusLabel(selectedSite?.status)}
                  </span>
                </InfoField>
              </div>

              {/* Column 2: Location */}
              <div className="space-y-3">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-[var(--theme-color)]">
                  Location & Spatial Area
                </h4>
                <InfoField label="Address">
                  {selectedSite?.address || "—"}
                </InfoField>
                <div className="grid grid-cols-2 gap-2.5">
                  <InfoField label="City">
                    {selectedSite?.city || "—"}
                  </InfoField>
                  <InfoField label="Province">
                    {selectedSite?.province || "—"}
                  </InfoField>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <InfoField label="Plot Size">
                    {selectedSite?.plot_size || "—"}
                  </InfoField>
                  <InfoField label="Covered Area">
                    {selectedSite?.coveredArea || "—"}
                  </InfoField>
                </div>
                <div className="rounded-xl bg-slate-50 px-3.5 py-2.5">
                  <div className="text-[11px] font-medium text-slate-400">
                    Location Coordinates URL
                  </div>
                  {selectedSite?.locationUrl ? (
                    <a
                      href={selectedSite.locationUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 inline-flex max-w-full items-center gap-1.5 text-sm font-semibold text-sky-600 hover:text-sky-700"
                    >
                      <MapPin className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">
                        {selectedSite.locationUrl}
                      </span>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                    </a>
                  ) : (
                    <div className="mt-1 text-sm font-semibold text-slate-800">
                      —
                    </div>
                  )}
                </div>
              </div>

              {/* Column 3: Stakeholders */}
              <div className="space-y-3">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-[var(--theme-color)]">
                  Stakeholders & Team
                </h4>
                <div className="rounded-xl bg-slate-50 px-3.5 py-2.5">
                  <div className="text-[11px] font-medium text-slate-400">
                    Marketing Representative
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-slate-800">
                      {selectedSite?.marketingPersonName || "—"}
                    </span>
                    {selectedSite?.marketingPersonPhone ? (
                      <a
                        href={`tel:${selectedSite.marketingPersonPhone}`}
                        className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-[var(--theme-color)] shadow-sm"
                      >
                        <Phone className="h-3 w-3" />
                        {selectedSite.marketingPersonPhone}
                      </a>
                    ) : null}
                  </div>
                </div>

                <div className="rounded-xl bg-slate-50 px-3.5 py-2.5">
                  <div className="text-[11px] font-medium text-slate-400">
                    Execution Window
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-3">
                    <div>
                      <div className="text-[10px] font-medium text-slate-400">
                        Start Date
                      </div>
                      <div className="text-sm font-bold text-slate-800">
                        {formatDate(selectedSite?.startDate)}
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4 text-slate-300" />
                    <div>
                      <div className="text-[10px] font-medium text-slate-400">
                        End Date
                      </div>
                      <div className="text-sm font-bold text-slate-800">
                        {formatDate(selectedSite?.endDate)}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="rounded-xl bg-slate-50 px-3.5 py-3">
                  <div className="mb-2.5 text-[11px] font-medium text-slate-400">
                    Assigned Key Personnel
                  </div>
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="w-24 shrink-0 text-xs font-semibold text-slate-500">
                        Supervisor
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {(selectedSite?.supervisors || []).length > 0 ? (
                          (selectedSite.supervisors || []).map((s, idx) => (
                            <PersonChip
                              key={`sup-${idx}`}
                              name={getAssigneeName(s)}
                              colorIndex={idx}
                            />
                          ))
                        ) : (
                          <PersonChip name="—" colorIndex={0} />
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="w-24 shrink-0 text-xs font-semibold text-slate-500">
                        Senior Engineer
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {(selectedSite?.seniorEngineers || []).length > 0 ? (
                          (selectedSite.seniorEngineers || []).map((s, idx) => (
                            <PersonChip
                              key={`eng-${idx}`}
                              name={getAssigneeName(s)}
                              colorIndex={idx + 1}
                            />
                          ))
                        ) : (
                          <PersonChip name="—" colorIndex={1} />
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="w-24 shrink-0 text-xs font-semibold text-slate-500">
                        Purchasers
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        <PersonChip
                          name="Company-scoped (all sites)"
                          colorIndex={2}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Agreement & Designs */}
          {canViewAgreementSection ? (
            <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm md:p-6">
              <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--theme-color)]/10 text-[var(--theme-color)]">
                    <FileText className="h-4 w-4" />
                  </div>
                  <h3 className="text-base font-bold text-slate-900">
                    Agreement & Designs
                  </h3>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className={getCategoryFilterClass("agreement")}
                    onClick={() => setFileFilterCategory("agreement")}
                  >
                    Agreement ({agreementFileCounts.agreement})
                  </button>
                  <button
                    type="button"
                    className={getCategoryFilterClass("design")}
                    onClick={() => setFileFilterCategory("design")}
                  >
                    Design ({agreementFileCounts.design})
                  </button>
                </div>
              </div>

              {agreementLifecycle.isLoading ? (
                <DataTableSkeleton rows={3} columns={3} showAvatar={false} />
              ) : (
                <AgreementFilesGrid
                  files={filteredAgreementFiles}
                  onOpen={agreementLifecycle.openPreview}
                  onRequestDelete={agreementLifecycle.requestDelete}
                  canDelete={canDeleteAgreement}
                  isDeleting={agreementLifecycle.isDeleting}
                  compactMobile
                  emptyMessage={`No ${fileFilterCategory} file uploaded`}
                  emptyDescription={`Upload signed stakeholder contracts, structural CAD blueprints, legal permits or site approval documentation for ${
                    selectedSite?.name || "this site"
                  }.`}
                />
              )}
            </section>
          ) : null}
        </div>
      ) : activeTab === "stage" ? (
        <>
          <StageMaterialData
            handleViewMaterials={handleViewMaterials}
            stageMaterialData={stageMaterialData}
            selectedSite={selectedSite}
            handelUpdateSiteById={handelUpdateSiteById}
            isLoading={isStageMaterialLoading}
          />
        </>
      ) : activeTab === "extra" ? (
        <ExtraMaterialData
          extraMaterialData={extraMaterialData}
          selectedSite={selectedSite}
          isLoading={isExtraMaterialLoading}
        />
      ) : activeTab === "daily" && canAccessDailyUpdate ? (
        <DailyUpdateData
          selectedSite={selectedSite}
          token={token}
          dailySection={dailySection}
          refreshRef={dailyRefreshRef}
          filesFocus={dailyFilesFocus}
          onFilesFocusConsumed={() => setDailyFilesFocus(null)}
          materialIssuePrefill={materialIssuePrefill}
          onMaterialIssuePrefillConsumed={() => setMaterialIssuePrefill(null)}
        />
      ) : (
        <TotalMaterialData
          selectedSite={selectedSite}
          totalMaterialData={totalMaterialData}
          stageMaterialData={stageMaterialData}
          isLoading={isTotalMaterialLoading}
        />
      )}

      <AgreementPreviewModal
        open={agreementLifecycle.isPreviewOpen}
        file={agreementLifecycle.selectedFile}
        dataUrl={agreementLifecycle.dataUrl}
        zoom={agreementLifecycle.zoom}
        isDragging={agreementLifecycle.isDragging}
        previewScrollRef={agreementLifecycle.previewScrollRef}
        onClose={agreementLifecycle.closePreview}
        onDownload={agreementLifecycle.downloadFile}
        onZoomIn={agreementLifecycle.zoomIn}
        onZoomOut={agreementLifecycle.zoomOut}
        onResetZoom={agreementLifecycle.resetZoom}
        onWheelZoom={agreementLifecycle.onWheelZoom}
        onMouseDown={agreementLifecycle.onMouseDown}
        onMouseMove={agreementLifecycle.onMouseMove}
        onMouseUpOrLeave={agreementLifecycle.onMouseUpOrLeave}
      />

      <AgreementDeleteModal
        open={agreementLifecycle.isDeleteConfirmOpen}
        onCancel={agreementLifecycle.closeDeleteConfirm}
        onConfirm={agreementLifecycle.confirmDelete}
        isDeleting={agreementLifecycle.isDeleting}
      />
    </div>
  );
};
