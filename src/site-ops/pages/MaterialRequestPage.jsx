import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  createRequest,
  getRequestById,
  getRequestBySiteId,
  getRequestsByStage,
  uploadSanitaryImage,
} from "../api/request";
import { getProcureNominalScope } from "../api/product";
import { FaRegEye } from "react-icons/fa";
import StepperView from "../components/material/StepperView";
import {
  ArrowRight,
  Copy,
  FileText,
  Package,
  Plus,
  Search,
  X,
} from "lucide-react";
import { TablePagination } from "../components/TablePagination";
import MaterialInput from "../components/material/MaterialForm/MaterialInput";
import StageSelector from "../components/material/MaterialForm/StageSelector";
import UnitSelector from "../components/material/MaterialForm/UnitSelector";
import QuantityInput from "../components/material/MaterialForm/QuantityInput";
import MaterialPreview from "../components/material/MaterialForm/MaterialPreview";
import { toast } from "../lib/toast";
import { useTranslation } from "react-i18next";
import { useDispatch, useSelector } from "react-redux";
import { hideLoader, showLoader } from "../redux/loaderSlice";
import { sendPushNotificationByUserRequestCreate } from "../api/webPush";
import { getStageMaterialById } from "../api/stageMaterial";
import { getTotalMaterialById } from "../api/totalMaterial";
import {
  asId,
  getReleasedQty,
  getStageFromRequest,
  sameId,
} from "../utils/materialRequestMapper";
import { getExtraQty } from "../utils/extraQuantity";
import config from "../api/config";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useLiveTableUpdates } from "../hooks/useLiveTableUpdates";
import { formatDateTime } from "../utils/dateFormat";
import { RefreshWithHelp } from "../components/RefreshWithHelp";
import { AnimatedMetricCard } from "../components/cards/AnimatedMetricCard";
import {
  getConstructionStageNamesFromRequest,
  getRequestableStageNames,
  getRequestDistributedMaterialStats,
  isConstructionStageCompleted,
} from "../components/satgeMaterialComponent/stageMaterialUtils";
import { createCacheFirstSession } from "../utils/cacheFirstSession";
import { CACHE_NS, invalidateDataCaches } from "../utils/dataCache";

const materialRequestsSession = createCacheFirstSession(
  CACHE_NS.MATERIAL_REQUESTS,
);

const STAGE_BY_ROLE = {
  qa: "QA",
  account: "ACCOUNT",
  accountant: "ACCOUNT",
  purchaser: "PURCHASER",
  supervisor: "SUPERVISOR",
  "site supervisor": "SUPERVISOR",
  "super visor": "SUPERVISOR",
};

const STEEL_SIZE_FACTOR = {
  8: 1.2125,
  6: 0.6825,
  5: 0.47,
  4: 0.3,
  3: 0.175,
  2: 0.09,
};

const ALLOWED_STEEL_SIZES = [8, 6, 5, 4, 3, 2];
const roundSteelQty = (value) =>
  Number((Number(value || 0) + Number.EPSILON).toFixed(2));
export const MaterialRequestPage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { id: routeSiteId } = useParams();
  const currentUser = JSON.parse(localStorage.getItem("user"));
  const normalizedRole = String(
    currentUser?.data?.user?.role || "",
  ).toLowerCase();
  const isSupervisorRole =
    normalizedRole === "supervisor" ||
    normalizedRole === "site supervisor" ||
    normalizedRole === "super visor";
  const siteData = useSelector((state) => state.site.siteName);
  // Prefer route param so realtime/API always match the open site page.
  const resolvedSiteId = Number(routeSiteId || siteData?.id || 0);
  
  const { currentStage: stage_Name } = siteData || {};
  const buildInitialFormData = () => ({
    material_name: "",
    unit: "",
    qty: "1",
    steel_size: "",
    steel_length: "",
    steel_items: [{ size: "", length: "" }],
    released_qty: "",
    priority: "",
    received_qty: 0,
    siteId: resolvedSiteId,
    status: "in_progress",
    nominalId: "",
    stageName: "",
    stageNames:  [],
    stages: [
      {
        stageName: "SUPERVISOR",
        status: "PENDING",
        userId: asId(currentUser?.data?.user?.id),
        comment: "",
        forwardAt: new Date().toISOString(),
        receivedAt: new Date().toISOString(),
      },
    ],
  });
  const [formData, setFormData] = useState({
    ...buildInitialFormData(),
  });
  const dispatch = useDispatch();
  const [stageMaterialData, setStageMaterialData] = useState();
  const [totalMaterialData, setTotalMaterialData] = useState();
  const [remainingMaterial, setRemainingMaterial] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [stageFilter, setStageFilter] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const token = localStorage.getItem("token");
  /** Procure company wall → nominal ids (not SitePurchaser.productIds). */
  const [procureNominalScope, setProcureNominalScope] = useState({
    purchaserAllProducts: false,
    productIds: [],
    loaded: false,
  });
  const hasDirectorAccess = useSelector((state) => state?.edit?.isEdit);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isRequestsLoading, setIsRequestsLoading] = useState(true);
  const [isTableUpdating, setIsTableUpdating] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [materials, setMaterials] = useState();
  // Full open-request list for remaining FIFO (not limited to current table page).
  const [openRequestsForRemaining, setOpenRequestsForRemaining] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
    from: 0,
    to: 0,
  });
  const [serverStatusCounts, setServerStatusCounts] = useState({
    all: 0,
    in_progress: 0,
    approved: 0,
    rejected: 0,
  });
  const [debouncedSearchTerm, setDebouncedSearchTerm] = useState("");
  const requestFiltersRef = useRef({});
  const [isRequestView, setIsRequestView] = useState();
  const [selectedViewRequest, setSelectedViewRequest] = useState();
  const [isViewRequestLoading, setIsViewRequestLoading] = useState(false);
  const [accessDenied, setAccessDenied] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isMultiStageSelect, setIsMultiStageSelect] = useState(false);
  const [stageWiseQty, setStageWiseQty] = useState({});
  const [sanitaryImageFile, setSanitaryImageFile] = useState(null);
  const [sanitaryImagePreview, setSanitaryImagePreview] = useState("");
  const [overRemainingModal, setOverRemainingModal] = useState(null);
  const handledNotificationRequestIdRef = useRef(null);
  const handledFulfillmentToastRef = useRef(false);
  const isSubmittingRef = useRef(false);
  const resetPollingRef = useRef(null);
  const selectedViewRequestRef = useRef(null);
  const isRequestViewRef = useRef(false);
  const tableUpdateTimerRef = useRef(null);
  const { t } = useTranslation();
  const products = useSelector((state) => state.product.list); // or however you store it
  const requestableStages = getRequestableStageNames(stageMaterialData);
  const availableStages = requestableStages;
  const selectedStageName = formData.stageName || "";
  const selectedStageNames = (
    isMultiStageSelect
      ? formData.stageNames
      : [selectedStageName]
  ).filter(Boolean);
  const allowedStageProductIds = [
    ...new Set(
      selectedStageNames.flatMap(
        (name) =>
          ((stageMaterialData?.data || {})[name]?.items || [])
            .map((item) => item?.productId)
            .filter(Boolean),
      ),
    ),
  ];
  const stageProducts =
    allowedStageProductIds.length > 0
      ? (products || []).filter((p) =>
          allowedStageProductIds.some((id) => sameId(id, p.id)),
        )
      : products || [];
  // Prefer generic nominals when stage SKUs share a parent (Cement × brands → one Cement).
  const materialPickerOptions = useMemo(() => {
    const map = new Map();
    for (const p of stageProducts || []) {
      const nominalId = Number(p?.nominal_id);
      if (Number.isFinite(nominalId) && nominalId > 0) {
        const key = `n:${nominalId}`;
        if (!map.has(key)) {
          map.set(key, {
            id: key,
            name: p.nominal_name || p.name,
            unit: p.nominal_unit || p.unit || "",
            nominalId,
            productId: "",
          });
        }
      } else {
        const key = `p:${p.id}`;
        map.set(key, {
          id: key,
          name: p.name,
          unit: p.unit || "",
          nominalId: null,
          productId: p.id,
        });
      }
    }
    return Array.from(map.values());
  }, [stageProducts]);
  const createFormMaterialStats = useMemo(() => {
    // Remaining check uses a concrete stage SKU. For nominal asks, pick first
    // stage child SKU under that nominal as a proxy for pool remaining.
    const statsProductId =
      formData.productId ||
      (formData.nominalId
        ? stageProducts.find(
            (p) => Number(p?.nominal_id) === Number(formData.nominalId),
          )?.id
        : "") ||
      "";
    if (!statsProductId || !selectedStageNames.length) return null;
    const draftRequest = {
      productId: statsProductId,
      nominalId: formData.nominalId || null,
      qty: formData.qty,
      stageWiseQty: isMultiStageSelect
        ? selectedStageNames.reduce((acc, stageName) => {
            acc[stageName] = Number(stageWiseQty[stageName]) || 0;
            return acc;
          }, {})
        : {
            [selectedStageNames[0]]: Number(formData.qty) || 0,
          },
    };
    return getRequestDistributedMaterialStats({
      stageMaterialData,
      stageNames: selectedStageNames,
      productId: statsProductId,
      nominalId: formData.nominalId || null,
      currentRequest: draftRequest,
      siblingRequests: openRequestsForRemaining,
    });
  }, [
    stageMaterialData,
    selectedStageNames,
    formData.productId,
    formData.nominalId,
    formData.qty,
    isMultiStageSelect,
    stageWiseQty,
    openRequestsForRemaining,
    stageProducts,
  ]);
  const selectedProduct =
    materialPickerOptions.find((opt) => {
      if (formData.nominalId && opt.nominalId) {
        return Number(opt.nominalId) === Number(formData.nominalId);
      }
      return sameId(opt.productId, formData.productId);
    }) ||
    stageProducts?.find((p) => sameId(p.id, formData.productId));
  const isSteelSelected = String(
    selectedProduct?.name || formData?.material_name || "",
  )
    .toLowerCase()
    .includes("steel");
  const isSanitarySelected = String(
    selectedProduct?.name || formData?.material_name || "",
  )
    .toLowerCase()
    .includes("sanitary");
  const user = JSON.parse(localStorage.getItem("user"));
  const roleStageName = isSupervisorRole
    ? "SUPERVISOR"
    : STAGE_BY_ROLE[
        String(currentUser?.data?.user?.role || "").toLowerCase()
      ] || null;
  const normalizedSiteStatus = String(siteData?.status || "").toLowerCase();
  const canRequestBySiteStatus =
    normalizedSiteStatus === "in-progress" ||
    normalizedSiteStatus === "in progress";
  const normalizedCurrentRole = String(currentUser?.data?.user?.role || "")
    .toLowerCase()
    .trim();
  const canShowAddRequestButton =
    ["site", "super_admin", "admin", "sr_engineer", "director"].includes(
      normalizedCurrentRole,
    ) || isSupervisorRole;
  const canViewRequestByStage = (request) => {
    const qaStatus = String(
      getStageFromRequest(request, "QA")?.status || "pending",
    ).toLowerCase();
    const accountStatus = String(
      getStageFromRequest(request, "ACCOUNT")?.status || "pending",
    ).toLowerCase();
    const supervisorStage = getStageFromRequest(request, "SUPERVISOR");
    const supervisorStatus = String(
      supervisorStage?.status || "pending",
    ).toLowerCase();
    const supervisorUserId = asId(
      supervisorStage?.userId || supervisorStage?.user_id,
    );

    if (normalizedCurrentRole === "qa") {
      // QA should see requests right after supervisor creates/forwards them.
      return supervisorStatus !== "rejected" && Boolean(supervisorUserId);
    }
    if (
      normalizedCurrentRole === "account" ||
      normalizedCurrentRole === "accountant"
    ) {
      return qaStatus === "approved";
    }
    if (normalizedCurrentRole === "purchaser") {
      return accountStatus === "approved";
    }
    return true;
  };
  useEffect(() => {
    let cancelled = false;
    const loadScope = async () => {
      if (!token) {
        if (!cancelled) {
          setProcureNominalScope({
            purchaserAllProducts: false,
            productIds: [],
            loaded: true,
          });
        }
        return;
      }
      try {
        const res = await getProcureNominalScope(token);
        const data = res?.data || res;
        if (!cancelled) {
          setProcureNominalScope({
            purchaserAllProducts: Boolean(data?.purchaserAllProducts),
            productIds: Array.isArray(data?.productIds)
              ? data.productIds.map(String).filter(Boolean)
              : [],
            loaded: true,
          });
        }
      } catch (err) {
        console.error("Failed to load procure nominal scope:", err);
        if (!cancelled) {
          setProcureNominalScope({
            purchaserAllProducts: false,
            productIds: [],
            loaded: true,
          });
        }
      }
    };
    loadScope();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const canPurchaserAccessMaterial = (material) => {
    const isPurchaser = user?.data?.user?.role === "purchaser";
    if (!isPurchaser) return true;
    // Prefer Procure company/purchaser scope; fall back to bridged user fields only if API not loaded.
    if (procureNominalScope.loaded) {
      if (procureNominalScope.purchaserAllProducts) return true;
      const scoped = new Set(procureNominalScope.productIds.map(String));
      if (material?.productId && scoped.has(String(material.productId))) {
        return true;
      }
      // Nominal ask: allow if any inventory child of that nominal is in scope.
      const nominalId = Number(material?.nominalId ?? material?.nominal_id);
      if (Number.isFinite(nominalId) && nominalId > 0) {
        return (products || []).some(
          (p) =>
            Number(p?.nominal_id) === nominalId && scoped.has(String(p.id)),
        );
      }
      return false;
    }
    const purchaserUser = user?.data?.user || {};
    if (purchaserUser.purchaserAllProducts) return true;
    const assignedProductIds = Array.isArray(purchaserUser.productIds)
      ? purchaserUser.productIds.map(String).filter(Boolean)
      : [];
    return assignedProductIds.includes(String(material?.productId ?? ""));
  };

  const totlMaterails = materials?.filter((ma) => {
    return Number(ma?.siteId) === Number(resolvedSiteId) && canPurchaserAccessMaterial(ma);
  });
  const visibleMaterials =
    totlMaterails?.filter((material) => canViewRequestByStage(material)) || [];
  const fetchStageMaterial = async (options = {}) => {
    const { silent = false } = options;
    if (!silent) {
      dispatch(showLoader());
    }
    try {
      const res = await getStageMaterialById(resolvedSiteId, token, {
        // Heal is throttled server-side; skip on silent polls for speed.
        skipRecalc: Boolean(options?.silent),
      });
      setStageMaterialData(res.data);
    } catch (error) {
      console.error("Failed to fetch stage materials:", error);
    } finally {
      if (!silent) {
        dispatch(hideLoader());
      }
    }
  };
  const fetchTotalMaterial = async (options = {}) => {
    const { silent = false } = options;
    if (!silent) {
      dispatch(showLoader());
    }
    try {
      const res = await getTotalMaterialById(resolvedSiteId, token);
      setTotalMaterialData(res);
    } catch (error) {
      console.error("Failed to fetch total materials:", error);
      setTotalMaterialData([]);
    } finally {
      if (!silent) {
        dispatch(hideLoader());
      }
    }
  };
  const totalMaterialSourceRows = Array.isArray(totalMaterialData?.data)
    ? totalMaterialData.data
    : Array.isArray(totalMaterialData)
      ? totalMaterialData
      : Array.isArray(totalMaterialData?.data?.data)
        ? totalMaterialData.data.data
        : [];
  const flashTableUpdating = (ms = 280) => {
    if (tableUpdateTimerRef.current) {
      clearTimeout(tableUpdateTimerRef.current);
    }
    setIsTableUpdating(true);
    tableUpdateTimerRef.current = setTimeout(() => {
      setIsTableUpdating(false);
      tableUpdateTimerRef.current = null;
    }, ms);
  };

  const applyRequestsPageData = (data, current) => {
    const list = Array.isArray(data?.items) ? data.items : [];
    setMaterials(list);
    setAccessDenied("");
    if (data?.pagination) {
      setPagination(data.pagination);
      if (data.pagination.page && data.pagination.page !== current.page) {
        setCurrentPage(data.pagination.page);
      }
    } else {
      setPagination({
        page: 1,
        limit: list.length || current.pageSize || 10,
        total: list.length,
        totalPages: 1,
        from: list.length ? 1 : 0,
        to: list.length,
      });
    }
    if (data?.statusCounts) {
      setServerStatusCounts(data.statusCounts);
    }
  };

  const isOpenRequestStatus = (status) => {
    const normalized = String(status || "")
      .toLowerCase()
      .trim()
      .replace(/[\s-]+/g, "_");
    return normalized === "pending" || normalized === "in_progress";
  };

  const loadOpenRequestsForRemaining = async () => {
    if (!resolvedSiteId || !token) {
      setOpenRequestsForRemaining([]);
      return;
    }
    try {
      const res = await getRequestBySiteId(resolvedSiteId, token, {
        summary: 1,
        limit: 200,
      });
      if (res?.status !== 200) return;
      const rows = Array.isArray(res?.data)
        ? res.data
        : Array.isArray(res?.data?.items)
          ? res.data.items
          : [];
      setOpenRequestsForRemaining(
        rows.filter((req) => isOpenRequestStatus(req?.status)),
      );
    } catch (error) {
      console.error("Failed to load open requests for remaining:", error);
    }
  };

  const getAllRequests = async (options = {}) => {
    const { silent = false, overrides = {}, force = false } = options;
    if (!resolvedSiteId) return;

    const current = { ...requestFiltersRef.current, ...overrides };
    const keyParts = {
      siteId: resolvedSiteId,
      page: current.page || 1,
      pageSize: current.pageSize || 10,
      status: current.statusFilter || "",
      priority: current.priorityFilter || "",
      stage: current.stageFilter || "",
      search: current.debouncedSearchTerm || "",
    };

    dispatch(hideLoader());

    await materialRequestsSession.run({
      keyParts,
      silent,
      force,
      setLoading: setIsRequestsLoading,
      apply: (data) => applyRequestsPageData(data, current),
      onError: (error) => {
        console.error("Failed to fetch requests:", error);
        if (!materialRequestsSession.getCached(keyParts)) setMaterials([]);
      },
      fetcher: async ({ signal }) => {
        const data = {
          siteId: resolvedSiteId,
          page: current.page || 1,
          limit: current.pageSize || 10,
        };
        if (current.statusFilter) data.status = current.statusFilter;
        if (current.priorityFilter) data.priority = current.priorityFilter;
        if (current.stageFilter) data.stageFilter = current.stageFilter;
        if (current.debouncedSearchTerm) {
          data.search = current.debouncedSearchTerm;
        }

        const res = await getRequestsByStage(data, token, { signal });
        if (res?.status === 403) {
          handleAccessDenied(res?.message);
          invalidateDataCaches(CACHE_NS.MATERIAL_REQUESTS);
          setMaterials([]);
          setPagination((prev) => ({ ...prev, total: 0, from: 0, to: 0 }));
          return null;
        }
        if (!(res && res?.status === 200)) return null;

        const payload = res.data;
        const list = Array.isArray(payload)
          ? payload
          : Array.isArray(payload?.items)
            ? payload.items
            : [];
        const nextPagination =
          !Array.isArray(payload) && payload?.pagination
            ? payload.pagination
            : {
                page: 1,
                limit: list.length || current.pageSize || 10,
                total: list.length,
                totalPages: 1,
                from: list.length ? 1 : 0,
                to: list.length,
              };
        let nextStatusCounts;
        if (!Array.isArray(payload) && payload?.statusCounts) {
          const counts = payload.statusCounts;
          nextStatusCounts = {
            all: Number(counts.all || 0),
            in_progress:
              Number(counts.in_progress || 0) + Number(counts.pending || 0),
            approved: Number(counts.approved || 0),
            rejected: Number(counts.rejected || 0),
          };
        }

        // Keep open View Material Request modal in sync with realtime updates.
        const openId = Number(selectedViewRequestRef.current?.id || 0);
        if (isRequestViewRef.current && Number.isFinite(openId) && openId > 0) {
          try {
            const detail = await getRequestById(openId, token, resolvedSiteId);
            if (detail?.status === 200 && detail?.data) {
              setSelectedViewRequest(detail.data);
            } else {
              const fromList = list.find((row) => Number(row?.id) === openId);
              if (fromList) setSelectedViewRequest(fromList);
            }
          } catch (detailError) {
            console.error("Failed to refresh open request view:", detailError);
            const fromList = list.find((row) => Number(row?.id) === openId);
            if (fromList) setSelectedViewRequest(fromList);
          }
        }

        return {
          items: list,
          pagination: nextPagination,
          statusCounts: nextStatusCounts,
        };
      },
    });
  };

  const refreshRequestPageData = async (options = {}) => {
    if (!resolvedSiteId) return;
    // Silent/realtime: always refresh list (+ open modal via getAllRequests).
    // Also refresh stage inventory when the view modal is open so Remaining Material stays live.
    if (options?.silent) {
      const tasks = [
        getAllRequests({ ...options, silent: true }),
        loadOpenRequestsForRemaining(),
      ];
      if (isRequestViewRef.current) {
        tasks.push(fetchStageMaterial({ silent: true }));
      }
      await Promise.all(tasks);
      return;
    }
    await Promise.all([
      getAllRequests(options),
      fetchStageMaterial(options),
      fetchTotalMaterial(options),
      loadOpenRequestsForRemaining(),
    ]);
  };

  /** After QA/Account approve: refresh list + stage inventory so remaining qty updates. */
  const refreshAfterRequestUpdate = async () => {
    if (!resolvedSiteId) return;
    invalidateDataCaches(CACHE_NS.MATERIAL_REQUESTS, CACHE_NS.HOME_REQUESTS);
    await Promise.all([
      getAllRequests({ silent: true, force: true }),
      fetchStageMaterial({ silent: true }),
      fetchTotalMaterial({ silent: true }),
      loadOpenRequestsForRemaining(),
    ]);
  };

  const handleRefreshRequests = async () => {
    if (isRefreshing || !resolvedSiteId) return;
    setIsRefreshing(true);
    flashTableUpdating(400);
    try {
      invalidateDataCaches(CACHE_NS.MATERIAL_REQUESTS, CACHE_NS.HOME_REQUESTS);
      await refreshRequestPageData({ silent: true, force: true });
      resetPollingRef.current?.();
    } finally {
      setIsRefreshing(false);
    }
  };

  const handlePageChange = (page) => {
    if (page === currentPage) return;
    // Show table skeleton until the next page fetch settles.
    setIsRequestsLoading(true);
    flashTableUpdating(320);
    setCurrentPage(page);
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearchTerm(String(searchTerm || "").trim());
    }, 350);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  useEffect(() => {
    return () => {
      if (tableUpdateTimerRef.current) {
        clearTimeout(tableUpdateTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    requestFiltersRef.current = {
      page: currentPage,
      pageSize: itemsPerPage,
      statusFilter,
      priorityFilter,
      stageFilter,
      debouncedSearchTerm,
    };
  }, [
    currentPage,
    itemsPerPage,
    statusFilter,
    priorityFilter,
    stageFilter,
    debouncedSearchTerm,
  ]);

  useEffect(() => {
    if (!resolvedSiteId) return;
    fetchStageMaterial();
    fetchTotalMaterial();
    loadOpenRequestsForRemaining();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolvedSiteId, stage_Name]);

  useEffect(() => {
    flashTableUpdating(250);
    setCurrentPage(1);
  }, [
    priorityFilter,
    statusFilter,
    stageFilter,
    debouncedSearchTerm,
    resolvedSiteId,
  ]);

  useEffect(() => {
    if (!resolvedSiteId) return;
    getAllRequests();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    resolvedSiteId,
    stage_Name,
    currentPage,
    itemsPerPage,
    statusFilter,
    priorityFilter,
    stageFilter,
    debouncedSearchTerm,
  ]);

  useEffect(() => {
    selectedViewRequestRef.current = selectedViewRequest;
  }, [selectedViewRequest]);

  useEffect(() => {
    isRequestViewRef.current = Boolean(isRequestView);
  }, [isRequestView]);

  // Prisma tables are "Request" / "RequestStage" (case-sensitive).
  // No siteId filter: filtered Realtime can miss events if replica identity / column
  // mapping differs. Refresh is already scoped to resolvedSiteId via the API.
  const requestPostgresWatch = useMemo(() => {
    if (!Number.isFinite(resolvedSiteId) || resolvedSiteId <= 0) return [];
    const requestTable =
      process.env.REACT_APP_SUPABASE_REQUESTS_TABLE || "Request";
    const requestStageTable =
      process.env.REACT_APP_SUPABASE_REQUEST_STAGES_TABLE || "RequestStage";
    return [
      { schema: "public", table: requestTable },
      { schema: "public", table: requestStageTable },
    ];
  }, [resolvedSiteId]);

  useLiveTableUpdates({
    refresh: (opts) => {
      invalidateDataCaches(CACHE_NS.MATERIAL_REQUESTS, CACHE_NS.HOME_REQUESTS);
      return refreshRequestPageData({ ...opts, silent: true, force: true });
    },
    channelKey: `material-requests-${resolvedSiteId || "none"}`,
    postgresWatch: requestPostgresWatch,
    tables: [],
    debounceMs: 250,
    dependencies: [resolvedSiteId, token, isRequestView],
    enabled: Boolean(resolvedSiteId),
    resetPollingRef,
  });

  const handleSaveSite = async (e) => {
    e.preventDefault();
    if (isSubmittingRef.current || isSubmitting) return;
    if (!isSanitarySelected && !formData.priority) {
      toast.error("Priority is required");
      return;
    }
    if (!canRequestBySiteStatus) {
      toast.warning(
        "Requests can only be added when site status is In Progress.",
      );
      return;
    }
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    // Frontend should not block by local role; backend enforces authorization.

    try {
      const requestPayload = { ...formData };
      const selectedRequestStages = (
        isMultiStageSelect ? formData.stageNames : [formData.stageName]
      ).filter(Boolean);
      if (!selectedRequestStages.length) {
        toast.error("Please select at least one stage");
        return;
      }
      const completedStage = selectedRequestStages.find((name) =>
        isConstructionStageCompleted(stageMaterialData, name),
      );
      if (completedStage) {
        toast.error(
          `Cannot create material requests for completed stage: ${completedStage}`,
        );
        return;
      }
      const buildWorkflowStageRows = () => [
        {
          stageName: "SUPERVISOR",
          status: "PENDING",
          userId: asId(currentUser?.data?.user?.id),
          comment: "",
          forwardAt: new Date().toISOString(),
          receivedAt: new Date().toISOString(),
        },
      ];
      requestPayload.stageName = "SUPERVISOR";
      requestPayload.stages = buildWorkflowStageRows();
      const selectedProductId = String(formData.productId || "").trim();
      const selectedNominalId = Number(formData.nominalId);
      const hasNominal =
        Number.isFinite(selectedNominalId) && selectedNominalId > 0;
      if (!selectedProductId && !hasNominal) {
        toast.error("Please select a valid material");
        return;
      }
      let basePayload = {
        ...requestPayload,
        stageNames: undefined,
        productId: selectedProductId || undefined,
        nominalId: hasNominal ? selectedNominalId : undefined,
      };
      if (isMultiStageSelect && !isSanitarySelected) {
        const invalidStageQty = selectedRequestStages.find((name) => {
          const parsedQty = Number(stageWiseQty[name]);
          return !Number.isFinite(parsedQty) || parsedQty <= 0;
        });
        if (invalidStageQty) {
          toast.error(`Please enter valid qty for ${invalidStageQty}`);
          return;
        }
        basePayload = {
          ...basePayload,
          // Save as one request with all selected stages.
          qty: String(
            selectedRequestStages.reduce(
              (sum, stage) => sum + (Number(stageWiseQty[stage]) || 0),
              0,
            ),
          ),
          stageWiseQty: selectedRequestStages.reduce((acc, stage) => {
            acc[stage] = Number(stageWiseQty[stage]) || 0;
            return acc;
          }, {}),
        };
      } else {
        basePayload = {
          ...basePayload,
          stageWiseQty: {
            [selectedRequestStages[0]]: Number(formData?.qty || 1),
          },
        };
      }
      if (isSteelSelected) {
        basePayload = {
          ...basePayload,
          steel_items: [],
        };
      }
      if (isSanitarySelected) {
        if (!sanitaryImageFile) {
          toast.warning("Please upload sanitary image.");
          return;
        }
        const uploadRes = await uploadSanitaryImage(sanitaryImageFile, token);
        if (uploadRes?.status !== 201 || !uploadRes?.data) {
          toast.error(uploadRes?.message || "Failed to upload sanitary image");
          return;
        }
        basePayload = {
          ...basePayload,
          qty: "1",
          priority: "medium",
          sanitary_image: uploadRes.data,
        };
      }
      if (!isMultiStageSelect) {
        basePayload = {
          ...basePayload,
          stageWiseQty: {
            [selectedRequestStages[0]]: Number(basePayload?.qty || formData?.qty || 1),
          },
        };
      }

      // Block create when requested qty exceeds remaining stock — offer admin issue.
      // Compare against available_pool (stage remaining minus other open requests).
      if (!isSanitarySelected && createFormMaterialStats) {
        const remainingAvailable = Number(
          createFormMaterialStats?.available_pool ?? 0,
        );
        const requestedQty = Number(
          basePayload?.qty ??
            (isMultiStageSelect
              ? selectedRequestStages.reduce(
                  (sum, stage) => sum + (Number(stageWiseQty[stage]) || 0),
                  0,
                )
              : formData?.qty) ??
            0,
        );
        const stageOver = (createFormMaterialStats?.byStage || []).find(
          (row) => {
            const stageKey = String(row.stageName || "").toUpperCase();
            const stageDemandEntry = Object.entries(
              basePayload?.stageWiseQty || {},
            ).find(([key]) => String(key).toUpperCase() === stageKey);
            const stageDemand = Number(stageDemandEntry?.[1] ?? 0);
            const stageRemaining = Number(row.available_pool ?? 0);
            return stageDemand > stageRemaining;
          },
        );
        if (
          (Number.isFinite(requestedQty) &&
            Number.isFinite(remainingAvailable) &&
            requestedQty > remainingAvailable) ||
          stageOver
        ) {
          const materialLabel =
            selectedProduct?.name ||
            formData?.material_name ||
            "this material";
          const stagesLabel = selectedRequestStages.join(", ");
          setOverRemainingModal({
            remainingQty: remainingAvailable,
            requestQty: requestedQty,
            materialName: materialLabel,
            productId: selectedProductId,
            stageNames: selectedRequestStages,
            unit: selectedProduct?.unit || formData?.unit || "",
            description: `Requested quantity (${requestedQty}) is greater than remaining stock (${remainingAvailable}) for ${materialLabel}${
              stagesLabel ? ` on stage(s) ${stagesLabel}` : ""
            }. Additional material is needed before this request can be created.`,
          });
          return;
        }
      }

      const response = await createRequest(basePayload, token);

      if (response?.status === 201) {
        setIsModalOpen(false);
        setSelectedViewRequest(response.data);
        setIsRequestView(true);
        setFormData(buildInitialFormData());
        setStageWiseQty({});
        setSanitaryImageFile(null);
        toast.success("Material request created successfully.");

        flashTableUpdating(320);
        invalidateDataCaches(CACHE_NS.MATERIAL_REQUESTS, CACHE_NS.HOME_REQUESTS);
        getAllRequests({ silent: true, force: true, overrides: { page: 1 } });
        loadOpenRequestsForRemaining();
        setCurrentPage(1);
        // Fire-and-forget so UI doesn't wait for notifications.
        const actor = user?.data?.user;
        if (actor?.id) {
          sendPushNotificationByUserRequestCreate({
            userId: actor.id,
            payload: response.data,
            role: actor.role,
            action: "created",
          }).catch(() => {});
        }
      } else {
        toast.fromError(response, "Unable to create the material request. Please try again.");
      }
    } catch (error) {
      console.error("Site save failed:", error);
      toast.fromError(error, "Unable to create the material request. Please try again.");
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleInputChange = (e) => {
    const { name, value, productId } = e.target;
    if (name === "stageName") {
      const normalizedStageNames = Array.isArray(value)
        ? value.filter(Boolean)
        : value
          ? [value]
          : [];
      setStageWiseQty((prev) => {
        const next = {};
        normalizedStageNames.forEach((stage) => {
          next[stage] =
            prev[stage] ||
            (stage === formData.stageName ? formData.qty : "");
        });
        return next;
      });
      setFormData((prev) => ({
        ...prev,
        stageName: normalizedStageNames[0] || "",
        stageNames: normalizedStageNames,
        material_name: "",
        productId: undefined,
        nominalId: "",
        steel_size: "",
        steel_length: "",
        steel_items: [{ size: "", length: "" }],
      }));
      return;
    }

    if (name === "material_name") {
      const opt =
        materialPickerOptions.find((o) => o.id === productId) ||
        materialPickerOptions.find((o) => o.name === value);
      setFormData((prev) => ({
        ...prev,
        material_name: opt?.name || value,
        productId: opt?.productId || undefined,
        nominalId: opt?.nominalId || "",
        unit: opt?.unit || prev.unit,
        steel_size: "",
        steel_length: "",
        steel_items: [{ size: "", length: "" }],
      }));
      return;
    }

    setFormData((prev) => ({
      ...prev,
      [name]: value,
      ...(productId !== undefined ? { productId } : {}),
    }));
    if (
      name === "material_name" &&
      !String(value || "")
        .toLowerCase()
        .includes("sanitary")
    ) {
      setSanitaryImageFile(null);
    }
  };

  const handlePriortyChange = (value) => {
    setFormData((prev) => ({ ...prev, priority: value }));
  };

  const handleQuantityChange = (value) => {
    setFormData((prev) => ({ ...prev, qty: value }));
  };

  useEffect(() => {
    if (!sanitaryImageFile) {
      setSanitaryImagePreview("");
      return;
    }
    const url = URL.createObjectURL(sanitaryImageFile);
    setSanitaryImagePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [sanitaryImageFile]);


  useEffect(() => {
    if (!materials || !roleStageName) return;

    const pendingMaterials = visibleMaterials?.filter(
      (data) =>
        String(
          getStageFromRequest(data, roleStageName)?.status || "",
        ).toLowerCase() === "pending",
    );

  }, [visibleMaterials, roleStageName]);

  const getRequestStageNames = (request) => {
    if (
      request?.stageWiseQty &&
      typeof request.stageWiseQty === "object" &&
      Object.keys(request.stageWiseQty).length > 0
    ) {
      return Object.keys(request.stageWiseQty).filter(Boolean);
    }
    return request?.stageName ? [request.stageName] : [];
  };

  const getCurrentWorkflowStepLabel = (request) => {
    const isApproved = (value) => {
      const s = String(value || "").toLowerCase();
      return s === "approved" || s === "completed";
    };
    const isRejected = (value) =>
      String(value || "").toLowerCase() === "rejected";

    const stepDefs = [
      { key: "SUPERVISOR", label: "Supervisor" },
      { key: "QA", label: "QS" },
      { key: "ACCOUNT", label: "Account" },
      { key: "PURCHASER", label: "Purchaser" },
      { key: "RECEIVING", label: "Receiving" },
      { key: "PURCHASER_REISSUE", label: "Purchaser Reissue" },
      { key: "RECEIVING_REISSUE", label: "Receiving Reissue" },
    ];
    const steps = stepDefs.map((def) => getStageFromRequest(request, def.key));
    const releasedQty = getReleasedQty(request);
    const reReleasedQty = Number(
      request?.reReleasedQty ?? request?.re_released_qty ?? 0,
    );
    const receivingStatus = String(steps[4]?.status || "").toLowerCase();
    const hasIssueFlow =
      receivingStatus === "issue" ||
      request?.receivedInGoodCondition === false ||
      Boolean(steps[5] || steps[6]);

    // Match StepperView: land on latest incomplete step (start from QS).
    for (let index = 1; index <= 2; index += 1) {
      const status = steps[index]?.status;
      if (isRejected(status) || !isApproved(status)) {
        return stepDefs[index].label;
      }
    }

    const purchaserApproved = isApproved(steps[3]?.status);
    if ((!releasedQty || Number(releasedQty) <= 0) && !purchaserApproved) {
      return stepDefs[3].label;
    }
    if (isRejected(steps[3]?.status)) {
      return stepDefs[3].label;
    }

    if (receivingStatus === "issue" || hasIssueFlow) {
      if (!isApproved(steps[5]?.status) && !(reReleasedQty > 0)) {
        return stepDefs[5].label;
      }
      if (!isApproved(steps[6]?.status)) {
        return stepDefs[6].label;
      }
      return stepDefs[6].label;
    }

    if (!isApproved(steps[4]?.status)) {
      return stepDefs[4].label;
    }

    return stepDefs[4].label;
  };

  const stageFilterOptions = [
    ...new Set([
      ...(visibleMaterials || []).flatMap((ma) => getRequestStageNames(ma)),
      ...Object.keys(stageMaterialData?.data || {}),
    ]),
  ].sort((a, b) => String(a).localeCompare(String(b)));

  const normalizeRequestStatus = (status) => {
    const raw = String(status || "").toLowerCase();
    return raw === "pending" ? "in_progress" : raw;
  };

  const requestStatusCounts = serverStatusCounts;

  // Server already filtered; keep role/purchaser visibility on the current page.
  const displayedMaterials = visibleMaterials || [];
  const paginatedMaterials = displayedMaterials;
  const totalMaterialRows = Number(pagination.total || 0);
  const totalPages = Math.max(1, Number(pagination.totalPages) || 1);
  const safePage = Math.min(currentPage, totalPages);
  const fromRow = Number(pagination.from || 0);
  const toRow = Number(pagination.to || 0);
  const isSearching =
    String(searchTerm || "").trim() !== String(debouncedSearchTerm || "").trim();
  const showTableSkeleton =
    isRequestsLoading || isTableUpdating || isSearching;

  useEffect(() => {
    if (currentPage > totalPages) setCurrentPage(totalPages);
  }, [currentPage, totalPages]);

  useEffect(() => {
    const searchParams = new URLSearchParams(location.search);
    const fulfillmentFlag = searchParams.get("fulfillment");
    const requestIdFromQuery = Number(searchParams.get("requestId"));
    let shouldReplaceSearch = false;

    if (fulfillmentFlag === "1" && !handledFulfillmentToastRef.current) {
      handledFulfillmentToastRef.current = true;
      toast.success(
        "Direct Delivery linked — Account + Purchaser approved; released qty filled from delivery.",
      );
      searchParams.delete("fulfillment");
      shouldReplaceSearch = true;
    } else if (fulfillmentFlag !== "1") {
      handledFulfillmentToastRef.current = false;
    }

    const replaceSearch = (params) => {
      const nextSearch = params.toString();
      const path = String(location.pathname || "");
      navigate(nextSearch ? `${path}?${nextSearch}` : path, { replace: true });
    };

    if (!Number.isFinite(requestIdFromQuery) || requestIdFromQuery <= 0) {
      handledNotificationRequestIdRef.current = null;
      if (shouldReplaceSearch) replaceSearch(searchParams);
      return;
    }
    if (handledNotificationRequestIdRef.current === requestIdFromQuery) {
      if (shouldReplaceSearch) replaceSearch(searchParams);
      return;
    }

    handledNotificationRequestIdRef.current = requestIdFromQuery;

    // Prefer list match when present; otherwise open by id/siteRequestId via detail API.
    const matchedRequest = Array.isArray(materials)
      ? materials.find(
          (material) => Number(material?.siteRequestId) === requestIdFromQuery,
        ) ||
        materials.find((material) => Number(material?.id) === requestIdFromQuery)
      : null;

    if (matchedRequest?.id) {
      fetchRequestById(matchedRequest.id, matchedRequest);
    } else {
      fetchRequestById(requestIdFromQuery);
    }

    searchParams.delete("requestId");
    replaceSearch(searchParams);
  }, [location.pathname, location.search, materials, navigate]);

  const handelCloseModal = () => {
    setIsModalOpen(false);
    setFormData(buildInitialFormData());
    setSanitaryImageFile(null);
    setOverRemainingModal(null);
  };

  const handleRequestAdminForRemaining = () => {
    if (!overRemainingModal || !resolvedSiteId) return;
    const canOpenDailyIssues = [
      "admin",
      "supervisor",
      "super_admin",
      "site_engineer",
      "site_enginner",
      "sr_engineer",
      "director",
    ].includes(normalizedRole.replace(/\s+/g, "_"));
    if (!canOpenDailyIssues) {
      toast.warning(
        "Your role cannot open Daily Issues. Please contact Admin for additional material.",
      );
      return;
    }
    const prefill = { ...overRemainingModal };
    setOverRemainingModal(null);
    setIsModalOpen(false);
    setFormData(buildInitialFormData());
    setStageWiseQty({});
    setSanitaryImageFile(null);
    navigate(`/site-ops/${resolvedSiteId}`, {
      state: {
        openDailySection: "issues",
        materialIssuePrefill: prefill,
      },
    });
  };

  useEffect(() => {
    if (!isModalOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        handelCloseModal();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [isModalOpen]);

  const handelRemainingMaterial = (productId, stageNames) => {
    const constructionStages =
      stageNames ??
      getConstructionStageNamesFromRequest(selectedViewRequest);

    if (constructionStages.length > 0 && stageMaterialData) {
      // Actual = stage remaining minus OTHER pending/in-progress request qtys.
      const stageStats = getRequestDistributedMaterialStats({
        stageMaterialData,
        stageNames: constructionStages,
        productId,
        nominalId:
          selectedViewRequest?.nominalId ??
          selectedViewRequest?.nominal_id ??
          null,
        currentRequest: selectedViewRequest,
        siblingRequests: openRequestsForRemaining,
      });
      if (stageStats) {
        setRemainingMaterial(stageStats);
        return;
      }
    }

    // Fallback to site totals when request has no construction stages
    // or the product is not present in those stage rows.
    const materialRow = totalMaterialSourceRows.find((data) =>
      sameId(data?.productId, productId),
    );
    if (!materialRow) {
      setRemainingMaterial("");
      return;
    }
    setRemainingMaterial({
      ...materialRow,
      // Normalize total field name used across dashboard/request views.
      qty: materialRow?.qty ?? materialRow?.quantity ?? 0,
      quantity: materialRow?.quantity ?? materialRow?.qty ?? 0,
    });
  };

  useEffect(() => {
    // Keep inventory card (actual/remaining) in sync for both table-click
    // and notification-open modal flows. Prefer stage-wise values when the
    // request is tied to construction stages via stageWiseQty.
    const selectedProductId = String(
      selectedViewRequest?.productId || selectedViewRequest?.product?.id || "",
    ).trim();
    if (!selectedProductId) return;

    const constructionStages =
      getConstructionStageNamesFromRequest(selectedViewRequest);
    if (constructionStages.length > 0) {
      if (!stageMaterialData) return;
      handelRemainingMaterial(selectedProductId, constructionStages);
      return;
    }

    if (!totalMaterialSourceRows.length) return;
    handelRemainingMaterial(selectedProductId, []);
  }, [
    selectedViewRequest,
    totalMaterialSourceRows,
    stageMaterialData,
    openRequestsForRemaining,
    stage_Name,
  ]);

  function getProductDetailsById(id) {
    const product = products?.find((p) => p.id === id);
    if (product) {
      return {
        name: product.nominal_name || product.name,
        unit: product.unit,
      };
    }
    return {
      name: "",
      unit: "",
    };
  }

  function getRequestMaterialLabel(material) {
    if (material?.product?.name) return material.product.name;
    if (material?.nominal?.name) return material.nominal.name;
    const fromList = getProductDetailsById(material?.productId);
    if (fromList.name) return fromList.name;
    const nominalId = Number(material?.nominalId ?? material?.nominal_id);
    if (Number.isFinite(nominalId) && nominalId > 0) {
      const child = (products || []).find(
        (p) => Number(p?.nominal_id) === nominalId,
      );
      if (child?.nominal_name || child?.name) {
        return child.nominal_name || child.name;
      }
    }
    return "—";
  }

  const fetchRequestById = async (id, seedRequest = null) => {
    // Open modal immediately so the UI feels instant; details load in-place.
    if (seedRequest) {
      setSelectedViewRequest(seedRequest);
      if (seedRequest.productId) {
        handelRemainingMaterial(
          seedRequest.productId,
          getConstructionStageNamesFromRequest(seedRequest),
        );
      }
    } else {
      setSelectedViewRequest((prev) =>
        prev?.id === id || prev?.siteRequestId === id ? prev : { id },
      );
    }
    setIsRequestView(true);
    setIsViewRequestLoading(true);

    try {
      const res = await getRequestById(id, token, resolvedSiteId);
      if (res?.status === 403) {
        handleAccessDenied(res?.message);
        return;
      }
      if (res?.status === 200) {
        setSelectedViewRequest(res.data);
        const productId = res.data?.productId || res.data?.product?.id;
        if (productId) {
          handelRemainingMaterial(
            productId,
            getConstructionStageNamesFromRequest(res.data),
          );
        }
      } else {
        toast.error(res?.message || "Failed to fetch request");
        // Keep seed data visible if fetch failed after optimistic open.
        if (!seedRequest) {
          setIsRequestView(false);
          setSelectedViewRequest(null);
        }
      }
    } catch (error) {
      console.error("Failed to fetch request by id:", error);
      toast.error("Failed to fetch request");
      if (!seedRequest) {
        setIsRequestView(false);
        setSelectedViewRequest(null);
      }
    } finally {
      setIsViewRequestLoading(false);
    }
  };

  const closeRequestView = () => {
    setIsRequestView(false);
    setIsViewRequestLoading(false);
    setSelectedViewRequest(null);
  };

  const handleAccessDenied = (message) => {
    const deniedMessage =
      message ||
      t("access_denied_site", {
        defaultValue: "You do not have access to this site's material requests",
      });
    setAccessDenied(deniedMessage);
    setIsRequestView(false);
    setIsViewRequestLoading(false);
    setSelectedViewRequest(null);
    toast.error(deniedMessage);
    navigate("/", { replace: true });
  };

  const buildMaterialRequestLink = (request) => {
    const siteId = Number(
      request?.siteId || request?.site?.id || resolvedSiteId || 0,
    );
    const requestId = Number(request?.siteRequestId || request?.id || 0);
    if (!Number.isFinite(siteId) || siteId <= 0) return "";
    const appOrigin = String(
      config.APP_URL || window.location.origin,
    ).replace(/\/$/, "");
    const baseUrl = `${appOrigin}/site-ops/${siteId}/materials`;
    if (!Number.isFinite(requestId) || requestId <= 0) return baseUrl;
    return `${baseUrl}?requestId=${requestId}`;
  };

  const handleCopyRequestLink = async () => {
    const link = buildMaterialRequestLink(selectedViewRequest);
    if (!link) {
      toast.error(
        t("copy_link_failed", {
          defaultValue: "Unable to copy the request link.",
        }),
      );
      return;
    }

    try {
      await navigator.clipboard.writeText(link);
      toast.success(
        t("link_copied", { defaultValue: "Request link copied." }),
      );
    } catch (error) {
      toast.error(
        t("copy_link_failed", {
          defaultValue: "Unable to copy the request link.",
        }),
      );
    }
  };

  return (
    <div className="flex min-h-full flex-col gap-6 bg-slate-50 p-4 sm:p-6">
      {accessDenied && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {accessDenied}
        </div>
      )}

      <div className="flex flex-col gap-2 sm:gap-3">
        <div className="mb-0 hidden flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400 sm:flex">
          <span>Operations</span>
          <span>/</span>
          <span>Sites</span>
          <span>/</span>
          <span>{siteData?.name || resolvedSiteId || "—"}</span>
          <span>/</span>
          <span className="text-[var(--theme-color)]">Materials Request</span>
        </div>
        <div className="flex items-center justify-between gap-3">
          <h1 className="min-w-0 truncate text-2xl font-bold tracking-tight text-slate-900">
            {t("materials_request")}
          </h1>
          <div className="flex shrink-0 items-center gap-2">
            <RefreshWithHelp
              onRefresh={handleRefreshRequests}
              isRefreshing={isRefreshing}
              helpMessage="The data updates automatically every 2 minutes. You can also click Refresh anytime to get the latest updates."
              buttonClassName="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 shadow-sm hover:bg-slate-50 disabled:opacity-70"
            />
            {canShowAddRequestButton && (
              <button
                type="button"
                onClick={() => canRequestBySiteStatus && setIsModalOpen(true)}
                disabled={!canRequestBySiteStatus}
                className={`hidden items-center gap-1.5 rounded-lg bg-[var(--theme-color)] px-3 py-1.5 text-xs font-semibold text-white shadow-sm shadow-[var(--theme-color)]/20 transition hover:opacity-90 sm:inline-flex ${
                  !canRequestBySiteStatus
                    ? "cursor-not-allowed opacity-50"
                    : ""
                }`}
              >
                <Plus className="h-4 w-4" strokeWidth={2.5} />
                <span>{t("add_request")}</span>
              </button>
            )}
          </div>
        </div>
        <p className="text-xs text-slate-500">
          Manage requisition orders, stage allocations, and fulfillment
          statuses for {siteData?.name || "this site"}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {[
          {
            title: t("total_request"),
            value: requestStatusCounts.all || 0,
            dot: "bg-[var(--theme-color)]",
            hint: "Across all stages",
            mark: "spark",
            delay: "anim-delay-1",
          },
          {
            title: "In Progress Request",
            value: requestStatusCounts.in_progress || 0,
            dot: "bg-amber-500",
            hint: "Currently in workflow",
            badge:
              (requestStatusCounts.in_progress || 0) > 0
                ? `${requestStatusCounts.in_progress} open`
                : null,
            badgeClass: "bg-amber-50 text-amber-600",
            mark: "stream",
            delay: "anim-delay-2",
          },
          {
            title: t("approved_request"),
            value: requestStatusCounts.approved || 0,
            dot: "bg-emerald-500",
            hint: "On schedule",
            mark: "health",
            delay: "anim-delay-3",
          },
          {
            title: t("rejected_request"),
            value: requestStatusCounts.rejected || 0,
            dot: "bg-slate-300",
            hint: "This cycle",
            badge:
              (requestStatusCounts.rejected || 0) === 0 ? "Clean audit" : null,
            badgeClass: "bg-emerald-50 text-emerald-600",
            mark: "progress",
            delay: "anim-delay-4",
          },
        ].map((card) => (
          <AnimatedMetricCard
            key={card.title}
            title={card.title}
            value={card.value}
            leadingDotClass={card.dot}
            mark={card.mark}
            animDelay={card.delay}
            isLoading={isRequestsLoading && !(materials || []).length}
            valueClassName="text-xl sm:text-2xl font-bold text-slate-900"
            titleClassName="text-[9px] sm:text-[11px] font-semibold uppercase tracking-wider text-slate-400 line-clamp-2"
            meta={
              card.badge ? (
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] sm:text-[11px] font-medium ${card.badgeClass}`}
                >
                  {card.badge}
                </span>
              ) : null
            }
            footer={
              <p className="text-[10px] sm:text-[11px] text-slate-400 line-clamp-1">
                {card.hint}
              </p>
            }
            className="border-slate-200/90"
          />
        ))}
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="space-y-3 border-b border-slate-200 bg-slate-50/40 p-3 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-sm font-bold text-slate-900">
                {t("all_materials")}
              </span>
              <span className="text-xs font-semibold text-[var(--theme-color)]">
                {t("material_listed")}
              </span>
            </div>
            {canShowAddRequestButton ? (
              <button
                type="button"
                onClick={() => canRequestBySiteStatus && setIsModalOpen(true)}
                disabled={!canRequestBySiteStatus}
                className={`inline-flex items-center gap-1.5 rounded-lg bg-[var(--theme-color)] px-3 py-1.5 text-xs font-semibold text-white shadow-sm shadow-[var(--theme-color)]/20 transition hover:opacity-90 sm:hidden ${
                  !canRequestBySiteStatus
                    ? "cursor-not-allowed opacity-50"
                    : ""
                }`}
              >
                <Plus className="h-4 w-4" strokeWidth={2.5} />
                <span>{t("add_request")}</span>
              </button>
            ) : null}
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search materials..."
              className={`w-full rounded-lg border bg-white py-2 pl-8 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-[var(--theme-color)] focus:outline-none focus:ring-1 focus:ring-[var(--theme-color)] ${
                searchTerm
                  ? "border-[var(--theme-color)] ring-1 ring-[var(--theme-color)]/25"
                  : "border-slate-200"
              } ${isSearching ? "pr-24" : ""}`}
            />
            {isSearching ? (
              <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-medium text-slate-400">
                Searching…
              </span>
            ) : null}
          </div>

          <div className="-mx-0.5 flex gap-1.5 overflow-x-auto px-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {[
              {
                label: "All",
                value: "",
                count: requestStatusCounts.all || 0,
              },
              {
                label: "In Progress",
                value: "in_progress",
                count: requestStatusCounts.in_progress || 0,
              },
              {
                label: "Approved",
                value: "approved",
                count: requestStatusCounts.approved || 0,
              },
              {
                label: "Rejected",
                value: "rejected",
                count: requestStatusCounts.rejected || 0,
              },
            ].map((pill) => {
              const isSelected = statusFilter === pill.value;
              return (
                <button
                  key={pill.value || "all"}
                  type="button"
                  onClick={() => setStatusFilter(pill.value)}
                  className={`shrink-0 rounded-md px-2.5 py-1.5 text-xs font-medium transition ${
                    isSelected
                      ? "sidebar-tab-active bg-[var(--theme-color)] font-bold text-white shadow-sm"
                      : "border border-slate-200 bg-white text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {pill.label} ({pill.count})
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              aria-label="Filter by priority"
              className={`w-full rounded-lg border bg-white px-2.5 py-2 text-xs text-slate-700 focus:border-[var(--theme-color)] focus:outline-none focus:ring-1 focus:ring-[var(--theme-color)] ${
                priorityFilter
                  ? "border-[var(--theme-color)] font-semibold text-[var(--theme-color)] ring-1 ring-[var(--theme-color)]/25"
                  : "border-slate-200"
              }`}
            >
              <option value="">All Priority</option>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
            <select
              value={stageFilter}
              onChange={(e) => setStageFilter(e.target.value)}
              aria-label="Filter by stage"
              className={`w-full rounded-lg border bg-white px-2.5 py-2 text-xs text-slate-700 focus:border-[var(--theme-color)] focus:outline-none focus:ring-1 focus:ring-[var(--theme-color)] ${
                stageFilter
                  ? "border-[var(--theme-color)] font-semibold text-[var(--theme-color)] ring-1 ring-[var(--theme-color)]/25"
                  : "border-slate-200"
              }`}
            >
              <option value="">All Stages</option>
              {stageFilterOptions.map((stage) => (
                <option key={stage} value={stage}>
                  {stage}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <tr>
                <th className="hidden px-4 py-3 md:table-cell">{t("id")}</th>
                <th className="px-4 py-3">{t("material_name")}</th>
                <th className="px-4 py-3">Quantity / Unit</th>
                <th className="px-4 py-3">Extra Qty</th>
                <th className="px-4 py-3">Stage</th>
                <th className="hidden px-4 py-3 md:table-cell">
                  Current Step
                </th>
                <th className="hidden px-4 py-3 md:table-cell">
                  Required Date
                </th>
                <th className="hidden px-4 py-3 md:table-cell">
                  {t("priority")}
                </th>
                <th className="px-4 py-3">{t("status")}</th>
                <th className="px-4 py-3 text-right">{t("action")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {showTableSkeleton
                ? Array.from({ length: 10 }).map((_, rowIndex) => (
                    <tr
                      key={`mr-skel-${rowIndex}`}
                      className="animate-pulse"
                    >
                      <td className="hidden px-4 py-3 md:table-cell">
                        <div className="h-3 w-10 rounded bg-slate-200" />
                      </td>
                      <td className="px-4 py-3">
                        <div className="h-3 w-28 rounded bg-slate-200" />
                      </td>
                      <td className="px-4 py-3">
                        <div className="h-3 w-16 rounded bg-slate-200" />
                      </td>
                      <td className="px-4 py-3">
                        <div className="h-3 w-12 rounded bg-slate-200" />
                      </td>
                      <td className="px-4 py-3">
                        <div className="h-3 w-20 rounded bg-slate-200" />
                      </td>
                      <td className="hidden px-4 py-3 md:table-cell">
                        <div className="h-3 w-24 rounded bg-slate-200" />
                      </td>
                      <td className="hidden px-4 py-3 md:table-cell">
                        <div className="h-3 w-20 rounded bg-slate-200" />
                      </td>
                      <td className="hidden px-4 py-3 md:table-cell">
                        <div className="h-3 w-14 rounded bg-slate-200" />
                      </td>
                      <td className="px-4 py-3">
                        <div className="h-5 w-16 rounded-full bg-slate-200" />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="ml-auto h-4 w-4 rounded bg-slate-200" />
                      </td>
                    </tr>
                  ))
                : null}
              {!showTableSkeleton &&
                displayedMaterials?.length > 0 &&
                paginatedMaterials?.map((material, index) => {
                  const product = getProductDetailsById(material.productId);
                  const materialLabel =
                    getRequestMaterialLabel(material) || product.name;
                  const extraQty =
                    Number(material?.extra_qty ?? material?.extraQty) > 0
                      ? Number(material.extra_qty ?? material.extraQty)
                      : getExtraQty(material);
                  return (
                    <tr
                      key={
                        material?.id || `${material?.siteRequestId}-${index}`
                      }
                      role="button"
                      tabIndex={0}
                      onClick={() => fetchRequestById(material.id, material)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          fetchRequestById(material.id, material);
                        }
                      }}
                      className="cursor-pointer transition hover:bg-[var(--theme-color)]/5"
                    >
                      <td className="hidden px-4 py-3 font-semibold text-slate-900 md:table-cell">
                        {material?.siteRequestId}
                      </td>
                      <td className="px-4 py-3 font-bold text-slate-900">
                        <span
                          className="block max-w-[160px] truncate md:max-w-[240px]"
                          title={materialLabel}
                        >
                          {materialLabel}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {material?.qty}
                        {product?.unit ? ` ${product.unit}` : ""}
                      </td>
                      <td className="px-4 py-3">
                        {extraQty > 0 ? (
                          <span
                            className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800"
                            title="Extra purchased quantity (above requested)"
                          >
                            +{extraQty}
                            {product?.unit ? ` ${product.unit}` : ""}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className="inline-block max-w-[140px] truncate rounded bg-slate-100 px-2 py-0.5 text-[10px] font-medium uppercase text-slate-600"
                          title={
                            getRequestStageNames(material).join(", ") || "-"
                          }
                        >
                          {getRequestStageNames(material).join(", ") || "-"}
                        </span>
                      </td>
                      <td className="hidden px-4 py-3 md:table-cell">
                        <span className="inline-flex items-center rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                          {getCurrentWorkflowStepLabel(material)}
                        </span>
                      </td>
                      <td className="hidden px-4 py-3 md:table-cell">
                        {formatDateTime(material?.createdAt).date}
                      </td>
                      <td className="hidden px-4 py-3 md:table-cell">
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${getStatusColor(
                            material?.priority,
                          )}`}
                        >
                          {material?.priority}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${getStatusColor(
                            normalizeRequestStatus(material?.status),
                          )}`}
                        >
                          {normalizeRequestStatus(material?.status) ===
                          "in_progress"
                            ? "In Progress"
                            : material?.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            fetchRequestById(material.id, material);
                          }}
                          className="rounded p-1 text-slate-400 transition hover:text-[var(--theme-color)]"
                          title="View Details"
                        >
                          <FaRegEye className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              {!showTableSkeleton &&
              (!displayedMaterials || displayedMaterials.length === 0) ? (
                <tr>
                  <td
                    colSpan={9}
                    className="p-8 text-center text-sm font-medium text-slate-500"
                  >
                    {searchTerm || statusFilter || priorityFilter || stageFilter
                      ? "No requests match your search or filters"
                      : "Data not found"}
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>

        {!showTableSkeleton && totalMaterialRows > 0 && (
          <TablePagination
            page={safePage}
            totalPages={totalPages}
            onPageChange={handlePageChange}
            fromRow={fromRow}
            toRow={toRow}
            total={totalMaterialRows}
            label="requests"
            pageSize={itemsPerPage}
            onPageSizeChange={(size) => {
              setItemsPerPage(Number(size) || 10);
              setCurrentPage(1);
            }}
            className="border-t border-slate-100"
          />
        )}
      </div>
      {/*Add Request Modal  */}
      {isModalOpen && !isRequestView && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/50 p-4 backdrop-blur-[2px] sm:p-6"
          onClick={handelCloseModal}
        >
          <div
            className="relative w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-material-headline"
          >
            <form onSubmit={handleSaveSite} className="flex max-h-[90vh] flex-col">
              <div className="flex items-center justify-between border-b border-slate-100 bg-white px-6 py-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--theme-color)]/20 bg-[var(--theme-color)]/10 text-[var(--theme-color)]">
                    <Package className="h-5 w-5" />
                  </div>
                  <div>
                    <h2
                      id="add-material-headline"
                      className="text-base font-bold leading-tight text-slate-900"
                    >
                      {t("add_new_material")}
                    </h2>
                    <p className="text-xs text-slate-400">
                      Configure requisition allocation, specs, quantity, and
                      site priority
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <kbd className="hidden rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-400 sm:inline-block">
                    ESC
                  </kbd>
                  <button
                    type="button"
                    onClick={handelCloseModal}
                    aria-label="Close Modal"
                    className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
                  >
                    <X className="h-4 w-4" strokeWidth={2.5} />
                  </button>
                </div>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto p-6">
                <div className="grid grid-cols-1 gap-5 md:grid-cols-12">
                  {!isSanitarySelected && (
                    <div className="md:col-span-5">
                      <MaterialPreview
                        materialName={formData.material_name}
                        unit={selectedProduct?.unit || formData.unit}
                        quantity={formData.qty}
                        priority={formData.priority}
                        isMultiStage={isMultiStageSelect}
                        stageNames={selectedStageNames}
                        stageQuantities={selectedStageNames.map(
                          (stageName) => ({
                            stageName,
                            qty: stageWiseQty[stageName] || "",
                          }),
                        )}
                        hideEstimatedQty={isSupervisorRole}
                        showRemainingOnly={isSupervisorRole}
                        actualMaterial={
                          isSupervisorRole
                            ? null
                            : createFormMaterialStats?.stage_actual_total ??
                              null
                        }
                        remainingMaterial={
                          createFormMaterialStats?.available_pool ?? null
                        }
                        stageMaterialStats={
                          isSupervisorRole
                            ? []
                            : (createFormMaterialStats?.byStage || []).map(
                                (row) => ({
                                  ...row,
                                  qty:
                                    row.stage_actual_total ??
                                    row.qty ??
                                    0,
                                  remaining_material:
                                    row.available_pool ??
                                    row.remaining_material ??
                                    0,
                                }),
                              )
                        }
                      />
                    </div>
                  )}

                  <div
                    className={`space-y-3.5 ${
                      isSanitarySelected ? "md:col-span-12" : "md:col-span-7"
                    }`}
                  >
                    <div className="flex items-center justify-between rounded-lg border border-slate-200/80 bg-slate-50 p-2.5">
                      <label
                        htmlFor="multi_stage"
                        className="flex cursor-pointer select-none items-center gap-2 text-xs font-medium text-slate-700"
                      >
                        <input
                          id="multi_stage"
                          type="checkbox"
                          checked={isMultiStageSelect}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setIsMultiStageSelect(checked);
                            setFormData((prev) => {
                              const nextNames = checked
                                ? prev.stageNames?.length
                                  ? prev.stageNames
                                  : prev.stageName
                                    ? [prev.stageName]
                                    : []
                                : [
                                    prev.stageName ||
                                      prev.stageNames?.[0] ||
                                      "",
                                  ].filter(Boolean);
                              return {
                                ...prev,
                                stageNames: nextNames,
                                stageName: nextNames[0] || "",
                                material_name: "",
                                productId: undefined,
                                steel_size: "",
                                steel_length: "",
                                steel_items: [{ size: "", length: "" }],
                              };
                            });
                            setStageWiseQty((prev) => {
                              if (!checked) return prev;
                              const seedStage = formData.stageName || "";
                              return seedStage
                                ? {
                                    ...prev,
                                    [seedStage]: formData.qty || "1",
                                  }
                                : prev;
                            });
                          }}
                          className="h-4 w-4 rounded border-slate-300 text-[var(--theme-color)] focus:ring-[var(--theme-color)]"
                        />
                        <span>Multi-stages select</span>
                      </label>
                      <span className="text-[11px] font-normal text-slate-400">
                        Optional
                      </span>
                    </div>

                    <StageSelector
                      value={
                        isMultiStageSelect
                          ? formData.stageNames
                          : formData.stageName
                      }
                      onChange={handleInputChange}
                      isMultiSelect={isMultiStageSelect}
                      availableStages={
                        availableStages.length > 0
                          ? availableStages
                          : stage_Name &&
                              !isConstructionStageCompleted(
                                stageMaterialData,
                                stage_Name,
                              )
                            ? [stage_Name]
                            : []
                      }
                    />

                    <MaterialInput
                      name="material_name"
                      placeholder={t("material_name")}
                      value={formData?.material_name}
                      onChange={handleInputChange}
                      options={materialPickerOptions}
                      asDropdown
                    />

                    {isSanitarySelected ? (
                      <div className="space-y-1.5 rounded-lg border border-[var(--theme-color)]/20 bg-[var(--theme-color)]/5 p-3">
                        <label className="block text-xs font-semibold text-slate-700">
                          Upload Sanitary Image (Only image required)
                        </label>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) =>
                            setSanitaryImageFile(e.target.files?.[0] || null)
                          }
                          className="w-full rounded-lg border border-[var(--theme-color)]/30 bg-white px-3 py-2 text-xs text-slate-700"
                        />
                        {sanitaryImageFile && (
                          <p className="text-[11px] text-[var(--theme-color)]">
                            {sanitaryImageFile.name}
                          </p>
                        )}
                        {sanitaryImagePreview && (
                          <div className="mt-1 rounded-lg border border-[var(--theme-color)]/30 bg-white p-1">
                            <img
                              src={sanitaryImagePreview}
                              alt="Sanitary preview"
                              className="h-28 w-full rounded object-cover"
                            />
                          </div>
                        )}
                        <p className="text-[11px] text-slate-500">
                          Quantity and priority are auto-set for sanitary
                          requests.
                        </p>
                      </div>
                    ) : (
                      <>
                        {!isMultiStageSelect ? (
                          <div className="grid grid-cols-2 gap-3">
                            <UnitSelector
                              value={
                                selectedProduct?.unit || formData?.unit
                              }
                            />
                            <QuantityInput
                              value={formData.qty}
                              onChange={handleQuantityChange}
                              disabled={false}
                            />
                          </div>
                        ) : (
                          <div className="space-y-3">
                            <UnitSelector
                              value={
                                selectedProduct?.unit || formData?.unit
                              }
                            />
                            <div className="space-y-2 rounded-lg border border-slate-200 p-3">
                              {selectedStageNames.length > 0 ? (
                                selectedStageNames.map((stage) => (
                                  <div
                                    key={stage}
                                    className="grid grid-cols-2 items-end gap-2"
                                  >
                                    <span className="pb-2 text-xs font-medium text-slate-700">
                                      {stage}
                                    </span>
                                    <QuantityInput
                                      value={stageWiseQty[stage] || ""}
                                      onChange={(value) =>
                                        setStageWiseQty((prev) => ({
                                          ...prev,
                                          [stage]: value,
                                        }))
                                      }
                                      disabled={false}
                                    />
                                  </div>
                                ))
                              ) : (
                                <p className="text-xs text-slate-500">
                                  Select stages to add qty.
                                </p>
                              )}
                            </div>
                          </div>
                        )}

                        <div>
                          <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                            Priority Urgency
                          </span>
                          <div className="grid grid-cols-3 gap-2">
                            {[
                              {
                                value: "low",
                                label: t("low"),
                                active:
                                  "border-slate-300 bg-slate-50 text-slate-700",
                                radio: "text-[var(--theme-color)] focus:ring-[var(--theme-color)]",
                              },
                              {
                                value: "medium",
                                label: t("medium"),
                                active:
                                  "border-amber-200 bg-amber-50/50 text-amber-700",
                                radio: "text-amber-600 focus:ring-amber-500",
                              },
                              {
                                value: "high",
                                label: t("high"),
                                active:
                                  "border-rose-200 bg-rose-50/50 font-bold text-rose-700",
                                radio: "text-rose-600 focus:ring-rose-500",
                              },
                            ].map((option) => {
                              const checked =
                                formData.priority === option.value;
                              return (
                                <label
                                  key={option.value}
                                  className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-xs font-medium transition ${
                                    checked
                                      ? option.active
                                      : "border-slate-200 text-slate-600 hover:bg-slate-50"
                                  }`}
                                >
                                  <input
                                    type="radio"
                                    name="priority"
                                    value={option.value}
                                    checked={checked}
                                    onChange={(e) =>
                                      handlePriortyChange(e.target.value)
                                    }
                                    className={`h-3.5 w-3.5 border-slate-300 ${option.radio}`}
                                    required={option.value === "low"}
                                  />
                                  <span>{option.label}</span>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-6 py-4">
                <button
                  type="button"
                  onClick={handelCloseModal}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-800"
                >
                  {t("cancel")}
                </button>
                <button
                  type="submit"
                  disabled={
                    isSubmitting ||
                    (isSanitarySelected && !sanitaryImageFile)
                  }
                  className="inline-flex items-center gap-2 rounded-lg bg-[var(--theme-color)] px-5 py-2 text-xs font-semibold text-white shadow-sm shadow-[var(--theme-color)]/20 transition hover:opacity-90 disabled:opacity-60"
                >
                  {isSubmitting ? (
                    <span className="flex items-center justify-center">
                      <svg
                        className="-ml-1 mr-2 h-3.5 w-3.5 animate-spin text-white"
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
                      <span>{t("save_material")}</span>
                      <ArrowRight className="h-3.5 w-3.5" strokeWidth={2.5} />
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {overRemainingModal ? (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]">
          <div
            className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="over-remaining-title"
          >
            <div className="border-b border-slate-100 px-5 py-4">
              <h3
                id="over-remaining-title"
                className="text-base font-bold text-slate-900"
              >
                Request exceeds remaining stock
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                This material request cannot be created with the current
                remaining quantity.
              </p>
            </div>
            <div className="space-y-3 px-5 py-4 text-sm text-slate-700">
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
                {overRemainingModal.description}
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                  <p className="text-[10px] font-semibold uppercase text-slate-400">
                    Remaining qty
                  </p>
                  <p className="mt-0.5 font-bold text-slate-900">
                    {Number(overRemainingModal.remainingQty || 0).toLocaleString()}
                    {overRemainingModal.unit
                      ? ` ${overRemainingModal.unit}`
                      : ""}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                  <p className="text-[10px] font-semibold uppercase text-slate-400">
                    Request qty
                  </p>
                  <p className="mt-0.5 font-bold text-slate-900">
                    {Number(overRemainingModal.requestQty || 0).toLocaleString()}
                    {overRemainingModal.unit
                      ? ` ${overRemainingModal.unit}`
                      : ""}
                  </p>
                </div>
              </div>
              <p className="text-xs leading-relaxed text-slate-600">
                Note: If you still need this material, click{" "}
                <span className="font-semibold text-slate-800">
                  Request Admin
                </span>{" "}
                to open Daily → Issues → Material Issue and submit a request
                with your reason. An admin can then arrange additional material.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-slate-100 px-5 py-3">
              <button
                type="button"
                onClick={() => setOverRemainingModal(null)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleRequestAdminForRemaining}
                className="rounded-lg bg-[var(--theme-color)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90"
              >
                Request Admin
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* View modal — below mobile header on phone; centered card on desktop */}
      {isRequestView && !isModalOpen && (
        <div
          className="fixed inset-x-0 bottom-0 top-[calc(env(safe-area-inset-top,0px)+3.85rem)] z-50 flex items-end justify-center bg-slate-900/40 backdrop-blur-[1px] sm:inset-0 sm:top-0 sm:items-center sm:p-4"
          onClick={closeRequestView}
        >
          <section
            className="flex h-full w-full max-w-4xl flex-col overflow-hidden rounded-none border-0 bg-white shadow-2xl sm:h-[90vh] sm:max-h-[92vh] sm:rounded-2xl sm:border sm:border-slate-200/90"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-busy={isViewRequestLoading}
          >
            <div className="flex shrink-0 items-start justify-between gap-2 border-b border-slate-200 bg-white px-3 py-3 sm:items-center sm:px-6 sm:py-4">
              <div className="flex min-w-0 items-start gap-2.5 sm:items-center sm:gap-3">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--theme-color)]/30 bg-[var(--theme-color)]/10 text-[var(--theme-color)] sm:mt-0 sm:h-9 sm:w-9 sm:rounded-xl">
                  <FileText className="h-4 w-4 sm:h-5 sm:w-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                    <h2 className="text-sm font-bold tracking-tight text-slate-900 sm:text-base">
                      Material Request
                    </h2>
                    {selectedViewRequest?.siteRequestId ? (
                      <span className="rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700 sm:text-xs">
                        #{selectedViewRequest.siteRequestId}
                      </span>
                    ) : null}
                    {(selectedViewRequest?.stageWiseQty &&
                    Object.keys(selectedViewRequest.stageWiseQty).length > 0
                      ? Object.keys(selectedViewRequest.stageWiseQty).join(", ")
                      : selectedViewRequest?.stageName) && (
                      <span className="max-w-[9rem] truncate rounded-md border border-[var(--theme-color)]/30 bg-[var(--theme-color)]/10 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--theme-color)] sm:max-w-none sm:px-2 sm:text-[11px]">
                        {selectedViewRequest?.stageWiseQty &&
                        Object.keys(selectedViewRequest.stageWiseQty).length > 0
                          ? Object.keys(selectedViewRequest.stageWiseQty).join(
                              ", ",
                            )
                          : selectedViewRequest?.stageName}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 hidden text-xs text-slate-400 sm:block">
                    Requisition workflow lifecycle and stage allocation audit
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                <button
                  type="button"
                  onClick={handleCopyRequestLink}
                  disabled={isViewRequestLoading}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white p-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 sm:px-3 sm:py-1.5"
                  title={t("copy_link", { defaultValue: "Copy Link" })}
                >
                  <Copy className="h-3.5 w-3.5 text-slate-500" />
                  <span className="hidden sm:inline">
                    {t("copy_link", { defaultValue: "Copy Link" })}
                  </span>
                </button>
                <button
                  type="button"
                  aria-label="Close Modal"
                  onClick={closeRequestView}
                  className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 sm:p-1.5"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-hidden">
              <StepperView
                setIsRequestView={setIsRequestView}
                selectedViewRequest={selectedViewRequest}
                setSelectedViewRequest={setSelectedViewRequest}
                getAllRequests={refreshAfterRequestUpdate}
                remainingMaterial={remainingMaterial}
                stageMaterialData={stageMaterialData}
                openRequestsForRemaining={openRequestsForRemaining}
                isContentLoading={isViewRequestLoading}
              />
            </div>
          </section>
        </div>
      )}
    </div>
  );
};

const Card = ({ title, value, color }) => (
  <div className={`p-4 border-gray-200 border rounded-lg shadow-md`}>
    <h3 className="text-lg font-semibold">{title}</h3>
    <p className="text-2xl font-bold">{value}</p>
  </div>
);

const getStatusColor = (status) => {
  const s = status?.toLowerCase();
  const colorMap = {
    approved: "bg-emerald-50 text-emerald-700 border-emerald-200",
    pending: "bg-amber-50 text-amber-700 border-amber-200",
    in_progress: "bg-amber-50 text-amber-700 border-amber-200",
    rejected: "bg-rose-50 text-rose-700 border-rose-200",
    conflict: "bg-orange-50 text-orange-700 border-orange-200",
    processed: "bg-[var(--theme-color)]/10 text-[var(--theme-color)] border-[var(--theme-color)]/30",
    completed: "bg-purple-50 text-purple-700 border-purple-200",
    incomplete: "bg-orange-50 text-orange-600 border-orange-200",
    low: "bg-slate-50 text-slate-600 border-slate-200",
    medium: "bg-amber-50 text-amber-700 border-amber-200",
    high: "bg-rose-50 text-rose-600 border-rose-200",
  };
  return colorMap[s] || "bg-slate-50 text-slate-600 border-slate-200";
};
