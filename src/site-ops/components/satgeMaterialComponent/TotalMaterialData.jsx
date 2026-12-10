import { t } from "i18next";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useSelector } from "react-redux";
import {
  Box,
  BrickWall,
  Check,
  Compass,
  Download,
  Grid3X3,
  Info,
  Package,
  Search,
} from "lucide-react";
import { getPaidProductsBySiteAndProduct } from "../../api/product";
import { getDailyUpdateHistoryBySite } from "../../api/dailyUpdate";
import { getContractorDataBySiteId } from "../../api/contractorData";
import {
  aggregateExtraMaterialsFromStages,
  canViewContractorsSection,
  sortContractorRows,
  sortMaterialTotalRows,
} from "./stageMaterialUtils";
import { useContractorDataRealtime } from "../../hooks/useContractorDataRealtime";
import { TableSkeleton } from "../TableSkeleton";

const getMaterialIcon = (name = "") => {
  const key = String(name).toLowerCase();
  if (key.includes("brick")) return BrickWall;
  if (key.includes("cement")) return Compass;
  if (key.includes("sand") || key.includes("crush")) return Grid3X3;
  if (key.includes("steel") || key.includes("iron")) return Box;
  return Package;
};

const buildSku = (name = "", id) => {
  const abbr = String(name || "MAT")
    .replace(/[^a-zA-Z0-9]/g, "")
    .slice(0, 3)
    .toUpperCase() || "MAT";
  return `SKU: ${abbr}-${String(id || "00").padStart(2, "0")}`;
};

const thClass =
  "px-4 py-3 text-left text-[10px] font-bold uppercase tracking-wider text-slate-500 whitespace-nowrap";
const tdClass = "px-4 py-3.5 text-sm text-slate-600 whitespace-nowrap";

export const TotalMaterialData = ({
  selectedSite,
  totalMaterialData,
  stageMaterialData,
  isLoading = false,
}) => {
  const [materialTab, setMaterialTab] = useState("stage");
  const [filterTerm, setFilterTerm] = useState("");
  const {
    name,
    id: siteId,
  } = selectedSite || {};
  const token = localStorage.getItem("token");
  const materialDescriptions = useSelector((state) => state?.product?.list);
  const role = String(JSON.parse(localStorage.getItem("role")) || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_");
  const isSiteSupervisor =
    role === "site_supervisor" || role === "supervisor";
  const canViewAmount = role === "admin" || role === "super_admin";
  const canViewContractors = canViewContractorsSection(role);
  const canViewContractorAmount = canViewContractors;

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [paidBillProducts, setPaidBillProducts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [latestDailyUsedByProduct, setLatestDailyUsedByProduct] = useState({});
  const [contractorRows, setContractorRows] = useState([]);
  const [isContractorLoading, setIsContractorLoading] = useState(false);

  useEffect(() => {
    const fetchLatestDailyUsed = async () => {
      if (!siteId) {
        setLatestDailyUsedByProduct({});
        return;
      }
      try {
        const res = await getDailyUpdateHistoryBySite(siteId, token, 1);
        if (res?.status !== 200) {
          setLatestDailyUsedByProduct({});
          return;
        }
        const latestRecord = Array.isArray(res?.data) ? res.data[0] : null;
        const latestRows = Array.isArray(latestRecord?.rows)
          ? latestRecord.rows
          : [];
        const usedMap = latestRows.reduce((acc, row) => {
          const productKey = String(
            row?.productId ?? row?.product_id ?? "",
          ).trim();
          if (!productKey) return acc;
          const usedQty = parseFloat(row?.site_used_qty);
          acc[productKey] = Number.isFinite(usedQty) ? usedQty : 0;
          return acc;
        }, {});
        setLatestDailyUsedByProduct(usedMap);
      } catch (error) {
        console.error("Failed to fetch latest daily update history:", error);
        setLatestDailyUsedByProduct({});
      }
    };

    fetchLatestDailyUsed();
  }, [siteId, token]);

  const loadContractors = useCallback(
    async (options = {}) => {
      const { silent = false } = options;
      if (!siteId || materialTab !== "stage" || !canViewContractors) {
        setContractorRows([]);
        return;
      }
      if (!silent) {
        setIsContractorLoading(true);
      }
      try {
        const res = await getContractorDataBySiteId(siteId, token);
        const incomingRows = res?.data?.data;
        setContractorRows(
          Array.isArray(incomingRows)
            ? incomingRows.map((row, index) => ({
                id: Number(row?.id) || index + 1,
                name: String(row?.name || "").trim().toUpperCase(),
                price: row?.price ?? "",
              }))
            : [],
        );
      } catch (error) {
        console.error("Failed to fetch contractor data:", error);
        setContractorRows([]);
      } finally {
        if (!silent) {
          setIsContractorLoading(false);
        }
      }
    },
    [siteId, token, materialTab, canViewContractors],
  );

  useEffect(() => {
    loadContractors();
  }, [loadContractors]);

  useContractorDataRealtime({
    siteId,
    refresh: loadContractors,
    enabled: Boolean(siteId && materialTab === "stage" && canViewContractors),
    channelKey: "site-total-contractors",
  });

  const getProductDetailsById = (id) => {
    const product = materialDescriptions?.find((p) => p.id === id);
    return product
      ? { name: product.name, unit: product.unit }
      : { name: "", unit: "" };
  };

  const stageTotalRows = useMemo(
    () =>
      sortMaterialTotalRows(
        totalMaterialData?.data || [],
        materialDescriptions,
      ),
    [totalMaterialData, materialDescriptions],
  );
  const extraTotalRows = useMemo(
    () =>
      sortMaterialTotalRows(
        aggregateExtraMaterialsFromStages(stageMaterialData?.data || {}),
        materialDescriptions,
      ),
    [stageMaterialData, materialDescriptions],
  );
  const baseRows = materialTab === "extra" ? extraTotalRows : stageTotalRows;

  const displayedRows = useMemo(() => {
    const q = filterTerm.trim().toLowerCase();
    if (!q) return baseRows;
    return baseRows.filter((row) => {
      const product = getProductDetailsById(row.productId);
      return (
        String(product.name || "").toLowerCase().includes(q) ||
        String(product.unit || "").toLowerCase().includes(q)
      );
    });
  }, [baseRows, filterTerm, materialDescriptions]);

  const materialTotalAmount = useMemo(
    () =>
      displayedRows.reduce(
        (sum, row) => sum + (parseFloat(row?.amount) || 0),
        0,
      ),
    [displayedRows],
  );

  const sortedContractorRows = useMemo(
    () => sortContractorRows(contractorRows),
    [contractorRows],
  );

  const contractorTotalAmount = useMemo(
    () =>
      sortedContractorRows.reduce((sum, item) => {
        const parsed = parseFloat(item?.price);
        return sum + (Number.isFinite(parsed) ? parsed : 0);
      }, 0),
    [sortedContractorRows],
  );

  const stageCombinedTotalAmount = useMemo(
    () =>
      materialTotalAmount + (canViewContractors ? contractorTotalAmount : 0),
    [materialTotalAmount, contractorTotalAmount, canViewContractors],
  );

  const exportCsv = () => {
    const headers = [
      "Description",
      "Unit",
      !isSiteSupervisor ? "Estimated QTY" : null,
      "Delivered QTY",
      "Used Material",
      !isSiteSupervisor ? "Remaining Material" : null,
      canViewAmount ? "Amount" : null,
    ].filter(Boolean);

    const lines = displayedRows.map((material) => {
      const product = getProductDetailsById(material.productId);
      const totalQty = parseFloat(material.quantity) || 0;
      const usedQty =
        parseFloat(material.approved_qty ?? material.used_qty) || 0;
      const latestDailyUsedQty =
        materialTab === "stage"
          ? latestDailyUsedByProduct[
              String(material?.productId ?? "").trim()
            ] ?? 0
          : 0;
      const remainingQty = totalQty - usedQty;
      return [
        product.name,
        product.unit,
        !isSiteSupervisor ? totalQty : null,
        usedQty,
        latestDailyUsedQty,
        !isSiteSupervisor ? remainingQty : null,
        canViewAmount ? parseFloat(material?.amount || 0).toFixed(2) : null,
      ]
        .filter((v) => v !== null)
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(",");
    });

    const csv = [headers.join(","), ...lines].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${materialTab === "extra" ? "extra" : "stage"}-materials-${name || siteId}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleViewClick = async (productId) => {
    setIsModalOpen(true);
    setLoading(true);
    try {
      const res = await getPaidProductsBySiteAndProduct(
        siteId,
        productId,
        token,
      );
      setPaidBillProducts(res.data);
    } catch (error) {
      console.error("Error fetching paid bill products:", error);
    } finally {
      setLoading(false);
    }
  };

  const sectionTitle =
    materialTab === "extra" ? "Extra Total Material" : "Stage Total Materials";
  const sectionSubtitle =
    materialTab === "extra"
      ? `Extra allocations and non-standard purchases for ${name || "this site"}.`
      : `Master inventory ledger and approved allocations for ${name || "this site"} construction phases.`;

  const tabClass = (key) =>
    `rounded-xl px-4 py-2 text-xs font-semibold transition ${
      materialTab === key
        ? "sidebar-tab-active bg-[var(--theme-color)] text-white shadow-sm"
        : "bg-[var(--theme-color)]/10 text-[var(--theme-color)] hover:bg-[var(--theme-color)]/15"
    }`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setMaterialTab("stage")}
          className={tabClass("stage")}
        >
          Stage Total Materials
        </button>
        <button
          type="button"
          onClick={() => setMaterialTab("extra")}
          className={tabClass("extra")}
        >
          Extra Total Material
        </button>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
        <div className="flex flex-col gap-4 border-b border-slate-100 px-4 py-4 sm:flex-row sm:items-start sm:justify-between sm:px-5">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-bold text-slate-900">
                {sectionTitle}
              </h3>
              <span className="rounded-full border border-[var(--theme-color)]/20 bg-[var(--theme-color)]/10 px-2.5 py-0.5 text-[10px] font-semibold text-[var(--theme-color)]">
                Active Registry
              </span>
            </div>
            <p className="mt-1 max-w-xl text-xs text-slate-400">
              {sectionSubtitle}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={filterTerm}
                onChange={(e) => setFilterTerm(e.target.value)}
                placeholder="Filter materials..."
                className="w-44 rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs text-slate-700 outline-none transition focus:border-[var(--theme-color)] focus:bg-white focus:ring-1 focus:ring-[var(--theme-color)] sm:w-56"
              />
            </div>
            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          {isLoading && displayedRows.length === 0 ? (
            <TableSkeleton rows={5} />
          ) : displayedRows.length > 0 ? (
            <table className="w-full min-w-[720px] border-collapse">
              <thead>
                <tr className="bg-slate-50/90">
                  <th className={thClass}>{t("description")}</th>
                  <th className={`${thClass} text-center`}>{t("unit")}</th>
                  {!isSiteSupervisor && (
                    <th className={`${thClass} text-center`}>
                      Estimated QTY
                    </th>
                  )}
                  <th className={`${thClass} text-center`}>
                    Delivered QTY
                  </th>
                  <th className={`${thClass} text-center`}>Used Material</th>
                  {!isSiteSupervisor && (
                    <th className={`${thClass} text-center`}>
                      {t("remaining_material")}
                    </th>
                  )}
                  {canViewAmount && (
                    <th className={`${thClass} text-right`}>{t("Amount")}</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {displayedRows.map((material, index) => {
                  const product = getProductDetailsById(material.productId);
                  const Icon = getMaterialIcon(product.name);
                  const totalQty = parseFloat(material.quantity) || 0;
                  const usedQty =
                    parseFloat(material.approved_qty ?? material.used_qty) ||
                    0;
                  const latestDailyUsedQty =
                    materialTab === "stage"
                      ? latestDailyUsedByProduct[
                          String(material?.productId ?? "").trim()
                        ] ?? 0
                      : 0;
                  const remainingQty = totalQty - usedQty;
                  return (
                    <tr
                      key={`${materialTab}-${material.productId}-${index}`}
                      className="border-t border-slate-100 bg-white transition hover:bg-slate-50/70"
                    >
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--theme-color)]/10 text-[var(--theme-color)]">
                            <Icon className="h-4 w-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="truncate text-sm font-bold uppercase tracking-wide text-slate-900">
                              {product.name || "—"}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {buildSku(product.name, material.productId)}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className={`${tdClass} text-center`}>
                        {product.unit || "—"}
                      </td>
                      {!isSiteSupervisor && (
                        <td className={`${tdClass} text-center font-semibold text-slate-800`}>
                          {totalQty}
                        </td>
                      )}
                      <td className={`${tdClass} text-center`}>
                        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--theme-color)]/30 bg-[var(--theme-color)]/10 px-2.5 py-0.5 text-xs font-semibold text-[var(--theme-color)]">
                          <Check className="h-3 w-3" strokeWidth={3} />
                          {usedQty}
                        </span>
                      </td>
                      <td className={`${tdClass} text-center`}>
                        {latestDailyUsedQty}
                      </td>
                      {!isSiteSupervisor && (
                        <td className={`${tdClass} text-center font-bold text-slate-900`}>
                          {Number(remainingQty.toFixed(6))}
                        </td>
                      )}
                      {canViewAmount && (
                        <td className={`${tdClass} text-right font-bold text-slate-900`}>
                          <button
                            type="button"
                            onClick={() => handleViewClick(material.productId)}
                            className="hover:text-[var(--theme-color)]"
                            title="View paid bills"
                          >
                            {parseFloat(material?.amount || 0).toFixed(2)}
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <div className="p-10 text-center text-sm font-semibold text-slate-400">
              {materialTab === "extra"
                ? "No extra material totals for this site"
                : "Data not found"}
            </div>
          )}
        </div>

        {displayedRows.length > 0 && canViewAmount ? (
          <div className="flex flex-col gap-3 border-t border-slate-100 bg-white px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <Info className="h-3.5 w-3.5" />
              All values expressed in baseline local currency rates.
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Total Amount:
              </span>
              <span className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm font-bold text-slate-900">
                {materialTotalAmount.toFixed(2)}
              </span>
            </div>
          </div>
        ) : null}
      </div>

      {materialTab === "stage" && canViewContractors ? (
        <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
          <div className="flex flex-col gap-2 border-b border-slate-100 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-bold text-slate-900">Contractors</h3>
              <span className="rounded-full border border-[var(--theme-color)]/20 bg-[var(--theme-color)]/10 px-2.5 py-0.5 text-[10px] font-semibold text-[var(--theme-color)]">
                Active Registry
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Contractor pricing ledger for {name || "this site"}.
            </p>
          </div>

          <div className="overflow-x-auto">
            {isContractorLoading && sortedContractorRows.length === 0 ? (
              <TableSkeleton rows={4} />
            ) : sortedContractorRows.length > 0 ? (
              <table className="w-full min-w-[480px] border-collapse">
                <thead>
                  <tr className="bg-slate-50/90">
                    <th className={thClass}>Description</th>
                    {canViewContractorAmount && (
                      <th className={`${thClass} text-right`}>{t("Amount")}</th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {sortedContractorRows.map((item, idx) => {
                    const Icon = getMaterialIcon(item.name);
                    return (
                      <tr
                        key={item.id}
                        className="border-t border-slate-100 bg-white transition hover:bg-slate-50/70"
                      >
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-3">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--theme-color)]/10 text-[var(--theme-color)]">
                              <Icon className="h-4 w-4" />
                            </div>
                            <div>
                              <div className="text-sm font-bold uppercase tracking-wide text-slate-900">
                                {item.name || "—"}
                              </div>
                              <div className="text-[11px] text-slate-400">
                                {buildSku(item.name, item.id || idx + 1)}
                              </div>
                            </div>
                          </div>
                        </td>
                        {canViewContractorAmount && (
                          <td className={`${tdClass} text-right font-bold text-slate-900`}>
                            {parseFloat(item?.price || 0).toFixed(2)}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <div className="p-10 text-center text-sm font-semibold text-slate-400">
                No contractor data for this site
              </div>
            )}
          </div>

          {sortedContractorRows.length > 0 && canViewContractorAmount ? (
            <div className="flex flex-col gap-3 border-t border-slate-100 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                <Info className="h-3.5 w-3.5" />
                All values expressed in baseline local currency rates.
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Total Amount:
                </span>
                <span className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm font-bold text-slate-900">
                  {contractorTotalAmount.toFixed(2)}
                </span>
              </div>
            </div>
          ) : null}

          {!isLoading &&
          (!canViewContractors || !isContractorLoading) &&
          (canViewAmount || canViewContractorAmount) ? (
            <div className="flex justify-end border-t border-[var(--theme-color)]/20 bg-[var(--theme-color)]/5 px-4 py-3 sm:px-5">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-[var(--theme-color)]">
                  Grand Total:
                </span>
                <span className="rounded-lg border border-[var(--theme-color)]/30 bg-white px-3 py-1.5 text-sm font-bold text-[var(--theme-color)]">
                  {stageCombinedTotalAmount.toFixed(2)}
                </span>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute h-full w-full bg-black opacity-40" />
          <div className="z-50 max-h-[80vh] w-11/12 overflow-auto rounded-2xl bg-white p-6 shadow-lg md:w-3/4">
            <h2 className="mb-4 text-base font-bold md:text-lg">
              {t("Paid Bill Products")}
            </h2>
            {loading && (!paidBillProducts || paidBillProducts.length === 0) ? (
              <TableSkeleton rows={4} />
            ) : paidBillProducts?.length > 0 ? (
              <table className="w-full border text-xs md:text-sm">
                <thead>
                  <tr className="bg-slate-50">
                    <th className="p-2 text-left">Bill No</th>
                    <th className="p-2 text-left">{t("Product Name")}</th>
                    <th className="p-2 text-left">{t("Qty")}</th>
                    <th className="p-2 text-left">{t("Rate")}</th>
                    <th className="p-2 text-left">{t("Amount")}</th>
                  </tr>
                </thead>
                <tbody>
                  {paidBillProducts?.map((p, i) => (
                    <tr key={i} className="border-t hover:bg-slate-50">
                      <td className="p-2">{p.billId}</td>
                      <td className="p-2">{p.product.name}</td>
                      <td className="p-2">{p.quantity}</td>
                      <td className="p-2">{p.rate}</td>
                      <td className="p-2">{p.amount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="text-slate-600">Data not found</p>
            )}

            <div className="mt-4 flex justify-end">
              <button
                onClick={() => setIsModalOpen(false)}
                className="rounded-xl bg-slate-500 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-slate-600"
              >
                {t("Close")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
