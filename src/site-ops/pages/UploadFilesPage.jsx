import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SingleFileUpload } from "../components/satgeMaterialComponent/SingleFileUpload";
import { StageFileUpload } from "../components/satgeMaterialComponent/StageFileUpload";
import {
  Box,
  Building,
  Download,
  FileImage,
  FileText,
  Info,
  Loader2,
  Package,
  Search,
  UploadCloud,
} from "lucide-react";
import { useParams } from "react-router-dom";
import { useSelector } from "react-redux";
import {
  createOrUpdateContractorData,
  getContractorDataBySiteId,
} from "../api/contractorData";
import { useAgreementLifecycle } from "../hooks/useAgreementLifecycle";
import { useContractorDataRealtime } from "../hooks/useContractorDataRealtime";
import { AgreementFilesGrid } from "../components/agreement/AgreementFilesGrid";
import { AgreementPreviewModal } from "../components/agreement/AgreementPreviewModal";
import { AgreementDeleteModal } from "../components/agreement/AgreementDeleteModal";
import { sortContractorRows } from "../components/satgeMaterialComponent/stageMaterialUtils";
import { TableSkeleton } from "../components/TableSkeleton";
import { RefreshWithHelp } from "../components/RefreshWithHelp";
import { Breadcrumbs } from "../components/Breadcrumbs";

const DEFAULT_CONTRACTORS = [
  { id: 1, name: "GREY", price: "" },
  { id: 2, name: "ELECTRIC", price: "" },
  { id: 3, name: "AC DRAIN", price: "" },
  { id: 4, name: "PLUMBING", price: "" },
  { id: 5, name: "PAINT", price: "" },
  { id: 6, name: "SANITARY", price: "" },
];

export const UploadFilesPage = () => {
  const [imageCategory, setImageCategory] = useState("agreement");
  const [fileFilterCategory, setFileFilterCategory] = useState("agreement");
  const [activeTab, setActiveTab] = useState("stageImage");
  const [contractorProducts, setContractorProducts] =
    useState(DEFAULT_CONTRACTORS);
  const [isLoadingContractors, setIsLoadingContractors] = useState(true);
  const [isContractorsRefreshing, setIsContractorsRefreshing] = useState(false);
  const [isAgreementRefreshing, setIsAgreementRefreshing] = useState(false);
  const [newContractorName, setNewContractorName] = useState("");
  const [newContractorPrice, setNewContractorPrice] = useState("");
  const [editingRowId, setEditingRowId] = useState(null);
  const [editingDraft, setEditingDraft] = useState({ name: "", price: "" });
  const [deletingRowId, setDeletingRowId] = useState(null);
  const [isSavingContractors, setIsSavingContractors] = useState(false);
  const contractorsResetPollingRef = useRef(null);
  const token = localStorage.getItem("token");
  const role = String(JSON.parse(localStorage.getItem("role")) || "")
    .toLowerCase()
    .trim();
  const isQaUser = role === "qa";
  const canManageAgreement = ["admin", "super_admin"].includes(role);
  const canDeleteAgreement = canManageAgreement;
  const showAgreementUpload = canManageAgreement && !isQaUser;
  const { id: siteIdParam } = useParams();
  const siteId = useMemo(() => Number(siteIdParam), [siteIdParam]);
  const siteFromStore = useSelector((state) => state?.site?.siteName);
  const siteLabel =
    siteFromStore?.name ||
    siteFromStore?.data?.name ||
    (Number.isFinite(siteId) ? `Site ${siteId}` : "Site");
  const [contractorFilter, setContractorFilter] = useState("");
  const sortedContractorProducts = useMemo(
    () => sortContractorRows(contractorProducts),
    [contractorProducts],
  );
  const filteredContractorProducts = useMemo(() => {
    const q = contractorFilter.trim().toLowerCase();
    if (!q) return sortedContractorProducts;
    return sortedContractorProducts.filter((item) =>
      String(item?.name || "").toLowerCase().includes(q),
    );
  }, [sortedContractorProducts, contractorFilter]);

  const totalContractorAmount = useMemo(
    () =>
      filteredContractorProducts.reduce((sum, item) => {
        const parsed = parseFloat(item?.price);
        return sum + (Number.isFinite(parsed) ? parsed : 0);
      }, 0),
    [filteredContractorProducts],
  );
  const agreementLifecycle = useAgreementLifecycle({
    siteId,
    token,
    enabled: activeTab === "agreement",
    canUpload: showAgreementUpload,
    canDelete: canDeleteAgreement,
  });

  const persistContractors = async (rows) => {
    if (!Number.isFinite(siteId) || siteId <= 0) return;
    setIsSavingContractors(true);
    await createOrUpdateContractorData(
      {
        siteId,
        data: rows.map((row) => ({
          id: row.id,
          name: String(row.name || "").trim(),
          price: row.price ?? "",
        })),
      },
      token,
    );
    setIsSavingContractors(false);
  };

  const loadContractors = useCallback(
    async (options = {}) => {
      const { silent = false } = options;
      if (!Number.isFinite(siteId) || siteId <= 0) return;
      if (!silent) {
        setIsLoadingContractors(true);
      }
      try {
        const res = await getContractorDataBySiteId(siteId, token);
        const incomingRows = res?.data?.data;
        if (Array.isArray(incomingRows)) {
          if (incomingRows.length > 0) {
            setContractorProducts(
              incomingRows.map((row, index) => ({
                id: Number(row?.id) || index + 1,
                name: String(row?.name || "")
                  .trim()
                  .toUpperCase(),
                price: row?.price ?? "",
              })),
            );
          } else if (!silent) {
            setContractorProducts(DEFAULT_CONTRACTORS);
          } else {
            setContractorProducts([]);
          }
        }
      } catch (error) {
        console.error("Failed to fetch contractor data:", error);
      } finally {
        if (!silent) {
          setIsLoadingContractors(false);
        }
      }
    },
    [siteId, token],
  );

  // Only fetch contractors when that tab is active.
  useEffect(() => {
    if (activeTab !== "contractors") return;
    loadContractors();
  }, [activeTab, loadContractors]);

  useContractorDataRealtime({
    siteId,
    refresh: loadContractors,
    enabled:
      activeTab === "contractors" && Number.isFinite(siteId) && siteId > 0,
    channelKey: "upload-contractors",
    resetPollingRef: contractorsResetPollingRef,
  });

  const handleRefreshContractors = async () => {
    if (isContractorsRefreshing || !Number.isFinite(siteId) || siteId <= 0) {
      return;
    }
    setIsContractorsRefreshing(true);
    try {
      await loadContractors({ silent: true });
      contractorsResetPollingRef.current?.();
    } finally {
      setIsContractorsRefreshing(false);
    }
  };

  const handleRefreshAgreement = async () => {
    if (isAgreementRefreshing || !Number.isFinite(siteId) || siteId <= 0) {
      return;
    }
    setIsAgreementRefreshing(true);
    try {
      await agreementLifecycle.refreshAgreements({ silent: true });
      agreementLifecycle.resetPolling?.();
    } finally {
      setIsAgreementRefreshing(false);
    }
  };
  const handleAddContractor = () => {
    if (isQaUser) return;
    const trimmedName = newContractorName.trim();
    if (!trimmedName) return;
    setContractorProducts((prev) => {
      const nextId =
        prev.length > 0
          ? Math.max(...prev.map((item) => Number(item.id) || 0)) + 1
          : 1;
      const nextRows = [
        ...prev,
        {
          id: nextId,
          name: trimmedName,
          price: newContractorPrice,
        },
      ];
      persistContractors(nextRows);
      return nextRows;
    });
    setNewContractorName("");
    setNewContractorPrice("");
  };

  const startEditRow = (item) => {
    if (isQaUser) return;
    setEditingRowId(item.id);
    setEditingDraft({
      name: item.name,
      price: item.price ?? "",
    });
  };

  const handleDeleteContractor = async (id) => {
    if (isQaUser) return;
    setContractorProducts((prev) => {
      const nextRows = prev.filter((item) => item.id !== id);
      persistContractors(nextRows);
      return nextRows;
    });
    setDeletingRowId(null);
    if (editingRowId === id) {
      setEditingRowId(null);
      setEditingDraft({ name: "", price: "" });
    }
  };

  const handleSaveRow = (id) => {
    if (isQaUser) return;
    if (!String(editingDraft.name || "").trim()) {
      return;
    }
    const nextRows = contractorProducts.map((row) =>
      row.id === id
        ? {
            ...row,
            name: String(editingDraft.name || "").trim(),
            price: editingDraft.price,
          }
        : row,
    );
    setContractorProducts(nextRows);
    persistContractors(nextRows);
    setEditingRowId(null);
    setEditingDraft({ name: "", price: "" });
  };

  const getTabClass = (tabKey) =>
    `rounded-xl px-4 py-2 text-xs font-semibold transition-all duration-200 ${
      activeTab === tabKey
        ? "sidebar-tab-active bg-[var(--theme-color)] text-white shadow-sm"
        : "bg-[var(--theme-color)]/10 text-[var(--theme-color)] hover:bg-[var(--theme-color)]/15"
    }`;

  const getCategoryFilterClass = (categoryKey) =>
    `rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all duration-200 ${
      fileFilterCategory === categoryKey
        ? "sidebar-tab-active bg-[var(--theme-color)] text-white shadow-sm"
        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
    }`;

  const exportContractorsCsv = () => {
    const headers = ["Description", "Amount"];
    const lines = filteredContractorProducts.map((item) =>
      [item.name, parseFloat(item?.price || 0).toFixed(2)]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(","),
    );
    const csv = [headers.join(","), ...lines].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `contractors-site-${siteId}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const thClass =
    "px-4 py-3 text-left text-[10px] font-bold uppercase tracking-wider text-slate-500 whitespace-nowrap";
  const tdClass = "px-4 py-3.5 text-sm text-slate-600 whitespace-nowrap";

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

  return (
    <div className="min-h-full bg-slate-50 p-3 sm:p-4 md:p-6">
      <div className="mb-4 flex flex-col gap-2">
        <Breadcrumbs
          items={[
            { label: "Home", to: "/" },
            { label: "Sites", to: "/site-ops" },
            {
              label: siteLabel,
              to: Number.isFinite(siteId) ? `/site-ops/${siteId}` : undefined,
            },
            { label: "Upload Files" },
          ]}
        />
        <h2 className="text-lg font-bold text-slate-900 sm:text-2xl">
          Data Upload
        </h2>
      </div>

      {/* Tabs */}
      <div className="mb-5 flex flex-wrap gap-2">
        <button
          className={getTabClass("singleImage")}
          onClick={() => setActiveTab("singleImage")}
        >
          Total Materials
        </button>
        <button
          className={getTabClass("stageImage")}
          onClick={() => setActiveTab("stageImage")}
        >
          Stage Data Upload
        </button>
        <button
          className={getTabClass("contractors")}
          onClick={() => setActiveTab("contractors")}
        >
          Contractors
        </button>
        <button
          className={getTabClass("agreement")}
          onClick={() => setActiveTab("agreement")}
        >
          Agreement & Designs
        </button>
      </div>

      {/* Content */}
      <div>
        {activeTab === "singleImage" && <SingleFileUpload />}
        {activeTab === "stageImage" && <StageFileUpload />}
        {activeTab === "contractors" && (
          <div className="space-y-4">
            <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
              <div className="flex flex-col gap-4 border-b border-slate-100 px-4 py-4 sm:flex-row sm:items-start sm:justify-between sm:px-5">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-lg font-bold text-slate-900">Contractors</h3>
                    <span className="rounded-full border border-[var(--theme-color)]/20 bg-[var(--theme-color)]/10 px-2.5 py-0.5 text-[10px] font-semibold text-[var(--theme-color)]">Active Registry</span>
                  </div>
                  <p className="mt-1 text-xs text-slate-400">Enter product prices for contractor items.</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={contractorFilter}
                      onChange={(e) => setContractorFilter(e.target.value)}
                      placeholder="Filter contractors..."
                      className="w-44 rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs text-slate-700 outline-none transition focus:border-[var(--theme-color)] focus:bg-white focus:ring-1 focus:ring-[var(--theme-color)] sm:w-56"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={exportContractorsCsv}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export CSV
                  </button>
                  <RefreshWithHelp
                    onRefresh={handleRefreshContractors}
                    isRefreshing={isContractorsRefreshing}
                    helpMessage="The data updates automatically every 2 minutes. You can also click Refresh anytime to get the latest updates."
                  />
                </div>
              </div>
              {!isQaUser && (
                <div className="border-b border-slate-100 bg-slate-50/60 px-4 py-4 sm:px-5">
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      type="text"
                      value={newContractorName}
                      onChange={(e) => setNewContractorName(e.target.value)}
                      placeholder="Add contractor product"
                      className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-[var(--theme-color)]"
                    />
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={newContractorPrice}
                      onChange={(e) => setNewContractorPrice(e.target.value)}
                      placeholder="Amount"
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-[var(--theme-color)] sm:w-32"
                    />
                    <button
                      onClick={handleAddContractor}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--theme-color)] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:opacity-90"
                      disabled={isSavingContractors}
                    >
                      {isSavingContractors ? "Saving..." : "Add"}
                    </button>
                  </div>
                </div>
              )}
              <div className="overflow-x-auto">
                {isLoadingContractors ? (
                  <TableSkeleton rows={5} />
                ) : filteredContractorProducts.length > 0 ? (
                  <table className="w-full min-w-[640px] border-collapse">
                    <thead>
                      <tr className="bg-slate-50/90">
                        <th className={thClass}>Description</th>
                        <th className={`${thClass} text-right`}>Amount</th>
                        {!isQaUser && (
                          <th className={`${thClass} text-right`}>Action</th>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {filteredContractorProducts.map((item, idx) => (
                        <tr
                          key={item.id}
                          className="border-t border-slate-100 bg-white transition hover:bg-slate-50/70"
                        >
                          <td className="px-4 py-3.5">
                            {editingRowId === item.id ? (
                              <input
                                type="text"
                                value={editingDraft.name}
                                onChange={(e) =>
                                  setEditingDraft((prev) => ({
                                    ...prev,
                                    name: e.target.value,
                                  }))
                                }
                                className="w-full min-w-[160px] rounded-xl border border-slate-200 px-3 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-[var(--theme-color)]"
                              />
                            ) : (
                              <div className="flex items-center gap-3">
                                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--theme-color)]/10 text-[var(--theme-color)]">
                                  {idx % 2 === 0 ? (
                                    <Building className="h-4 w-4" />
                                  ) : (
                                    <Package className="h-4 w-4" />
                                  )}
                                </div>
                                <div>
                                  <div className="text-sm font-bold uppercase tracking-wide text-slate-900">
                                    {String(item.name || "").toUpperCase()}
                                  </div>
                                  <div className="text-[11px] text-slate-400">
                                    SKU: CTR-{String(item.id).padStart(2, "0")}
                                  </div>
                                </div>
                              </div>
                            )}
                          </td>
                          <td className={`${tdClass} text-right`}>
                            {editingRowId === item.id ? (
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                placeholder="Enter amount"
                                value={editingDraft.price}
                                onChange={(e) =>
                                  setEditingDraft((prev) => ({
                                    ...prev,
                                    price: e.target.value,
                                  }))
                                }
                                className="ml-auto w-32 rounded-xl border border-slate-200 px-3 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-[var(--theme-color)]"
                              />
                            ) : (
                              <span className="font-bold text-slate-900">
                                {item.price
                                  ? parseFloat(item.price || 0).toFixed(2)
                                  : "—"}
                              </span>
                            )}
                          </td>
                          {!isQaUser && (
                            <td className={`${tdClass} text-right`}>
                              <div className="flex items-center justify-end gap-2">
                                {editingRowId === item.id ? (
                                  <>
                                    <button
                                      onClick={() => handleSaveRow(item.id)}
                                      className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white"
                                      disabled={isSavingContractors}
                                    >
                                      {isSavingContractors
                                        ? "Saving..."
                                        : "Save"}
                                    </button>
                                    <button
                                      onClick={() => {
                                        setEditingRowId(null);
                                        setEditingDraft({
                                          name: "",
                                          price: "",
                                        });
                                      }}
                                      className="rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700"
                                    >
                                      Cancel
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    onClick={() => startEditRow(item)}
                                    className="rounded-xl bg-[var(--theme-color)] px-3 py-1.5 text-xs font-semibold text-white"
                                  >
                                    Edit
                                  </button>
                                )}
                                <button
                                  onClick={() => setDeletingRowId(item.id)}
                                  className="rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white"
                                >
                                  Delete
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <div className="p-10 text-center text-sm font-semibold text-slate-400">
                    No contractor data for this site
                  </div>
                )}
              </div>
              {filteredContractorProducts.length > 0 ? (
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
                      {totalContractorAmount.toFixed(2)}
                    </span>
                  </div>
                </div>
              ) : null}
            </div>

            {deletingRowId !== null && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30">
                <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
                  <h4 className="text-lg font-semibold text-slate-900">
                    Confirm Delete
                  </h4>
                  <p className="mt-2 text-sm text-slate-600">
                    Are you sure you want to delete this contractor row?
                  </p>
                  <div className="mt-4 flex justify-end gap-2">
                    <button
                      onClick={() => setDeletingRowId(null)}
                      className="rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={() => handleDeleteContractor(deletingRowId)}
                      className="rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white"
                      disabled={isSavingContractors}
                    >
                      {isSavingContractors ? "Deleting..." : "Delete"}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
        {activeTab === "agreement" && (
          <div className="mx-auto max-w-4xl py-2 sm:py-4 md:px-6">
            <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="px-4 py-4 sm:px-6">
                {showAgreementUpload && (
                  <div className="mb-4 rounded-xl border border-slate-200 bg-slate-50 p-2.5 sm:p-4">
                    <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500 sm:mb-2 sm:text-xs">
                      File Category
                    </p>
                    <div className="grid grid-cols-2 gap-1.5 sm:gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setImageCategory("agreement");
                          setFileFilterCategory("agreement");
                        }}
                        disabled={
                          agreementLifecycle.isUploading ||
                          agreementLifecycle.isDeleting
                        }
                        className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-[11px] font-medium transition-all duration-200 disabled:cursor-not-allowed disabled:opacity-60 sm:gap-2 sm:px-3 sm:py-2.5 sm:text-sm ${
                          imageCategory === "agreement"
                            ? "border-[var(--theme-color)] bg-[var(--theme-color)] text-white shadow-sm"
                            : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-white"
                        }`}
                      >
                        <FileText className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                        Agreement
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setImageCategory("design");
                          setFileFilterCategory("design");
                        }}
                        disabled={
                          agreementLifecycle.isUploading ||
                          agreementLifecycle.isDeleting
                        }
                        className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-[11px] font-medium transition-all duration-200 disabled:cursor-not-allowed disabled:opacity-60 sm:gap-2 sm:px-3 sm:py-2.5 sm:text-sm ${
                          imageCategory === "design"
                            ? "border-[var(--theme-color)] bg-[var(--theme-color)] text-white shadow-sm"
                            : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-white"
                        }`}
                      >
                        <FileImage className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                        Design
                      </button>
                    </div>
                  </div>
                )}

                <div className="mb-4 border-b border-slate-200 pb-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div className="rounded-lg bg-[var(--theme-color)]/15 p-1.5 sm:p-2">
                        <FileText className="h-3.5 w-3.5 text-[var(--theme-color)] sm:h-4 sm:w-4" />
                      </div>
                      <h3 className="text-sm font-bold text-slate-900 sm:text-lg">
                        Agreement & Designs
                      </h3>
                    </div>
                    <RefreshWithHelp
                      onRefresh={handleRefreshAgreement}
                      isRefreshing={isAgreementRefreshing}
                      helpMessage="The data updates automatically every 2 minutes. You can also click Refresh anytime to get the latest updates."
                    />
                  </div>
                  <p className="mt-1 text-xs text-slate-500 sm:text-sm">
                    {showAgreementUpload
                      ? "Upload and view agreement and design files by category."
                      : "View agreement and design files (upload is for administrators only)."}
                  </p>
                </div>

                {showAgreementUpload && (
                  <>
                    <label className="block rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-4 text-center sm:px-4 sm:py-5">
                      <span className="flex items-center justify-center gap-2 text-xs font-medium text-slate-700 sm:text-sm">
                        <UploadCloud className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                        Choose {imageCategory} file
                      </span>
                      <span className="mt-1 block text-[10px] text-slate-500 sm:text-xs">
                        PDF, DOC, DOCX or image files are supported (max 20MB)
                      </span>
                      <input
                        type="file"
                        multiple
                        onChange={async (event) => {
                          await agreementLifecycle.uploadFiles(
                            event.target.files,
                            imageCategory,
                          );
                          setFileFilterCategory(imageCategory);
                          event.target.value = "";
                        }}
                        className="mt-3 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[var(--theme-color)] sm:px-3 sm:py-2 sm:text-sm"
                        disabled={
                          agreementLifecycle.isUploading ||
                          agreementLifecycle.isDeleting
                        }
                      />
                    </label>

                    {agreementLifecycle.isUploading && (
                      <div className="mt-2 inline-flex items-center gap-2 text-[10px] font-medium text-[var(--theme-color)] sm:text-xs">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Uploading {imageCategory} files...
                      </div>
                    )}

                    {agreementLifecycle.error && (
                      <p className="mt-2 text-xs text-red-600 sm:text-sm">
                        {agreementLifecycle.error}
                      </p>
                    )}
                  </>
                )}

                <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                  <div className="mb-3 flex flex-wrap gap-2">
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

                  {agreementLifecycle.isLoading ? (
                    <TableSkeleton rows={4} />
                  ) : (
                    <AgreementFilesGrid
                      files={filteredAgreementFiles}
                      onOpen={agreementLifecycle.openPreview}
                      onRequestDelete={agreementLifecycle.requestDelete}
                      canDelete={canDeleteAgreement}
                      isDeleting={agreementLifecycle.isDeleting}
                      emptyMessage={`No ${fileFilterCategory} file uploaded.`}
                    />
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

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
