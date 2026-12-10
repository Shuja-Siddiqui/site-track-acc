import { t } from "i18next";
import { useMemo, useState } from "react";
import { useSelector } from "react-redux";
import {
  Box,
  Check,
  Compass,
  Download,
  Grid3X3,
  Info,
  Package,
  Search,
} from "lucide-react";
import { TableSkeleton } from "../TableSkeleton";

const getMaterialIcon = (name = "") => {
  const key = String(name).toLowerCase();
  if (key.includes("brick")) return Package;
  if (key.includes("cement")) return Compass;
  if (key.includes("sand") || key.includes("crush")) return Grid3X3;
  if (key.includes("steel") || key.includes("iron")) return Box;
  return Package;
};

const buildSku = (name = "", id) => {
  const abbr =
    String(name || "MAT")
      .replace(/[^a-zA-Z0-9]/g, "")
      .slice(0, 3)
      .toUpperCase() || "MAT";
  return `SKU: ${abbr}-${String(id || "00").padStart(2, "0")}`;
};

const thClass =
  "px-4 py-3 text-left text-[10px] font-bold uppercase tracking-wider text-slate-500 whitespace-nowrap";
const tdClass = "px-4 py-3.5 text-sm text-slate-600 whitespace-nowrap";

export const ExtraMaterialData = ({
  selectedSite,
  extraMaterialData,
  isLoading = false,
}) => {
  const { name } = selectedSite || {};
  const [filterTerm, setFilterTerm] = useState("");
  const materialDescriptions = useSelector((state) => state?.product?.list);

  const getProductDetailsById = (id) => {
    const product = materialDescriptions?.find((p) => p.id === id);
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

  const rows = Array.isArray(extraMaterialData) ? extraMaterialData : [];

  const displayedRows = useMemo(() => {
    const q = filterTerm.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((material) => {
      const product = getProductDetailsById(material?.productId);
      return (
        String(product.name || "").toLowerCase().includes(q) ||
        String(product.unit || "").toLowerCase().includes(q)
      );
    });
  }, [rows, filterTerm, materialDescriptions]);

  const totalAmount = useMemo(
    () =>
      displayedRows.reduce(
        (sum, row) => sum + (parseFloat(row?.amount) || 0),
        0,
      ),
    [displayedRows],
  );

  const exportCsv = () => {
    const headers = [
      "Description",
      "Unit",
      "Purchase Qty",
      "Unit Per",
      "Amount",
    ];
    const lines = displayedRows.map((material) => {
      const product = getProductDetailsById(material?.productId);
      return [
        product.name,
        product.unit,
        material?.purchase_qty || 0,
        material?.rate || 0,
        material?.amount || 0,
      ]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(",");
    });
    const csv = [headers.join(","), ...lines].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `extra-materials-${name || "site"}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
      <div className="flex flex-col gap-4 border-b border-slate-100 px-4 py-4 sm:flex-row sm:items-start sm:justify-between sm:px-5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-bold text-slate-900">
              Extra Total Material
            </h3>
            <span className="rounded-full border border-[var(--theme-color)]/20 bg-[var(--theme-color)]/10 px-2.5 py-0.5 text-[10px] font-semibold text-[var(--theme-color)]">
              Active Registry
            </span>
          </div>
          <p className="mt-1 max-w-xl text-xs text-slate-400">
            Extra purchases and non-standard allocations for{" "}
            {name || "this site"}.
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
        {isLoading && rows.length === 0 ? (
          <TableSkeleton rows={5} />
        ) : displayedRows.length > 0 ? (
          <table className="w-full min-w-[640px] border-collapse">
            <thead>
              <tr className="bg-slate-50/90">
                <th className={thClass}>{t("description")}</th>
                <th className={`${thClass} text-center`}>{t("unit")}</th>
                <th className={`${thClass} text-center`}>
                  {t("Purchase_Qty")}
                </th>
                <th className={`${thClass} text-center`}>{t("Unit per")}</th>
                <th className={`${thClass} text-right`}>{t("Amount")}</th>
              </tr>
            </thead>
            <tbody>
              {displayedRows.map((material, index) => {
                const product = getProductDetailsById(material?.productId);
                const Icon = getMaterialIcon(product.name);
                return (
                  <tr
                    key={index}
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
                            {buildSku(product.name, material?.productId)}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className={`${tdClass} text-center`}>
                      {product.unit || "—"}
                    </td>
                    <td className={`${tdClass} text-center`}>
                      <span className="inline-flex items-center gap-1 rounded-full border border-[var(--theme-color)]/30 bg-[var(--theme-color)]/10 px-2.5 py-0.5 text-xs font-semibold text-[var(--theme-color)]">
                        <Check className="h-3 w-3" strokeWidth={3} />
                        {material?.purchase_qty || 0}
                      </span>
                    </td>
                    <td className={`${tdClass} text-center font-semibold text-slate-800`}>
                      {material.rate || 0}
                    </td>
                    <td className={`${tdClass} text-right font-bold text-slate-900`}>
                      {parseFloat(material.amount || 0).toFixed(2)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <div className="p-10 text-center text-sm font-semibold text-slate-400">
            Data not found
          </div>
        )}
      </div>

      {displayedRows.length > 0 ? (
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
              {totalAmount.toFixed(2)}
            </span>
          </div>
        </div>
      ) : null}
    </div>
  );
};
