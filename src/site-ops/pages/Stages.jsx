import { useEffect, useMemo, useRef, useState } from "react";
import { toast, Bounce } from "../lib/toast";
import FormButton from "../components/material/MaterialForm/FormButton";
import {
  createPlotSize,
  createStage,
  createStageItemsBulk,
  deletePlotSize,
  deleteStage,
  deleteStageItem,
  getAllStages,
  getPlotSizes,
  updatePlotSize,
  updateStage,
  updateStageItem,
} from "../api/stage";
import { getAllProduct } from "../api/product";
import { CiEdit } from "react-icons/ci";
import { useDispatch, useSelector } from "react-redux";
import { ClipboardPaste, Copy, Plus, Search, Settings2, Trash2, X } from "lucide-react";
import { hideLoader, showLoader } from "../redux/loaderSlice";
import { DeleteModal } from "../components/DeleteModal";
import { useLiveTableUpdates } from "../hooks/useLiveTableUpdates";
import { getSortedStageItems } from "../components/satgeMaterialComponent/stageMaterialUtils";
import { CardGridSkeleton } from "../components/TableSkeleton";
import { RefreshWithHelp } from "../components/RefreshWithHelp";
import { Breadcrumbs } from "../components/Breadcrumbs";
import { createCacheFirstSession } from "../utils/cacheFirstSession";
import { CACHE_NS, invalidateDataCaches } from "../utils/dataCache";

const stagesSession = createCacheFirstSession(CACHE_NS.STAGES);
const stagesPlotSizesSession = createCacheFirstSession(
  CACHE_NS.DROPDOWN_PLOT_SIZES,
  { ttlMs: 10 * 60 * 1000 },
);
const stagesProductsSession = createCacheFirstSession(
  CACHE_NS.DROPDOWN_PRODUCTS,
  { ttlMs: 10 * 60 * 1000 },
);

const STAGE_ITEMS_CLIPBOARD_KEY = "stages_items_clipboard";

const readStageClipboard = () => {
  try {
    const raw = sessionStorage.getItem(STAGE_ITEMS_CLIPBOARD_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const stageName = String(parsed?.stageName || "").trim();
    if (!parsed?.stageId || !stageName) return null;
    return {
      ...parsed,
      stageName,
      items: Array.isArray(parsed.items) ? parsed.items : [],
    };
  } catch {
    return null;
  }
};

const writeStageClipboard = (payload) => {
  sessionStorage.setItem(STAGE_ITEMS_CLIPBOARD_KEY, JSON.stringify(payload));
};

const clearStageClipboardStorage = () => {
  sessionStorage.removeItem(STAGE_ITEMS_CLIPBOARD_KEY);
};

export const Stages = () => {
  const token = localStorage.getItem("token");
  const role = JSON.parse(localStorage.getItem("role"));
  const canManage = ["super_admin", "admin", "qa", "director"].includes(role);
  const reduxProducts = useSelector((state) => state?.product?.list || []);
  const dispatch = useDispatch();

  const [stages, setStages] = useState([]);
  const [products, setProducts] = useState([]);
  const [plotSizes, setPlotSizes] = useState([]);
  const [selectedPlotSizeId, setSelectedPlotSizeId] = useState(null);
  const [isStageModalOpen, setIsStageModalOpen] = useState(false);
  const [isItemModalOpen, setIsItemModalOpen] = useState(false);
  const [isEditItemModalOpen, setIsEditItemModalOpen] = useState(false);
  const [isAddPlotModalOpen, setIsAddPlotModalOpen] = useState(false);
  const [isManagePlotModalOpen, setIsManagePlotModalOpen] = useState(false);
  const [selectedStage, setSelectedStage] = useState(null);
  const [editingItem, setEditingItem] = useState(null);
  const [editItemForm, setEditItemForm] = useState({ productId: "", qty: "" });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [stageName, setStageName] = useState("");
  const [formPlotSizeId, setFormPlotSizeId] = useState("");
  const [editingStageId, setEditingStageId] = useState(null);
  const [itemForm, setItemForm] = useState({ productIds: [], qtyById: {} });
  const [productSearch, setProductSearch] = useState("");
  const [newPlotSizeName, setNewPlotSizeName] = useState("");
  const [editingPlotSize, setEditingPlotSize] = useState(null);
  const [isStagesLoading, setIsStagesLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [copiedStageItems, setCopiedStageItems] = useState(() => readStageClipboard());
  const [isPasteStageModalOpen, setIsPasteStageModalOpen] = useState(false);
  const [pasteStageName, setPasteStageName] = useState("");
  const [pastePlotSizeId, setPastePlotSizeId] = useState("");
  const [isPastingStage, setIsPastingStage] = useState(false);
  const resetPollingRef = useRef(null);
  const selectedPlotSizeIdRef = useRef(null);

  const extractList = (res) => {
    if (Array.isArray(res)) return res;
    if (Array.isArray(res?.data)) return res.data;
    if (Array.isArray(res?.data?.data)) return res.data.data;
    return [];
  };

  const applyPlotSizes = (list) => {
    const next = Array.isArray(list) ? list : [];
    setPlotSizes(next);
    setSelectedPlotSizeId((prev) => {
      if (prev && next.some((p) => Number(p.id) === Number(prev))) return prev;
      const other = next.find(
        (p) => String(p.name || "").toLowerCase() === "other",
      );
      return other?.id || next[0]?.id || null;
    });
  };

  const fetchPlotSizes = async (force = false) => {
    const result = await stagesPlotSizesSession.run({
      keyParts: { all: 1 },
      force,
      silent: true,
      apply: applyPlotSizes,
      fetcher: async ({ signal }) => {
        const res = await getPlotSizes(token, { signal });
        const list = extractList(res?.data ? res : res?.response?.data);
        if (!(res?.status === 200 || list.length > 0)) return null;
        return list;
      },
    });
    return (
      result?.data ||
      stagesPlotSizesSession.getCached({ all: 1 }) ||
      []
    );
  };

  // Fetch all stages once; plot-size chips filter client-side.
  const fetchData = async (options = {}) => {
    const { silent = false, force = false } = options;
    dispatch(hideLoader());
    await stagesSession.run({
      keyParts: { all: 1 },
      silent,
      force,
      setLoading: setIsStagesLoading,
      apply: (payload) => {
        const stageList = Array.isArray(payload?.stages) ? payload.stages : [];
        const productList = Array.isArray(payload?.products)
          ? payload.products
          : [];
        setStages(stageList);
        if (productList.length > 0) {
          setProducts(productList);
        } else if (reduxProducts.length > 0) {
          setProducts(reduxProducts);
        }
      },
      fetcher: async ({ signal }) => {
        const [stageRes, productRes] = await Promise.all([
          getAllStages(token, {}, { signal }),
          getAllProduct(token, { signal }),
        ]);
        const stageList = extractList(
          stageRes?.data ? stageRes : stageRes?.response?.data,
        );
        const productList = extractList(
          productRes?.data ? productRes : productRes?.response?.data,
        );
        if (productList.length > 0) {
          stagesProductsSession.cache.set({ all: 1 }, productList);
        }
        return {
          stages:
            stageRes?.status === 200 || Array.isArray(stageList)
              ? stageList
              : [],
          products: productList,
        };
      },
    });
  };

  const handleRefreshStages = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      invalidateDataCaches(
        CACHE_NS.STAGES,
        CACHE_NS.DROPDOWN_PLOT_SIZES,
        CACHE_NS.DROPDOWN_PRODUCTS,
      );
      await Promise.all([
        fetchPlotSizes(true),
        fetchData({ silent: true, force: true }),
      ]);
      resetPollingRef.current?.();
    } finally {
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    selectedPlotSizeIdRef.current = selectedPlotSizeId;
  }, [selectedPlotSizeId]);

  useEffect(() => {
    const boot = async () => {
      await Promise.all([fetchPlotSizes(), fetchData()]);
    };
    boot();
  }, []);

  useLiveTableUpdates({
    refresh: async () => {
      invalidateDataCaches(
        CACHE_NS.STAGES,
        CACHE_NS.DROPDOWN_PLOT_SIZES,
        CACHE_NS.DROPDOWN_PRODUCTS,
      );
      await Promise.all([
        fetchData({ silent: true, force: true }),
        fetchPlotSizes(true),
      ]);
    },
    channelKey: "stages-management-all",
    tables: [
      process.env.REACT_APP_SUPABASE_STAGES_TABLE || "Stage",
      process.env.REACT_APP_SUPABASE_STAGE_ITEMS_TABLE || "StageItem",
      process.env.REACT_APP_SUPABASE_PRODUCTS_TABLE || "Product",
      process.env.REACT_APP_SUPABASE_PLOT_SIZES_TABLE || "PlotSize",
    ],
    dependencies: [token],
    resetPollingRef,
  });

  useEffect(() => {
    if ((!products || products.length === 0) && reduxProducts.length > 0) {
      setProducts(reduxProducts);
    }
  }, [reduxProducts]);

  const sortedProducts = useMemo(
    () => getSortedStageItems(products, (p) => String(p?.name || "").trim()),
    [products],
  );

  const filteredStages = useMemo(() => {
    if (!selectedPlotSizeId) return stages;
    return (stages || []).filter(
      (stage) => Number(stage?.plotSizeId) === Number(selectedPlotSizeId),
    );
  }, [stages, selectedPlotSizeId]);

  const sortedStages = useMemo(
    () =>
      getSortedStageItems(filteredStages, (s) => String(s?.name || "").trim()).map(
        (stage) => ({
          ...stage,
          items: getSortedStageItems(stage.items || [], (item) =>
            String(item?.product?.name || "").trim(),
          ),
        }),
      ),
    [filteredStages],
  );

  const selectedProduct = useMemo(
    () =>
      sortedProducts.filter((p) =>
        (itemForm.productIds || []).map(String).includes(String(p.id)),
      ),
    [sortedProducts, itemForm.productIds],
  );

  const filteredSelectableProducts = useMemo(() => {
    const q = String(productSearch || "").trim().toLowerCase();
    if (!q) return sortedProducts;
    return sortedProducts.filter((p) => {
      const name = String(p?.name || "").toLowerCase();
      const unit = String(p?.unit || "").toLowerCase();
      return name.includes(q) || unit.includes(q);
    });
  }, [sortedProducts, productSearch]);

  const chipClass = (isActive) =>
    `rounded-lg px-3.5 py-2 text-sm font-medium transition whitespace-nowrap ${
      isActive
        ? "bg-[var(--theme-color)] text-white shadow-sm"
        : "bg-[#F3F4F6] text-[#1E293B] hover:bg-[#E5E7EB]"
    }`;

  const resetStageForm = () => {
    setStageName("");
    setFormPlotSizeId(selectedPlotSizeId ? String(selectedPlotSizeId) : "");
    setEditingStageId(null);
  };

  const openAddStageModal = () => {
    setEditingStageId(null);
    setStageName("");
    setFormPlotSizeId(selectedPlotSizeId ? String(selectedPlotSizeId) : "");
    setIsStageModalOpen(true);
  };

  const handleCreateStage = async (e) => {
    e.preventDefault();
    const plotSizeId = Number(formPlotSizeId);
    if (!stageName.trim()) {
      toast.error("Stage name is required", { transition: Bounce, theme: "colored" });
      return;
    }
    if (!Number.isFinite(plotSizeId) || plotSizeId <= 0) {
      toast.error("Please select a plot size", { transition: Bounce, theme: "colored" });
      return;
    }
    setIsSubmitting(true);
    const payload = {
      name: stageName.trim(),
      plotSizeId,
    };
    const res = editingStageId
      ? await updateStage(editingStageId, payload, token)
      : await createStage(payload, token);
    setIsSubmitting(false);
    if (res?.status === 201 || res?.status === 200) {
      toast.success(
        editingStageId ? "Stage updated successfully" : "Stage created successfully",
        { transition: Bounce, theme: "colored" },
      );
      resetStageForm();
      setIsStageModalOpen(false);
      setSelectedPlotSizeId(plotSizeId);
      invalidateDataCaches(CACHE_NS.STAGES);
      fetchData({ silent: true, force: true });
      return;
    }
    toast.error(
      res?.message || (editingStageId ? "Failed to update stage" : "Failed to create stage"),
      { transition: Bounce, theme: "colored" },
    );
  };

  const openEditStageModal = (stage) => {
    setEditingStageId(stage.id);
    setStageName(stage.name || "");
    setFormPlotSizeId(
      stage?.plotSizeId
        ? String(stage.plotSizeId)
        : selectedPlotSizeId
          ? String(selectedPlotSizeId)
          : "",
    );
    setIsStageModalOpen(true);
  };

  const openAddItemModal = (stage) => {
    setSelectedStage(stage);
    setItemForm({ productIds: [], qtyById: {} });
    setProductSearch("");
    setIsItemModalOpen(true);
    getAllProduct(token).then((productRes) => {
      const productList = extractList(productRes?.data ? productRes : productRes?.response?.data);
      if (productList.length > 0) setProducts(productList);
    });
  };

  const toggleItemProduct = (productId) => {
    const pid = String(productId ?? "");
    setItemForm((prev) => {
      const current = Array.isArray(prev.productIds) ? prev.productIds : [];
      const exists = current.includes(pid);
      const nextIds = exists ? current.filter((id) => id !== pid) : [...current, pid];
      const nextQty = { ...(prev.qtyById || {}) };
      if (exists) {
        delete nextQty[pid];
      } else if (nextQty[pid] == null) {
        nextQty[pid] = "";
      }
      return {
        productIds: nextIds,
        qtyById: nextQty,
      };
    });
  };

  const setItemQty = (productId, value) => {
    const pid = String(productId ?? "");
    setItemForm((prev) => ({
      ...prev,
      qtyById: {
        ...(prev.qtyById || {}),
        [pid]: value,
      },
    }));
  };

  const handleCreateItem = async (e) => {
    e.preventDefault();
    if (!selectedStage?.id || !itemForm.productIds?.length) return;
    setIsSubmitting(true);
    const quantities = {};
    (itemForm.productIds || []).forEach((id) => {
      const raw = itemForm.qtyById?.[id];
      const qty = Number(raw);
      quantities[id] = Number.isFinite(qty) ? qty : 0;
    });
    const res = await createStageItemsBulk(
      selectedStage.id,
      { productIds: itemForm.productIds, quantities },
      token,
    );
    setIsSubmitting(false);
    if (res?.status === 201) {
      toast.success("Stage items added successfully", { transition: Bounce, theme: "colored" });
      setIsItemModalOpen(false);
      setProductSearch("");
      invalidateDataCaches(CACHE_NS.STAGES);
      fetchData({ silent: true, force: true });
      return;
    }
    toast.error(res?.message || "Failed to add stage items", { transition: Bounce, theme: "colored" });
  };

  const handleDeleteItem = async (stageId, itemId) => {
    const res = await deleteStageItem(stageId, itemId, token);
    if (res?.status === 200) {
      toast.success("Stage item deleted successfully", { transition: Bounce, theme: "colored" });
      invalidateDataCaches(CACHE_NS.STAGES);
      fetchData({ silent: true, force: true });
      return;
    }
    toast.error(res?.message || "Failed to delete stage item", {
      transition: Bounce,
      theme: "colored",
    });
  };

  const handleDeleteStage = async (stageId) => {
    const res = await deleteStage(stageId, token);
    if (res?.status === 200) {
      toast.success("Stage deleted successfully", {
        transition: Bounce,
        theme: "colored",
      });
      invalidateDataCaches(CACHE_NS.STAGES);
      fetchData({ silent: true, force: true });
      return;
    }
    toast.error(res?.message || "Failed to delete stage", {
      transition: Bounce,
      theme: "colored",
    });
  };

  const handleCopyStageItems = (stage) => {
    const stageNameValue = String(stage?.name || "").trim();
    if (!stageNameValue) {
      toast.error("Stage name is missing", {
        transition: Bounce,
        theme: "colored",
      });
      return;
    }

    const items = (stage?.items || [])
      .map((item) => {
        const productId = String(item?.productId || item?.product?.id || "").trim();
        if (!productId) return null;
        const qty = Number(item?.qty);
        return {
          productId,
          qty: Number.isFinite(qty) ? qty : 0,
          name: item?.product?.name || "",
          unit: item?.product?.unit || "",
        };
      })
      .filter(Boolean);

    const payload = {
      stageId: Number(stage.id),
      stageName: stageNameValue,
      plotSizeId: stage?.plotSizeId ? Number(stage.plotSizeId) : null,
      items,
      copiedAt: Date.now(),
    };
    writeStageClipboard(payload);
    setCopiedStageItems(payload);
    toast.success(
      items.length
        ? `Copied stage "${payload.stageName}" with ${items.length} item${items.length === 1 ? "" : "s"}`
        : `Copied stage "${payload.stageName}"`,
      { transition: Bounce, theme: "colored" },
    );
  };

  const handleClearCopiedStageItems = () => {
    clearStageClipboardStorage();
    setCopiedStageItems(null);
    setIsPasteStageModalOpen(false);
    setPasteStageName("");
    setPastePlotSizeId("");
  };

  const openPasteStageModal = () => {
    const latest = readStageClipboard() || copiedStageItems;
    if (!latest?.stageName) {
      toast.error("Copy a stage first, then paste", {
        transition: Bounce,
        theme: "colored",
      });
      return;
    }
    setCopiedStageItems(latest);

    const preferredPlot =
      selectedPlotSizeId ||
      latest.plotSizeId ||
      plotSizes[0]?.id ||
      "";
    const plotId = preferredPlot ? String(preferredPlot) : "";

    // Avoid unique name conflict on same plot size by defaulting to "(Copy)".
    const nameTaken = (stages || []).some(
      (stage) =>
        Number(stage.plotSizeId) === Number(plotId) &&
        String(stage.name || "").trim().toLowerCase() ===
          String(latest.stageName || "").trim().toLowerCase(),
    );
    setPasteStageName(
      nameTaken ? `${latest.stageName} (Copy)` : latest.stageName,
    );
    setPastePlotSizeId(plotId);
    setIsPasteStageModalOpen(true);
  };

  const closePasteStageModal = () => {
    if (isPastingStage) return;
    setIsPasteStageModalOpen(false);
    setPasteStageName("");
    setPastePlotSizeId("");
  };

  const handleSavePasteStage = async (e) => {
    e?.preventDefault?.();
    if (!copiedStageItems?.stageName) return;

    const name = String(pasteStageName || "").trim();
    const plotSizeId = Number(pastePlotSizeId);
    if (!name) {
      toast.error("Stage name is required", { transition: Bounce, theme: "colored" });
      return;
    }
    if (!Number.isFinite(plotSizeId) || plotSizeId <= 0) {
      toast.error("Please select a plot size", {
        transition: Bounce,
        theme: "colored",
      });
      return;
    }

    setIsPastingStage(true);
    try {
      const createRes = await createStage({ name, plotSizeId }, token);
      if (!(createRes?.status === 201 && createRes?.data?.id)) {
        toast.error(createRes?.message || "Failed to create stage", {
          transition: Bounce,
          theme: "colored",
        });
        return;
      }

      const newStageId = Number(createRes.data.id);
      const items = Array.isArray(copiedStageItems.items)
        ? copiedStageItems.items
        : [];

      if (items.length) {
        const productIds = items.map((item) => item.productId);
        const quantities = {};
        items.forEach((item) => {
          quantities[item.productId] = item.qty;
        });
        const itemsRes = await createStageItemsBulk(
          newStageId,
          { productIds, quantities },
          token,
        );
        if (itemsRes?.status !== 201) {
          toast.error(
            itemsRes?.message ||
              "Stage created, but failed to paste items. Add items manually.",
            { transition: Bounce, theme: "colored" },
          );
          setSelectedPlotSizeId(plotSizeId);
          setIsPasteStageModalOpen(false);
          setPasteStageName("");
          setPastePlotSizeId("");
          invalidateDataCaches(CACHE_NS.STAGES);
          fetchData({ silent: true, force: true });
          return;
        }
      }

      toast.success(
        items.length
          ? `Stage "${name}" pasted with ${items.length} item${items.length === 1 ? "" : "s"}`
          : `Stage "${name}" pasted`,
        { transition: Bounce, theme: "colored" },
      );
      setSelectedPlotSizeId(plotSizeId);
      setIsPasteStageModalOpen(false);
      setPasteStageName("");
      setPastePlotSizeId("");
      invalidateDataCaches(CACHE_NS.STAGES);
      fetchData({ silent: true, force: true });
    } finally {
      setIsPastingStage(false);
    }
  };

  const openDeleteItemModal = (stageId, itemId) => {
    setDeleteTarget({ type: "item", stageId, itemId });
    setIsDeleteOpen(true);
  };

  const openDeleteStageModal = (stage) => {
    setDeleteTarget({
      type: "stage",
      stageId: stage.id,
      stageName: stage.name,
    });
    setIsDeleteOpen(true);
  };

  const openEditItemModal = (stage, item) => {
    setSelectedStage(stage);
    setEditingItem(item);
    setEditItemForm({
      productId: item?.productId ? String(item.productId) : String(item?.product?.id || ""),
      qty: item?.qty != null ? String(item.qty) : "0",
    });
    setIsEditItemModalOpen(true);
    if (!products.length) {
      getAllProduct(token).then((productRes) => {
        const productList = extractList(
          productRes?.data ? productRes : productRes?.response?.data,
        );
        if (productList.length > 0) setProducts(productList);
      });
    }
  };

  const handleUpdateItem = async (e) => {
    e.preventDefault();
    if (!selectedStage?.id || !editingItem?.id) return;
    const productId = String(editItemForm.productId || "").trim();
    const qty = Number(editItemForm.qty);
    if (!productId) {
      toast.error("Please select a product", { transition: Bounce, theme: "colored" });
      return;
    }
    if (!Number.isFinite(qty)) {
      toast.error("Please enter a valid qty", { transition: Bounce, theme: "colored" });
      return;
    }
    setIsSubmitting(true);
    const res = await updateStageItem(
      selectedStage.id,
      editingItem.id,
      { productId, qty },
      token,
    );
    setIsSubmitting(false);
    if (res?.status === 200) {
      toast.success("Stage item updated successfully", {
        transition: Bounce,
        theme: "colored",
      });
      setIsEditItemModalOpen(false);
      setEditingItem(null);
      invalidateDataCaches(CACHE_NS.STAGES);
      fetchData({ silent: true, force: true });
      return;
    }
    toast.error(res?.message || "Failed to update stage item", {
      transition: Bounce,
      theme: "colored",
    });
  };

  const handleAddPlotSize = async (e) => {
    e.preventDefault();
    const name = newPlotSizeName.trim();
    if (!name) return;
    setIsSubmitting(true);
    const res = await createPlotSize({ name }, token);
    setIsSubmitting(false);
    if (res?.status === 201) {
      toast.success("Plot size added", { transition: Bounce, theme: "colored" });
      setNewPlotSizeName("");
      setIsAddPlotModalOpen(false);
      invalidateDataCaches(CACHE_NS.DROPDOWN_PLOT_SIZES);
      const list = await fetchPlotSizes(true);
      if (res?.data?.id) setSelectedPlotSizeId(res.data.id);
      else if (list?.length) {
        const match = list.find((p) => String(p.name).toLowerCase() === name.toLowerCase());
        if (match) setSelectedPlotSizeId(match.id);
      }
      return;
    }
    toast.error(res?.message || "Failed to add plot size", {
      transition: Bounce,
      theme: "colored",
    });
  };

  const handleSavePlotSizeEdit = async (e) => {
    e.preventDefault();
    if (!editingPlotSize?.id || !String(editingPlotSize.name || "").trim()) return;
    setIsSubmitting(true);
    const res = await updatePlotSize(
      editingPlotSize.id,
      { name: String(editingPlotSize.name).trim() },
      token,
    );
    setIsSubmitting(false);
    if (res?.status === 200) {
      toast.success("Plot size updated", { transition: Bounce, theme: "colored" });
      setEditingPlotSize(null);
      invalidateDataCaches(CACHE_NS.DROPDOWN_PLOT_SIZES);
      await fetchPlotSizes(true);
      return;
    }
    toast.error(res?.message || "Failed to update plot size", {
      transition: Bounce,
      theme: "colored",
    });
  };

  const handleDeletePlotSize = async (plotSize) => {
    if (!plotSize?.id) return;
    const res = await deletePlotSize(plotSize.id, token);
    if (res?.status === 200) {
      toast.success("Plot size deleted", { transition: Bounce, theme: "colored" });
      if (Number(selectedPlotSizeId) === Number(plotSize.id)) {
        setSelectedPlotSizeId(null);
      }
      invalidateDataCaches(CACHE_NS.DROPDOWN_PLOT_SIZES);
      await fetchPlotSizes(true);
      return;
    }
    toast.error(res?.message || "Failed to delete plot size", {
      transition: Bounce,
      theme: "colored",
    });
  };

  return (
    <div className="flex min-h-full w-full flex-col gap-6 bg-slate-50 p-4 sm:p-6">
      <section className="flex flex-col gap-2 sm:gap-3">
        <Breadcrumbs
          items={[
            { label: "Home", to: "/" },
            { label: "Stages Management" },
          ]}
        />
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-bold tracking-tight text-slate-900">
              Stages Management
            </h1>
            <p className="mt-0.5 text-xs text-slate-500">
              Manage plot-size stages and material item templates.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <RefreshWithHelp
              onRefresh={handleRefreshStages}
              isRefreshing={isRefreshing}
              helpMessage="All stages load once, then plot-size chips filter locally. Data also updates every 2 minutes."
            />
            {canManage && (
              <FormButton
                type="button"
                variant="primary"
                onClick={openAddStageModal}
                disabled={!plotSizes.length}
              >
                Add New Stage
              </FormButton>
            )}
          </div>
        </div>
      </section>

      <div className="w-full">
        <div className="mb-2.5 text-[15px] font-semibold text-[#334155]">
          Plot Size
        </div>
        <div className="flex items-center gap-3">
          <div className="theme-scrollbar min-w-0 flex-1 overflow-x-auto pb-1">
            <div className="flex w-max items-center gap-2">
              {plotSizes.map((plot) => (
                <button
                  key={plot.id}
                  type="button"
                  className={chipClass(
                    Number(selectedPlotSizeId) === Number(plot.id),
                  )}
                  onClick={() => setSelectedPlotSizeId(plot.id)}
                >
                  {plot.name}
                </button>
              ))}
              {!plotSizes.length ? (
                <span className="text-xs text-slate-400">
                  Loading plot sizes…
                </span>
              ) : null}
            </div>
          </div>
          {canManage ? (
            <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsAddPlotModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-[#CBD5E1] bg-white px-3.5 py-2 text-sm font-medium text-[#475569] transition hover:border-[var(--theme-color)] hover:text-[var(--theme-color)]"
              >
                <Plus className="h-4 w-4" />
                Add Plot Size
              </button>
              <button
                type="button"
                onClick={() => setIsManagePlotModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-sm font-medium text-[#334155] transition hover:border-[var(--theme-color)] hover:text-[var(--theme-color)]"
              >
                <Settings2 className="h-4 w-4" />
                Manage Plot Size
              </button>
            </div>
          ) : null}
        </div>
      </div>

      {canManage && copiedStageItems?.stageName ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--theme-color)]/25 bg-[var(--theme-color)]/5 px-3 py-2.5">
          <p className="text-sm text-slate-700">
            Copied stage{" "}
            <span className="font-semibold text-slate-900">
              {copiedStageItems.stageName}
            </span>
            {copiedStageItems.items?.length
              ? ` with ${copiedStageItems.items.length} item${
                  copiedStageItems.items.length === 1 ? "" : "s"
                }`
              : ""}
            . Click <span className="font-semibold">Paste Stage</span> to create it on a plot size.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => openPasteStageModal()}
              className="inline-flex items-center gap-1 rounded-lg bg-[var(--theme-color)] px-2.5 py-1.5 text-xs font-medium text-white hover:opacity-90"
            >
              <ClipboardPaste className="h-3.5 w-3.5" />
              Paste Stage
            </button>
            <button
              type="button"
              onClick={handleClearCopiedStageItems}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              <X className="h-3.5 w-3.5" />
              Clear
            </button>
          </div>
        </div>
      ) : null}

      <div className="grid grid-cols-2 md:grid-cols-2 gap-4">
        {isStagesLoading ? (
          <div className="col-span-2">
            <CardGridSkeleton cards={4} />
          </div>
        ) : !isStagesLoading && sortedStages.length === 0 ? (
          <div className="col-span-2 p-4 rounded-lg border border-gray-200 bg-white text-gray-600">
            No stages for this plot size.
          </div>
        ) : null}
        {sortedStages.map((stage) => (
          <div key={stage.id} className="bg-white border border-gray-200 rounded-lg p-4">
            <div className="flex items-center justify-between mb-3 gap-2">
              <h3 className="font-semibold text-lg min-w-0 truncate">{stage.name}</h3>
              {canManage && (
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    className="p-2 rounded-md border border-gray-300 text-gray-700 hover:bg-gray-50"
                    onClick={() => openEditStageModal(stage)}
                    title="Edit Stage"
                  >
                    <CiEdit className="w-5 h-5" />
                  </button>
                  <button
                    className="p-2 rounded-md border border-gray-300 text-gray-700 hover:bg-gray-50"
                    onClick={() => handleCopyStageItems(stage)}
                    title="Copy stage (name + items)"
                  >
                    <Copy className="w-4 h-4" />
                  </button>
                  <button
                    className="p-2 rounded-md border border-red-200 text-red-600 hover:bg-red-50"
                    onClick={() => openDeleteStageModal(stage)}
                    title="Delete Stage"
                  >
                    <Trash2 className="w-5 h-5" />
                  </button>
                  <button
                    className="text-sm px-3 py-1 rounded-md bg-[var(--theme-color)] text-white"
                    onClick={() => openAddItemModal(stage)}
                  >
                    Add Item
                  </button>
                </div>
              )}
            </div>
            <div className="overflow-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b">
                    <th className="text-left py-2">Product</th>
                    <th className="text-left py-2">Unit</th>
                    <th className="text-left py-2">Qty</th>
                    {canManage && <th className="text-left py-2">Action</th>}
                  </tr>
                </thead>
                <tbody>
                  {(stage.items || []).length === 0 ? (
                    <tr>
                      <td className="py-3 text-gray-500" colSpan={canManage ? 4 : 3}>
                        No items in this stage.
                      </td>
                    </tr>
                  ) : (
                    stage.items.map((item) => (
                      <tr key={item.id} className="border-b last:border-b-0">
                        <td className="py-2">{item?.product?.name || "-"}</td>
                        <td className="py-2">{item?.product?.unit || "-"}</td>
                        <td className="py-2 font-medium text-slate-800">
                          {item?.qty != null && item?.qty !== ""
                            ? Number(item.qty)
                            : 0}
                        </td>
                        {canManage && (
                          <td className="py-2">
                            <div className="flex items-center gap-1.5">
                              <button
                                className="p-1 rounded-md border border-gray-200 text-gray-700 hover:bg-gray-50"
                                title="Edit item"
                                onClick={() => openEditItemModal(stage, item)}
                              >
                                <CiEdit className="w-4 h-4" />
                              </button>
                              <button
                                className="p-1 rounded-md text-red-600 hover:bg-red-50"
                                title="Delete item"
                                onClick={() =>
                                  openDeleteItemModal(stage.id, item.id)
                                }
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </div>

      {isPasteStageModalOpen && copiedStageItems?.stageName ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          onClick={closePasteStageModal}
        >
          <div
            className="w-full max-w-lg rounded-xl bg-white p-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-xl font-semibold text-slate-900">Paste Stage</h2>
                <p className="mt-1 text-sm text-slate-500">
                  Create a new stage from{" "}
                  <span className="font-medium text-slate-700">
                    {copiedStageItems.stageName}
                  </span>
                  {copiedStageItems.items?.length
                    ? ` with ${copiedStageItems.items.length} item${
                        copiedStageItems.items.length === 1 ? "" : "s"
                      }`
                    : ""}
                  .
                </p>
              </div>
              <button
                type="button"
                onClick={closePasteStageModal}
                disabled={isPastingStage}
                className="rounded-full border border-gray-200 p-1.5 text-gray-400 hover:bg-gray-50 hover:text-gray-600 disabled:opacity-50"
                aria-label="Close"
              >
                <X size={14} />
              </button>
            </div>

            <form className="space-y-4" onSubmit={handleSavePasteStage}>
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Stage name
                </label>
                <input
                  type="text"
                  value={pasteStageName}
                  onChange={(e) => setPasteStageName(e.target.value)}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                  placeholder="Enter stage name"
                  required
                  disabled={isPastingStage}
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Plot size
                </label>
                <select
                  value={pastePlotSizeId}
                  onChange={(e) => setPastePlotSizeId(e.target.value)}
                  className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"
                  required
                  disabled={isPastingStage}
                >
                  <option value="" disabled>
                    Select plot size
                  </option>
                  {plotSizes.map((plot) => (
                    <option key={plot.id} value={plot.id}>
                      {plot.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Items ({copiedStageItems.items?.length || 0})
                </label>
                <div className="max-h-56 overflow-y-auto rounded-lg border border-gray-300">
                  {(copiedStageItems.items || []).length === 0 ? (
                    <p className="px-3 py-3 text-sm text-slate-500">
                      This stage has no items.
                    </p>
                  ) : (
                    <table className="w-full text-sm">
                      <thead className="sticky top-0 bg-slate-50">
                        <tr className="border-b">
                          <th className="px-3 py-2 text-left font-medium text-slate-600">
                            Product
                          </th>
                          <th className="px-3 py-2 text-left font-medium text-slate-600">
                            Unit
                          </th>
                          <th className="px-3 py-2 text-left font-medium text-slate-600">
                            Qty
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {copiedStageItems.items.map((item) => (
                          <tr
                            key={item.productId}
                            className="border-b last:border-b-0"
                          >
                            <td className="px-3 py-2">{item.name || "-"}</td>
                            <td className="px-3 py-2 text-slate-500">
                              {item.unit || "-"}
                            </td>
                            <td className="px-3 py-2 font-medium text-slate-800">
                              {item.qty}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <FormButton
                  type="button"
                  variant="secondary"
                  onClick={closePasteStageModal}
                  disabled={isPastingStage}
                >
                  Cancel
                </FormButton>
                <FormButton
                  type="submit"
                  variant="primary"
                  disabled={
                    isPastingStage ||
                    !String(pasteStageName || "").trim() ||
                    !pastePlotSizeId
                  }
                >
                  {isPastingStage ? "Saving..." : "Save"}
                </FormButton>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {isStageModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => {
            setIsStageModalOpen(false);
            resetStageForm();
          }}
        >
          <div className="bg-white w-full max-w-md rounded-xl p-4" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-xl font-semibold mb-4">
              {editingStageId ? "Edit Stage" : "Add New Stage"}
            </h2>
            <form className="space-y-4" onSubmit={handleCreateStage}>
              <div>
                <label className="block text-sm font-medium mb-1">Plot Size</label>
                <select
                  value={formPlotSizeId}
                  onChange={(e) => setFormPlotSizeId(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 bg-white"
                  required
                >
                  <option value="" disabled>
                    Select plot size
                  </option>
                  {plotSizes.map((plot) => (
                    <option key={plot.id} value={plot.id}>
                      {plot.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Stage Name</label>
                <input
                  value={stageName}
                  onChange={(e) => setStageName(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2"
                  placeholder="Enter stage name"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <FormButton
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setIsStageModalOpen(false);
                    resetStageForm();
                  }}
                >
                  Cancel
                </FormButton>
                <FormButton type="submit" variant="primary" disabled={isSubmitting}>
                  {isSubmitting ? "Saving..." : editingStageId ? "Update Stage" : "Save Stage"}
                </FormButton>
              </div>
            </form>
          </div>
        </div>
      )}

      {isEditItemModalOpen && selectedStage && editingItem && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => {
            setIsEditItemModalOpen(false);
            setEditingItem(null);
          }}
        >
          <div
            className="bg-white w-full max-w-md rounded-xl p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-xl font-semibold mb-4">
              Edit Item - {selectedStage.name}
            </h2>
            <form className="space-y-4" onSubmit={handleUpdateItem}>
              <div>
                <label className="block text-sm font-medium mb-1">Product</label>
                <select
                  value={editItemForm.productId}
                  onChange={(e) =>
                    setEditItemForm((prev) => ({
                      ...prev,
                      productId: e.target.value,
                    }))
                  }
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 bg-white"
                  required
                >
                  <option value="" disabled>
                    Select product
                  </option>
                  {sortedProducts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.unit})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Qty</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={editItemForm.qty}
                  onChange={(e) =>
                    setEditItemForm((prev) => ({ ...prev, qty: e.target.value }))
                  }
                  className="w-full border border-gray-300 rounded-lg px-3 py-2"
                  placeholder="Enter qty"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <FormButton
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setIsEditItemModalOpen(false);
                    setEditingItem(null);
                  }}
                >
                  Cancel
                </FormButton>
                <FormButton type="submit" variant="primary" disabled={isSubmitting}>
                  {isSubmitting ? "Saving..." : "Update Item"}
                </FormButton>
              </div>
            </form>
          </div>
        </div>
      )}

      {isItemModalOpen && selectedStage && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => {
            setIsItemModalOpen(false);
            setProductSearch("");
          }}
        >
          <div className="bg-white w-full max-w-md rounded-xl p-4" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-xl font-semibold mb-4">Add Item - {selectedStage.name}</h2>
            <form className="space-y-4" onSubmit={handleCreateItem}>
              <div>
                <label className="block text-sm font-medium mb-1">Select Products</label>
                <div className="relative mb-2">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                  <input
                    type="text"
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    placeholder="Search products..."
                    className="w-full rounded-lg border border-gray-300 py-2 pl-9 pr-3 text-sm outline-none focus:border-[var(--theme-color)] focus:ring-2 focus:ring-[var(--theme-color)]/15"
                  />
                </div>
                <div className="max-h-56 overflow-y-auto border border-gray-300 rounded-lg p-2 space-y-2">
                  {filteredSelectableProducts.length === 0 ? (
                    <p className="px-1 py-2 text-sm text-gray-500">No products match your search.</p>
                  ) : (
                    filteredSelectableProducts.map((p) => {
                      const checked = (itemForm.productIds || []).includes(String(p.id));
                      return (
                        <div
                          key={p.id}
                          className="flex items-center gap-2 text-sm rounded-md px-1 py-1 hover:bg-slate-50"
                        >
                          <label className="flex min-w-0 flex-1 items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleItemProduct(p.id)}
                            />
                            <span className="truncate">{p.name}</span>
                            <span className="shrink-0 text-gray-500">
                              ({p.unit}
                              {p.company_name ? ` · ${p.company_name}` : ""})
                            </span>
                          </label>
                          {checked ? (
                            <input
                              type="number"
                              min="0"
                              step="any"
                              value={itemForm.qtyById?.[p.id] ?? ""}
                              onChange={(e) => setItemQty(p.id, e.target.value)}
                              placeholder="Qty"
                              className="w-20 shrink-0 rounded-md border border-gray-300 px-2 py-1 text-sm"
                            />
                          ) : null}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Selected</label>
                <div className="w-full border border-gray-300 rounded-lg px-3 py-2 min-h-10 text-sm text-gray-700">
                  {selectedProduct.length > 0
                    ? selectedProduct
                        .map((p) => {
                          const qty = itemForm.qtyById?.[p.id];
                          return `${p.name} (${p.unit})${
                            qty !== "" && qty != null ? `: ${qty}` : ""
                          }`;
                        })
                        .join(", ")
                    : "No product selected"}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <FormButton
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setIsItemModalOpen(false);
                    setProductSearch("");
                  }}
                >
                  Cancel
                </FormButton>
                <FormButton type="submit" variant="primary" disabled={isSubmitting}>
                  {isSubmitting ? "Saving..." : "Save Item"}
                </FormButton>
              </div>
            </form>
          </div>
        </div>
      )}

      {isAddPlotModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setIsAddPlotModalOpen(false)}
        >
          <div className="bg-white w-full max-w-md rounded-xl p-4" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-xl font-semibold mb-4">Add Plot Size</h2>
            <form className="space-y-4" onSubmit={handleAddPlotSize}>
              <input
                value={newPlotSizeName}
                onChange={(e) => setNewPlotSizeName(e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2"
                placeholder="e.g. 7 Marla"
                required
              />
              <div className="grid grid-cols-2 gap-3">
                <FormButton type="button" variant="secondary" onClick={() => setIsAddPlotModalOpen(false)}>
                  Cancel
                </FormButton>
                <FormButton type="submit" variant="primary" disabled={isSubmitting}>
                  {isSubmitting ? "Saving..." : "Save"}
                </FormButton>
              </div>
            </form>
          </div>
        </div>
      )}

      {isManagePlotModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => {
            setIsManagePlotModalOpen(false);
            setEditingPlotSize(null);
          }}
        >
          <div className="bg-white w-full max-w-lg rounded-xl p-4" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-xl font-semibold mb-4">Manage Plot Size</h2>
            <div className="space-y-2 max-h-80 overflow-y-auto">
              {plotSizes.map((plot) => (
                <div
                  key={plot.id}
                  className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2"
                >
                  {editingPlotSize?.id === plot.id ? (
                    <form className="flex flex-1 items-center gap-2" onSubmit={handleSavePlotSizeEdit}>
                      <input
                        value={editingPlotSize.name}
                        onChange={(e) =>
                          setEditingPlotSize((prev) => ({ ...prev, name: e.target.value }))
                        }
                        className="flex-1 border border-gray-300 rounded-lg px-2 py-1.5 text-sm"
                      />
                      <FormButton type="submit" variant="primary" disabled={isSubmitting}>
                        Save
                      </FormButton>
                      <FormButton
                        type="button"
                        variant="secondary"
                        onClick={() => setEditingPlotSize(null)}
                      >
                        Cancel
                      </FormButton>
                    </form>
                  ) : (
                    <>
                      <span className="flex-1 text-sm font-medium text-slate-800">{plot.name}</span>
                      <button
                        type="button"
                        className="p-1.5 rounded-md border border-gray-200 text-gray-600 hover:bg-gray-50"
                        onClick={() => setEditingPlotSize({ id: plot.id, name: plot.name })}
                        title="Edit"
                      >
                        <CiEdit className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        className="p-1.5 rounded-md text-red-600 hover:bg-red-50"
                        onClick={() => handleDeletePlotSize(plot)}
                        title="Delete"
                        disabled={String(plot.name).toLowerCase() === "other"}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </>
                  )}
                </div>
              ))}
            </div>
            <div className="mt-4">
              <FormButton
                type="button"
                variant="secondary"
                onClick={() => {
                  setIsManagePlotModalOpen(false);
                  setEditingPlotSize(null);
                }}
              >
                Close
              </FormButton>
            </div>
          </div>
        </div>
      )}

      <DeleteModal
        isOpen={isDeleteOpen}
        title={
          deleteTarget?.type === "stage" ? "Delete Stage" : "Delete Item"
        }
        message={
          deleteTarget?.type === "stage"
            ? `Are you sure you want to delete "${deleteTarget.stageName || "this stage"}"? All items in this stage will also be removed.`
            : "Are you sure you want to delete this stage item?"
        }
        onClose={() => {
          setIsDeleteOpen(false);
          setDeleteTarget(null);
        }}
        onConfirm={async () => {
          if (!deleteTarget) return;
          if (deleteTarget.type === "stage") {
            await handleDeleteStage(deleteTarget.stageId);
          } else {
            await handleDeleteItem(deleteTarget.stageId, deleteTarget.itemId);
          }
          setIsDeleteOpen(false);
          setDeleteTarget(null);
        }}
      />
    </div>
  );
};
