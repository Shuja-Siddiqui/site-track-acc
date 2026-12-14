import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getAllSites } from "../api/site";
import { getPlotSizes } from "../api/stage";
import Tabel from "../components/tabel/Tabel";
import { useTranslation } from "react-i18next";
import { useDispatch } from "react-redux";
import {
  BadgeCheck,
  Building2,
  Hammer,
  Radio,
  TrendingUp,
} from "lucide-react";
import { hideLoader } from "../redux/loaderSlice";
import { clearSiteName } from "../redux/siteSlice";
import { useActiveSite } from "@/contexts/active-site-context";
import { RefreshWithHelp } from "../components/RefreshWithHelp";
import { joinSocketRooms, matchesDbChange, onDbChange } from "../lib/socketClient";
import { PAGE_POLL_MS } from "../hooks/useLiveTableUpdates";
import { AnimatedMetricCard } from "../components/cards/AnimatedMetricCard";
import { Breadcrumbs } from "../components/Breadcrumbs";
import { createCacheFirstSession } from "../utils/cacheFirstSession";
import { CACHE_NS, invalidateSiteListCaches } from "../utils/dataCache";
import {
  PAKISTAN_CITIES,
  PAKISTAN_PROVINCES,
} from "../constants/pakistanLocations";

const DEFAULT_PAGE_SIZE = 10;
const sitesSession = createCacheFirstSession(CACHE_NS.SITES);
const plotSizesSession = createCacheFirstSession(CACHE_NS.DROPDOWN_PLOT_SIZES, {
  ttlMs: 10 * 60 * 1000,
});

const FALLBACK_PLOT_SIZE_NAMES = [
  "1 Marla",
  "3 Marla",
  "5 Marla",
  "10 Marla",
  "15 Marla",
  "1 Kanal",
  "Other",
];

export const Sites = () => {
  const token = localStorage.getItem("token");
  const dispatch = useDispatch();
  const { clearActiveSite } = useActiveSite();
  const [sites, setSites] = useState([]);
  const [isSitesLoading, setIsSitesLoading] = useState(true);
  const [isSitesRefreshing, setIsSitesRefreshing] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [cityFilter, setCityFilter] = useState("");
  const [provinceFilter, setProvinceFilter] = useState("");
  const [plotSizeFilter, setPlotSizeFilter] = useState("");
  const [pagination, setPagination] = useState({
    page: 1,
    limit: DEFAULT_PAGE_SIZE,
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
  const [plotSizeOptions, setPlotSizeOptions] = useState([]);
  const { t } = useTranslation();
  const realtimeRefetchTimeoutRef = useRef(null);
  const pollingIntervalRef = useRef(null);
  const schedulePollingRef = useRef(() => {});
  const filtersRef = useRef({});
  const realtimeSitesTable =
    process.env.REACT_APP_SUPABASE_SITES_TABLE || "Site";
  const activePollMs = PAGE_POLL_MS;
  const backgroundPollMs = PAGE_POLL_MS;

  const filterOptions = useMemo(
    () => ({
      cities: PAKISTAN_CITIES,
      provinces: PAKISTAN_PROVINCES,
      plotSizes: plotSizeOptions,
    }),
    [plotSizeOptions],
  );

  useEffect(() => {
    dispatch(clearSiteName());
    clearActiveSite();
  }, [dispatch, clearActiveSite]);

  const fetchPlotSizes = useCallback(async (force = false) => {
    await plotSizesSession.run({
      keyParts: { all: 1 },
      force,
      silent: true,
      apply: (list) => {
        const names = (Array.isArray(list) ? list : [])
          .map((row) => String(row?.name || row || "").trim())
          .filter(Boolean);
        setPlotSizeOptions(names.length ? names : FALLBACK_PLOT_SIZE_NAMES);
      },
      fetcher: async ({ signal }) => {
        const res = await getPlotSizes(token, { signal });
        const list = Array.isArray(res?.data)
          ? res.data
          : Array.isArray(res?.data?.data)
            ? res.data.data
            : [];
        if (!(res?.status === 200 || list.length > 0)) {
          return FALLBACK_PLOT_SIZE_NAMES.map((name, i) => ({
            id: `fallback-${i}`,
            name,
            sortOrder: i + 1,
          }));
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
        setPlotSizeOptions(FALLBACK_PLOT_SIZE_NAMES);
      },
    });
  }, [token]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchTerm.trim());
      setPage(1);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [searchTerm]);

  useEffect(() => {
    filtersRef.current = {
      page,
      pageSize,
      debouncedSearch,
      statusFilter,
      cityFilter,
      provinceFilter,
      plotSizeFilter,
    };
  }, [
    page,
    pageSize,
    debouncedSearch,
    statusFilter,
    cityFilter,
    provinceFilter,
    plotSizeFilter,
  ]);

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
        city: current.cityFilter || "",
        province: current.provinceFilter || "",
        plotSize: current.plotSizeFilter || "",
      };

      dispatch(hideLoader());

      await sitesSession.run({
        keyParts,
        silent,
        force,
        setLoading: setIsSitesLoading,
        apply: (data) => applySitesPageData(data, current),
        onError: (error) => {
          console.error("Failed to fetch sites:", error);
          if (!sitesSession.getCached(keyParts)) setSites([]);
        },
        fetcher: async ({ signal }) => {
          const params = {
            page: current.page,
            limit: current.pageSize,
          };
          if (current.debouncedSearch) params.search = current.debouncedSearch;
          if (current.statusFilter) params.status = current.statusFilter;
          if (current.cityFilter) params.city = current.cityFilter;
          if (current.provinceFilter) params.province = current.provinceFilter;
          if (current.plotSizeFilter) params.plot_size = current.plotSizeFilter;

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
    if (isSitesRefreshing) return;
    setIsSitesRefreshing(true);
    try {
      invalidateSiteListCaches();
      await fetchSites({ silent: true, force: true });
      schedulePollingRef.current?.();
    } finally {
      setIsSitesRefreshing(false);
    }
  };

  useEffect(() => {
    fetchPlotSizes();
  }, [fetchPlotSizes]);

  useEffect(() => {
    fetchSites();
  }, [
    fetchSites,
    page,
    pageSize,
    debouncedSearch,
    statusFilter,
    cityFilter,
    provinceFilter,
    plotSizeFilter,
  ]);

  useEffect(() => {
    const watches = [{ table: realtimeSitesTable }];
    joinSocketRooms([`table:${realtimeSitesTable}`]);

    const triggerRealtimeRefresh = () => {
      if (realtimeRefetchTimeoutRef.current) {
        clearTimeout(realtimeRefetchTimeoutRef.current);
      }
      realtimeRefetchTimeoutRef.current = setTimeout(() => {
        invalidateSiteListCaches();
        fetchSites({ silent: true, force: true });
        schedulePollingRef.current?.();
      }, 350);
    };

    const unsubscribe = onDbChange((payload) => {
      if (matchesDbChange(payload, watches)) triggerRealtimeRefresh();
    });

    return () => {
      if (realtimeRefetchTimeoutRef.current) {
        clearTimeout(realtimeRefetchTimeoutRef.current);
      }
      unsubscribe();
    };
  }, [token, realtimeSitesTable, fetchSites]);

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
  }, [token, fetchSites]);

  const totalCount = statusCounts.all || 0;
  const uploadingCount = statusCounts.uploading || 0;
  const inProgressCount = statusCounts.inProgress || 0;
  const completeCount = statusCounts.completed || 0;
  const uploadingShare =
    totalCount > 0 ? Math.round((uploadingCount / totalCount) * 100) : 0;
  const inProgressShare =
    totalCount > 0 ? Math.round((inProgressCount / totalCount) * 100) : 0;

  const resetFilters = () => {
    setSearchTerm("");
    setDebouncedSearch("");
    setStatusFilter("");
    setCityFilter("");
    setProvinceFilter("");
    setPlotSizeFilter("");
    setPage(1);
  };

  return (
    <div className="flex min-h-full flex-col gap-6 bg-slate-50 px-4 py-6 lg:px-8">
      <section className="flex flex-col gap-2 sm:gap-3">
        <Breadcrumbs
          items={[
            { label: "Home", to: "/" },
            { label: "Sites" },
          ]}
        />
        <div className="flex items-center justify-between gap-3">
          <h1 className="min-w-0 truncate text-2xl font-extrabold tracking-tight text-slate-900">
            {t("All Sites ")}
          </h1>
          <div className="flex shrink-0 items-center gap-2.5">
            <RefreshWithHelp
              onRefresh={handleRefreshSites}
              isRefreshing={isSitesRefreshing}
              helpMessage="The data updates automatically every 2 minutes. You can also click Refresh anytime to get the latest updates."
            />
          </div>
        </div>
        <p className="text-xs text-slate-500">
          Manage multi-regional construction sites, client allocations, and
          deployment statuses.
        </p>
      </section>

      <section className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <AnimatedMetricCard
          title={t("total sites")}
          value={totalCount}
          icon={Building2}
          iconWrapClass="bg-[var(--theme-color)]/10 text-[var(--theme-color)]"
          mark="spark"
          animDelay="anim-delay-1"
          meta={
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700">
              <TrendingUp className="h-3 w-3" /> Site
            </span>
          }
          footer={
            <p className="text-[10px] text-slate-400 line-clamp-2 sm:text-xs">
              All active regional deployments
            </p>
          }
          isLoading={isSitesLoading && sites.length === 0}
          valueClassName="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900"
        />
        <AnimatedMetricCard
          title="Data Uploading"
          value={uploadingCount}
          icon={Radio}
          iconWrapClass="bg-amber-50 text-amber-600"
          mark="stream"
          animDelay="anim-delay-2"
          meta={
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
              {uploadingShare}% of site
            </span>
          }
          footer={
            <p className="text-[10px] text-slate-400 line-clamp-2 sm:text-xs">
              Sites still uploading project data
            </p>
          }
          isLoading={isSitesLoading && sites.length === 0}
          valueClassName="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900"
        />
        <AnimatedMetricCard
          title={t("In Progress sites")}
          value={inProgressCount}
          icon={Hammer}
          iconWrapClass="bg-blue-50 text-blue-600"
          mark="progress"
          animDelay="anim-delay-3"
          meta={
            <span className="text-xs font-medium text-slate-500">
              {inProgressShare}% operational
            </span>
          }
          footer={
            <p className="text-[10px] text-slate-400 line-clamp-2 sm:text-xs">
              Civil, structural, and masonry
            </p>
          }
          isLoading={isSitesLoading && sites.length === 0}
          valueClassName="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900"
        />
        <AnimatedMetricCard
          title={t("complete sites")}
          value={completeCount}
          icon={BadgeCheck}
          iconWrapClass="bg-emerald-50 text-emerald-600"
          mark="health"
          animDelay="anim-delay-4"
          meta={
            <span className="text-xs font-medium text-slate-400">
              Final handover
            </span>
          }
          footer={
            <p className="text-[10px] text-slate-400 line-clamp-2 sm:text-xs">
              Completed and certified sites
            </p>
          }
          isLoading={isSitesLoading && sites.length === 0}
          valueClassName="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900"
        />
      </section>

      <Tabel
        sites={sites}
        isLoading={isSitesLoading}
        searchTerm={searchTerm}
        onSearchChange={(value) => setSearchTerm(value)}
        statusFilter={statusFilter}
        onStatusFilterChange={(value) => {
          setStatusFilter(value);
          setPage(1);
        }}
        cityFilter={cityFilter}
        onCityFilterChange={(value) => {
          setCityFilter(value);
          setPage(1);
        }}
        provinceFilter={provinceFilter}
        onProvinceFilterChange={(value) => {
          setProvinceFilter(value);
          setPage(1);
        }}
        plotSizeFilter={plotSizeFilter}
        onPlotSizeFilterChange={(value) => {
          setPlotSizeFilter(value);
          setPage(1);
        }}
        filterOptions={filterOptions}
        statusCounts={statusCounts}
        pagination={pagination}
        pageSize={pageSize}
        onPageChange={setPage}
        onPageSizeChange={(size) => {
          setPageSize(size);
          setPage(1);
        }}
        onResetFilters={resetFilters}
        serverFiltered
      />
    </div>
  );
};
