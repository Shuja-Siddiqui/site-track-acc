import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  createSite,
  deleteSite,
  getAllSites,
  getSiteAssignableUsers,
  getSiteById,
  updateSite,
} from "../api/site"; // assuming these exist
import { getPlotSizes } from "../api/stage";
import { useDispatch, useSelector } from "react-redux";
import { setUserList } from "../redux/userSlice";
import {
  Building2,
  Calendar,
  ChevronDown,
  ChevronsUpDown,
  CircleHelp,
  ClipboardList,
  CloudUpload,
  ExternalLink,
  Globe,
  Home,
  ListChecks,
  MapPin,
  Phone,
  Plus,
  RefreshCw,
  Rocket,
  Ruler,
  Trash2,
  TrendingUp,
  BadgeCheck,
  User,
  X,
} from "lucide-react";
import { CiEdit } from "react-icons/ci";
import { toast } from "../lib/toast";
import { useTranslation } from "react-i18next";
import { hideLoader, showLoader } from "../redux/loaderSlice";
import { DeleteModal } from "../components/DeleteModal";
import { joinSocketRooms, matchesDbChange, onDbChange } from "../lib/socketClient";
import { PAGE_POLL_MS } from "../hooks/useLiveTableUpdates";
import { formatDate } from "../utils/dateFormat";
import { TablePagination } from "../components/TablePagination";
import { AnimatedMetricCard } from "../components/cards/AnimatedMetricCard";
import { TableSkeleton } from "../components/TableSkeleton";
import { Breadcrumbs } from "../components/Breadcrumbs";
import { createCacheFirstSession } from "../utils/cacheFirstSession";
import {
  CACHE_NS,
  invalidateDataCaches,
  invalidateSiteListCaches,
} from "../utils/dataCache";
import {
  PAKISTAN_PROVINCES,
  getCitiesForProvince,
  getProvinceForCity,
} from "../constants/pakistanLocations";
import { apiRequest } from "@/lib/queryClient";

const siteManagementSession = createCacheFirstSession(CACHE_NS.SITE_MANAGEMENT);
const assigneesSession = createCacheFirstSession(CACHE_NS.DROPDOWN_ASSIGNEES, {
  ttlMs: 10 * 60 * 1000,
});
const plotSizesSession = createCacheFirstSession(CACHE_NS.DROPDOWN_PLOT_SIZES, {
  ttlMs: 10 * 60 * 1000,
});

/** Fallback if /stage/plot-sizes is unavailable — matches seeded defaults. */
const FALLBACK_PLOT_SIZES = [
  { id: "fallback-1", name: "1 Marla", sortOrder: 1 },
  { id: "fallback-2", name: "3 Marla", sortOrder: 2 },
  { id: "fallback-3", name: "5 Marla", sortOrder: 3 },
  { id: "fallback-4", name: "10 Marla", sortOrder: 4 },
  { id: "fallback-5", name: "15 Marla", sortOrder: 5 },
  { id: "fallback-6", name: "1 Kanal", sortOrder: 6 },
  { id: "fallback-7", name: "Other", sortOrder: 99 },
];

const fieldClass =
  "w-full rounded-lg border border-[#c7c4d7]/70 bg-white px-3.5 py-2.5 text-sm text-[#131b2e] placeholder:text-[#767586] transition-colors focus:border-[var(--theme-color)] focus:outline-none focus:ring-2 focus:ring-[var(--theme-color)]/25";
const fieldWithIconClass =
  "w-full rounded-lg border border-[#c7c4d7]/70 bg-white py-2.5 pl-10 pr-3.5 text-sm text-[#131b2e] placeholder:text-[#767586] transition-colors focus:border-[var(--theme-color)] focus:outline-none focus:ring-2 focus:ring-[var(--theme-color)]/25";
const labelClass =
  "mb-1.5 block text-[12px] font-medium text-[#464554]";
const addRowBtnClass =
  "inline-flex items-center gap-1 text-[13px] font-semibold text-[var(--theme-color)] transition hover:text-[#2f2ebe]";
const removeRowBtnClass =
  "rounded-lg p-1.5 text-[#ba1a1a] transition hover:bg-[#ffdad6]/50";

const ModalSectionHeader = ({ step, title, hint }) => (
  <div className="mb-4 flex items-center justify-between gap-3">
    <div className="flex items-center gap-2.5">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--theme-color)] text-[11px] font-bold text-white">
        {step}
      </span>
      <h3 className="text-[12px] font-bold uppercase tracking-wider text-[var(--theme-color)]">
        {title}
      </h3>
    </div>
    {hint ? (
      <span className="hidden text-[12px] text-[#767586] sm:inline">{hint}</span>
    ) : null}
  </div>
);

const IconField = ({
  icon: Icon,
  label,
  required,
  trailing,
  children,
  className = "",
}) => (
  <div className={`flex flex-col ${className}`}>
    <div className="mb-1.5 flex items-center justify-between gap-2">
      <label className="text-[12px] font-medium text-[#464554]">
        {label}
        {required ? <span className="ml-0.5 text-[#ba1a1a]">*</span> : null}
      </label>
      {trailing}
    </div>
    <div className="relative">
      {Icon ? (
        <Icon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#767586]" />
      ) : null}
      {children}
    </div>
  </div>
);

const STATUS_DOT = {
  "data uploading": "bg-amber-400",
  pending: "bg-amber-400",
  "in-progress": "bg-[var(--theme-color)]",
  "in progress": "bg-[var(--theme-color)]",
  completed: "bg-emerald-500",
};

const getStatusButtonClass = (status) => {
  const current = String(status || "").toLowerCase();
  if (current === "completed") {
    return "bg-emerald-50 text-emerald-800 hover:bg-emerald-100";
  }
  if (current === "in-progress" || current === "in progress") {
    return "bg-[var(--theme-color)]/15/60 text-[#2f2ebe] hover:bg-[var(--theme-color)]/15";
  }
  return "bg-amber-50 text-amber-800 hover:bg-amber-100";
};

export const SiteManagement = () => {
  const emptySiteForm = {
    name: "",
    address: "",
    client_name: "",
    city: "",
    province: "",
    plot_size: "",
    location_url: "",
    covered_area: "",
    marketing_person_name: "",
    marketing_person_phone: "",
    start_date: "",
    end_date: "",
    status: "data uploading",
    updated_by: "",
    supervisors: [{ status: "active", ids: "" }],
    seniorEngineers: [{ status: "active", ids: "" }],
  };

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const token = localStorage.getItem("token");
  const hasDirectorAccess = useSelector((state) => state?.edit?.isEdit);
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const [sites, setSites] = useState([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [provinceFilter, setProvinceFilter] = useState("");
  const [cityFilter, setCityFilter] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
    from: 0,
    to: 0,
  });
  const [statusCounts, setStatusCounts] = useState({
    all: 0,
    uploading: 0,
    inProgress: 0,
    completed: 0,
  });
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const helpRef = useRef(null);
  const filtersRef = useRef({});
  const [editingSiteId, setEditingSiteId] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isInfoModalOpen, setIsInfoModalOpen] = useState(false);
  const [selectedSiteInfo, setSelectedSiteInfo] = useState(null);
  const [isLoadingSiteDetail, setIsLoadingSiteDetail] = useState(false);
  const [hasLoadedAssignees, setHasLoadedAssignees] = useState(false);
  const [companiesList, setCompaniesList] = useState([]);
  const [companyBalanceRows, setCompanyBalanceRows] = useState([
    { key: 1, company_id: "", initial_balance: "0.00" },
  ]);
  const nextBalanceRowKey = useRef(2);

  const fetchCompanies = useCallback(async () => {
    try {
      // Use authenticated apiRequest (Bearer + API base URL), same as Procure company pickers.
      const json = await apiRequest("GET", "/api/companies");
      const rows = Array.isArray(json?.data)
        ? json.data
        : Array.isArray(json)
          ? json
          : [];
      setCompaniesList(rows);
    } catch (error) {
      console.error("Failed to load companies for site opening balance:", error);
      setCompaniesList([]);
    }
  }, []);

  const resetCompanyBalanceRows = useCallback(() => {
    nextBalanceRowKey.current = 2;
    setCompanyBalanceRows([{ key: 1, company_id: "", initial_balance: "0.00" }]);
  }, []);

  const openingBalanceTotal = useMemo(() => {
    return companyBalanceRows.reduce((sum, row) => {
      const n = parseFloat(row.initial_balance);
      return sum + (Number.isFinite(n) ? n : 0);
    }, 0);
  }, [companyBalanceRows]);

  const usedCompanyIds = useMemo(() => {
    return new Set(
      companyBalanceRows.map((r) => r.company_id).filter(Boolean),
    );
  }, [companyBalanceRows]);
  const users = useSelector((state) => state?.user?.list);
  const readJson = (key) => {
    try {
      const raw = localStorage.getItem(key);
      if (!raw || raw === "null" || raw === "undefined") return null;
      return JSON.parse(raw);
    } catch {
      return null;
    }
  };
  const role = readJson("role");
  const user = readJson("user");
  const userId =
    user?.data?.user?.id ??
    user?.id ??
    null;
  const [formData, setFormData] = useState({
    ...emptySiteForm,
    updated_by: userId || users?.id || "",
  });
  const [plotSizes, setPlotSizes] = useState([]);
  const realtimeRefetchTimeoutRef = useRef(null);
  const pollingIntervalRef = useRef(null);
  const schedulePollingRef = useRef(() => {});
  const realtimeSitesTable = process.env.REACT_APP_SUPABASE_SITES_TABLE || "Site";
  const realtimeUsersTable = process.env.REACT_APP_SUPABASE_USERS_TABLE || "User";
  const realtimePlotSizeTable =
    process.env.REACT_APP_SUPABASE_PLOT_SIZES_TABLE || "PlotSize";
  const activePollMs = PAGE_POLL_MS;
  const backgroundPollMs = PAGE_POLL_MS;
  const isInfoModalOpenRef = useRef(false);
  const selectedSiteInfoRef = useRef(null);
  const isSiteModalOpenRef = useRef(false);

  const fetchPlotSizes = async (force = false) => {
    await plotSizesSession.run({
      keyParts: { all: 1 },
      force,
      silent: true,
      apply: (list) =>
        setPlotSizes(
          Array.isArray(list) && list.length ? list : FALLBACK_PLOT_SIZES,
        ),
      fetcher: async ({ signal }) => {
        const res = await getPlotSizes(token, { signal });
        const list = Array.isArray(res?.data)
          ? res.data
          : Array.isArray(res?.data?.data)
            ? res.data.data
            : [];
        if (!(res?.status === 200 || list.length > 0)) {
          return FALLBACK_PLOT_SIZES;
        }
        return [...list].sort(
          (a, b) =>
            (Number(a.sortOrder ?? a.sort_order) || 0) -
              (Number(b.sortOrder ?? b.sort_order) || 0) ||
            String(a.name || "").localeCompare(String(b.name || "")),
        );
      },
      onError: (error) => {
        console.error("Failed to fetch plot sizes:", error);
        setPlotSizes(FALLBACK_PLOT_SIZES);
      },
    });
  };

  useEffect(() => {
    filtersRef.current = {
      page,
      pageSize,
      debouncedSearch,
      statusFilter,
      provinceFilter,
      cityFilter,
    };
  }, [page, pageSize, debouncedSearch, statusFilter, provinceFilter, cityFilter]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(String(searchTerm || "").trim());
      setPage(1);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [searchTerm]);

  const applySitesPageData = useCallback((data, current) => {
    const items = Array.isArray(data?.items) ? data.items : [];
    setSites(items);
    if (data?.pagination) {
      setPagination(data.pagination);
      if (data.pagination.page && data.pagination.page !== current.page) {
        setPage(data.pagination.page);
      }
    } else {
      setPagination({
        page: 1,
        limit: items.length || current.pageSize,
        total: items.length,
        totalPages: 1,
        from: items.length ? 1 : 0,
        to: items.length,
      });
    }
    if (data?.statusCounts) setStatusCounts(data.statusCounts);
  }, []);

  const fetchSites = useCallback(
    async (options = {}) => {
      const { silent = false, overrides = {}, force = false } = options;
      const current = { ...filtersRef.current, ...overrides };
      const keyParts = {
        page: current.page,
        pageSize: current.pageSize,
        search: current.debouncedSearch || "",
        status: current.statusFilter || "",
        province: current.provinceFilter || "",
        city: current.cityFilter || "",
      };

      dispatch(hideLoader());

      await siteManagementSession.run({
        keyParts,
        silent,
        force,
        setLoading: setIsLoading,
        apply: (data) => applySitesPageData(data, current),
        onError: (error) => {
          console.error("Failed to fetch sites:", error);
          if (!siteManagementSession.getCached(keyParts)) setSites([]);
        },
        fetcher: async ({ signal }) => {
          // List stays lite — full assignees/details load on View / Edit only.
          const params = {
            page: current.page,
            limit: current.pageSize,
          };
          if (current.debouncedSearch) params.search = current.debouncedSearch;
          if (current.statusFilter) params.status = current.statusFilter;
          if (current.provinceFilter) params.province = current.provinceFilter;
          if (current.cityFilter) params.city = current.cityFilter;

          const res = await getAllSites(token, params, { signal });
          if (res?.status !== 200) return null;

          const payload = res.data || {};
          const items = Array.isArray(payload)
            ? payload
            : Array.isArray(payload.items)
              ? payload.items
              : [];
          const nextPagination =
            !Array.isArray(payload) && payload.pagination
              ? payload.pagination
              : {
                  page: 1,
                  limit: items.length || current.pageSize,
                  total: items.length,
                  totalPages: 1,
                  from: items.length ? 1 : 0,
                  to: items.length,
                };
          const nextStatusCounts =
            !Array.isArray(payload) && payload.statusCounts
              ? payload.statusCounts
              : undefined;

          // Refresh open view modal with full site detail (not lite list row).
          if (isInfoModalOpenRef.current) {
            const openId = Number(selectedSiteInfoRef.current?.id || 0);
            if (Number.isFinite(openId) && openId > 0) {
              const detailRes = await getSiteById(openId, token, { signal });
              if (detailRes?.status === 200 && detailRes?.data) {
                setSelectedSiteInfo(detailRes.data);
              }
            }
          }

          return {
            items,
            pagination: nextPagination,
            statusCounts: nextStatusCounts,
          };
        },
      });
    },
    [applySitesPageData, dispatch, token],
  );

  const handleRefreshSites = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      invalidateSiteListCaches();
      await fetchSites({ silent: true, force: true });
      schedulePollingRef.current?.();
    } finally {
      setIsRefreshing(false);
    }
  };

  const secondaryDataLoadedRef = useRef(false);

  // Sites first; after that finishes, load assignees + plot sizes together.
  useEffect(() => {
    let cancelled = false;

    const loadPageData = async () => {
      await fetchSites();
      if (cancelled) return;

      if (!secondaryDataLoadedRef.current) {
        secondaryDataLoadedRef.current = true;
        await Promise.all([fetchUsers(), fetchPlotSizes()]);
      }
    };

    loadPageData();

    return () => {
      cancelled = true;
    };
  }, [
    fetchSites,
    page,
    pageSize,
    debouncedSearch,
    statusFilter,
    provinceFilter,
    cityFilter,
  ]);

  useEffect(() => {
    isInfoModalOpenRef.current = Boolean(isInfoModalOpen);
  }, [isInfoModalOpen]);

  useEffect(() => {
    selectedSiteInfoRef.current = selectedSiteInfo;
  }, [selectedSiteInfo]);

  useEffect(() => {
    isSiteModalOpenRef.current = Boolean(isModalOpen);
  }, [isModalOpen]);

  useEffect(() => {
    const watches = [
      { table: realtimeSitesTable },
      { table: "SiteSupervisor" },
      { table: "SitePurchaser" },
      { table: "SiteSeniorEngineer" },
      { table: realtimePlotSizeTable },
      { table: realtimeUsersTable },
    ];
    joinSocketRooms(watches.map((w) => `table:${w.table}`));

    const triggerRealtimeRefresh = (payload) => {
      if (realtimeRefetchTimeoutRef.current) {
        clearTimeout(realtimeRefetchTimeoutRef.current);
      }
      // Batch rapid DB changes into a single fetch.
      realtimeRefetchTimeoutRef.current = setTimeout(async () => {
        const table = String(payload?.table || "");
        if (table === realtimeUsersTable) {
          invalidateDataCaches(CACHE_NS.DROPDOWN_ASSIGNEES, CACHE_NS.USERS);
          await fetchUsers(true);
        } else if (table === realtimePlotSizeTable) {
          invalidateDataCaches(CACHE_NS.DROPDOWN_PLOT_SIZES);
          await fetchPlotSizes(true);
        } else {
          invalidateSiteListCaches();
          await fetchSites({ silent: true, force: true });
        }
        schedulePollingRef.current?.();
      }, 350);
    };

    const unsubscribe = onDbChange((payload) => {
      if (matchesDbChange(payload, watches)) triggerRealtimeRefresh(payload);
    });

    return () => {
      if (realtimeRefetchTimeoutRef.current) {
        clearTimeout(realtimeRefetchTimeoutRef.current);
      }
      unsubscribe();
    };
  }, [
    token,
    role,
    realtimeSitesTable,
    realtimePlotSizeTable,
    realtimeUsersTable,
    fetchSites,
  ]);

  useEffect(() => {
    const schedulePolling = () => {
      if (pollingIntervalRef.current) {
        clearInterval(pollingIntervalRef.current);
      }
      const nextInterval = document.hidden ? backgroundPollMs : activePollMs;
      pollingIntervalRef.current = setInterval(() => {
        fetchSites({ silent: true });
      }, nextInterval);
    };
    schedulePollingRef.current = schedulePolling;

    schedulePolling();
    document.addEventListener("visibilitychange", schedulePolling);

    return () => {
      document.removeEventListener("visibilitychange", schedulePolling);
      if (pollingIntervalRef.current) {
        clearInterval(pollingIntervalRef.current);
      }
    };
  }, [token, role, fetchSites]);

  const handleInputChange = (e) => {
    const key = e.target.name === "site_name" ? "name" : e.target.name;
    const value = e.target.value;

    if (key === "province") {
      const nextCities = getCitiesForProvince(value);
      const cityStillValid = nextCities.some(
        (city) =>
          String(city).toLowerCase() ===
          String(formData.city || "").toLowerCase(),
      );
      setFormData({
        ...formData,
        province: value,
        city: cityStillValid ? formData.city : "",
      });
      return;
    }

    if (key === "city") {
      const matchedProvince = getProvinceForCity(value);
      setFormData({
        ...formData,
        city: value,
        province: matchedProvince || formData.province,
      });
      return;
    }

    setFormData({ ...formData, [key]: value });
  };

  const normalizeAssignments = (items = []) => {
    const rows = (Array.isArray(items) ? items : []).map((s) => ({
      status: s?.status || "active",
      ids: s?.userId ?? s?.ids ?? s?.id ?? "",
    }));
    return rows.length ? rows : [{ status: "active", ids: "" }];
  };

  const transformSiteToFormData = (site) => {
    // Drop legacy site purchasers — Procure scopes purchasers by company/product.
    const { purchasers: _legacyPurchasers, ...rest } = site || {};
    const startRaw = site?.startDate ?? site?.start_date;
    const endRaw = site?.endDate ?? site?.end_date;
    return {
      ...emptySiteForm,
      ...rest,
      name: site?.name || "",
      address: site?.address || "",
      client_name: site?.client_name || "",
      city: site?.city || "",
      province: site?.province || "",
      plot_size: site?.plot_size || "",
      status: site?.status || "data uploading",
      location_url: site?.locationUrl || site?.location_url || "",
      covered_area: site?.coveredArea || site?.covered_area || "",
      marketing_person_name:
        site?.marketingPersonName || site?.marketing_person_name || "",
      marketing_person_phone:
        site?.marketingPersonPhone || site?.marketing_person_phone || "",
      start_date: startRaw ? String(startRaw).slice(0, 10) : "",
      end_date: endRaw ? String(endRaw).slice(0, 10) : "",
      updated_by: site?.updated_by || userId || "",
      supervisors: normalizeAssignments(site?.supervisors),
      seniorEngineers: normalizeAssignments(site?.seniorEngineers),
    };
  };

  const loadFullSiteDetails = async (siteId) => {
    const id = Number(siteId);
    if (!Number.isFinite(id) || id <= 0) return null;
    const res = await getSiteById(id, token);
    if (res?.status === 200 && res?.data) {
      // Support both flat site and nested { site } payloads.
      return res.data?.site && res.data?.site?.id ? res.data.site : res.data;
    }
    return null;
  };

  const handleOpenViewModal = async (site) => {
    const siteId = Number(site?.id);
    if (!Number.isFinite(siteId) || siteId <= 0) return;
    if (isLoadingSiteDetail) return;

    setIsLoadingSiteDetail(true);
    dispatch(showLoader());
    try {
      const fullSite = (await loadFullSiteDetails(siteId)) || site;
      setSelectedSiteInfo(fullSite);
      setIsInfoModalOpen(true);
      if (!fullSite?.address && !site?.address) {
        toast.fromError(null, "Unable to load full site details. Please try again.");
      }
    } finally {
      setIsLoadingSiteDetail(false);
      dispatch(hideLoader());
    }
  };

  const handleOpenModal = async (site) => {
    if (!site) {
      setEditingSiteId(null);
      resetCompanyBalanceRows();
      setFormData({
        ...emptySiteForm,
        updated_by: userId || users?.id || "",
      });
      setIsModalOpen(true);
      await Promise.all([fetchUsers(), fetchPlotSizes(true), fetchCompanies()]);
      return;
    }

    const siteId = Number(site?.id);
    if (!Number.isFinite(siteId) || siteId <= 0) return;
    if (isLoadingSiteDetail) return;

    // Prefill immediately from list row so the modal is never empty,
    // then merge full detail (address, assignees, dates, etc.).
    setEditingSiteId(siteId);
    setFormData(transformSiteToFormData(site));
    setIsModalOpen(true);

    setIsLoadingSiteDetail(true);
    dispatch(showLoader());
    try {
      const [fullSite] = await Promise.all([
        loadFullSiteDetails(siteId),
        fetchUsers(true),
        fetchPlotSizes(true),
      ]);
      if (fullSite) {
        setEditingSiteId(fullSite.id);
        setFormData(transformSiteToFormData(fullSite));
      } else {
        toast.fromError(
          null,
          "Loaded basic site fields; full details could not be fetched.",
        );
      }
    } finally {
      setIsLoadingSiteDetail(false);
      dispatch(hideLoader());
    }
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
  };

  const handleSaveSite = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      if (editingSiteId) {
        const response = await updateSite(editingSiteId, formData, token);
        if (response.status === 200) {
          toast.success("Site updated successfully.");
        } else {
          toast.fromError(response, "Unable to update the site. Please try again.");
          setIsSubmitting(false);
          return;
        }
      } else if (role === "super_admin" || role === "admin" || role === "director") {
        const hasAssignee = (rows = []) =>
          (Array.isArray(rows) ? rows : []).some((row) => {
            const id = String(row?.ids ?? row?.userId ?? row?.id ?? "").trim();
            // Procure user ids are UUIDs (not numeric).
            return Boolean(id) && id !== "0";
          });
        const hasAnyAssignee =
          hasAssignee(formData.supervisors) ||
          hasAssignee(formData.seniorEngineers);

        // Admin and Super Admin may create a site with no assignees.
        // Purchasers are company-scoped (Procure) — not assigned per site.
        const canCreateWithoutAssignees =
          role === "super_admin" || role === "admin";
        if (!hasAnyAssignee && !canCreateWithoutAssignees) {
          toast.error(
            "Assign at least one Supervisor or Senior Engineer.",
          );
          setIsSubmitting(false);
          return;
        }

        // Optional: only include rows where a company was selected.
        const company_balances = companyBalanceRows
          .filter((row) => String(row.company_id || "").trim())
          .map((row) => ({
            company_id: String(row.company_id).trim(),
            initial_balance:
              row.initial_balance === "" || row.initial_balance == null
                ? "0.00"
                : String(row.initial_balance),
          }));

        const res = await createSite(
          {
            ...formData,
            ...(company_balances.length ? { company_balances } : {}),
          },
          token,
        );
        if (res.status === 201) {
          toast.success("Site created successfully.");
        } else {
          toast.fromError(res, "Unable to create the site. Please try again.");
          setIsSubmitting(false);
          return;
        }
      } else {
        toast.error("Only administrators can create sites.");
        setIsSubmitting(false);
        return;
      }

      setIsSubmitting(false);
      invalidateSiteListCaches();
      if (!editingSiteId) {
        setPage(1);
        await fetchSites({ silent: true, force: true, overrides: { page: 1 } });
      } else {
        await fetchSites({ silent: true, force: true });
      }
      fetchUsers(true);
      handleCloseModal();
    } catch (error) {
      console.error("Site save failed:", error);
      setIsSubmitting(false);
      toast.fromError(
        error,
        "Unable to save the site. Please check your details and try again.",
      );
    }
  };

  const handleDeleteSite = async (site) => {
    try {
      dispatch(showLoader());
      const res = await deleteSite(site.id, token);
      if (res.status === 200) {
        toast.success("Site deleted successfully.");
        setIsDeleteOpen(false);
      } else {
        toast.fromError(res, "Unable to delete the site. Please try again.");
      }
      invalidateSiteListCaches();
      fetchSites({ force: true });
    } catch (error) {
      console.error("Site deletion failed:", error);
      toast.fromError(error, "Unable to delete the site. Please try again.");
    } finally {
      dispatch(hideLoader());
    }
  };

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

  const handleStatusUpdateFromTable = async (site, newStatus) => {
    const previousStatus = site?.status;
    // Optimistic update for faster UI response.
    setSites((prev) =>
      (prev || []).map((row) =>
        row?.id === site?.id ? { ...row, status: newStatus } : row
      )
    );
    dispatch(showLoader());
    try {
      const payload = { status: newStatus };
      const res = await updateSite(site.id, payload, token);
      if (res?.status === 200) {
        toast.success(
          `Site status updated to ${getStatusLabel(newStatus)}.`,
        );
        invalidateSiteListCaches();
        // Keep local state in sync with backend response without extra fetch.
        if (res?.data) {
          setSites((prev) =>
            (prev || []).map((row) =>
              row?.id === site?.id ? { ...row, ...res.data } : row
            )
          );
        }
      } else {
        // Roll back optimistic update if API did not succeed.
        setSites((prev) =>
          (prev || []).map((row) =>
            row?.id === site?.id ? { ...row, status: previousStatus } : row
          )
        );
        toast.fromError(res, "Unable to update site status. Please try again.");
      }
    } catch (error) {
      // Roll back optimistic update on error.
      setSites((prev) =>
        (prev || []).map((row) =>
          row?.id === site?.id ? { ...row, status: previousStatus } : row
        )
      );
      toast.fromError(error, "Unable to update site status. Please try again.");
    } finally {
      dispatch(hideLoader());
    }
  };

  const fetchUsers = async (forceRefresh = false) => {
    if (hasLoadedAssignees && !forceRefresh && assigneesSession.getCached({ all: 1 })) {
      return;
    }
    await assigneesSession.run({
      keyParts: { all: 1 },
      force: forceRefresh,
      silent: true,
      apply: (data) => {
        dispatch(setUserList(data));
        setHasLoadedAssignees(true);
      },
      fetcher: async ({ signal }) => {
        const res = await getSiteAssignableUsers(token, { signal });
        if (res && res?.status === 200) return res.data;
        return null;
      },
    });
  };

  const openDeleteModal = (id) => {
    setSelectedUserId(id);
    setIsDeleteOpen(true);
  };

  const getUserNameById = (id) => {
    const key = String(id ?? "").trim();
    if (!key) return "-";
    const match = users?.find((u) => String(u.id) === key);
    return match?.name || `User #${key.slice(0, 8)}`;
  };

  const getRoleNames = (items = []) =>
    (Array.isArray(items) ? items : [])
      .map((i) => i?.user?.name || getUserNameById(i?.userId ?? i?.ids ?? i?.id))
      .filter(Boolean);

  const formatSiteDate = (value) => formatDate(value);

  const canManageSites =
    role === "super_admin" ||
    role === "admin" ||
    (role === "director" && hasDirectorAccess);

  const cityOptions = useMemo(
    () => getCitiesForProvince(provinceFilter),
    [provinceFilter],
  );

  const formCityOptions = useMemo(() => {
    const base = getCitiesForProvince(formData.province);
    const current = String(formData.city || "").trim();
    if (
      current &&
      !base.some((city) => city.toLowerCase() === current.toLowerCase())
    ) {
      return [current, ...base];
    }
    return base;
  }, [formData.province, formData.city]);

  const formProvinceOptions = useMemo(() => {
    const current = String(formData.province || "").trim();
    if (
      current &&
      !PAKISTAN_PROVINCES.some(
        (province) => province.toLowerCase() === current.toLowerCase(),
      )
    ) {
      return [current, ...PAKISTAN_PROVINCES];
    }
    return PAKISTAN_PROVINCES;
  }, [formData.province]);

  useEffect(() => {
    if (!isHelpOpen) return undefined;
    const onPointerDown = (event) => {
      if (helpRef.current && !helpRef.current.contains(event.target)) {
        setIsHelpOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [isHelpOpen]);

  useEffect(() => {
    if (!isModalOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        setIsModalOpen(false);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [isModalOpen]);

  const totalPages = Math.max(1, Number(pagination.totalPages) || 1);
  const safePage = Math.min(
    Math.max(1, Number(pagination.page) || page || 1),
    totalPages,
  );
  const pagedSites = sites || [];
  const fromRow = Number(pagination.from) || 0;
  const toRow = Number(pagination.to) || 0;
  const totalRows = Number(pagination.total) || 0;
  const showSitesSkeleton = isLoading;

  const statusPills = [
    { label: "All", value: "" },
    { label: "Data Uploading", value: "data uploading" },
    { label: "In Progress", value: "in-progress" },
    { label: "Completed", value: "completed" },
  ];

  const kpiCards = [
    {
      title: "Total Operations",
      value: statusCounts.all,
      icon: Building2,
      iconWrap: "bg-[var(--theme-color)]/10 text-[var(--theme-color)]",
      mark: "spark",
      delay: "anim-delay-1",
      footer: (
        <div className="flex items-center gap-1.5 text-[10px] text-[#464554]">
          <span className="inline-flex items-center font-bold text-[var(--theme-color)]">
            <TrendingUp className="mr-0.5 h-3.5 w-3.5" /> Site
          </span>
          <span>active registry</span>
        </div>
      ),
      bar: "bg-[var(--theme-color)]/20",
    },
    {
      title: "Data Uploading",
      value: statusCounts.uploading,
      icon: CloudUpload,
      iconWrap: "bg-amber-50 text-amber-600",
      mark: "stream",
      delay: "anim-delay-2",
      footer: (
        <div className="flex items-center gap-2 text-[10px] font-semibold text-amber-700">
          <span className="h-2 w-2 animate-ping rounded-full bg-amber-500" />
          Telemetry Streams Active
        </div>
      ),
      bar: "bg-amber-400",
    },
    {
      title: "In Progress",
      value: statusCounts.inProgress,
      icon: ListChecks,
      iconWrap: "bg-[var(--theme-color)]/15/40 text-[var(--theme-color)]",
      mark: "progress",
      delay: "anim-delay-3",
      footer: (
        <div className="flex items-center gap-2 text-[10px] font-semibold text-[var(--theme-color)]">
          <span className="h-2 w-2 rounded-full bg-[var(--theme-color)]" />
          Execution on schedule
        </div>
      ),
      bar: "bg-[var(--theme-color)]",
    },
    {
      title: "Completed",
      value: statusCounts.completed,
      icon: BadgeCheck,
      iconWrap: "bg-[var(--theme-color)]/10 text-[#464554]",
      mark: "health",
      delay: "anim-delay-4",
      footer: (
        <div className="flex items-center gap-2 text-[10px] text-[#464554]">
          <span className="h-2 w-2 rounded-full bg-slate-300" />
          Awaiting milestone sign-off
        </div>
      ),
      bar: "bg-[#c7c4d7]/40",
    },
  ];

  return (
    <div className="mx-auto flex w-full flex-col gap-6 bg-slate-50 px-4 py-6 md:px-6">
      {/* Header */}
      <div className="flex flex-col gap-2 sm:gap-3">
        <Breadcrumbs
          items={[
            { label: "Home", to: "/" },
            { label: "Site Management" },
          ]}
        />
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-3">
            <h1 className="truncate text-2xl sm:text-[28px] font-semibold tracking-tight text-[#131b2e]">
              {t("all_sites")}
            </h1>
            <span className="inline-flex items-center rounded-full bg-[var(--theme-color)]/15 px-2.5 py-1 text-xs font-semibold tracking-tight text-[var(--theme-color)] shadow-sm">
              {showSitesSkeleton ? "…" : statusCounts.all} {t("sites_listed")}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={handleRefreshSites}
              disabled={isRefreshing}
              aria-label="Refresh"
              className="inline-flex h-9 w-9 sm:h-auto sm:w-auto items-center justify-center gap-1.5 rounded-lg bg-white px-0 sm:px-3.5 py-0 sm:py-2 text-[13px] font-medium text-[#131b2e] shadow-sm disabled:opacity-60"
            >
              <RefreshCw
                className={`h-[18px] w-[18px] text-[#464554] ${
                  isRefreshing ? "animate-spin" : ""
                }`}
              />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <div
              className="relative"
              ref={helpRef}
              onMouseEnter={() => setIsHelpOpen(true)}
              onMouseLeave={() => setIsHelpOpen(false)}
            >
              <button
                type="button"
                onFocus={() => setIsHelpOpen(true)}
                onBlur={() => setIsHelpOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-[#464554] shadow-sm transition hover:bg-[var(--theme-color)]/10 hover:text-[#131b2e]"
                title="Site Registry Guide"
                aria-label="Help"
                aria-expanded={isHelpOpen}
              >
                <CircleHelp className="h-[19px] w-[19px]" />
              </button>
              {isHelpOpen ? (
                <div
                  role="tooltip"
                  className="pointer-events-none absolute right-0 z-[210] mt-2 w-64 rounded-xl border border-[#c7c4d7]/50 bg-white p-3 text-xs text-[#464554] shadow-xl"
                >
                  Sites auto-refresh every two minutes. Use Refresh anytime to
                  update the list now.
                </div>
              ) : null}
            </div>
            {canManageSites ? (
              <button
                type="button"
                onClick={() => handleOpenModal(null)}
                className="inline-flex h-9 sm:h-auto items-center gap-1.5 rounded-lg bg-[var(--theme-color)] px-3 sm:px-4 py-0 sm:py-2 text-[13px] font-semibold tracking-wide text-white shadow-md"
              >
                <Plus className="h-[19px] w-[19px]" />
                <span className="hidden sm:inline">{t("add_site")}</span>
              </button>
            ) : null}
          </div>
        </div>
      </div>

      {/* KPI tiles */}
      <div className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4">
        {kpiCards.map((card) => (
          <AnimatedMetricCard
            key={card.title}
            title={card.title}
            value={card.value}
            icon={card.icon}
            iconWrapClass={card.iconWrap}
            mark={card.mark}
            animDelay={card.delay}
            isLoading={isLoading && sites.length === 0}
            footer={card.footer}
            bottomBarClass={card.bar}
            className="border-transparent shadow-sm"
            titleClassName="text-[9px] sm:text-[11px] font-bold uppercase tracking-wider text-[#464554] line-clamp-2"
            valueClassName="text-2xl sm:text-[28px] font-bold text-[#131b2e]"
          />
        ))}
      </div>

      {/* Filters */}
      <div className="space-y-3 rounded-xl bg-white p-3 sm:p-4 shadow-sm">
        <div className="relative w-full">
          <svg
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 sm:h-5 sm:w-5 -translate-y-1/2 text-[#464554]"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M21 21l-4.35-4.35M11 18a7 7 0 100-14 7 7 0 000 14z"
            />
          </svg>
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search sites..."
            className={`h-10 w-full rounded-lg bg-[#f2f3ff] py-2 pl-10 pr-4 text-sm text-[#131b2e] shadow-inner placeholder:text-[#464554] transition-colors focus:bg-white focus:outline-none focus:ring-2 focus:ring-[var(--theme-color)] ${
              searchTerm ? "ring-2 ring-[var(--theme-color)]/30" : ""
            }`}
          />
        </div>

        <div className="flex flex-col gap-2 xl:flex-row xl:items-center">
          <div className="grid grid-cols-2 gap-2 xl:contents">
            <div className="relative min-w-0 xl:w-52">
              <select
                value={provinceFilter}
                onChange={(e) => {
                  const nextProvince = e.target.value;
                  setProvinceFilter(nextProvince);
                  const nextCities = getCitiesForProvince(nextProvince);
                  const cityStillValid = nextCities.some(
                    (city) =>
                      String(city).toLowerCase() ===
                      String(cityFilter || "").toLowerCase(),
                  );
                  if (!cityStillValid) setCityFilter("");
                  setPage(1);
                }}
                aria-label="Filter by province"
                className={`h-10 w-full appearance-none rounded-lg border bg-[#f2f3ff] px-2.5 pr-8 text-xs sm:text-sm text-[#131b2e] transition-colors focus:bg-white focus:outline-none focus:ring-2 focus:ring-[var(--theme-color)] ${
                  provinceFilter
                    ? "border-[var(--theme-color)] font-semibold text-[var(--theme-color)] ring-1 ring-[var(--theme-color)]/25"
                    : "border-transparent"
                }`}
              >
                <option value="">All Provinces</option>
                {PAKISTAN_PROVINCES.map((province) => (
                  <option key={province} value={province}>
                    {province}
                  </option>
                ))}
              </select>
              <ChevronsUpDown className="pointer-events-none absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 text-[#464554]" />
            </div>
            <div className="relative min-w-0 xl:w-52">
              <select
                value={cityFilter}
                onChange={(e) => {
                  setCityFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by city"
                className={`h-10 w-full appearance-none rounded-lg border bg-[#f2f3ff] px-2.5 pr-8 text-xs sm:text-sm text-[#131b2e] transition-colors focus:bg-white focus:outline-none focus:ring-2 focus:ring-[var(--theme-color)] ${
                  cityFilter
                    ? "border-[var(--theme-color)] font-semibold text-[var(--theme-color)] ring-1 ring-[var(--theme-color)]/25"
                    : "border-transparent"
                }`}
              >
                <option value="">All Cities</option>
                {cityOptions.map((city) => (
                  <option key={city} value={city}>
                    {city}
                  </option>
                ))}
              </select>
              <ChevronsUpDown className="pointer-events-none absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 text-[#464554]" />
            </div>
            <div className="relative min-w-0 xl:hidden">
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by status"
                className={`h-10 w-full appearance-none rounded-lg border bg-[#f2f3ff] px-2.5 pr-8 text-xs sm:text-sm text-[#131b2e] transition-colors focus:bg-white focus:outline-none focus:ring-2 focus:ring-[var(--theme-color)] ${
                  statusFilter
                    ? "border-[var(--theme-color)] font-semibold text-[var(--theme-color)] ring-1 ring-[var(--theme-color)]/25"
                    : "border-transparent"
                }`}
              >
                {statusPills.map((pill) => (
                  <option key={pill.label} value={pill.value}>
                    {pill.label}
                  </option>
                ))}
              </select>
              <ChevronsUpDown className="pointer-events-none absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 text-[#464554]" />
            </div>
          </div>

          <div className="hidden xl:flex flex-1 items-center gap-1.5 overflow-x-auto rounded-xl bg-[#f2f3ff] p-1">
            {statusPills.map((pill) => {
              const isSelected = statusFilter === pill.value;
              return (
                <button
                  key={pill.label}
                  type="button"
                  onClick={() => {
                    setStatusFilter(pill.value);
                    setPage(1);
                  }}
                  className={`shrink-0 whitespace-nowrap rounded-lg px-4 py-1.5 text-[13px] transition-all ${
                    isSelected
                      ? "sidebar-tab-active bg-[var(--theme-color)] font-semibold text-white shadow-sm"
                      : "text-[#464554] hover:bg-white/80 hover:text-[#131b2e]"
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="flex flex-col overflow-hidden rounded-xl bg-white shadow-sm">
        <div className="overflow-x-auto">
          {showSitesSkeleton ? (
            <div className="p-4">
              <TableSkeleton rows={5} />
            </div>
          ) : pagedSites.length > 0 ? (
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="bg-[#f2f3ff] text-[#464554]">
                  <th className="px-6 py-3.5 text-[10px] font-bold uppercase tracking-wider">
                    <span className="inline-flex items-center gap-1">
                      {t("name")}
                      <ChevronsUpDown className="h-3.5 w-3.5" />
                    </span>
                  </th>
                  <th className="px-4 py-3.5 text-[10px] font-bold uppercase tracking-wider">
                    {t("client")}
                  </th>
                  <th className="hidden px-4 py-3.5 text-[10px] font-bold uppercase tracking-wider md:table-cell">
                    {t("city")}
                  </th>
                  <th className="hidden px-4 py-3.5 text-[10px] font-bold uppercase tracking-wider md:table-cell">
                    {t("province")}
                  </th>
                  <th className="hidden px-4 py-3.5 text-[10px] font-bold uppercase tracking-wider md:table-cell">
                    {t("plot_size")}
                  </th>
                  <th className="px-4 py-3.5 text-[10px] font-bold uppercase tracking-wider">
                    {t("status")}
                  </th>
                  {canManageSites ? (
                    <th className="px-6 py-3.5 text-right text-[10px] font-bold uppercase tracking-wider">
                      {t("action")}
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody className="text-sm text-[#131b2e]">
                {pagedSites.map((site) => {
                  const normalized = normalizeSiteStatus(site?.status);
                  const dotClass =
                    STATUS_DOT[String(site?.status || "").toLowerCase()] ||
                    STATUS_DOT[normalized] ||
                    "bg-slate-400";
                  return (
                    <tr
                      key={site?.id}
                      className="group cursor-pointer transition-colors hover:bg-[#f2f3ff]/60"
                      onClick={() => handleOpenViewModal(site)}
                    >
                      <td className="px-6 py-4 text-base font-semibold text-[#131b2e]">
                        <div className="flex items-center gap-2">
                          <span
                            className={`h-2 w-2 rounded-full ${dotClass}`}
                          />
                          <span>{site?.name || "—"}</span>
                        </div>
                      </td>
                      <td className="px-4 py-4 text-[#464554]">
                        {site?.client_name || "—"}
                      </td>
                      <td className="hidden px-4 py-4 text-[#464554] md:table-cell">
                        {site?.city || "—"}
                      </td>
                      <td className="hidden px-4 py-4 text-[#464554] md:table-cell">
                        {site?.province || "—"}
                      </td>
                      <td className="hidden px-4 py-4 font-mono text-xs text-[#464554] md:table-cell">
                        {site?.plot_size || "—"}
                      </td>
                      <td
                        className="px-4 py-4"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {role === "super_admin" || role === "admin" ? (
                          <div className="relative inline-block">
                            <select
                              value={normalized}
                              onChange={(e) =>
                                handleStatusUpdateFromTable(
                                  site,
                                  e.target.value,
                                )
                              }
                              className={`inline-flex appearance-none rounded-lg py-1.5 pl-3 pr-8 text-[13px] font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-[var(--theme-color)]/30 ${getStatusButtonClass(
                                normalized,
                              )}`}
                            >
                              <option value="data uploading">
                                Data Uploading
                              </option>
                              <option value="in-progress">In Progress</option>
                              <option value="completed">Completed</option>
                            </select>
                            <ChevronsUpDown className="pointer-events-none absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 opacity-70" />
                          </div>
                        ) : (
                          <span
                            className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-[13px] font-medium ${getStatusButtonClass(
                              normalized,
                            )}`}
                          >
                            <span
                              className={`h-2 w-2 rounded-full ${
                                normalized === "data uploading"
                                  ? "animate-pulse bg-amber-500"
                                  : dotClass
                              }`}
                            />
                            {getStatusLabel(site?.status)}
                          </span>
                        )}
                      </td>
                      {canManageSites ? (
                        <td
                          className="px-6 py-4 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1 opacity-80 transition-opacity group-hover:opacity-100">
                            <button
                              type="button"
                              onClick={() => handleOpenModal(site)}
                              className="rounded-lg p-1.5 text-[#464554] transition-colors hover:bg-[var(--theme-color)]/10 hover:text-[var(--theme-color)]"
                              title={`Edit ${site?.name || "site"}`}
                            >
                              <CiEdit className="h-5 w-5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openDeleteModal(site)}
                              className="rounded-lg p-1.5 text-[#ba1a1a] transition-colors hover:bg-[#ffdad6]/40"
                              title="Delete Site"
                            >
                              <Trash2 className="h-5 w-5" />
                            </button>
                          </div>
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <div className="p-8 text-center text-sm font-semibold text-[#464554]">
              No Data!
            </div>
          )}
        </div>

        <TablePagination
          page={safePage}
          totalPages={totalPages}
          onPageChange={setPage}
          fromRow={fromRow}
          toRow={toRow}
          total={totalRows}
          label="entries"
          pageSize={pageSize}
          onPageSizeChange={(size) => {
            setPageSize(Number(size) || 10);
            setPage(1);
          }}
        />
      </div>

      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#131b2e]/50 p-3 backdrop-blur-sm"
          onClick={handleCloseModal}
        >
          <div
            className="flex max-h-[92vh] w-full max-w-[820px] flex-col overflow-hidden rounded-2xl bg-white shadow-[0_24px_64px_rgba(19,27,46,0.22)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-[#e8eaf6] px-6 py-5">
              <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--theme-color)]/15 text-[var(--theme-color)]">
                  <ClipboardList className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-[22px] font-bold tracking-tight text-[#131b2e]">
                      {editingSiteId ? "Edit Site" : "Create New Site"}
                    </h2>
                    <span className="rounded-full bg-[var(--theme-color)]/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#2f2ebe]">
                      Phase 1 Setup
                    </span>
                  </div>
                  <p className="mt-1 text-[13px] text-[#767586]">
                    Configure project location, client details, timeline, and
                    site staff allocations.
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className="hidden rounded-md border border-[#c7c4d7]/60 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#767586] sm:inline">
                  ESC
                </span>
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="rounded-full p-2 text-[#767586] transition hover:bg-[#f2f3ff] hover:text-[#131b2e]"
                  title="Close"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <form
              onSubmit={handleSaveSite}
              className="flex min-h-0 flex-1 flex-col"
            >
              <div className="space-y-7 overflow-y-auto px-6 py-5">
                <section>
                  <ModalSectionHeader
                    step={1}
                    title="General & Location Specifications"
                    hint="* Required operational parameters"
                  />
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <IconField icon={Building2} label="Site Name" required>
                        <input
                          type="text"
                          name="site_name"
                          placeholder="Site Name"
                          value={formData.name || ""}
                          onChange={handleInputChange}
                          required
                          className={fieldWithIconClass}
                        />
                      </IconField>
                      <IconField icon={User} label="Client Name" required>
                        <input
                          type="text"
                          name="client_name"
                          placeholder="Client Name"
                          value={formData.client_name || ""}
                          onChange={handleInputChange}
                          required
                          className={fieldWithIconClass}
                        />
                      </IconField>
                    </div>

                    <IconField
                      icon={MapPin}
                      label="Full Physical Address"
                      required
                    >
                      <input
                        type="text"
                        name="address"
                        placeholder="Address"
                        value={formData.address || ""}
                        onChange={handleInputChange}
                        required
                        className={fieldWithIconClass}
                      />
                    </IconField>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <IconField
                        icon={MapPin}
                        label="Province / Territory"
                        required
                      >
                        <select
                          name="province"
                          value={formData.province || ""}
                          onChange={handleInputChange}
                          required
                          className={`${fieldWithIconClass} appearance-none pr-9`}
                        >
                          <option value="" disabled>
                            Select province
                          </option>
                          {formProvinceOptions.map((province) => (
                            <option key={province} value={province}>
                              {province}
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#767586]" />
                      </IconField>
                      <IconField icon={Building2} label="City" required>
                        <select
                          name="city"
                          value={formData.city || ""}
                          onChange={handleInputChange}
                          required
                          className={`${fieldWithIconClass} appearance-none pr-9`}
                        >
                          <option value="" disabled>
                            Select city
                          </option>
                          {formCityOptions.map((city) => (
                            <option key={city} value={city}>
                              {city}
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#767586]" />
                      </IconField>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <IconField icon={Ruler} label="Plot Size" required>
                        <select
                          name="plot_size"
                          value={formData.plot_size || ""}
                          onChange={handleInputChange}
                          required
                          className={`${fieldWithIconClass} appearance-none pr-9`}
                        >
                          <option value="" disabled>
                            Select plot size
                          </option>
                          {plotSizes.map((ps) => (
                            <option key={ps.id} value={ps.name}>
                              {ps.name}
                            </option>
                          ))}
                          {formData.plot_size &&
                          !plotSizes.some(
                            (ps) =>
                              String(ps.name || "").toLowerCase() ===
                              String(formData.plot_size || "").toLowerCase(),
                          ) ? (
                            <option value={formData.plot_size}>
                              {formData.plot_size}
                            </option>
                          ) : null}
                        </select>
                        <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#767586]" />
                      </IconField>
                      <IconField icon={Home} label="Covered Area">
                        <input
                          type="text"
                          name="covered_area"
                          placeholder="Covered Area"
                          value={formData.covered_area || ""}
                          onChange={handleInputChange}
                          className={fieldWithIconClass}
                        />
                      </IconField>
                    </div>

                    <IconField
                      icon={Globe}
                      label="Geo / Google Maps Coordinate URL"
                      trailing={
                        formData.location_url ? (
                          <a
                            href={formData.location_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--theme-color)] hover:underline"
                          >
                            Open Maps
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        ) : null
                      }
                    >
                        <input
                          type="text"
                          name="location_url"
                          placeholder="Google Maps URL"
                          value={formData.location_url || ""}
                          onChange={handleInputChange}
                          className={`${fieldWithIconClass} pr-[7.5rem]`}
                        />
                      {formData.location_url ? (
                        <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded-md bg-[#f2f3ff] px-2 py-1 text-[10px] font-semibold text-[#464554]">
                          Link set
                        </span>
                      ) : null}
                    </IconField>
                  </div>
                </section>

                {!editingSiteId && (
                  <section>
                    <ModalSectionHeader
                      step={2}
                      title="Client Opening Balance"
                      hint="Optional — per-company opening on Procure AR client"
                    />
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs text-[#767586]">
                          Total opening:{" "}
                          <span className="font-semibold text-[#131b2e]">
                            {openingBalanceTotal.toFixed(2)}
                          </span>
                          <span className="ml-1 text-[#767586]">(optional)</span>
                        </p>
                        <button
                          type="button"
                          className={addRowBtnClass}
                          onClick={() => {
                            const key = nextBalanceRowKey.current++;
                            setCompanyBalanceRows((rows) => [
                              ...rows,
                              { key, company_id: "", initial_balance: "0.00" },
                            ]);
                          }}
                        >
                          <Plus className="h-4 w-4" />
                          Add Company
                        </button>
                      </div>
                      {companyBalanceRows.map((row, index) => (
                        <div
                          key={row.key}
                          className="grid grid-cols-1 gap-3 rounded-xl border border-[#e8eaf6] bg-[#faf8ff] p-3 sm:grid-cols-[1fr_140px_auto]"
                        >
                          <div className="flex flex-col">
                            <label className={labelClass}>Company</label>
                            <select
                              value={row.company_id || ""}
                              onChange={(e) => {
                                const value = e.target.value;
                                setCompanyBalanceRows((rows) =>
                                  rows.map((r) =>
                                    r.key === row.key
                                      ? { ...r, company_id: value }
                                      : r,
                                  ),
                                );
                              }}
                              className={fieldClass}
                              data-testid={`site-company-balance-${index}`}
                            >
                              <option value="">
                                Select company (optional)
                              </option>
                              {companiesList.map((c) => (
                                <option
                                  key={c.id}
                                  value={c.id}
                                  disabled={
                                    usedCompanyIds.has(c.id) &&
                                    row.company_id !== c.id
                                  }
                                >
                                  {c.company_name}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="flex flex-col">
                            <label className={labelClass}>Initial Balance</label>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              placeholder="0.00"
                              value={row.initial_balance}
                              onChange={(e) => {
                                const value = e.target.value;
                                setCompanyBalanceRows((rows) =>
                                  rows.map((r) =>
                                    r.key === row.key
                                      ? { ...r, initial_balance: value }
                                      : r,
                                  ),
                                );
                              }}
                              className={fieldClass}
                              data-testid={`site-company-balance-amount-${index}`}
                            />
                          </div>
                          <div className="flex items-end">
                            <button
                              type="button"
                              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#e8eaf6] text-[#767586] hover:bg-white hover:text-red-600"
                              disabled={companyBalanceRows.length <= 1}
                              onClick={() =>
                                setCompanyBalanceRows((rows) =>
                                  rows.filter((r) => r.key !== row.key),
                                )
                              }
                              aria-label="Remove company balance"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                <section>
                  <ModalSectionHeader
                    step={editingSiteId ? 2 : 3}
                    title="Timeline & Representative"
                    hint="Project milestones & contact"
                  />
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <IconField icon={User} label="Marketing Lead / BD Rep">
                        <input
                          type="text"
                          name="marketing_person_name"
                          placeholder="Marketing Lead Name"
                          value={formData.marketing_person_name || ""}
                          onChange={handleInputChange}
                          className={fieldWithIconClass}
                        />
                      </IconField>
                      <IconField icon={Phone} label="Rep Direct Phone / Mobile">
                        <input
                          type="text"
                          name="marketing_person_phone"
                          placeholder="Phone Number"
                          value={formData.marketing_person_phone || ""}
                          onChange={handleInputChange}
                          className={fieldWithIconClass}
                        />
                      </IconField>
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <IconField
                        icon={Calendar}
                        label="Planned Mobilization Date"
                      >
                        <input
                          type="date"
                          name="start_date"
                          value={formData.start_date || ""}
                          onChange={handleInputChange}
                          className={`${fieldWithIconClass} pr-3`}
                        />
                      </IconField>
                      <IconField
                        icon={Calendar}
                        label="Estimated Handover Target"
                      >
                        <input
                          type="date"
                          name="end_date"
                          value={formData.end_date || ""}
                          onChange={handleInputChange}
                          className={`${fieldWithIconClass} pr-3`}
                        />
                      </IconField>
                    </div>
                  </div>
                </section>

                <section>
                  <ModalSectionHeader
                    step={editingSiteId ? 3 : 4}
                    title="Team & Stakeholder Allocation"
                    hint="Multi-disciplinary crew assignment"
                  />

                  <div className="space-y-5">
                    <div>
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <h4 className="text-sm font-semibold text-[#131b2e]">
                            Site Supervisors
                          </h4>
                          <span className="rounded-md bg-[#f2f3ff] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#464554]">
                            Field Operations
                          </span>
                        </div>
                        <button
                          type="button"
                          className={addRowBtnClass}
                          onClick={() =>
                            setFormData({
                              ...formData,
                              supervisors: [
                                ...formData.supervisors,
                                { status: "active", ids: "" },
                              ],
                            })
                          }
                        >
                          <Plus className="h-4 w-4" />
                          Add Supervisor
                        </button>
                      </div>
                      {formData?.supervisors?.map((sup, index) => (
                        <div
                          key={index}
                          className="mb-3 grid grid-cols-1 gap-3 rounded-xl border border-[#e8eaf6] bg-[#faf8ff] p-3 last:mb-0 sm:grid-cols-[1fr_1fr_auto]"
                        >
                          <div className="flex flex-col">
                            <label className={labelClass}>
                              {t("select_supervisor")}
                            </label>
                            <select
                              value={sup.ids || ""}
                              onChange={(e) => {
                                const updated = [...formData.supervisors];
                                updated[index].ids = e.target.value;
                                setFormData({
                                  ...formData,
                                  supervisors: updated,
                                });
                              }}
                              className={fieldClass}
                            >
                              <option value="">
                                {t("select_supervisor")}
                              </option>
                              {users
                                ?.filter(
                                  (u) =>
                                    String(u?.role || "").toLowerCase() ===
                                      "supervisor" ||
                                    String(u?.role || "").toLowerCase() ===
                                      "site supervisor",
                                )
                                .map((userOption) => (
                                  <option
                                    key={userOption.id}
                                    value={userOption.id}
                                  >
                                    {userOption.name} (
                                    {Number(
                                      userOption?.assignedSiteCount || 0,
                                    )}
                                    )
                                  </option>
                                ))}
                            </select>
                          </div>
                          <div className="flex flex-col">
                            <label className={labelClass}>{t("status")}</label>
                            <select
                              value={sup.status}
                              onChange={(e) => {
                                const updated = [...formData.supervisors];
                                updated[index].status = e.target.value;
                                setFormData({
                                  ...formData,
                                  supervisors: updated,
                                });
                              }}
                              className={fieldClass}
                            >
                              <option value="active">{t("active")}</option>
                              <option value="inactive">{t("inactive")}</option>
                            </select>
                          </div>
                          {formData.supervisors.length > 1 ? (
                            <button
                              type="button"
                              onClick={() => {
                                const updated = formData.supervisors.filter(
                                  (_, i) => i !== index,
                                );
                                setFormData({
                                  ...formData,
                                  supervisors: updated,
                                });
                              }}
                              className={`${removeRowBtnClass} self-end`}
                              title="Remove"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          ) : (
                            <div className="hidden sm:block" />
                          )}
                        </div>
                      ))}
                    </div>

                    <div>
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <h4 className="text-sm font-semibold text-[#131b2e]">
                            Senior Engineers
                          </h4>
                          <span className="rounded-md bg-[#f2f3ff] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#464554]">
                            Technical
                          </span>
                        </div>
                        <button
                          type="button"
                          className={addRowBtnClass}
                          onClick={() =>
                            setFormData({
                              ...formData,
                              seniorEngineers: [
                                ...formData.seniorEngineers,
                                { status: "active", ids: "" },
                              ],
                            })
                          }
                        >
                          <Plus className="h-4 w-4" />
                          Add Senior Engineer
                        </button>
                      </div>
                      {formData?.seniorEngineers?.map((senior, index) => (
                        <div
                          key={index}
                          className="mb-3 grid grid-cols-1 gap-3 rounded-xl border border-[#e8eaf6] bg-[#faf8ff] p-3 last:mb-0 sm:grid-cols-[1fr_1fr_auto]"
                        >
                          <div className="flex flex-col">
                            <label className={labelClass}>
                              {t("select_senior_engineer")}
                            </label>
                            <select
                              value={senior.ids || ""}
                              onChange={(e) => {
                                const updated = [
                                  ...formData.seniorEngineers,
                                ];
                                updated[index].ids = e.target.value;
                                setFormData({
                                  ...formData,
                                  seniorEngineers: updated,
                                });
                              }}
                              className={fieldClass}
                            >
                              <option value="">
                                {t("select_senior_engineer")}
                              </option>
                              {users
                                ?.filter((u) => u?.role === "sr_engineer")
                                .map((userOption) => (
                                  <option
                                    key={userOption.id}
                                    value={userOption.id}
                                  >
                                    {userOption.name} (
                                    {Number(
                                      userOption?.assignedSiteCount || 0,
                                    )}
                                    )
                                  </option>
                                ))}
                            </select>
                          </div>
                          <div className="flex flex-col">
                            <label className={labelClass}>{t("status")}</label>
                            <select
                              value={senior.status}
                              onChange={(e) => {
                                const updated = [
                                  ...formData.seniorEngineers,
                                ];
                                updated[index].status = e.target.value;
                                setFormData({
                                  ...formData,
                                  seniorEngineers: updated,
                                });
                              }}
                              className={fieldClass}
                            >
                              <option value="active">{t("active")}</option>
                              <option value="inactive">{t("inactive")}</option>
                            </select>
                          </div>
                          {formData.seniorEngineers.length > 1 ? (
                            <button
                              type="button"
                              onClick={() => {
                                const updated =
                                  formData.seniorEngineers.filter(
                                    (_, i) => i !== index,
                                  );
                                setFormData({
                                  ...formData,
                                  seniorEngineers: updated,
                                });
                              }}
                              className={`${removeRowBtnClass} self-end`}
                              title="Remove"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          ) : (
                            <div className="hidden sm:block" />
                          )}
                        </div>
                      ))}
                    </div>

                    <p className="mt-3 text-xs text-[#464554]">
                      Purchasers are not assigned per site. They are scoped by
                      company and products in Procure and can serve all sites.
                    </p>
                  </div>
                </section>
              </div>

              <div className="flex items-center justify-between gap-3 border-t border-[#e8eaf6] bg-white px-6 py-4">
                <span className="hidden text-[12px] text-[#767586] sm:inline">
                  ESC to discard changes
                </span>
                <div className="ml-auto flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCloseModal}
                    className="rounded-lg border border-[#c7c4d7] bg-white px-4 py-2.5 text-[13px] font-medium text-[#464554] transition hover:bg-[#f2f3ff]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--theme-color)] px-5 py-2.5 text-[13px] font-semibold text-white shadow-md transition hover:opacity-90 disabled:opacity-60"
                  >
                    {isSubmitting ? (
                      <span className="flex items-center justify-center">
                        <svg
                          className="-ml-1 mr-2 h-4 w-4 animate-spin text-white"
                          xmlns="http://www.w3.org/2000/svg"
                          fill="none"
                          viewBox="0 0 24 24"
                        >
                          <circle
                            className="opacity-25"
                            cx="12"
                            cy="12"
                            r="10"
                            stroke="currentColor"
                            strokeWidth="4"
                          ></circle>
                          <path
                            className="opacity-75"
                            fill="currentColor"
                            d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                          ></path>
                        </svg>
                        {t("saving...")}
                      </span>
                    ) : (
                      <>
                        <Rocket className="h-4 w-4" />
                        {editingSiteId
                          ? "Save Changes"
                          : "Save & Deploy Site"}
                      </>
                    )}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
      {isInfoModalOpen && selectedSiteInfo && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#131b2e]/45 p-3 backdrop-blur-sm"
          onClick={() => setIsInfoModalOpen(false)}
        >
          <div
            className="flex max-h-[90vh] w-full max-w-[760px] flex-col overflow-hidden rounded-xl bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#c7c4d7]/40 bg-[#f2f3ff] px-5 py-4">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--theme-color)]">
                  Site Details
                </p>
                <h2 className="text-xl font-semibold tracking-tight text-[#131b2e]">
                  {selectedSiteInfo?.name || "Site Information"}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIsInfoModalOpen(false)}
                className="rounded-lg p-2 text-[#464554] transition hover:bg-white hover:text-[#131b2e]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 overflow-y-auto p-5 text-sm sm:grid-cols-2">
              {[
                ["Site Name", selectedSiteInfo?.name],
                ["Status", selectedSiteInfo?.status],
                ["Client Name", selectedSiteInfo?.client_name],
                ["Address", selectedSiteInfo?.address],
                ["City", selectedSiteInfo?.city],
                ["Province", selectedSiteInfo?.province],
                ["Plot Size", selectedSiteInfo?.plot_size],
                ["Covered Area", selectedSiteInfo?.coveredArea],
                ["Location URL", selectedSiteInfo?.locationUrl],
                ["Current Stage", selectedSiteInfo?.currentStage],
                ["Marketing Person", selectedSiteInfo?.marketingPersonName],
                ["Marketing Phone", selectedSiteInfo?.marketingPersonPhone],
                ["Start Date", formatSiteDate(selectedSiteInfo?.startDate)],
                ["End Date", formatSiteDate(selectedSiteInfo?.endDate)],
              ].map(([label, value]) => (
                <div
                  key={label}
                  className="rounded-lg bg-[#f2f3ff] px-3 py-2.5"
                >
                  <div className={labelClass}>{label}</div>
                  <div className="mt-1 font-medium text-[#131b2e]">
                    {value || "-"}
                  </div>
                </div>
              ))}
              <div className="rounded-lg bg-[#f2f3ff] px-3 py-2.5 sm:col-span-2">
                <div className={labelClass}>Supervisors</div>
                <div className="mt-1 font-medium text-[#131b2e]">
                  {getRoleNames(selectedSiteInfo?.supervisors).join(", ") ||
                    "-"}
                </div>
              </div>
              <div className="rounded-lg bg-[#f2f3ff] px-3 py-2.5 sm:col-span-2">
                <div className={labelClass}>Senior Engineers</div>
                <div className="mt-1 font-medium text-[#131b2e]">
                  {getRoleNames(selectedSiteInfo?.seniorEngineers).join(
                    ", ",
                  ) || "-"}
                </div>
              </div>
              <div className="rounded-lg bg-[#f2f3ff] px-3 py-2.5 sm:col-span-2">
                <div className={labelClass}>Purchasers</div>
                <div className="mt-1 text-sm font-medium text-[#464554]">
                  Company-scoped in Procure (not assigned to this site)
                </div>
              </div>
            </div>
            <div className="flex justify-end border-t border-[#c7c4d7]/40 bg-[#f2f3ff] px-5 py-4">
              <button
                type="button"
                onClick={() => setIsInfoModalOpen(false)}
                className="rounded-lg bg-[var(--theme-color)] px-4 py-2.5 text-[13px] font-semibold text-white shadow-md transition hover:opacity-90"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
      <DeleteModal
        isOpen={isDeleteOpen}
        onClose={() => setIsDeleteOpen(false)}
        onConfirm={() => handleDeleteSite(selectedUserId)}
      />
    </div>
  );
};
