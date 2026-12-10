import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import { createFile } from "../../api/file";
import {
  Box,
  Check,
  Compass,
  Download,
  Grid3X3,
  Info,
  Package,
  Search,
  Upload,
} from "lucide-react";

import {
  createTotalMaterial,
  getTotalMaterialById,
} from "../../api/totalMaterial";
import { getStageMaterialById } from "../../api/stageMaterial";
import { getContractorDataBySiteId } from "../../api/contractorData";
import {
  aggregateExtraMaterialsFromStages,
  canViewContractorsSection,
  sortContractorRows,
  sortMaterialTotalRows,
} from "./stageMaterialUtils";
import { TableSkeleton } from "../TableSkeleton";
import { RefreshWithHelp } from "../RefreshWithHelp";
import { useStageTotalMaterialRealtime } from "../../hooks/useStageTotalMaterialRealtime";
import { useContractorDataRealtime } from "../../hooks/useContractorDataRealtime";
import { useLocation, useParams } from "react-router-dom";
import { toast, Bounce } from "../../lib/toast";
import { useTranslation } from "react-i18next";
import { sendPushNotificationByUser } from "../../api/webPush";
import { useDispatch, useSelector } from "react-redux";
import { hideLoader, showLoader } from "../../redux/loaderSlice";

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

export const SingleFileUpload = () => {
  const dispatch = useDispatch();
  const [fileName, setFileName] = useState();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [extractedData, setExtractedData] = useState([]);
  const [stageMaterialSections, setStageMaterialSections] = useState({});
  const [materialTab, setMaterialTab] = useState("stage");
  const [contractorRows, setContractorRows] = useState([]);
  const [isContractorLoading, setIsContractorLoading] = useState(false);
  const [isDataLoading, setIsDataLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [filterTerm, setFilterTerm] = useState("");
  const [uploadedFile, setUploadedFile] = useState(null); // ✅ File state
  const fileInputRef = useRef();
  const materialResetPollingRef = useRef(null);
  const contractorResetPollingRef = useRef(null);
  const { state: locationState } = useLocation();
  const { id: routeSiteId } = useParams();
  const token = localStorage.getItem("token");
  const user = JSON.parse(localStorage.getItem("user"));
  const role = String(JSON.parse(localStorage.getItem("role")) || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_");
  const canViewAmount = role === "admin" || role === "super_admin";
  const canViewContractors = canViewContractorsSection(role);
  const canViewContractorAmount = canViewContractors;
  const { t } = useTranslation();
  const siteName = useSelector((state) => state.site.siteName);
  const siteId = Number(routeSiteId || locationState || siteName?.id || 0);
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
  const handleFileUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    setUploadedFile(file);

    const reader = new FileReader();
    reader.onload = (e) => {
      const data = new Uint8Array(e.target.result);
      const workbook = XLSX.read(data, { type: "array" });

      const sheetsData = Object.fromEntries(
        workbook.SheetNames.map((name) => [
          name,
          XLSX.utils.sheet_to_json(workbook.Sheets[name], {
            defval: null,
            header: 1,
          }),
        ])
      );
      const sheet = sheetsData["Material T"];
      if (!sheet) {
        const fallback = {
          siteId: 1,
          fila_Data: sheetsData[workbook.SheetNames[0]],
        };
        return createFile(fallback);
      }

      let headerRowIndex = -1,
        quantityIdx = -1,
        unitIdx = -1,
        descriptionIdx = -1;

      for (let i = 0; i < sheet.length; i++) {
        const row = sheet[i].map(
          (cell) => cell?.toString().toLowerCase().trim() || ""
        );
        [quantityIdx, unitIdx, descriptionIdx] = [
          row.indexOf("quantity"),
          row.indexOf("unit"),
          row.indexOf("descripion"),
        ];
        if (quantityIdx !== -1 || unitIdx !== -1 || descriptionIdx !== -1) {
          headerRowIndex = i;
          break;
        }
      }

      if (headerRowIndex === -1) {
        return console.error(
          "Missing 'quantity', 'unit' or 'description' header."
        );
      }

      const extractedData = [];
      for (let i = headerRowIndex + 1; i < sheet.length; i++) {
        const row = sheet[i];
        const data = {
          description: descriptionIdx !== -1 ? row[descriptionIdx] : null,
          unit: unitIdx !== -1 ? row[unitIdx] : null,
          quantity: quantityIdx !== -1 ? row[quantityIdx] : null,
          remaining_material: quantityIdx !== -1 ? row[quantityIdx] : null,
        };
        if (!data.quantity && !data.unit && !data.description) {
          console.warn(`Stopped at row ${i + 1}: All values are null.`);
          break;
        }
        extractedData.push(data);
      }

      if (!extractedData.length) {
        return console.error("No valid data in 'Material T' sheet.");
      }

      setExtractedData(extractedData);
      createTotalMaterial(
        { siteId, file_name: file?.name, data: extractedData },
        token
      )
        .then(() => {
          toast.success(`${t("material_upload_success")}`, {
            position: "top-right",
            autoClose: 5000,
            hideProgressBar: false,
            closeOnClick: false,
            pauseOnHover: true,
            draggable: true,
            progress: undefined,
            theme: "colored",
            transition: Bounce,
          });
          let payload = {
            title: "File  Upload",
            body: `${user?.data?.user?.role} File Upload This Site ${siteName?.name}   `,
            icon: "/new-logo.png",
            data: {
              customData:
                "Kindly visit the website to manage the notifications",
            },
          };
          const id = user?.data?.user?.id;
          const role = user?.data?.user?.role;
          sendPushNotificationByUser(id, role, payload);
          fetchActiveMaterialSection();
        })
        .catch((err) => {
          console.error(err);
          toast.error("Failed to upload material data.", {
            position: "top-right",
            autoClose: 5000,
            hideProgressBar: false,
            closeOnClick: false,
            pauseOnHover: true,
            draggable: true,
            progress: undefined,
            theme: "colored",
            transition: Bounce,
          });
        });
    };

    reader.readAsArrayBuffer(file);
  };

  const handleCloseFile = () => {
    setUploadedFile(null); // ✅ Reset file state
    if (fileInputRef.current) {
      fileInputRef.current.value = ""; // Reset file input
    }
    setIsModalOpen(false);
  };

  const stageTotalRows = useMemo(
    () => sortMaterialTotalRows(extractedData, materialDescriptions),
    [extractedData, materialDescriptions],
  );
  const extraTotalRows = useMemo(
    () =>
      sortMaterialTotalRows(
        aggregateExtraMaterialsFromStages(stageMaterialSections),
        materialDescriptions,
      ),
    [stageMaterialSections, materialDescriptions],
  );
  const displayedRows =
    materialTab === "extra" ? extraTotalRows : stageTotalRows;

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
      materialTotalAmount +
      (canViewContractors ? contractorTotalAmount : 0),
    [materialTotalAmount, contractorTotalAmount, canViewContractors],
  );

  const fetchStageTotalMaterial = useCallback(
    async (options = {}) => {
      const { silent = false } = options;
      if (!silent) {
        setIsDataLoading(true);
        dispatch(showLoader());
      }
      try {
        if (!Number.isFinite(siteId) || siteId <= 0) {
          setExtractedData([]);
          return;
        }
        const totalRes = await getTotalMaterialById(siteId, token);
        if (totalRes?.status === 200) {
          setFileName(totalRes.data.file_name);
          setExtractedData(totalRes?.data?.data || []);
        } else {
          setExtractedData([]);
        }
      } catch (err) {
        console.error("Failed to fetch total materials:", err);
        setExtractedData([]);
      } finally {
        if (!silent) {
          setIsDataLoading(false);
          dispatch(hideLoader());
        }
      }
    },
    [siteId, token, dispatch],
  );

  const fetchExtraTotalMaterial = useCallback(
    async (options = {}) => {
      const { silent = false } = options;
      if (!silent) {
        setIsDataLoading(true);
        dispatch(showLoader());
      }
      try {
        if (!Number.isFinite(siteId) || siteId <= 0) {
          setStageMaterialSections({});
          return;
        }
        const stageRes = await getStageMaterialById(siteId, token);
        setStageMaterialSections(stageRes?.data?.data || {});
      } catch (err) {
        console.error("Failed to fetch extra materials:", err);
        setStageMaterialSections({});
      } finally {
        if (!silent) {
          setIsDataLoading(false);
          dispatch(hideLoader());
        }
      }
    },
    [siteId, token, dispatch],
  );

  const fetchActiveMaterialSection = useCallback(
    async (options = {}) => {
      if (materialTab === "extra") {
        await fetchExtraTotalMaterial(options);
        return;
      }
      await fetchStageTotalMaterial(options);
    },
    [materialTab, fetchExtraTotalMaterial, fetchStageTotalMaterial],
  );

  // Fetch only the active Total Materials sub-section.
  useEffect(() => {
    fetchActiveMaterialSection();
  }, [fetchActiveMaterialSection]);

  useStageTotalMaterialRealtime({
    siteId,
    refresh: fetchActiveMaterialSection,
    enabled: Number.isFinite(siteId) && siteId > 0,
    channelKey: `upload-total-material-${materialTab}`,
    resetPollingRef: materialResetPollingRef,
    watchMode: materialTab === "extra" ? "extra" : "total",
  });

  const loadContractors = useCallback(
    async (options = {}) => {
      const { silent = false } = options;
      if (
        !Number.isFinite(siteId) ||
        siteId <= 0 ||
        materialTab !== "stage" ||
        !canViewContractors
      ) {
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
      } catch (err) {
        console.error("Failed to fetch contractor data:", err);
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
    enabled:
      Number.isFinite(siteId) &&
      siteId > 0 &&
      materialTab === "stage" &&
      canViewContractors,
    channelKey: "upload-total-contractors",
    resetPollingRef: contractorResetPollingRef,
  });

  const handleRefreshTotalMaterials = async () => {
    if (isRefreshing || !Number.isFinite(siteId) || siteId <= 0) return;
    setIsRefreshing(true);
    try {
      await fetchActiveMaterialSection({ silent: true });
      if (materialTab === "stage" && canViewContractors) {
        await loadContractors({ silent: true });
        contractorResetPollingRef.current?.();
      }
      materialResetPollingRef.current?.();
    } finally {
      setIsRefreshing(false);
    }
  };

  const sectionTitle =
    materialTab === "extra" ? "Extra Total Material" : "Stage Total Materials";
  const sectionSubtitle =
    materialTab === "extra"
      ? `Extra allocations and non-standard purchases for ${siteName?.name || "this site"}.`
      : `Master inventory ledger and approved allocations for ${siteName?.name || "this site"} construction phases.`;

  const filteredRows = useMemo(() => {
    const q = filterTerm.trim().toLowerCase();
    if (!q) return displayedRows;
    return displayedRows.filter((row) => {
      const product = getProductDetailsById(row.productId);
      const name = product.name || row.description || "";
      const unit = product.unit || row.unit || "";
      return (
        String(name).toLowerCase().includes(q) ||
        String(unit).toLowerCase().includes(q)
      );
    });
  }, [displayedRows, filterTerm, materialDescriptions]);

  const filteredMaterialTotal = useMemo(
    () =>
      filteredRows.reduce(
        (sum, row) => sum + (parseFloat(row?.amount) || 0),
        0,
      ),
    [filteredRows],
  );

  const exportCsv = () => {
    const headers = [
      "Description",
      "Unit",
      "Quantity",
      canViewAmount ? "Amount" : null,
    ].filter(Boolean);
    const lines = filteredRows.map((row) => {
      const product = getProductDetailsById(row.productId);
      return [
        product.name || row.description || "",
        product.unit || row.unit || "",
        row.quantity ?? "",
        canViewAmount ? parseFloat(row?.amount || 0).toFixed(2) : null,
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
    link.download = `${materialTab}-materials-${siteName?.name || siteId}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const tabClass = (key) =>
    `rounded-xl px-4 py-2 text-xs font-semibold transition ${
      materialTab === key
        ? "sidebar-tab-active bg-[var(--theme-color)] text-white shadow-sm"
        : "bg-[var(--theme-color)]/10 text-[var(--theme-color)] hover:bg-[var(--theme-color)]/15"
    }`;

  return (
    <div className="space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx, .xls"
        className="hidden"
        onChange={handleFileUpload}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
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
        <div className="flex flex-wrap items-center gap-2">
          {/* <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--theme-color)] px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:opacity-90"
          >
            <Upload className="h-3.5 w-3.5" />
            Upload Excel
          </button> */}
          <RefreshWithHelp
            onRefresh={handleRefreshTotalMaterials}
            isRefreshing={isRefreshing}
            helpMessage="The data updates automatically every 2 minutes. You can also click Refresh anytime to get the latest updates."
          />
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
        <div className="flex flex-col gap-4 border-b border-slate-100 px-4 py-4 sm:flex-row sm:items-start sm:justify-between sm:px-5">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-bold text-slate-900">{sectionTitle}</h3>
              <span className="rounded-full border border-[var(--theme-color)]/20 bg-[var(--theme-color)]/10 px-2.5 py-0.5 text-[10px] font-semibold text-[var(--theme-color)]">
                Active Registry
              </span>
              {fileName ? (
                <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[10px] font-medium text-slate-500">
                  {fileName}
                </span>
              ) : null}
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
          {isDataLoading && filteredRows.length === 0 ? (
            <TableSkeleton rows={5} />
          ) : filteredRows.length > 0 ? (
            <table className="w-full min-w-[640px] border-collapse">
              <thead>
                <tr className="bg-slate-50/90">
                  <th className={thClass}>{t("description")}</th>
                  <th className={`${thClass} text-center`}>{t("unit")}</th>
                  <th className={`${thClass} text-center`}>{t("quantity")}</th>
                  {canViewAmount && (
                    <th className={`${thClass} text-right`}>{t("Amount")}</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((row, index) => {
                  const product = getProductDetailsById(row.productId);
                  const name = product.name || row.description || "—";
                  const unit = product.unit || row.unit || "—";
                  const Icon = getMaterialIcon(name);
                  return (
                    <tr
                      key={`${materialTab}-${row.productId ?? index}-${index}`}
                      className="border-t border-slate-100 bg-white transition hover:bg-slate-50/70"
                    >
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--theme-color)]/10 text-[var(--theme-color)]">
                            <Icon className="h-4 w-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="truncate text-sm font-bold uppercase tracking-wide text-slate-900">
                              {name}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {buildSku(name, row.productId ?? index + 1)}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className={`${tdClass} text-center`}>{unit}</td>
                      <td className={`${tdClass} text-center`}>
                        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--theme-color)]/30 bg-[var(--theme-color)]/10 px-2.5 py-0.5 text-xs font-semibold text-[var(--theme-color)]">
                          <Check className="h-3 w-3" strokeWidth={3} />
                          {row.quantity ?? "—"}
                        </span>
                      </td>
                      {canViewAmount && (
                        <td className={`${tdClass} text-right font-bold text-slate-900`}>
                          {parseFloat(row?.amount || 0).toFixed(2)}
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

        {filteredRows.length > 0 && canViewAmount ? (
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
                {filteredMaterialTotal.toFixed(2)}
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
              Contractor pricing ledger for {siteName?.name || "this site"}.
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

          {(canViewAmount || canViewContractorAmount) &&
          !isDataLoading &&
          (!canViewContractors || !isContractorLoading) ? (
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90">
          <div className="w-80 rounded-2xl bg-white p-4 shadow-2xl">
            <h2 className="mb-6 text-center text-2xl font-semibold text-gray-800">
              Are You Sure?
            </h2>
            <div className="flex justify-between">
              <button
                onClick={handleCloseFile}
                className="rounded-md bg-gray-600 px-3 py-1.5 text-xs font-medium text-white"
              >
                Yes
              </button>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="px-3 py-1.5 text-xs font-medium text-gray-700"
              >
                No
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
