"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  createStageMaterial,
  getStageMaterialById,
} from "../../api/stageMaterial";
import { getRequestBySiteId } from "../../api/request";
import { useLocation, useParams } from "react-router-dom";
import { Plus, FileText, Building, Pencil, Loader2 } from "lucide-react";
import { useDispatch, useSelector } from "react-redux";
import { toast } from "../../lib/toast";
import { sendStageNotification } from "../../api/webPush";
import { getAllStages } from "../../api/stage";
import { getAllProduct } from "../../api/product";
import { setProductList } from "../../redux/productSlice";
import { DeleteModal } from "../DeleteModal";
import { ExtraMaterialSection } from "./ExtraMaterialSection";
import { StageStatusBadge } from "./StageStatusBadge";
import { StageStatusFilter } from "./StageStatusFilter";
import {
  STAGE_STATUSES,
  canEditStageStatus,
  filterStageEntriesByStatus,
  formatQtyChanged,
  getDisplayStageNumber,
  getQtyChangedClassName,
  getSortedStageEntries,
  getSortedStageItems,
  getStageActorFromUser,
  getStageExtraMaterial,
  getStageRegularItems,
  hasPendingMaterialRequestsForStage,
  hasStageEndDate,
  hasStageStartDate,
  isStageNumberTaken,
  mapSectionsFromApi,
  normalizeStageStatus,
  parseStageNumber,
  prepareSectionsForSave,
  resolveStageStatus,
  suggestStageStatus,
  withQtyChangeMeta,
} from "./stageMaterialUtils";
import { formatDate } from "../../utils/dateFormat";
import { CardGridSkeleton } from "../TableSkeleton";
import { RefreshWithHelp } from "../RefreshWithHelp";
import { useLiveTableUpdates } from "../../hooks/useLiveTableUpdates";

export function StageFileUpload() {
  const [sections, setSections] = useState({});
  const [isOpen, setIsOpen] = useState(false);
  const fileInputRef = useRef();
  const resetPollingRef = useRef(null);
  const [editingItem, setEditingItem] = useState(null);
  const dispatch = useDispatch();
  const materialDescriptions = useSelector((state) => state?.product?.list);
  const { state: locationState } = useLocation();
  const { id: routeSiteId } = useParams();
  const siteName = useSelector((state) => state.site.siteName);
  const siteId = Number(routeSiteId || locationState || siteName?.id || 0);
  const sitePlotSize = String(
    siteName?.plot_size || siteName?.plotSize || siteName?.data?.plot_size || "",
  ).trim();
  const currentUser = JSON.parse(localStorage.getItem("user"));
  const stageActor = getStageActorFromUser(currentUser);
  const role = JSON.parse(localStorage.getItem("role"));
  const hasDirectorAccess = useSelector((state) => state?.edit?.isEdit);
  const token = localStorage.getItem("token");
  const [formData, setFormData] = useState({
    productId: "",
    qty: "",
    rate: "",
  });
  const [systemStages, setSystemStages] = useState([]);
  const [selectedSystemStage, setSelectedSystemStage] = useState("");
  const [customStageName, setCustomStageName] = useState("");
  const [newStageNumber, setNewStageNumber] = useState("");
  const [stageNumberError, setStageNumberError] = useState("");
  const [isAddItemOpen, setIsAddItemOpen] = useState(false);
  const [addItemStage, setAddItemStage] = useState("");
  const [addItemForm, setAddItemForm] = useState({
    productId: "",
    qty: "",
    rate: "",
  });
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [savingStageDates, setSavingStageDates] = useState("");
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [renamingStage, setRenamingStage] = useState(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [renameStageNumberDraft, setRenameStageNumberDraft] = useState("");
  const [renameStageNumberError, setRenameStageNumberError] = useState("");
  const [savingRename, setSavingRename] = useState(false);
  const [isAddExtraItemOpen, setIsAddExtraItemOpen] = useState(false);
  const [addExtraItemStage, setAddExtraItemStage] = useState("");
  const [editingExtraItemId, setEditingExtraItemId] = useState(null);
  const [addExtraItemForm, setAddExtraItemForm] = useState({
    productId: "",
    qty: "",
    rate: "",
  });
  const [savingExtraItem, setSavingExtraItem] = useState(false);
  const [statusFilter, setStatusFilter] = useState("all");
  const [savingStageStatus, setSavingStageStatus] = useState("");
  const [savingNewStage, setSavingNewStage] = useState(false);
  const [savingItemId, setSavingItemId] = useState(null);

  const getNextRowId = (rows) =>
    rows.length > 0 ? Math.max(...rows.map((r) => Number(r.id) || 0)) + 1 : 1;

  const sortedStageEntries = useMemo(
    () => getSortedStageEntries(sections),
    [sections],
  );

  const filteredStageEntries = useMemo(
    () => filterStageEntriesByStatus(sortedStageEntries, statusFilter),
    [sortedStageEntries, statusFilter],
  );

  const saveSectionsToDb = async (sectionsObj) => {
    const payload = prepareSectionsForSave(sectionsObj);
    await createStageMaterial({ siteId, data: payload }, token);
    return payload;
  };

  const getDaysLeftLabel = (endDate) => {
    if (!endDate) return "-";
    const end = new Date(endDate);
    if (Number.isNaN(end.getTime())) return "-";
    const now = new Date();
    const endOnly = new Date(end.getFullYear(), end.getMonth(), end.getDate());
    const nowOnly = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const diffMs = endOnly.getTime() - nowOnly.getTime();
    const days = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
    if (days >= 0) return `${days} days left`;
    return `${Math.abs(days)} days overdue`;
  };

  const handleAddStage = async (
    stageData,
    sectionName = null,
    keepOpen = false,
    options = {},
  ) => {
    const { silent = true, skipRefetch = true } = options;
    const stage = sectionName || stageData.stage;
    const { productId = "", qty = 0 } = stageData || {};
    const stageItems = Array.isArray(stageData?.items) ? stageData.items : [];

    if (!stage) {
      alert("Please select stage");
      return;
    }
    const hasProduct = Boolean(productId);
    if (hasProduct && !qty) {
      alert("Please add qty");
      return;
    }

    if (!silent) setLoading(true);
    try {
      const updatedSections = { ...sections };
      const currentStage = updatedSections[stage] || {
        status: STAGE_STATUSES.NOT_STARTED,
        items: [],
        extraMaterial: [],
      };

      const items = currentStage.items || [];
      const isEditing =
        editingItem?.id !== undefined && editingItem?.id !== null;

      let updatedItems;
      if (hasProduct && isEditing) {
        updatedItems = items.map((item) => {
          if (item.id !== editingItem.id) return item;
          const nextQty = Number.parseFloat(qty);
          const rate = Number.parseFloat(formData?.rate || 0);
          return {
            ...withQtyChangeMeta(item, nextQty, stageActor),
            rate,
            amount: nextQty * rate,
          };
        });
      } else if (hasProduct) {
        const newId =
          items.length > 0 ? Math.max(...items.map((i) => i.id || 0)) + 1 : 1;
        const nextQty = Number.parseFloat(qty);
        const rate = Number.parseFloat(formData?.rate || 0);
        const newItem = {
          ...withQtyChangeMeta(
            {
              id: newId,
              productId,
              rate,
              status: "In Progress",
            },
            nextQty,
            stageActor,
            { isCreate: true },
          ),
          amount: nextQty * rate,
        };
        updatedItems = [...items, newItem];
      } else {
        const sourceItems = stageItems.length > 0 ? stageItems : items;
        updatedItems = sourceItems.map((item) =>
          item?.updatedByName
            ? item
            : withQtyChangeMeta(item, item?.qty, stageActor, {
                isCreate: true,
              }),
        );
      }

      updatedSections[stage] = {
        ...currentStage,
        status: currentStage?.status || STAGE_STATUSES.NOT_STARTED,
        items: updatedItems,
        extraMaterial: getStageExtraMaterial(currentStage),
        createdBy: currentStage?.createdBy || stageActor.id,
        createdByName: currentStage?.createdByName || stageActor.name,
        updatedBy: stageActor.id,
        updatedByName: stageActor.name,
        updatedAt: new Date().toISOString(),
      };
      if (stageData?.stageNumber != null) {
        const fromInput = parseStageNumber(stageData.stageNumber);
        if (fromInput != null) updatedSections[stage].stageNumber = fromInput;
      } else if (parseStageNumber(currentStage?.stageNumber) != null) {
        updatedSections[stage].stageNumber = parseStageNumber(
          currentStage.stageNumber,
        );
      }

      const payload = await saveSectionsToDb(updatedSections);
      setSections(payload);
      sendStageNotification({
        siteId,
        stage,
        productId: hasProduct ? productId : undefined,
        qty: hasProduct ? qty : undefined,
        userId: currentUser.data.user.id,
        eventType: "stage_added",
      }).catch(() => {});
      setFormData({ description: "", unit: "", qty: "", rate: "" });
      if (!skipRefetch) {
        fetchStageMaterial();
      }
      if (keepOpen) {
        setEditingItem({ id: null, stage });
      } else {
        setEditingItem(null);
      }
    } catch (error) {
      console.error("❌ Failed to save:", error);
      alert("Failed to save. Please try again.");
    } finally {
      if (!silent) setLoading(false);
    }
  };

  const handleSaveAndMoveNext = async (stage, itemId) => {
    setSavingItemId(itemId);
    const stageSection = sections?.[stage];
    const stageItems = stageSection?.items || [];
    const currentIndex = stageItems.findIndex((i) => i.id === itemId);
    if (currentIndex < 0) return;

    const updatedStageItems = stageItems.map((item) => {
      if (item.id !== itemId) return item;
      const nextQty = Number(formData.qty || 0);
      const rate = Number(formData.rate || 0);
      return {
        ...withQtyChangeMeta(item, nextQty, stageActor),
        rate,
        amount: nextQty * rate,
      };
    });

    const updatedSections = {
      ...sections,
      [stage]: {
        ...stageSection,
        items: updatedStageItems,
        extraMaterial: getStageExtraMaterial(stageSection),
        updatedBy: stageActor.id,
        updatedByName: stageActor.name,
        updatedAt: new Date().toISOString(),
      },
    };

    // Optimistic UI update first (no blank/loading screen)
    setSections(updatedSections);
    setSavingEdit(true);
    try {
      const payload = await saveSectionsToDb(updatedSections);
      setSections(payload);
      const sortedItems = getSortedStageItems(
        updatedStageItems,
        (item) =>
          getProductDetailsById(item.productId).name ||
          String(item.productId ?? "")
      );
      
      const currentIndex = sortedItems.findIndex(
        (item) => item.id === itemId
      );

      // Move to next row for faster entry
      const nextItem = sortedItems[currentIndex + 1];
      if (nextItem) {
        setEditingItem({ id: nextItem.id, stage });
        setFormData({
          productId: nextItem.productId,
          qty: nextItem.qty,
          rate: nextItem.rate || 0,
        });
      } else {
        setEditingItem(null);
        setFormData({ productId: "", qty: "", rate: "" });
      }
    } catch (error) {
      console.error("Failed to save edited row:", error);
      alert("Failed to save. Please try again.");
      fetchStageMaterial();
    } finally {
      setSavingEdit(false);
    }
  };

  const handleOpenAddItem = (stage) => {
    if (resolveStageStatus(sections?.[stage]) === STAGE_STATUSES.COMPLETED) {
      alert(
        "Regular items cannot be added after the stage is completed. Use Extra Material.",
      );
      return;
    }
    setAddItemStage(stage);
    setAddItemForm({ productId: "", qty: "", rate: "" });
    setIsAddItemOpen(true);
  };

  const closeExtraItemModal = () => {
    setIsAddExtraItemOpen(false);
    setAddExtraItemStage("");
    setEditingExtraItemId(null);
    setAddExtraItemForm({ productId: "", qty: "", rate: "" });
  };

  const handleOpenAddExtraItem = (stage) => {
    setAddExtraItemStage(stage);
    setEditingExtraItemId(null);
    setAddExtraItemForm({ productId: "", qty: "", rate: "" });
    setIsAddExtraItemOpen(true);
  };

  const handleOpenEditExtraItem = (stage, item) => {
    setAddExtraItemStage(stage);
    setEditingExtraItemId(item.id);
    setAddExtraItemForm({
      productId: item.productId || "",
      qty: item.qty ?? "",
      rate: item.rate || 0,
    });
    setIsAddExtraItemOpen(true);
  };

  const handleSaveExtraItemFromModal = async () => {
    const productId = String(addExtraItemForm.productId || "");
    const qty = Number(addExtraItemForm.qty);
    const rate = Number(addExtraItemForm.rate);
    if (!addExtraItemStage || !productId || !qty) {
      alert("Please select product and add qty");
      return;
    }

    const stageSection = sections?.[addExtraItemStage] || {
      status: STAGE_STATUSES.NOT_STARTED,
      items: [],
      extraMaterial: [],
    };
    const extraItems = getStageExtraMaterial(stageSection);
    const safeRate = Number.isFinite(rate) ? rate : 0;
    let updatedExtra;
    if (editingExtraItemId != null) {
      updatedExtra = extraItems.map((item) => {
        if (item.id !== editingExtraItemId) return item;
        return {
          ...withQtyChangeMeta(item, qty, stageActor),
          productId,
          rate: safeRate,
          amount: qty * safeRate,
          status: item.status || "In Progress",
          id: item.id,
        };
      });
    } else {
      const newId = getNextRowId(extraItems);
      updatedExtra = [
        ...extraItems,
        {
          ...withQtyChangeMeta(
            {
              id: newId,
              productId,
              rate: safeRate,
              status: "In Progress",
            },
            qty,
            stageActor,
            { isCreate: true },
          ),
          amount: qty * safeRate,
        },
      ];
    }

    const nextSections = {
      ...sections,
      [addExtraItemStage]: {
        ...stageSection,
        extraMaterial: updatedExtra,
        updatedBy: stageActor.id,
        updatedByName: stageActor.name,
        updatedAt: new Date().toISOString(),
      },
    };

    setSections(nextSections);
    setIsAddExtraItemOpen(false);
    setSavingExtraItem(true);
    try {
      const payload = await saveSectionsToDb(nextSections);
      setSections(payload);
      closeExtraItemModal();
    } catch (error) {
      console.error("Failed to save extra material:", error);
      alert("Failed to save extra material. Please try again.");
      fetchStageMaterial();
      setIsAddExtraItemOpen(true);
    } finally {
      setSavingExtraItem(false);
    }
  };

  const handleSaveNewItemForStage = async () => {
    const productId = String(addItemForm.productId || "");
    const qty = Number(addItemForm.qty);
    const rate = Number(addItemForm.rate);
    if (!addItemStage || !productId || !qty) {
      alert("Please select product and add qty");
      return;
    }

    const stageSection = sections?.[addItemStage] || {
      status: STAGE_STATUSES.NOT_STARTED,
      items: [],
      extraMaterial: [],
    };
    const items = stageSection.items || [];
    const newId =
      items.length > 0 ? Math.max(...items.map((i) => i.id || 0)) + 1 : 1;
    const safeRate = Number.isFinite(rate) ? rate : 0;
    const nextSections = {
      ...sections,
      [addItemStage]: {
        ...stageSection,
        items: [
          ...items,
          {
            ...withQtyChangeMeta(
              {
                id: newId,
                productId,
                rate: safeRate,
                status: "In Progress",
              },
              qty,
              stageActor,
              { isCreate: true },
            ),
            amount: qty * safeRate,
          },
        ],
        extraMaterial: getStageExtraMaterial(stageSection),
        updatedBy: stageActor.id,
        updatedByName: stageActor.name,
        updatedAt: new Date().toISOString(),
      },
    };

    setSections(nextSections);
    // Close immediately for snappier UX while save runs in background.
    setIsAddItemOpen(false);
    try {
      const payload = await saveSectionsToDb(nextSections);
      setSections(payload);
      sendStageNotification({
        siteId,
        stage: addItemStage,
        productId,
        qty,
        userId: currentUser.data.user.id,
        eventType: "stage_added",
      }).catch(() => {});
    } catch (error) {
      console.error("Failed to add item:", error);
      alert("Failed to add item");
      fetchStageMaterial();
      setIsAddItemOpen(true);
    }
  };

  const handleDeleteStageFromSite = async (stageName) => {
    const nextSections = { ...sections };
    delete nextSections[stageName];
    try {
      const payload = await saveSectionsToDb(nextSections);
      setSections(payload);
    } catch (error) {
      console.error("Failed to delete stage:", error);
      alert("Failed to delete stage");
      fetchStageMaterial();
    }
  };

  const handleStageDateChange = (stageName, field, value) => {
    setSections((prev) => {
      const current = prev?.[stageName] || {};
      const nextSection = {
        ...current,
        [field]: value || "",
      };

      const hasStart = hasStageStartDate(
        field === "startDate" ? { startDate: value } : nextSection,
      );
      const hasEnd = hasStageEndDate(
        field === "endDate" ? { endDate: value } : nextSection,
      );

      if (!hasStart && !hasEnd) {
        nextSection.status = STAGE_STATUSES.NOT_STARTED;
        nextSection.statusSource = "auto";
      } else if (hasStart) {
        const currentStatus = normalizeStageStatus(current.status);
        if (currentStatus !== STAGE_STATUSES.COMPLETED) {
          // nextSection.status = STAGE_STATUSES.IN_PROGRESS;
          // nextSection.statusSource = "auto";
        }
      }

      return {
        ...prev,
        [stageName]: nextSection,
      };
    });
  };

  const canEditStageUpload =
    hasDirectorAccess ||
    role === "super_admin" ||
    role === "admin" ||
    role === "qa";

  const canChangeStageStatus = canEditStageStatus(role);

  const handleStageStatusChange = async (stageName, nextStatus) => {
    if (!canChangeStageStatus) return;

    const currentSection = sections?.[stageName];
    if (
      !hasStageStartDate(currentSection) ||
      !hasStageEndDate(currentSection)
    ) {
      toast.warning(
        `Add start and end dates for "${stageName}" before changing its status.`,
      );
      return;
    }

    try {
      const res = await getRequestBySiteId(siteId, token);
      const requests = Array.isArray(res?.data) ? res.data : [];
      if (hasPendingMaterialRequestsForStage(requests, stageName)) {
        toast.warning(
          `Cannot change status for "${stageName}". Finish all pending or in-progress material requests for this stage first.`,
        );
        return;
      }
    } catch (error) {
      console.error("Failed to check material requests:", error);
      toast.error(
        `Could not verify material requests for "${stageName}". Please try again.`,
      );
      return;
    }

    const nextSections = {
      ...sections,
      [stageName]: {
        ...(sections?.[stageName] || {}),
        status: nextStatus,
        statusSource: "manual",
        statusManual: true,
      },
    };

    setSections(nextSections);
    setSavingStageStatus(stageName);
    try {
      const payload = await saveSectionsToDb(nextSections);
      setSections(payload);
      toast.success(`"${stageName}" status updated to ${nextStatus}.`);
      sendStageNotification({
        siteId,
        stage: stageName,
        status: nextStatus,
        userId: currentUser?.data?.user?.id,
        eventType: "stage_status_updated",
      }).catch(() => {});
    } catch (error) {
      console.error("Failed to save stage status:", error);
      toast.error(
        `Failed to update status for "${stageName}". Please try again.`,
      );
      fetchStageMaterial();
    } finally {
      setSavingStageStatus("");
    }
  };

  // const handleApplySuggestedStatus = async (stageName) => {
  //   if (!canChangeStageStatus) return;
  //   const section = sections?.[stageName];
  //   if (!section) return;
  //   const suggested = suggestStageStatus(section);
  //   await handleStageStatusChange(stageName, suggested);
  // };

  const resetRenameEditor = () => {
    setRenamingStage(null);
    setRenameDraft("");
    setRenameStageNumberDraft("");
    setRenameStageNumberError("");
  };

  const handleStartRenameStage = (stageKey) => {
    const section = sections[stageKey];
    const saved = parseStageNumber(section?.stageNumber);
    const sortedIndex = getSortedStageEntries(sections).findIndex(
      ([key]) => key === stageKey,
    );
    setRenamingStage(stageKey);
    setRenameDraft(stageKey);
    setRenameStageNumberDraft(
      String(saved ?? getDisplayStageNumber(section, Math.max(sortedIndex, 0))),
    );
    setRenameStageNumberError("");
  };

  const handleSaveStageRename = async (oldKey) => {
    const trimmed = String(renameDraft || "").trim();
    if (!trimmed) {
      alert("Stage name cannot be empty.");
      return;
    }

    const parsedNumber = parseStageNumber(renameStageNumberDraft);
    if (parsedNumber == null) {
      setRenameStageNumberError(
        "Please enter a valid stage number (positive whole number).",
      );
      return;
    }
    if (isStageNumberTaken(sections, parsedNumber, oldKey)) {
      setRenameStageNumberError(
        "This stage number already exists for this site.",
      );
      return;
    }

    const currentSection = sections[oldKey] || {};
    const currentNumber = parseStageNumber(currentSection.stageNumber);
    const nameUnchanged = trimmed === oldKey;
    const numberUnchanged = parsedNumber === currentNumber;

    if (nameUnchanged && numberUnchanged) {
      resetRenameEditor();
      return;
    }
    if (!nameUnchanged && sections[trimmed]) {
      alert("A stage with this name already exists.");
      return;
    }

    const nextSections = { ...sections };
    const updatedSection = {
      ...currentSection,
      stageNumber: parsedNumber,
    };

    if (nameUnchanged) {
      nextSections[oldKey] = updatedSection;
    } else {
      nextSections[trimmed] = updatedSection;
      delete nextSections[oldKey];
    }

    setSavingRename(true);
    try {
      const payload = await saveSectionsToDb(nextSections);
      setSections(payload);
      if (editingItem?.stage === oldKey) {
        setEditingItem({ ...editingItem, stage: trimmed });
      }
      if (addItemStage === oldKey) setAddItemStage(trimmed);
      resetRenameEditor();
    } catch (error) {
      console.error("Failed to rename stage:", error);
      alert("Failed to update stage. Please try again.");
      fetchStageMaterial();
    } finally {
      setSavingRename(false);
    }
  };

  const handleSaveStageDates = async (stageName) => {
    const nextSections = { ...sections };
    setSavingStageDates(stageName);
    try {
      const payload = await saveSectionsToDb(nextSections);
      setSections(payload);
    } catch (error) {
      console.error("Failed to save stage dates:", error);
      alert("Failed to save stage dates");
      fetchStageMaterial();
    } finally {
      setSavingStageDates("");
    }
  };

  const fetchStageMaterial = async (options = {}) => {
    const { silent = false } = options;
    if (!silent) {
      setLoading(true);
    }
    try {
      if (!Number.isFinite(siteId) || siteId <= 0) {
        setSections({});
        return;
      }
      const res = await getStageMaterialById(siteId, token);
      setSections(mapSectionsFromApi(res?.data?.data || {}));
    } catch (error) {
      console.error("Failed to fetch stage materials:", error);
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  };

  const handleRefreshStageData = async () => {
    if (isRefreshing || !Number.isFinite(siteId) || siteId <= 0) return;
    setIsRefreshing(true);
    try {
      await fetchStageMaterial({ silent: true });
      resetPollingRef.current?.();
    } finally {
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    fetchStageMaterial();
  }, [siteId]);

  useLiveTableUpdates({
    refresh: fetchStageMaterial,
    channelKey: `upload-stage-${siteId}`,
    postgresWatch:
      Number.isFinite(siteId) && siteId > 0
        ? [
            {
              schema: "public",
              table:
                process.env.REACT_APP_SUPABASE_STAGE_MATERIALS_TABLE ||
                "StageMaterial",
              filter: `siteId=eq.${siteId}`,
            },
          ]
        : [],
    enabled: Number.isFinite(siteId) && siteId > 0,
    dependencies: [siteId, token],
    resetPollingRef,
  });
  // Mirror ST App.js product preload — needed so catalog materials resolve to names.
  useEffect(() => {
    let cancelled = false;
    const ensureProducts = async () => {
      if (Array.isArray(materialDescriptions) && materialDescriptions.length) {
        return;
      }
      if (!token) return;
      try {
        const res = await getAllProduct(token);
        if (cancelled) return;
        if (res?.status === 200 && Array.isArray(res?.data)) {
          dispatch(setProductList(res.data));
        }
      } catch (err) {
        console.error("Failed to load products for stage upload", err);
      }
    };
    ensureProducts();
    return () => {
      cancelled = true;
    };
  }, [dispatch, materialDescriptions, token]);

  // Prefer stages for this site's plot size (same source seedSiteStagesFromPlotSize uses).
  // Fall back to full catalog like ST if plot size is missing.
  useEffect(() => {
    let cancelled = false;
    const fetchSystemStages = async () => {
      if (!token) return;
      const params = sitePlotSize ? { plot_size: sitePlotSize } : {};
      const res = await getAllStages(token, params);
      if (cancelled) return;
      if (res?.status === 200) {
        const rows = Array.isArray(res?.data) ? res.data : [];
        // If plot filter returned nothing, fall back to all stages (ST behavior).
        if (!rows.length && sitePlotSize) {
          const all = await getAllStages(token);
          if (cancelled) return;
          if (all?.status === 200) {
            setSystemStages(Array.isArray(all?.data) ? all.data : []);
            return;
          }
        }
        setSystemStages(rows);
      }
    };
    fetchSystemStages();
    return () => {
      cancelled = true;
    };
  }, [token, sitePlotSize]);
  const deleteItems = async (updated) => {
    const payload = await saveSectionsToDb(updated);
    setSections(payload);
  };

  const openDeleteModal = (target) => {
    setDeleteTarget(target);
    setIsDeleteOpen(true);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    if (deleteTarget.type === "stage") {
      await handleDeleteStageFromSite(deleteTarget.stage);
    }
    if (deleteTarget.type === "item") {
      const { stage, item } = deleteTarget;
      const items = sections?.[stage]?.items || [];
      const updated = {
        ...sections,
        [stage]: {
          ...(sections?.[stage] || {}),
          items: items.filter((i) => i.id !== item.id),
          extraMaterial: getStageExtraMaterial(sections?.[stage]),
        },
      };
      setSections(updated);
      await deleteItems(updated);
    }
    if (deleteTarget.type === "extraItem") {
      const { stage, item } = deleteTarget;
      const extraItems = getStageExtraMaterial(sections?.[stage]);
      const updated = {
        ...sections,
        [stage]: {
          ...(sections?.[stage] || {}),
          extraMaterial: extraItems.filter((i) => i.id !== item.id),
        },
      };
      if (editingExtraItemId === item.id && addExtraItemStage === stage) {
        closeExtraItemModal();
      }
      setSections(updated);
      await deleteItems(updated);
    }
    setDeleteTarget(null);
    setIsDeleteOpen(false);
  };

  const getProductDetailsById = (id, fallbackProduct = null) => {
    const key = String(id ?? "").trim();
    const product = materialDescriptions?.find(
      (p) => String(p?.id ?? "").trim() === key,
    );
    if (product) {
      return {
        name: product.name,
        unit: product.unit,
      };
    }
    if (fallbackProduct?.name) {
      return {
        name: fallbackProduct.name,
        unit: fallbackProduct.unit || "",
      };
    }
    return {
      name: "",
      unit: "",
    };
  };

  useEffect(() => {}, [hasDirectorAccess]);
  return (
    <div className="">
      <div className="flex justify-end gap-3">
        <input
          ref={fileInputRef}
          type="file"
          accept=".xlsx, .xls"
          className="hidden"
        />
        <RefreshWithHelp
          onRefresh={handleRefreshStageData}
          isRefreshing={isRefreshing}
          helpMessage="The data updates automatically every 2 minutes. You can also click Refresh anytime to get the latest updates."
        />
        {canEditStageUpload && (
          <button
            onClick={() => {
              setIsOpen(true);
              setSelectedSystemStage("");
              setCustomStageName("");
              setNewStageNumber("");
              setStageNumberError("");
            }}
            className="inline-flex items-center text-xs sm:text-sm md:text-base gap-2 px-2 sm:px-4 md:px-6 py-1 sm:py-2 md:py-2 bg-[var(--theme-color)] text-white rounded-lg font-medium shadow-sm"
          >
            <Plus className="h-4 w-4" /> Add New Stage
          </button>
        )}
      </div>

      <div className="max-w-7xl mx-auto  sm:px-6 py-6 sm:py-8">
        {Object.keys(sections).length > 0 && (
          <StageStatusFilter
            className="mb-4"
            value={statusFilter}
            onChange={setStatusFilter}
          />
        )}
        {loading && Object.keys(sections).length === 0 ? (
          <CardGridSkeleton cards={4} />
        ) : Object.keys(sections).length === 0 ? (
          <div className="text-center py-12">
            <FileText className="h-16 w-16 text-slate-300 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-slate-900 mb-2">
              No stages yet
            </h3>
            <p className="text-slate-500 mb-6">
              Get started by adding a new stage or uploading an Excel file.
            </p>
            <button
              onClick={() => setIsOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[var(--theme-color)] text-white rounded-lg"
            >
              <Plus className="h-4 w-4" /> Add Your First Stage
            </button>
          </div>
        ) : filteredStageEntries.length === 0 ? (
          <div className="text-center py-12">
            <FileText className="h-16 w-16 text-slate-300 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-slate-900 mb-2">
              No stages match this filter
            </h3>
            <p className="text-slate-500">
              Try another status or add a new stage.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {filteredStageEntries.map(([stage, section], sortedIndex) => {
              const items = getStageRegularItems(section);
              const extraMaterial = getStageExtraMaterial(section);
              const stageStatus = resolveStageStatus(section);
              const suggestedStatus = suggestStageStatus(section);
              const hasStageDates =
                hasStageStartDate(section) && hasStageEndDate(section);
              const stageDatesRequiredMessage = `Add start and end dates for "${stage}" before changing its status.`;
              const showSuggestion =
                canChangeStageStatus &&
                hasStageDates &&
                suggestedStatus !== stageStatus;
              const displayStageNumber = getDisplayStageNumber(
                section,
                sortedIndex,
              );
              const stageTotalAmount = (items || []).reduce(
                (sum, item) =>
                  sum +
                  (Number(item?.amount) ||
                    Number(item?.qty || 0) * Number(item?.rate || 0)),
                0,
              );
              const extraTotalAmount = extraMaterial.reduce(
                (sum, item) =>
                  sum +
                  (Number(item?.amount) ||
                    Number(item.qty || 0) * Number(item.rate || 0)),
                0,
              );
              return (
                <div
                  key={stage}
                  className="bg-white rounded-xl shadow-sm border border-slate-200"
                >
                  <div className="px-3 sm:px-6 py-3 sm:py-4 border-b bg-[var(--theme-color)] rounded-t-xl border-slate-200 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex items-start gap-3 min-w-0 flex-1 ">
                      <div className="min-w-0 flex-1">
                        {renamingStage === stage ? (
                          <div className="flex flex-col gap-3">
                            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-end">
                              <div className="w-full sm:w-28">
                                <label className="block text-xs font-medium text-white mb-1">
                                  Stage Number
                                </label>
                                <input
                                  type="number"
                                  min={1}
                                  step={1}
                                  value={renameStageNumberDraft}
                                  onChange={(e) => {
                                    setRenameStageNumberDraft(e.target.value);
                                    setRenameStageNumberError("");
                                  }}
                                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-base font-semibold text-slate-900"
                                  placeholder="e.g. 1"
                                />
                              </div>
                              <div className="flex-1 min-w-[12rem]">
                                <label className="block text-xs font-medium text-white mb-1">
                                  Stage Name
                                </label>
                                <input
                                  type="text"
                                  value={renameDraft}
                                  onChange={(e) =>
                                    setRenameDraft(e.target.value)
                                  }
                                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-base font-semibold text-slate-900"
                                  placeholder="Stage name"
                                  autoFocus
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter")
                                      handleSaveStageRename(stage);
                                    if (e.key === "Escape") resetRenameEditor();
                                  }}
                                />
                              </div>
                            </div>
                            {renameStageNumberError && (
                              <p className="text-sm text-red-600">
                                {renameStageNumberError}
                              </p>
                            )}
                            <div className="flex gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleSaveStageRename(stage)}
                                disabled={savingRename}
                                className="px-3 py-1.5 rounded-md bg-[var(--theme-color)] bg-white text-black text-sm disabled:opacity-60"
                              >
                                {savingRename ? "Saving…" : "Save"}
                              </button>
                              <button
                                type="button"
                                onClick={resetRenameEditor}
                                disabled={savingRename}
                                className="px-3 py-1.5 rounded-md border bg-zinc-400 border-zinc-400 text-sm text-white"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-bold text-base sm:text-lg gap-2 flex flex-wrap items-center text-slate-900 min-w-0">
                              <div className="p-1 sm:p-1.5 bg-white/20 rounded-lg shrink-0">
                                <Building className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-white" />
                              </div>
                              <span className="break-words text-white min-w-0">
                                {displayStageNumber} {stage}
                              </span>
                            </h3>
                            {canEditStageUpload && (
                              <button
                                type="button"
                                onClick={() => handleStartRenameStage(stage)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium text-[var(--theme-color)] bg-white hover:bg-white/90 border border-white/80"
                                title="Rename stage"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                                Rename
                              </button>
                            )}
                          </div>
                        )}
                        <div className="mt-1 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center ">
                          <p className="text-[10px] sm:text-xs text-white leading-snug">
                            Start: {formatDate(section?.startDate)} · End:{" "}
                            {formatDate(section?.endDate)} ·{" "}
                            {getDaysLeftLabel(section?.endDate)}
                          </p>
                          <p className="text-[10px] sm:text-xs font-medium text-white">
                            {items?.length} items
                            {section?.updatedByName || section?.createdByName
                              ? ` · By ${section.updatedByName || section.createdByName}`
                              : ""}
                          </p>
                          <StageStatusBadge
                            section={section}
                            className="text-[10px] sm:text-xs py-0.5"
                          />
                        </div>
                      </div>
                    </div>
                    {canEditStageUpload && renamingStage !== stage && (
                      <button
                        type="button"
                        onClick={() =>
                          openDeleteModal({ type: "stage", stage })
                        }
                        className="shrink-0 self-start sm:self-center inline-flex items-center justify-center gap-1 px-2.5 py-1.5 sm:px-3 sm:py-2 bg-red-600 text-white rounded-md text-[10px] sm:text-xs font-medium whitespace-nowrap"
                      >
                        Delete Stage
                      </button>
                    )}
                  </div>
                  {canChangeStageStatus && (
                    <div className="px-3 sm:px-6 py-3 border-b border-slate-200 bg-slate-50 space-y-2">
                      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-end">
                        <div className="flex-1 min-w-[10rem]">
                          <label className="block text-[10px] sm:text-xs font-medium text-slate-600 mb-1">
                            Stage Status
                          </label>
                          <div
                            title={
                              !hasStageDates
                                ? stageDatesRequiredMessage
                                : undefined
                            }
                            onClick={() => {
                              if (!hasStageDates) {
                                toast.warning(stageDatesRequiredMessage);
                              }
                            }}
                            className="relative"
                          >
                            {console.log(hasStageDates,"stageStatus")}
                            {console.log(stageStatus,"stageStatus")}
                            {console.log(STAGE_STATUSES,"STAGE_STATUSES")}
                            <select
                              value={
                                hasStageDates &&
                                stageStatus === STAGE_STATUSES.NOT_STARTED
                                  ? STAGE_STATUSES.NOT_STARTED
                                  : stageStatus
                              }
                              disabled={
                                savingStageStatus === stage || !hasStageDates
                              }
                              onChange={(e) =>
                                handleStageStatusChange(stage, e.target.value)
                              }
                              className={`w-full min-h-[36px] px-2 py-1.5 sm:px-3 sm:py-2 border rounded-md text-xs sm:text-sm ${
                                !hasStageDates
                                  ? "border-amber-300 bg-amber-50 text-slate-500 cursor-not-allowed"
                                  : "border-slate-300 bg-white"
                              }`}
                            >
                           
                                <option value={STAGE_STATUSES.NOT_STARTED}>
                                  {STAGE_STATUSES.NOT_STARTED}
                                </option>
                            
                              <option value={STAGE_STATUSES.IN_PROGRESS}>
                                {STAGE_STATUSES.IN_PROGRESS}
                              </option>
                              <option value={STAGE_STATUSES.COMPLETED}>
                                {STAGE_STATUSES.COMPLETED}
                              </option>
                            </select>
                            {!hasStageDates && (
                              <p className="mt-1 text-[10px] sm:text-xs text-amber-700 font-medium">
                                {stageDatesRequiredMessage}
                              </p>
                            )}
                          </div>
                        </div>
                        {/* {showSuggestion && (
                          <div className="flex flex-col gap-1 sm:pb-1">
                            <span className="text-[10px] sm:text-xs text-amber-800 font-medium">
                              Suggested: {suggestedStatus}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleApplySuggestedStatus(stage)}
                              disabled={savingStageStatus === stage}
                              className="inline-flex items-center justify-center px-2.5 py-1.5 rounded-md border border-amber-300 bg-amber-50 text-amber-900 text-[10px] sm:text-xs font-medium"
                            >
                              Apply suggestion
                            </button>
                          </div>
                        )} */}
                      </div>
                    </div>
                  )}
                  {(role === "super_admin" || role === "admin") && (
                    <div className="px-3 sm:px-6 py-3 border-b border-slate-200 bg-slate-50 space-y-2">
                      <div className="flex flex-row flex-wrap items-end gap-2">
                        <div className="flex-1 min-w-[7.5rem]">
                          <label className="block text-[10px] sm:text-xs font-medium text-slate-600 mb-1">
                            Stage Start Date
                          </label>
                          <input
                            type="date"
                            value={section?.startDate || ""}
                            onChange={(e) =>
                              handleStageDateChange(
                                stage,
                                "startDate",
                                e.target.value,
                              )
                            }
                            className="w-full min-h-[36px] px-2 py-1.5 sm:px-3 sm:py-2 border border-slate-300 rounded-md text-xs sm:text-sm"
                          />
                        </div>
                        <div className="flex-1 min-w-[7.5rem]">
                          <label className="block text-[10px] sm:text-xs font-medium text-slate-600 mb-1">
                            Stage End Date
                          </label>
                          <input
                            type="date"
                            value={section?.endDate || ""}
                            min={section?.startDate || undefined}
                            onChange={(e) =>
                              handleStageDateChange(
                                stage,
                                "endDate",
                                e.target.value,
                              )
                            }
                            className="w-full min-h-[36px] px-2 py-1.5 sm:px-3 sm:py-2 border border-slate-300 rounded-md text-xs sm:text-sm"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => handleSaveStageDates(stage)}
                          className="shrink-0 inline-flex items-center justify-center px-2.5 py-1.5 sm:px-4 sm:py-2 rounded-md bg-[var(--theme-color)] text-white text-[10px] sm:text-xs font-medium whitespace-nowrap min-h-[36px]"
                        >
                          {savingStageDates === stage
                            ? "Saving…"
                            : "Save Dates"}
                        </button>
                      </div>
                      {canEditStageUpload &&
                        stageStatus !== STAGE_STATUSES.COMPLETED && (
                          <div className="flex justify-end">
                            <button
                              type="button"
                              onClick={() => handleOpenAddItem(stage)}
                              className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 sm:px-3 sm:py-2 bg-[var(--theme-color)] text-white rounded-md text-[10px] sm:text-xs font-medium whitespace-nowrap"
                            >
                              <Plus className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0" />
                              Add Item
                            </button>
                          </div>
                        )}
                    </div>
                  )}

                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-slate-200">
                      <thead className="bg-slate-50">
                        <tr>
                          <th className="px-3 sm:px-6 py-2 sm:py-3 text-left text-[11px] font-medium text-slate-500">
                            Name
                          </th>
                          <th className="px-3 sm:px-6 py-2 sm:py-3 text-left text-[11px] font-medium text-slate-500">
                            Unit
                          </th>
                          <th className="min-w-[88px] px-3 sm:px-6 py-2 sm:py-3 text-left text-[11px] font-medium text-slate-500">
                            Qty
                          </th>
                          <th className="min-w-[96px] px-3 sm:px-6 py-2 sm:py-3 text-left text-[11px] font-medium text-slate-500">
                            Previous Qty
                          </th>
                          <th className="min-w-[100px] px-3 sm:px-6 py-2 sm:py-3 text-left text-[11px] font-medium text-slate-500">
                            Qty Changed
                          </th>
                          <th className="min-w-[110px] px-3 sm:px-6 py-2 sm:py-3 text-left text-[11px] font-medium text-slate-500">
                            Updated By
                          </th>
                          <th className="min-w-[96px] px-3 sm:px-6 py-2 sm:py-3 text-left text-[11px] font-medium text-slate-500">
                            Unit Price
                          </th>
                          <th className="px-3 sm:px-6 py-2 sm:py-3 text-left text-[11px] font-medium text-slate-500">
                            Total Price
                          </th>
                          {canEditStageUpload && (
                            <th className="px-3 sm:px-6 py-2 sm:py-3 text-left text-[11px] font-medium text-slate-500">
                              Actions
                            </th>
                          )}
                        </tr>
                      </thead>
                      <tbody className="bg-white divide-y divide-slate-200">
                        {getSortedStageItems(
                          items,
                          (item) =>
                            getProductDetailsById(item.productId, item.product)
                              .name || String(item.productId ?? ""),
                        ).map((item) => (
                          <tr key={item.id}>
                            {editingItem?.id === item.id &&
                            editingItem?.stage === stage ? (
                              <>
                                <td className="px-3 sm:px-6 py-3 sm:py-4 text-[13px] text-slate-900">
                                  {
                                    getProductDetailsById(
                                      item.productId,
                                      item.product,
                                    ).name
                                  }
                                </td>
                                <td className="px-3 sm:px-6 py-3 sm:py-4 text-[13px] text-slate-600">
                                  {
                                    getProductDetailsById(
                                      item.productId,
                                      item.product,
                                    ).unit
                                  }
                                </td>

                                <td className="px-3 sm:px-6 py-2">
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    placeholder="qty"
                                    value={formData.qty}
                                    onChange={(e) =>
                                      setFormData({
                                        ...formData,
                                        qty: e.target.value,
                                      })
                                    }
                                    className="w-20 sm:w-full min-w-[80px] px-2.5 sm:px-3 py-2 border border-slate-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-[13px] sm:text-sm"
                                  />
                                </td>
                                <td className="px-3 sm:px-6 py-3 sm:py-4 text-[13px] text-slate-500">
                                  {Number.isFinite(Number(item?.previousQty))
                                    ? item.previousQty
                                    : (item.qty ?? "—")}
                                </td>
                                <td className="px-3 sm:px-6 py-3 sm:py-4 text-[13px] font-medium text-slate-500">
                                  —
                                </td>
                                <td className="px-3 sm:px-6 py-3 sm:py-4 text-[13px] text-slate-600">
                                  {stageActor.name}
                                </td>
                                <td className="px-3 sm:px-6 py-2">
                                  <input
                                    type="number"
                                    inputMode="decimal"
                                    placeholder="unit price"
                                    value={formData.rate}
                                    onChange={(e) =>
                                      setFormData({
                                        ...formData,
                                        rate: e.target.value,
                                      })
                                    }
                                    className="w-24 sm:w-full min-w-[92px] px-2.5 sm:px-3 py-2 border border-slate-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-[13px] sm:text-sm"
                                  />
                                </td>
                                <td className="px-3 sm:px-6 py-3 sm:py-4 text-[13px] text-slate-900">
                                  {(
                                    Number(formData.qty || 0) *
                                    Number(formData.rate || 0)
                                  ).toFixed(2)}
                                </td>

                                <td className="px-3 sm:px-6 py-2 flex gap-2">
                                  <button
                                    onClick={() =>
                                      handleSaveAndMoveNext(stage, item.id)
                                    }
                                    className="text-green-600 hover:underline"
                                    disabled={savingItemId === item.id}
                                  >
                                    {savingItemId === item.id
                                      ? "Saving..."
                                      : "Save"}
                                  </button>
                                  <button
                                    onClick={() => {
                                      setEditingItem(null);
                                      setFormData({
                                        productId: "",
                                        unit: "",
                                        qty: "",
                                        rate: "",
                                      });
                                    }}
                                    className="text-slate-600 hover:underline"
                                  >
                                    Cancel
                                  </button>
                                </td>
                              </>
                            ) : (
                              <>
                                <td className="px-3 sm:px-6 py-3 sm:py-4 text-[13px] text-slate-900">
                                  {
                                    getProductDetailsById(
                                      item.productId,
                                      item.product,
                                    ).name
                                  }
                                </td>
                                <td className="px-3 sm:px-6 py-3 sm:py-4 text-[13px] text-slate-600">
                                  {
                                    getProductDetailsById(
                                      item.productId,
                                      item.product,
                                    ).unit
                                  }
                                </td>
                                <td className="px-3 sm:px-6 py-3 sm:py-4 text-[13px] text-slate-900">
                                  {item.qty}
                                </td>
                                <td className="px-3 sm:px-6 py-3 sm:py-4 text-[13px] text-slate-600">
                                  {Number.isFinite(Number(item?.previousQty))
                                    ? item.previousQty
                                    : "—"}
                                </td>
                                <td
                                  className={`px-3 sm:px-6 py-3 sm:py-4 text-[13px] font-semibold ${getQtyChangedClassName(item)}`}
                                >
                                  {formatQtyChanged(item)}
                                </td>
                                <td className="px-3 sm:px-6 py-3 sm:py-4 text-[13px] text-slate-700">
                                  {item.updatedByName ||
                                    item.createdByName ||
                                    "—"}
                                </td>
                                <td className="px-3 sm:px-6 py-3 sm:py-4 text-[13px] text-slate-900">
                                  {Number(item.rate || 0).toFixed(2)}
                                </td>
                                <td className="px-3 sm:px-6 py-3 sm:py-4 text-[13px] text-slate-900">
                                  {(
                                    Number(item.qty || 0) *
                                    Number(item.rate || 0)
                                  ).toFixed(2)}
                                </td>
                                {canEditStageUpload && (
                                  <td className="px-3 sm:px-6 py-3 sm:py-4 text-[13px]">
                                    <button
                                      onClick={() => {
                                        setFormData({
                                          productId: item.productId,
                                          qty: item.qty,
                                          rate: item.rate || 0,
                                        });
                                        setEditingItem({ id: item.id, stage });
                                      }}
                                      className="text-blue-600 hover:underline mr-3"
                                    >
                                      Edit
                                    </button>
                                    <button
                                      onClick={() => {
                                        openDeleteModal({
                                          type: "item",
                                          stage,
                                          item,
                                        });
                                      }}
                                      className="text-red-600 hover:underline"
                                    >
                                      Delete
                                    </button>
                                  </td>
                                )}
                              </>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="px-3 sm:px-6 py-2 sm:py-3 border-t border-slate-200 bg-slate-50 flex justify-end">
                    <div className="text-sm font-semibold text-slate-800">
                      Stage Total Amount: {stageTotalAmount.toFixed(2)}
                    </div>
                  </div>
                  <ExtraMaterialSection
                    stage={stage}
                    extraMaterial={extraMaterial}
                    extraTotalAmount={extraTotalAmount}
                    canEdit={canEditStageUpload}
                    canAdd={canEditStageUpload}
                    getProductDetailsById={getProductDetailsById}
                    onAddItem={handleOpenAddExtraItem}
                    onEdit={handleOpenEditExtraItem}
                    onDelete={(stageName, item) =>
                      openDeleteModal({
                        type: "extraItem",
                        stage: stageName,
                        item,
                      })
                    }
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>

      {isOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl shadow-xl max-w-md w-full max-h-[90vh] ">
            <div className="p-5">
              <h2 className="text-xl font-semibold mb-4">Add New Stage</h2>
              <div className="grid grid-cols-2 gap-2 mb-3">
                <button
                  type="button"
                  disabled={savingNewStage}
                  className={`px-3 py-2 rounded-md border disabled:cursor-not-allowed disabled:opacity-60 ${selectedSystemStage !== "__custom__" ? "bg-blue-50 border-blue-300" : "border-gray-300"}`}
                  onClick={() => setSelectedSystemStage("")}
                >
                  Use Existing
                </button>
                <button
                  type="button"
                  disabled={savingNewStage}
                  className={`px-3 py-2 rounded-md border disabled:cursor-not-allowed disabled:opacity-60 ${selectedSystemStage === "__custom__" ? "bg-blue-50 border-blue-300" : "border-gray-300"}`}
                  onClick={() => setSelectedSystemStage("__custom__")}
                >
                  Custom Stage
                </button>
              </div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Stage Number
              </label>
              <input
                type="number"
                min={1}
                step={1}
                value={newStageNumber}
                disabled={savingNewStage}
                onChange={(e) => {
                  setNewStageNumber(e.target.value);
                  setStageNumberError("");
                }}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 mb-1 disabled:cursor-not-allowed disabled:bg-gray-50"
                placeholder="e.g. 1"
              />
              {stageNumberError && (
                <p className="mb-3 text-sm text-red-600">{stageNumberError}</p>
              )}
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Select Stage
              </label>
              {selectedSystemStage === "__custom__" ? (
                <input
                  value={customStageName}
                  disabled={savingNewStage}
                  onChange={(e) => setCustomStageName(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 mb-4 disabled:cursor-not-allowed disabled:bg-gray-50"
                  placeholder="Enter custom stage name"
                />
              ) : (
                <select
                  value={selectedSystemStage}
                  disabled={savingNewStage}
                  onChange={(e) => setSelectedSystemStage(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 mb-4 disabled:cursor-not-allowed disabled:bg-gray-50"
                >
                  <option value="">Select stage from system</option>
                  {systemStages.map((s) => {
                    const itemCount = Array.isArray(s.items) ? s.items.length : 0;
                    return (
                      <option key={s.id} value={s.id}>
                        {s.name}
                        {itemCount > 0 ? ` (${itemCount} materials)` : ""}
                      </option>
                    );
                  })}
                </select>
              )}
              <div className="flex gap-2 justify-end">
                <button
                  type="button"
                  className="px-4 py-2 rounded-md border border-gray-300 disabled:cursor-not-allowed disabled:opacity-60"
                  disabled={savingNewStage}
                  onClick={() => {
                    if (savingNewStage) return;
                    setIsOpen(false);
                    setNewStageNumber("");
                    setStageNumberError("");
                  }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-md bg-[var(--theme-color)] text-white disabled:cursor-not-allowed disabled:opacity-70"
                  disabled={savingNewStage}
                  onClick={async () => {
                    if (savingNewStage) return;
                    const parsedNumber = parseStageNumber(newStageNumber);
                    if (parsedNumber == null) {
                      setStageNumberError(
                        "Please enter a valid stage number (positive whole number).",
                      );
                      return;
                    }
                    if (isStageNumberTaken(sections, parsedNumber)) {
                      setStageNumberError(
                        "This stage number already exists for this site.",
                      );
                      return;
                    }

                    if (selectedSystemStage === "__custom__") {
                      const custom = String(customStageName || "").trim();
                      if (!custom) return;
                      if (sections[custom]) {
                        alert("This stage already exists for this site");
                        return;
                      }
                      setSavingNewStage(true);
                      try {
                        await handleAddStage(
                          {
                            stage: custom,
                            items: [],
                            stageNumber: parsedNumber,
                          },
                          null,
                          false,
                          { silent: true, skipRefetch: true },
                        );
                        setCustomStageName("");
                        setNewStageNumber("");
                        setStageNumberError("");
                        setIsOpen(false);
                      } finally {
                        setSavingNewStage(false);
                      }
                      return;
                    }
                    if (!selectedSystemStage) return;
                    const selected = systemStages.find(
                      (s) => Number(s.id) === Number(selectedSystemStage),
                    );
                    if (!selected?.name) return;
                    if (sections[selected.name]) {
                      alert("This stage already exists for this site");
                      return;
                    }
                    const seededItems = (selected.items || [])
                      .map((item, index) => {
                        const productId = String(
                          item?.productId || item?.product?.id || "",
                        ).trim();
                        if (!productId) return null;
                        const qty = Number(item.qty || 0);
                        // Catalog StageItem has no rate (ST same). Prefer product
                        // current_price when available so amounts aren't blank.
                        const fromCatalog = Number(item.rate);
                        const fromProduct = Number(
                          materialDescriptions?.find(
                            (p) => String(p?.id) === productId,
                          )?.current_price,
                        );
                        const rate = Number.isFinite(fromCatalog) && fromCatalog > 0
                          ? fromCatalog
                          : Number.isFinite(fromProduct)
                            ? fromProduct
                            : 0;
                        return {
                          ...withQtyChangeMeta(
                            {
                              id: index + 1,
                              productId,
                              rate,
                              status: "In Progress",
                              product: item.product || null,
                            },
                            qty,
                            stageActor,
                            { isCreate: true },
                          ),
                          amount: qty * rate,
                        };
                      })
                      .filter(Boolean);
                    setSavingNewStage(true);
                    try {
                      await handleAddStage(
                        {
                          stage: selected.name,
                          items: seededItems,
                          stageNumber: parsedNumber,
                        },
                        null,
                        false,
                        { silent: true, skipRefetch: true },
                      );
                      setNewStageNumber("");
                      setStageNumberError("");
                      setIsOpen(false);
                    } finally {
                      setSavingNewStage(false);
                    }
                  }}
                >
                  {savingNewStage ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Saving...
                    </>
                  ) : (
                    "Add Stage"
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {isAddExtraItemOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl shadow-xl max-w-md w-full p-5">
            <h2 className="text-xl font-semibold mb-4">
              {editingExtraItemId != null ? "Edit" : "Add"} Item -{" "}
              {addExtraItemStage}
            </h2>
            <div className="space-y-3">
              <div>
                <label className="block text-sm font-medium mb-1">
                  Product
                </label>
                <select
                  value={addExtraItemForm.productId}
                  onChange={(e) =>
                    setAddExtraItemForm((p) => ({
                      ...p,
                      productId: e.target.value,
                    }))
                  }
                  className="w-full border border-gray-300 rounded-lg px-3 py-2"
                >
                  <option value="">Select product</option>
                  {materialDescriptions?.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.unit})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-sm font-medium mb-1">Qty</label>
                  <input
                    type="number"
                    value={addExtraItemForm.qty}
                    onChange={(e) =>
                      setAddExtraItemForm((p) => ({
                        ...p,
                        qty: e.target.value,
                      }))
                    }
                    className="w-full border border-gray-300 rounded-lg px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">
                    Unit Price
                  </label>
                  <input
                    type="number"
                    value={addExtraItemForm.rate}
                    onChange={(e) =>
                      setAddExtraItemForm((p) => ({
                        ...p,
                        rate: e.target.value,
                      }))
                    }
                    className="w-full border border-gray-300 rounded-lg px-3 py-2"
                  />
                </div>
              </div>
              <div className="text-sm text-gray-600">
                Total:{" "}
                {(
                  Number(addExtraItemForm.qty || 0) *
                  Number(addExtraItemForm.rate || 0)
                ).toFixed(2)}
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  className="px-4 py-2 rounded-md border border-gray-300"
                  onClick={closeExtraItemModal}
                  disabled={savingExtraItem}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="px-4 py-2 rounded-md bg-[var(--theme-color)] text-white disabled:opacity-60"
                  onClick={handleSaveExtraItemFromModal}
                  disabled={savingExtraItem}
                >
                  {savingExtraItem ? "Saving..." : "Save Item"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {isAddItemOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl shadow-xl max-w-md w-full p-5">
            <h2 className="text-xl font-semibold mb-4">
              Add Item - {addItemStage}
            </h2>
            <div className="space-y-3">
              <div>
                <label className="block text-sm font-medium mb-1">
                  Product
                </label>
                <select
                  value={addItemForm.productId}
                  onChange={(e) =>
                    setAddItemForm((p) => ({ ...p, productId: e.target.value }))
                  }
                  className="w-full border border-gray-300 rounded-lg px-3 py-2"
                >
                  <option value="">Select product</option>
                  {materialDescriptions?.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.unit})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-sm font-medium mb-1">Qty</label>
                  <input
                    type="number"
                    value={addItemForm.qty}
                    onChange={(e) =>
                      setAddItemForm((p) => ({ ...p, qty: e.target.value }))
                    }
                    className="w-full border border-gray-300 rounded-lg px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">
                    Unit Price
                  </label>
                  <input
                    type="number"
                    value={addItemForm.rate}
                    onChange={(e) =>
                      setAddItemForm((p) => ({ ...p, rate: e.target.value }))
                    }
                    className="w-full border border-gray-300 rounded-lg px-3 py-2"
                  />
                </div>
              </div>
              <div className="text-sm text-gray-600">
                Total:{" "}
                {(
                  Number(addItemForm.qty || 0) * Number(addItemForm.rate || 0)
                ).toFixed(2)}
              </div>
              <div className="flex justify-end gap-2">
                <button
                  className="px-4 py-2 rounded-md border border-gray-300"
                  onClick={() => setIsAddItemOpen(false)}
                >
                  Cancel
                </button>
                <button
                  className="px-4 py-2 rounded-md bg-[var(--theme-color)] text-white"
                  onClick={handleSaveNewItemForStage}
                >
                  Save Item
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <DeleteModal
        isOpen={isDeleteOpen}
        onClose={() => {
          setIsDeleteOpen(false);
          setDeleteTarget(null);
        }}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
