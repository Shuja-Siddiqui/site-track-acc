import {
  ChevronsUpDown,
  FilterX,
  LayoutGrid,
  List,
  Search,
} from "lucide-react";
import { TabelRow } from "./TabelRow";
import { useTranslation } from "react-i18next";
import { useMemo, useState } from "react";
import { TableSkeleton } from "../TableSkeleton";
import { TablePagination } from "../TablePagination";

export default function Tabel({
  sites,
  isLoading = false,
  headerActions = null,
  searchTerm = "",
  onSearchChange,
  statusFilter = "",
  onStatusFilterChange,
  cityFilter = "",
  onCityFilterChange,
  provinceFilter = "",
  onProvinceFilterChange,
  plotSizeFilter = "",
  onPlotSizeFilterChange,
  filterOptions = { cities: [], provinces: [], plotSizes: [] },
  statusCounts = null,
  pagination = null,
  pageSize = 10,
  onPageChange,
  onPageSizeChange,
  onResetFilters,
  serverFiltered = false,
  showViewButton = true,
  renderStatus = null,
  renderActions = null,
  onRowClick = null,
  title = null,
}) {
  const { t } = useTranslation();
  const [localSearch, setLocalSearch] = useState("");
  const [localStatus, setLocalStatus] = useState("");
  const [localCity, setLocalCity] = useState("");
  const [localProvince, setLocalProvince] = useState("");
  const [localPlotSize, setLocalPlotSize] = useState("");
  const [viewMode, setViewMode] = useState("table");

  const isControlled = typeof onSearchChange === "function";
  const activeSearch = isControlled ? searchTerm : localSearch;
  const activeStatus = isControlled ? statusFilter : localStatus;
  const activeCity = isControlled ? cityFilter : localCity;
  const activeProvince = isControlled ? provinceFilter : localProvince;
  const activePlotSize = isControlled ? plotSizeFilter : localPlotSize;

  const setSearch = (value) => {
    if (isControlled) onSearchChange(value);
    else setLocalSearch(value);
  };
  const setStatus = (value) => {
    if (isControlled && onStatusFilterChange) onStatusFilterChange(value);
    else setLocalStatus(value);
  };
  const setCity = (value) => {
    if (isControlled && onCityFilterChange) onCityFilterChange(value);
    else setLocalCity(value);
  };
  const setProvince = (value) => {
    if (isControlled && onProvinceFilterChange) onProvinceFilterChange(value);
    else setLocalProvince(value);
  };
  const setPlotSize = (value) => {
    if (isControlled && onPlotSizeFilterChange) onPlotSizeFilterChange(value);
    else setLocalPlotSize(value);
  };

  const cityOptions = useMemo(() => {
    if (filterOptions?.cities?.length) return filterOptions.cities;
    return [
      ...new Set(
        (sites || [])
          .map((site) => String(site?.city || "").trim())
          .filter(Boolean),
      ),
    ].sort((a, b) => a.localeCompare(b));
  }, [filterOptions, sites]);

  const provinceOptions = useMemo(() => {
    if (filterOptions?.provinces?.length) return filterOptions.provinces;
    return [
      ...new Set(
        (sites || [])
          .map((site) => String(site?.province || "").trim())
          .filter(Boolean),
      ),
    ].sort((a, b) => a.localeCompare(b));
  }, [filterOptions, sites]);

  const plotSizeOptions = useMemo(() => {
    if (filterOptions?.plotSizes?.length) return filterOptions.plotSizes;
    return [
      ...new Set(
        (sites || [])
          .map((site) => String(site?.plot_size || "").trim())
          .filter(Boolean),
      ),
    ].sort((a, b) => a.localeCompare(b));
  }, [filterOptions, sites]);

  const computedStatusCounts = useMemo(() => {
    if (statusCounts) return statusCounts;
    const list = sites || [];
    return {
      all: list.length,
      uploading: list.filter((site) =>
        ["pending", "data uploading"].includes(
          String(site?.status || "").toLowerCase(),
        ),
      ).length,
      inProgress: list.filter((site) =>
        ["in-progress", "in progress"].includes(
          String(site?.status || "").toLowerCase(),
        ),
      ).length,
      completed: list.filter(
        (site) => String(site?.status || "").toLowerCase() === "completed",
      ).length,
    };
  }, [sites, statusCounts]);

  const filteredSites = useMemo(() => {
    if (serverFiltered) return sites || [];
    return (sites || []).filter((site) => {
      const query = String(activeSearch || "").trim().toLowerCase();
      const matchesSearch =
        query === "" ||
        String(site?.name || "").toLowerCase().includes(query) ||
        String(site?.client_name || "").toLowerCase().includes(query) ||
        String(site?.province || "").toLowerCase().includes(query) ||
        String(site?.city || "").toLowerCase().includes(query) ||
        String(site?.plot_size || "").toLowerCase().includes(query);
      const normalizedStatus = String(site?.status || "").toLowerCase();
      const matchesStatus =
        activeStatus === "" ||
        (activeStatus === "data uploading"
          ? ["pending", "data uploading"].includes(normalizedStatus)
          : normalizedStatus === activeStatus ||
            (activeStatus === "in-progress" &&
              normalizedStatus === "in progress"));
      const matchesCity =
        activeCity === "" ||
        String(site?.city || "").toLowerCase() === activeCity.toLowerCase();
      const matchesProvince =
        activeProvince === "" ||
        String(site?.province || "").toLowerCase() ===
          activeProvince.toLowerCase();
      const matchesPlotSize =
        activePlotSize === "" ||
        String(site?.plot_size || "").toLowerCase() ===
          activePlotSize.toLowerCase();
      return (
        matchesSearch &&
        matchesStatus &&
        matchesCity &&
        matchesProvince &&
        matchesPlotSize
      );
    });
  }, [
    sites,
    serverFiltered,
    activeSearch,
    activeStatus,
    activeCity,
    activeProvince,
    activePlotSize,
  ]);

  const resetFilters = () => {
    if (typeof onResetFilters === "function") {
      onResetFilters();
      return;
    }
    setSearch("");
    setStatus("");
    setCity("");
    setProvince("");
    setPlotSize("");
  };

  const statusTabs = [
    { label: `All (${computedStatusCounts.all || 0})`, value: "" },
    {
      label: `Data Uploading (${computedStatusCounts.uploading || 0})`,
      value: "data uploading",
    },
    {
      label: `In Progress (${computedStatusCounts.inProgress || 0})`,
      value: "in-progress",
    },
    {
      label: `Completed (${computedStatusCounts.completed || 0})`,
      value: "completed",
    },
  ];

  const currentPage = Number(pagination?.page || 1);
  const totalPages = Math.max(1, Number(pagination?.totalPages || 1));
  const totalRows = Number(
    pagination?.total != null ? pagination.total : filteredSites.length,
  );
  const fromRow = Number(
    pagination?.from != null
      ? pagination.from
      : filteredSites.length
        ? 1
        : 0,
  );
  const toRow = Number(
    pagination?.to != null ? pagination.to : filteredSites.length,
  );
  const hasActions =
    showViewButton || typeof renderActions === "function";

  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-100 p-5 md:flex-row md:items-center">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-base font-bold text-slate-900">
            {title || `${t("sites")} Directory`}
          </h2>
          <span className="inline-flex items-center rounded-full border border-[var(--theme-color)]/20 bg-[var(--theme-color)]/10 px-2.5 py-0.5 text-xs font-medium text-[var(--theme-color)]">
            {totalRows} {t("site_listed")}
          </span>
          {headerActions}
        </div>
        {/* Mobile: status select */}
        <select
          value={activeStatus}
          onChange={(e) => setStatus(e.target.value)}
          aria-label="Filter by status"
          className={`w-full rounded-lg border bg-white px-3 py-2 text-xs text-slate-700 focus:border-[var(--theme-color)] focus:outline-none focus:ring-1 focus:ring-[var(--theme-color)] md:hidden ${
            activeStatus
              ? "border-[var(--theme-color)] font-semibold text-[var(--theme-color)] ring-1 ring-[var(--theme-color)]/25"
              : "border-slate-200"
          }`}
        >
          {statusTabs.map((tab) => (
            <option key={tab.label} value={tab.value}>
              {tab.label}
            </option>
          ))}
        </select>

        {/* Desktop: status tabs */}
        <div className="hidden gap-1 rounded-lg bg-slate-100 p-1 text-xs font-semibold text-slate-600 md:inline-flex md:flex-wrap">
          {statusTabs.map((tab) => {
            const isSelected = activeStatus === tab.value;
            return (
              <button
                key={tab.label}
                type="button"
                onClick={() => setStatus(tab.value)}
                className={`shrink-0 rounded-md px-3 py-1.5 transition-all ${
                  isSelected
                    ? "sidebar-tab-active bg-white font-bold text-[var(--theme-color)] shadow-sm"
                    : "bg-transparent text-slate-600 hover:text-slate-900"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-3 border-b border-slate-200 bg-slate-50/50 p-3 sm:p-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={activeSearch}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search sites..."
            className={`w-full rounded-lg border bg-white py-2 pl-9 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-[var(--theme-color)] focus:outline-none focus:ring-1 focus:ring-[var(--theme-color)] ${
              activeSearch
                ? "border-[var(--theme-color)] ring-1 ring-[var(--theme-color)]/25"
                : "border-slate-200"
            }`}
          />
        </div>

        <div className="grid grid-cols-2 gap-2 md:grid-cols-12 md:gap-3 md:items-center">
          <div className="md:col-span-3">
            <select
              value={activeCity}
              onChange={(e) => setCity(e.target.value)}
              aria-label="Filter by city"
              className={`w-full rounded-lg border bg-white px-2.5 py-2 text-xs text-slate-700 focus:border-[var(--theme-color)] focus:outline-none focus:ring-1 focus:ring-[var(--theme-color)] ${
                activeCity
                  ? "border-[var(--theme-color)] font-semibold text-[var(--theme-color)] ring-1 ring-[var(--theme-color)]/25"
                  : "border-slate-200"
              }`}
            >
              <option value="">All Cities</option>
              {cityOptions.map((city) => (
                <option key={city} value={city}>
                  {city}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-3">
            <select
              value={activeProvince}
              onChange={(e) => setProvince(e.target.value)}
              aria-label="Filter by province"
              className={`w-full rounded-lg border bg-white px-2.5 py-2 text-xs text-slate-700 focus:border-[var(--theme-color)] focus:outline-none focus:ring-1 focus:ring-[var(--theme-color)] ${
                activeProvince
                  ? "border-[var(--theme-color)] font-semibold text-[var(--theme-color)] ring-1 ring-[var(--theme-color)]/25"
                  : "border-slate-200"
              }`}
            >
              <option value="">All Provinces</option>
              {provinceOptions.map((province) => (
                <option key={province} value={province}>
                  {province}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-3">
            <select
              value={activePlotSize}
              onChange={(e) => setPlotSize(e.target.value)}
              aria-label="Filter by plot size"
              className={`w-full rounded-lg border bg-white px-2.5 py-2 text-xs text-slate-700 focus:border-[var(--theme-color)] focus:outline-none focus:ring-1 focus:ring-[var(--theme-color)] ${
                activePlotSize
                  ? "border-[var(--theme-color)] font-semibold text-[var(--theme-color)] ring-1 ring-[var(--theme-color)]/25"
                  : "border-slate-200"
              }`}
            >
              <option value="">All Plot Sizes</option>
              {plotSizeOptions.map((plotSize) => (
                <option key={plotSize} value={plotSize}>
                  {plotSize}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center justify-end gap-2 md:col-span-3">
            <button
              type="button"
              onClick={resetFilters}
              title="Reset Filters"
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 md:flex-none"
            >
              <FilterX className="h-3.5 w-3.5" />
              Reset
            </button>
            <div className="flex items-center overflow-hidden rounded-lg border border-slate-200 bg-white p-0.5">
              <button
                type="button"
                title="Table View"
                onClick={() => setViewMode("table")}
                className={`rounded p-1.5 ${
                  viewMode === "table"
                    ? "sidebar-tab-active bg-[var(--theme-color)]/10 text-[var(--theme-color)]"
                    : "text-slate-400 hover:text-slate-700"
                }`}
              >
                <List className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Card Grid View"
                onClick={() => setViewMode("grid")}
                className={`rounded p-1.5 ${
                  viewMode === "grid"
                    ? "sidebar-tab-active bg-[var(--theme-color)]/10 text-[var(--theme-color)]"
                    : "text-slate-400 hover:text-slate-700"
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {isLoading ? (
        <div className="p-4">
          <TableSkeleton rows={5} />
        </div>
      ) : filteredSites.length > 0 ? (
        viewMode === "table" ? (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/75 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-3" scope="col">
                    <div className="group flex items-center gap-1.5">
                      <span>{t("name")}</span>
                      <ChevronsUpDown className="h-3.5 w-3.5 text-slate-300" />
                    </div>
                  </th>
                  <th className="px-4 py-3" scope="col">
                    <div className="group flex items-center gap-1.5">
                      <span>{t("client")}</span>
                      <ChevronsUpDown className="h-3.5 w-3.5 text-slate-300" />
                    </div>
                  </th>
                  <th className="hidden px-4 py-3 md:table-cell" scope="col">
                    {t("city")}
                  </th>
                  <th className="hidden px-4 py-3 md:table-cell" scope="col">
                    {t("province")}
                  </th>
                  <th className="hidden px-4 py-3 md:table-cell" scope="col">
                    {t("plot_size")}
                  </th>
                  <th className="hidden px-4 py-3 md:table-cell" scope="col">
                    {t("status")}
                  </th>
                  {hasActions ? (
                    <th className="px-4 py-3 text-right" scope="col">
                      {t("action")}
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredSites.map((booking, index) => (
                  <TabelRow
                    key={booking?.id || index}
                    booking={booking}
                    index={index}
                    viewMode="table"
                    showViewButton={showViewButton}
                    renderStatus={renderStatus}
                    renderActions={renderActions}
                    onRowClick={onRowClick}
                  />
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
            {filteredSites.map((booking, index) => (
              <TabelRow
                key={booking?.id || index}
                booking={booking}
                index={index}
                viewMode="grid"
                showViewButton={showViewButton}
                renderStatus={renderStatus}
                renderActions={renderActions}
                onRowClick={onRowClick}
              />
            ))}
          </div>
        )
      ) : (
        <div className="p-8 text-center text-sm font-semibold text-slate-500">
          Data not found
        </div>
      )}

      <TablePagination
        page={currentPage}
        totalPages={totalPages}
        onPageChange={onPageChange}
        fromRow={fromRow}
        toRow={toRow}
        total={totalRows}
        label="operational sites"
        pageSize={pageSize}
        onPageSizeChange={onPageSizeChange}
        className="border-t border-slate-200"
      />
    </section>
  );
}
