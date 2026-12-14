import React, { useEffect, useRef, useState } from "react";
import InfoRow from "./InfoRow";
import {
  X,
  Calendar,
  Clock,
  Package,
  User,
  CheckCircle,
  XCircle,
  AlertCircle,
  Edit3,
  Upload,
  MapPin,
  Check,
  Image as ImageIcon,
  ClipboardList,
  Loader2,
  Truck,
  ExternalLink,
} from "lucide-react";
import { updateRequest, uploadSanitaryImage } from "../../api/request";
import { getProductNominalSkus } from "../../api/product";
import config from "../../api/config";
import { useDispatch, useSelector } from "react-redux";
import { toast, Bounce } from "../../lib/toast";
import { useTranslation } from "react-i18next";
import { sendPushNotificationByUserRequestCreate } from "../../api/webPush";
import { useNavigate } from "react-router-dom";
import { hideLoader, showLoader } from "../../redux/loaderSlice";
import { formatDateTime } from "../../utils/dateFormat";
import {
  asId,
  getStageFromRequest,
  getReleasedQty,
  getReceivedQty,
  getReReleasedQty,
  getReReceivedQty,
  getReceivedInGoodCondition,
  getReceivingIssueReason,
  sameId,
  toStageArrayPayload,
} from "../../utils/materialRequestMapper";
import {
  allocateExtraToRequestStages,
  getExtraQty,
  getExtraStageWiseQty,
  getOtherStagesWithProduct,
  getStagesWithProduct,
  isExtraFullyAllocated,
  sumStageQtyMap,
} from "../../utils/extraQuantity";
import {
  getConstructionStageNamesFromRequest,
  getRequestDistributedMaterialStats,
} from "../satgeMaterialComponent/stageMaterialUtils";

const STAGE_KEY_MAP = {
  supervisor: "SUPERVISOR",
  qa: "QA",
  account: "ACCOUNT",
  purchaser: "PURCHASER",
  receiving: "RECEIVING",
  purchaser_reissue: "PURCHASER_REISSUE",
  receiving_reissue: "RECEIVING_REISSUE",
};

const RECEIVING_ISSUE_OPTIONS = [
  "Damaged material",
  "Missing items",
  "Wrong material delivered",
  "Quality issue",
  "Other",
];

const toStageModel = (stage) => ({
  status: String(stage?.status || "pending").toLowerCase(),
  user_id: asId(stage?.userId || stage?.user_id),
  user_name: stage?.user?.name || stage?.user_name || "",
  user_role: stage?.user?.role || stage?.user_role || "",
  comment: stage?.comment || "",
  image_id: Number(stage?.imageId || stage?.stageImageId || stage?.stage_image_id || 0) || null,
  forward_at: stage?.forwardAt || stage?.forward_at || null,
  received_at: stage?.receivedAt || stage?.received_at || null,
});

const StepContent = ({
  activeStep,
  setActiveStep,
  request,
  uploadedImage,
  setUploadedImage,
  fileInputRef,
  handleButtonClick,
  handleImageUpload,
  currentUser,
  setSelectedViewRequest,
  getAllRequests,
  remainingMaterial,
  stageMaterialData = null,
  openRequestsForRemaining = [],
  rejectHandlerRef,
  approveHandlerRef,
  validateBeforeApproveRef,
  onOpenRejectModal,
  onOpenOverageCommentModal,
}) => {
  const releasedQtyInputRef = useRef(null);
  const receivedQtyInputRef = useRef(null);
  const [loading, setLoading] = useState(false);
  const [statusUpdateLabel, setStatusUpdateLabel] = useState("");
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [isEditingStatus, setIsEditingStatus] = useState(false);
  const [isEditingQuantity, setIsEditingQuantity] = useState(false);
  const [isEditingMaterial, setIsEditingMaterial] = useState(false);
  const [isEditingComment, setIsEditingComment] = useState(false);
  const [isCommentsModalOpen, setIsCommentsModalOpen] = useState(false);
  const [isSteelItemsModalOpen, setIsSteelItemsModalOpen] = useState(false);
  const [isSanitaryImageModalOpen, setIsSanitaryImageModalOpen] = useState(false);
  const [isStageQtyModalOpen, setIsStageQtyModalOpen] = useState(false);
  const [extraAllocationDraft, setExtraAllocationDraft] = useState({});
  const [goodConditionChoice, setGoodConditionChoice] = useState(null);
  const [receivingIssueOption, setReceivingIssueOption] = useState("");
  const [receivingIssueOther, setReceivingIssueOther] = useState("");
  const [isUploadedImageVisible, setIsUploadedImageVisible] = useState(false);
  const [formData, setFormData] = useState(request);
  const [nominalSkuOptions, setNominalSkuOptions] = useState([]);
  const [releaseSkuId, setReleaseSkuId] = useState("");
  const reReleasedQtyInputRef = useRef(null);
  const reReceivedQtyInputRef = useRef(null);
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const user = JSON.parse(localStorage.getItem("user"));
  const role = JSON.parse(localStorage.getItem("role"));
  const hasAccountAccess =
    role === "super_admin" || role === "admin" || role === "account";
  const hasDirectorAccess = useSelector((state) => state?.edit?.isEdit);
  const userList = useSelector((state) => state.user.list);
  const { t } = useTranslation();
  const products = useSelector((state) => state.product.list);
  const getProductDetailsById = (id) => {
    const product = products.find((p) => p.id === id);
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
  /** Resolve display name for MR material (inventory SKU or nominal like Bricks). */
  const getRequestMaterialLabel = () => {
    const skuName = getProductDetailsById(formData?.productId)?.name;
    if (skuName) return skuName;
    const embeddedProduct = formData?.product;
    if (embeddedProduct?.name && !embeddedProduct?.isNominal) {
      return embeddedProduct.brand
        ? `${embeddedProduct.brand} - ${embeddedProduct.name}`
        : embeddedProduct.name;
    }
    const nominalName =
      formData?.nominal?.name ||
      formData?.nominal_name ||
      (embeddedProduct?.isNominal ? embeddedProduct.name : "") ||
      "";
    if (nominalName) return nominalName;
    const nominalId = Number(
      formData?.nominalId ?? formData?.nominal_id ?? 0,
    );
    if (Number.isFinite(nominalId) && nominalId > 0) {
      const byNominal = products.find(
        (p) => Number(p?.nominal_id) === nominalId,
      );
      if (byNominal?.name) return byNominal.name;
    }
    return formData?.material_name || formData?.materialName || "";
  };
  const getDisplayUserName = (dept) => {
    if (dept?.user_name) return dept.user_name;
    const byId = userList.find((u) => u.id === dept?.user_id)?.name;
    return byId || "Unassigned";
  };
  const formatRole = (value) =>
    String(value || "")
      .replace(/_/g, " ")
      .toLowerCase()
      .replace(/\b\w/g, (char) => char.toUpperCase());
  const getDisplayUserRole = (dept, fallback = "N/A") =>
    formatRole(dept?.user_role) ||
    formatRole(userList.find((u) => u.id === dept?.user_id)?.role) ||
    fallback;
  const isValidDecimalInput = (value) => /^\d*\.?\d*$/.test(String(value || ""));
  const stageWiseQtyRaw =
    formData?.stageWiseQty && typeof formData?.stageWiseQty === "object"
      ? formData.stageWiseQty
      : formData?.stage_wise_qty && typeof formData?.stage_wise_qty === "object"
        ? formData.stage_wise_qty
        : null;
  const stageWiseQtyEntries = stageWiseQtyRaw
    ? Object.entries(stageWiseQtyRaw).filter(([stage]) => Boolean(stage))
    : [];
  const hasMultiStageQty = stageWiseQtyEntries.length > 1;
  const totalMaterialCount = Number(
    remainingMaterial?.quantity ?? remainingMaterial?.qty ?? 0,
  );
  const totalRequestedQtyFromStages = stageWiseQtyEntries.reduce(
    (sum, [, qty]) => sum + (Number(qty) || 0),
    0,
  );
  const requestConstructionStages =
    getConstructionStageNamesFromRequest(formData);
  const extraStageWiseQtyRaw = getExtraStageWiseQty(formData);
  const liveExtraQty = getExtraQty({
    ...formData,
    released_qty: formData?.released_qty ?? getReleasedQty(formData),
    received_qty: formData?.received_qty ?? getReceivedQty(formData),
  });
  const otherStagesWithProduct = getOtherStagesWithProduct(
    stageMaterialData,
    formData?.productId,
    requestConstructionStages,
  );
  const needsReceivingExtraAllocation =
    liveExtraQty > 0 &&
    otherStagesWithProduct.length > 0 &&
    !isExtraFullyAllocated(extraStageWiseQtyRaw, liveExtraQty);
  const allocationCandidateStages = Array.from(
    new Set([
      ...requestConstructionStages,
      ...getStagesWithProduct(stageMaterialData, formData?.productId),
    ]),
  );
  const renderRequestedMaterialValue = () => (
    <div className="space-y-0.5">
      <div>{formData?.qty}</div>
      {(hasMultiStageQty || liveExtraQty > 0) && (
        <button
          type="button"
          onClick={() => setIsStageQtyModalOpen(true)}
          className="rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-medium text-blue-700 hover:bg-blue-100"
        >
          View quantity by stages
        </button>
      )}
    </div>
  );
  const renderStageWiseQtyBreakdown = (theme = "orange") => {
    if (!hasMultiStageQty && !(liveExtraQty > 0)) return null;
    const themeClass =
      theme === "indigo"
        ? "border-[var(--theme-color)]/30 bg-[var(--theme-color)]/10/60"
        : "border-orange-200 bg-orange-50/60";
    const extraMap = extraStageWiseQtyRaw || {};
    const stagesToShow = Array.from(
      new Set([
        ...stageWiseQtyEntries.map(([stageName]) => stageName),
        ...Object.keys(extraMap),
      ]),
    );
    return (
      <div className={`rounded-xl border p-2 ${themeClass}`}>
        <p className="mb-1 text-[9px] font-semibold text-[var(--theme-color)]">
          Stage-wise quantity
        </p>
        <div className="space-y-0.5">
          {stagesToShow.map((stageName) => {
            const requested = Number(stageWiseQtyRaw?.[stageName] || 0);
            const extra = Number(extraMap?.[stageName] || 0);
            return (
              <div
                key={stageName}
                className="flex items-center justify-between gap-2 text-[9px] text-gray-700"
              >
                <span className="font-medium">{stageName}</span>
                <span className="font-semibold text-right">
                  {requested}
                  {extra > 0 ? (
                    <span className="text-amber-700"> +{extra} extra</span>
                  ) : null}
                </span>
              </div>
            );
          })}
        </div>
        <p className="mt-1 text-[9px] font-semibold text-gray-900">
          Total requested: {totalRequestedQtyFromStages || formData?.qty || 0}
          {liveExtraQty > 0 ? ` · Extra: ${liveExtraQty}` : ""}
        </p>
      </div>
    );
  };
  const viewedSteelItems = Array.isArray(formData?.steelItem)
    ? formData.steelItem
    : Array.isArray(formData?.steel_items)
      ? formData.steel_items
      : [];
  const isSteelRequestMaterial = String(
    getProductDetailsById(formData?.productId)?.name || "",
  )
    .toLowerCase()
    .includes("steel");
  const isSanitaryRequestMaterial = String(
    getProductDetailsById(formData?.productId)?.name || "",
  )
    .toLowerCase()
    .includes("sanitary");
  const viewedSanitaryImage =
    (formData?.sanitaryImage && typeof formData?.sanitaryImage === "object"
      ? formData.sanitaryImage
      : formData?.sanitary_image && typeof formData?.sanitary_image === "object"
        ? formData.sanitary_image
        : null) || null;
  const sanitaryImageUrl = viewedSanitaryImage?.url
    ? String(viewedSanitaryImage.url).startsWith("http")
      ? viewedSanitaryImage.url
      : `${String(config.BASE_URL || "").replace(/\/api\/v1\/?$/, "")}${viewedSanitaryImage.url}`
    : "";
  const renderSteelItemsButton = () =>
    isSteelRequestMaterial && viewedSteelItems.length > 0 ? (
      <button
        type="button"
        onClick={() => setIsSteelItemsModalOpen(true)}
        className="mt-0.5 rounded border border-[var(--theme-color)]/30 bg-[var(--theme-color)]/10 px-1.5 py-0.5 text-[8px] font-medium text-[var(--theme-color)] hover:bg-[var(--theme-color)]/15"
      >
        View Steel Items
      </button>
    ) : null;
  const renderSanitaryImageButton = () =>
    reviewImageUrl ? (
      <button
        type="button"
        onClick={() => setIsSanitaryImageModalOpen(true)}
        className="rounded border border-cyan-200 bg-cyan-50 px-1.5 py-0.5 text-[8px] font-medium text-cyan-700 hover:bg-cyan-100"
      >
        View Approval Image
      </button>
    ) : null;
  const normalizedUserRole = String(currentUser?.role || "")
    .toLowerCase()
    .trim();
  const normalizedCurrentUserId = asId(currentUser?.id);
  const isSupervisorRole =
    normalizedUserRole === "supervisor" ||
    normalizedUserRole === "site supervisor" ||
    normalizedUserRole === "super visor";
  const isSrEngineerRole =
    normalizedUserRole === "sr_engineer" ||
    normalizedUserRole === "sr engineer";
  const canEditByRole =
    normalizedUserRole === "admin" ||
    normalizedUserRole === "super_admin" ||
    isSupervisorRole;
  const canAdminOverride =
    normalizedUserRole === "admin" ||
    normalizedUserRole === "super_admin" ||
    isSrEngineerRole;
  const canUploadOnPurchaserStep =
    (normalizedUserRole === "purchaser" ||
      normalizedUserRole === "admin" ||
      normalizedUserRole === "super_admin" ||
      isSupervisorRole ||
      isSrEngineerRole) &&
    String(formData?.status || "").toLowerCase() !== "approved";
  const canShowSanitarySaveButton =
    isSanitaryRequestMaterial &&
    [3, 4].includes(activeStep) &&
    (canAdminOverride || isSupervisorRole || normalizedUserRole === "purchaser") &&
    String(formData?.status || "").toLowerCase() !== "approved";
  const getDeptStage = (payload, stageKey) =>
    toStageModel(getStageFromRequest(payload || {}, STAGE_KEY_MAP[stageKey]));
  const upsertStage = (payload, stageKey, patch = {}) => {
    const stageName = STAGE_KEY_MAP[stageKey];
    const currentStage = getDeptStage(payload, stageKey);
    const existingStages = Array.isArray(payload?.stages) ? payload.stages : [];
    const normalizedCurrent = {
      stageName,
      status: String(currentStage?.status || "pending").toUpperCase(),
      comment: currentStage?.comment || "",
      userId: asId(currentStage?.user_id),
      imageId: Number(currentStage?.image_id || 0) || null,
      receivedAt: currentStage?.received_at || null,
      forwardAt: currentStage?.forward_at || null,
    };
    const mergedStage = {
      ...normalizedCurrent,
      ...patch,
      stageName,
      status: String(patch?.status || normalizedCurrent.status || "PENDING").toUpperCase(),
      userId: asId(patch?.userId ?? normalizedCurrent.userId),
      imageId: Number(patch?.imageId ?? normalizedCurrent.imageId ?? 0) || null,
    };
    const withoutCurrent = existingStages.filter(
      (stage) => String(stage?.stageName || "").toUpperCase() !== stageName,
    );
    payload.stages = [...withoutCurrent, mergedStage];
    return mergedStage;
  };
  const supervisorDept = getDeptStage(formData, "supervisor");
  const qaDept = getDeptStage(formData, "qa");
  const accountDept = getDeptStage(formData, "account");
  const purchaserDept = getDeptStage(formData, "purchaser");
  const receivingDept = getDeptStage(formData, "receiving");
  const purchaserReissueDept = getDeptStage(formData, "purchaser_reissue");
  const receivingReissueDept = getDeptStage(formData, "receiving_reissue");
  const stageImageId =
    activeStep === 3
      ? purchaserDept?.image_id
      : activeStep === 4
        ? receivingDept?.image_id
        : activeStep === 5
          ? purchaserReissueDept?.image_id
          : activeStep === 6
            ? receivingReissueDept?.image_id
            : null;
  const stageImageUrl = stageImageId
    ? `${String(config.BASE_URL || "").replace(/\/api\/v1\/?$/, "")}/api/v1/request/sanitary-image/${stageImageId}`
    : "";
  const reviewImageUrl = stageImageUrl || sanitaryImageUrl;
  const currentStepDept = activeStep === 1 ? qaDept : accountDept;
  const currentStepApproverName = getDisplayUserName(currentStepDept);
  const shouldPreserveLocalEdits =
    isEditingQuantity || isEditingMaterial || isEditingComment || isEditingStatus;
  useEffect(() => {
    const normalizedReleasedQty = getReleasedQty(request);
    const normalizedReceivedQty = getReceivedQty(request);
    const normalizedQty = Number(request?.qty ?? 0);
    setFormData((prev) => {
      const isSameRequest =
        Number(prev?.id || 0) > 0 &&
        Number(prev?.id || 0) === Number(request?.id || 0);
      // Keep user-entered values while editing to avoid losing inputs on live refresh.
      if (isSameRequest && shouldPreserveLocalEdits) {
        return prev;
      }
      const extraMap = getExtraStageWiseQty(request);
      const goodCondition = getReceivedInGoodCondition(request);
      const issueReason = getReceivingIssueReason(request);
      return {
        ...(request || {}),
        qty: Number.isFinite(normalizedQty) ? normalizedQty : 0,
        released_qty: normalizedReleasedQty,
        received_qty: normalizedReceivedQty,
        re_released_qty: getReReleasedQty(request),
        re_received_qty: getReReceivedQty(request),
        receivedInGoodCondition: goodCondition,
        received_in_good_condition: goodCondition,
        receivingIssueReason: issueReason || null,
        receiving_issue_reason: issueReason || null,
        extraStageWiseQty: extraMap,
        extra_stage_wise_qty: extraMap,
      };
    });
  }, [request, shouldPreserveLocalEdits]);

  useEffect(() => {
    const nominalId = Number(
      request?.nominalId ?? request?.nominal_id ?? formData?.nominalId ?? 0,
    );
    if (!Number.isFinite(nominalId) || nominalId <= 0) {
      setNominalSkuOptions([]);
      return;
    }
    let cancelled = false;
    const token = localStorage.getItem("token");
    getProductNominalSkus(nominalId, token)
      .then((res) => {
        if (cancelled) return;
        const list = Array.isArray(res?.data) ? res.data : [];
        setNominalSkuOptions(list);
        const current = String(
          formData?.productId || request?.productId || releaseSkuId || "",
        );
        if (current && list.some((s) => String(s.id) === current)) {
          setReleaseSkuId(current);
        } else if (list.length === 1) {
          setReleaseSkuId(String(list[0].id));
        }
      })
      .catch(() => {
        if (!cancelled) setNominalSkuOptions([]);
      });
    return () => {
      cancelled = true;
    };
  }, [
    request?.id,
    request?.nominalId,
    request?.nominal_id,
    request?.productId,
    formData?.nominalId,
  ]);

  useEffect(() => {
    const saved = getReceivedInGoodCondition(formData);
    const isApproved =
      String(formData?.status || "").toLowerCase() === "approved";
    if (saved === true || (isApproved && saved !== false)) {
      setGoodConditionChoice("yes");
    } else if (saved === false) {
      setGoodConditionChoice("no");
    }
    const reason = getReceivingIssueReason(formData);
    if (reason) {
      const matched = RECEIVING_ISSUE_OPTIONS.find(
        (opt) => opt !== "Other" && reason === opt,
      );
      if (matched) {
        setReceivingIssueOption(matched);
        setReceivingIssueOther("");
      } else {
        setReceivingIssueOption("Other");
        setReceivingIssueOther(reason);
      }
    }
  }, [
    formData?.id,
    formData?.status,
    formData?.receivedInGoodCondition,
    formData?.receivingIssueReason,
  ]);

  // Get step comment
  const getStepComment = () =>
    [
      supervisorDept?.comment,
      qaDept?.comment,
      accountDept?.comment,
      purchaserDept?.comment,
      receivingDept?.comment,
      purchaserReissueDept?.comment,
      receivingReissueDept?.comment,
    ][activeStep] || "";
  const [commentInput, setCommentInput] = useState(getStepComment());
  const stepComments = [
    {
      key: "supervisor",
      label: "Supervisor",
      userName: getDisplayUserName(supervisorDept),
      comment: supervisorDept?.comment || "",
    },
    {
      key: "qa",
      label: "QS",
      userName: getDisplayUserName(qaDept),
      comment: qaDept?.comment || "",
    },
    {
      key: "account",
      label: "Account",
      userName: getDisplayUserName(accountDept),
      comment: accountDept?.comment || "",
    },
    {
      key: "purchaser",
      label: "Purchaser",
      userName: getDisplayUserName(purchaserDept),
      comment: purchaserDept?.comment || "",
    },
    {
      key: "receiving",
      label: "Receiving",
      userName: getDisplayUserName(receivingDept),
      comment: receivingDept?.comment || "",
    },
    {
      key: "purchaser_reissue",
      label: "Purchaser Reissue",
      userName: getDisplayUserName(purchaserReissueDept),
      comment: purchaserReissueDept?.comment || "",
    },
    {
      key: "receiving_reissue",
      label: "Receiving Reissue",
      userName: getDisplayUserName(receivingReissueDept),
      comment: receivingReissueDept?.comment || "",
    },
  ];
  const commentsCount = stepComments.filter((item) => item.comment.trim()).length;

  // Enhanced status color mapping
  const getStatusColor = (status) => {
    switch (status?.toLowerCase()) {
      case "approved":
        return "bg-gradient-to-r from-emerald-50 to-green-50 text-emerald-700 border-emerald-200";
      case "pending":
        return "bg-gradient-to-r from-amber-50 to-yellow-50 text-amber-700 border-amber-200";
      case "rejected":
        return "bg-gradient-to-r from-red-50 to-rose-50 text-red-700 border-red-200";
      case "conflict":
        return "bg-gradient-to-r from-orange-50 to-amber-50 text-orange-700 border-orange-200";
      case "issue":
        return "bg-gradient-to-r from-rose-50 to-orange-50 text-rose-700 border-rose-200";
      case "processed":
        return "bg-gradient-to-r from-blue-50 to-indigo-50 text-blue-700 border-blue-200";
      case "completed":
        return "bg-gradient-to-r from-purple-50 to-violet-50 text-purple-700 border-purple-200";
      default:
        return "bg-gradient-to-r from-gray-50 to-slate-50 text-gray-700 border-gray-200";
    }
  };

  // Get status icon
  const getStatusIcon = (status) => {
    switch (status?.toLowerCase()) {
      case "approved":
        return <CheckCircle className="w-4 h-4 text-emerald-600" />;
      case "rejected":
        return <XCircle className="w-4 h-4 text-red-600" />;
      case "conflict":
        return <AlertCircle className="w-4 h-4 text-orange-600" />;
      case "issue":
        return <AlertCircle className="w-4 h-4 text-rose-600" />;
      case "pending":
        return <AlertCircle className="w-4 h-4 text-amber-600" />;
      default:
        return <AlertCircle className="w-4 h-4 text-gray-600" />;
    }
  };

  // Get step status
  const getStepStatus = () =>
    [
      supervisorDept?.status,
      qaDept?.status,
      accountDept?.status,
      purchaserDept?.status,
      receivingDept?.status,
      purchaserReissueDept?.status,
      receivingReissueDept?.status,
    ][activeStep] || "";

  const resolveReceivingIssueReason = () => {
    if (receivingIssueOption === "Other") {
      return String(receivingIssueOther || "").trim();
    }
    return String(receivingIssueOption || "").trim();
  };

  // Check edit steps (keeping original logic)
  const canEditStep = () => {
    const userRole = normalizedUserRole;
    const currentStatus = formData?.status?.toLowerCase();

    if (currentStatus === "approved") return false;

    const qaStatus = String(qaDept?.status || "").toLowerCase();
    const accountStatus = String(accountDept?.status || "").toLowerCase();
    const qaCompleted = qaStatus === "approved" || qaStatus === "completed";
    const hasLinkedDelivery = (
      Array.isArray(formData?.fulfillments) ? formData.fulfillments : []
    ).some(
      (f) =>
        String(f?.status || "posted").toLowerCase() === "posted" ||
        Boolean(f?.transactionId || f?.transaction_id),
    );
    const purchaserCompleted =
      purchaserDept?.status?.toLowerCase() === "approved" ||
      purchaserDept?.status?.toLowerCase() === "completed" ||
      hasLinkedDelivery ||
      (!isSanitaryRequestMaterial && Number(formData?.released_qty) > 0);
    const accountCompleted =
      accountStatus === "approved" || accountStatus === "completed";
    const receivingStatus = String(receivingDept?.status || "").toLowerCase();
    // Lock purchaser released qty only after receiving has accepted or logged an issue.
    const checkPurchaser =
      isSanitaryRequestMaterial
        ? receivingStatus === "approved"
        : Number(formData?.received_qty || 0) > 0 ||
          receivingStatus === "approved" ||
          receivingStatus === "issue";

    const isQARejected = qaStatus === "rejected" || qaStatus === "conflict";
    const isAccountRejected =
      accountStatus === "rejected" || accountStatus === "conflict";
    // Purchasers are company/product scoped — any purchaser role may act on the step.
    const isAssignedAccountUser = sameId(
      accountDept?.user_id,
      normalizedCurrentUserId,
    );

    switch (activeStep) {
      case 0:
        return (
          canEditByRole &&
          !qaCompleted &&
          !isQARejected
        );
      case 1:
        return (
          (canAdminOverride || userRole === "qa") &&
          !accountCompleted &&
          !isQARejected &&
          !isAccountRejected
        );
      case 2:
        return (
          (canAdminOverride ||
            isAssignedAccountUser ||
            userRole === "account" ||
            userRole === "accountant") &&
          qaCompleted &&
          !purchaserCompleted &&
          !isQARejected &&
          !isAccountRejected
        );
      case 3:
        return (
          (canAdminOverride ||
            isSupervisorRole ||
            normalizedUserRole === "purchaser") &&
          !checkPurchaser &&
          !isQARejected &&
          !isAccountRejected &&
          accountStatus !== "pending"
        );
      case 4:
        // If user is already on receiving step, allow eligible roles to edit.
        // This avoids UI lock when purchaser completion flag is delayed/not synced.
        if (
          canEditByRole &&
          !isQARejected &&
          !isAccountRejected &&
          String(receivingDept?.status || "").toLowerCase() !== "issue"
        ) {
          return true;
        }
        return (
          (canAdminOverride || isSupervisorRole) &&
          !isQARejected &&
          !isAccountRejected &&
          purchaserCompleted &&
          String(receivingDept?.status || "").toLowerCase() !== "issue"
        );
      case 5: {
        const reissuePurchaserId = asId(
          purchaserReissueDept?.user_id || purchaserDept?.user_id,
        );
        const isAssignedReissuePurchaser = sameId(
          reissuePurchaserId,
          normalizedCurrentUserId,
        );
        const reissuePurchaserUnassigned = !reissuePurchaserId;
        return (
          (canAdminOverride ||
            (normalizedUserRole === "purchaser" &&
              (isAssignedReissuePurchaser || reissuePurchaserUnassigned))) &&
          String(receivingDept?.status || "").toLowerCase() === "issue" &&
          Number(getReReceivedQty(formData) || 0) <= 0
        );
      }
      case 6:
        return (
          (canAdminOverride || isSupervisorRole || canEditByRole) &&
          Number(getReReleasedQty(formData) || 0) > 0 &&
          String(formData?.status || "").toLowerCase() !== "approved"
        );
      default:
        return false;
    }
  };

  // Update material function (keeping original logic)
  const isReactEvent = (value) =>
    value &&
    typeof value === "object" &&
    (typeof value.preventDefault === "function" ||
      value?.nativeEvent ||
      value?.currentTarget);

  const handleUpdateMaterial = async (
    draftFormData = null,
    commentOverride = null,
  ) => {
    const normalizedCurrentUserRole = String(currentUser?.role || "")
      .toLowerCase()
      .trim();
    const safeDraft = isReactEvent(draftFormData) ? null : draftFormData;
    const effectiveComment =
      commentOverride != null ? String(commentOverride) : commentInput;
    setIsEditingQuantity(false);
    dispatch(showLoader());
    setLoading(true);
    setStatusUpdateLabel((prev) => prev || "Saving changes…");
    const stopLoading = () => {
      setLoading(false);
      setStatusUpdateLabel("");
      dispatch(hideLoader());
    };
    const token = localStorage.getItem("token");
    // Merge request snapshot + current form + draft changes so required fields are never lost.
    const updatedFormData = {
      ...(request || {}),
      ...(formData || {}),
      ...(safeDraft || {}),
    };
    // Persist uploaded image for purchaser/receiving approvals.
    let uploadedStageImageId = null;
    if (uploadedImage && [3, 4, 5, 6].includes(activeStep)) {
      const uploadRes = await uploadSanitaryImage(uploadedImage, token);
      if (uploadRes?.status !== 201 || !uploadRes?.data) {
        stopLoading();
        toast.error(uploadRes?.message || "Failed to upload image");
        return false;
      }
      uploadedStageImageId = Number(uploadRes?.data?.id || 0) || null;
    }
    const resolvedRequestedQty = Number(
      updatedFormData?.qty ?? formData?.qty ?? request?.qty ?? 0,
    );
    const resolvedReleasedQty = Number(
      getReleasedQty(updatedFormData) ??
        getReleasedQty(formData) ??
        getReleasedQty(request),
    );
    if (!updatedFormData?.id) {
      stopLoading();
      toast.warning(
        "Request data is not loaded yet. Please reopen and try again.",
      );
      return false;
    }
    const qaStage = getDeptStage(updatedFormData, "qa");
    const accountStage = getDeptStage(updatedFormData, "account");
    const purchaserStage = getDeptStage(updatedFormData, "purchaser");
    const qaCheck = qaStage?.status;
    const normalizedReleasedQty = getReleasedQty(updatedFormData);
    const normalizedReceivedQty = getReceivedQty(updatedFormData);
    const isSanitaryFlow = String(
      getProductDetailsById(updatedFormData?.productId)?.name || "",
    )
      .toLowerCase()
      .includes("sanitary");

    const activeStepStatus = String(
      (activeStep === 1
        ? qaStage?.status
        : activeStep === 2
          ? accountStage?.status
          : "") || "",
    ).toLowerCase();
    const isRejectingUpdate = activeStepStatus === "rejected";

    // Remaining-qty check is only for approve/save — never block Reject.
    // Pool = stage remaining minus OTHER open requests (this request still fits in its own share).
    const requestQty = Number(updatedFormData?.qty ?? 0);
    const resolveAvailablePool = () => {
      const productId = String(
        updatedFormData?.productId ||
          updatedFormData?.product?.id ||
          formData?.productId ||
          formData?.product?.id ||
          "",
      ).trim();
      const stages = getConstructionStageNamesFromRequest(
        updatedFormData || formData,
      );
      if (stageMaterialData && productId && stages.length > 0) {
        const liveStats = getRequestDistributedMaterialStats({
          stageMaterialData,
          stageNames: stages,
          productId,
          nominalId:
            updatedFormData?.nominalId ??
            updatedFormData?.nominal_id ??
            formData?.nominalId ??
            formData?.nominal_id ??
            null,
          currentRequest: updatedFormData || formData,
          siblingRequests: openRequestsForRemaining || [],
        });
        if (liveStats && Number.isFinite(Number(liveStats.available_pool))) {
          return Number(liveStats.available_pool);
        }
      }

      if (remainingMaterial && typeof remainingMaterial === "object") {
        if (Number.isFinite(Number(remainingMaterial.available_pool))) {
          return Number(remainingMaterial.available_pool);
        }
        // Reconstruct pool before this request's FIFO share.
        const after = Number(remainingMaterial.remaining_material);
        const allocated = Number(
          remainingMaterial.qty ?? remainingMaterial.quantity,
        );
        if (Number.isFinite(after) && Number.isFinite(allocated)) {
          return after + allocated;
        }
        if (Number.isFinite(after)) return after;
      }
      return null;
    };
    const availableForThisRequest = resolveAvailablePool();
    if (
      [1, 2].includes(activeStep) &&
      !isRejectingUpdate &&
      Number.isFinite(requestQty) &&
      availableForThisRequest != null &&
      requestQty > availableForThisRequest &&
      String(qaCheck || "").toLowerCase() === "approved"
    ) {
      stopLoading();
      toast.warning("Request quantity is greater than remaining quantity", {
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
      return false;
    }

    const isEmpty = (str) => !str || str.trim() === "";

    if (
      (activeStep === 1 &&
        (qaStage?.status === "rejected" || qaStage?.status === "conflict") &&
        isEmpty(qaStage?.comment || effectiveComment)) ||
      (activeStep === 2 &&
        (accountStage?.status === "rejected" ||
          accountStage?.status === "conflict") &&
        isEmpty(accountStage?.comment || effectiveComment))
    ) {
      stopLoading();
      toast.warning("Please add the comment", {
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
      return false;
    }

    switch (activeStep) {
      case 1:
        if (
          normalizedCurrentUserRole === "qa" ||
          normalizedCurrentUserRole === "super_admin" ||
          normalizedCurrentUserRole === "admin" ||
          (normalizedCurrentUserRole === "director" && hasDirectorAccess)
        ) {
          upsertStage(updatedFormData, "qa", {
            userId: currentUser.id,
            comment: effectiveComment,
            forwardAt: new Date(),
          });
          upsertStage(updatedFormData, "account", { receivedAt: new Date() });
          if (getDeptStage(updatedFormData, "qa")?.status === "rejected") {
            updatedFormData.status = "rejected";
          } else if (getDeptStage(updatedFormData, "qa")?.status === "conflict") {
            updatedFormData.status = "conflict";
          } else if (getDeptStage(updatedFormData, "qa")?.status === "pending") {
            upsertStage(updatedFormData, "account", { status: "PENDING" });
          }
        }
        break;
      case 2:
        if (
          normalizedCurrentUserRole === "account" ||
          normalizedCurrentUserRole === "super_admin" ||
          normalizedCurrentUserRole === "admin" ||
          (normalizedCurrentUserRole === "director" && hasDirectorAccess)
        ) {
          upsertStage(updatedFormData, "account", {
            userId: currentUser.id,
            comment: effectiveComment,
            forwardAt: new Date(),
          });
          upsertStage(updatedFormData, "purchaser", { receivedAt: new Date() });
          if (getDeptStage(updatedFormData, "account")?.status === "rejected") {
            updatedFormData.status = "rejected";
          } else if (
            getDeptStage(updatedFormData, "account")?.status === "conflict"
          ) {
            updatedFormData.status = "conflict";
          }
        }
        break;
      case 3:
        const requestedQty = resolvedRequestedQty;
        const releasedQty = resolvedReleasedQty;
        if (
          !isSanitaryFlow &&
          (!Number.isFinite(requestedQty) || !Number.isFinite(releasedQty))
        ) {
          stopLoading();
          toast.warning(
            "Quantity values are missing. Please refresh and try again.",
          );
          return false;
        }
        if (
          !isSanitaryFlow &&
          Number.isFinite(requestedQty) &&
          Number.isFinite(releasedQty) &&
          releasedQty < requestedQty
        ) {
          stopLoading();
          toast.warning(
            "Released quantity cannot be less than requested quantity.",
            {
              position: "top-right",
              autoClose: 5000,
              theme: "colored",
              transition: Bounce,
            },
          );
          return false;
        }
        const isOverRelease =
          !isSanitaryFlow &&
          Number.isFinite(requestedQty) &&
          Number.isFinite(releasedQty) &&
          releasedQty > requestedQty;
        if (isOverRelease && isEmpty(effectiveComment)) {
          stopLoading();
          if (typeof onOpenOverageCommentModal === "function") {
            onOpenOverageCommentModal();
          } else {
            toast.warning(
              "Please add a comment explaining why the purchased quantity exceeds the requested quantity.",
            );
            setIsEditingComment(true);
          }
          return false;
        }
        const nominalId = Number(
          updatedFormData?.nominalId ?? updatedFormData?.nominal_id ?? 0,
        );
        const fulfillmentSku = String(
          releaseSkuId || updatedFormData?.productId || "",
        ).trim();
        if (
          Number.isFinite(nominalId) &&
          nominalId > 0 &&
          !fulfillmentSku &&
          !isSanitaryFlow
        ) {
          stopLoading();
          toast.warning(
            "Select which company SKU to release for this generic material.",
          );
          return false;
        }
        if (fulfillmentSku) {
          updatedFormData.productId = fulfillmentSku;
          updatedFormData.releaseAllocations = [
            { productId: fulfillmentSku, qty: releasedQty },
          ];
          updatedFormData.release_allocations =
            updatedFormData.releaseAllocations;
        }
        // Backend already enforces authorization. Keep frontend permissive.
        upsertStage(updatedFormData, "purchaser", {
          userId: currentUser?.id || purchaserStage?.user_id || 0,
          status: "APPROVED",
          comment: effectiveComment,
          imageId: uploadedStageImageId ?? purchaserStage?.image_id ?? null,
          forwardAt: new Date(),
        });
        if (releasedQty > 0) {
          upsertStage(updatedFormData, "receiving", {
            receivedAt: new Date(),
          });
        }

        // Extra qty from minimum purchase: auto-allocate when material is not
        // used in any other construction stage; otherwise defer to receiving.
        if (isOverRelease) {
          const overage = Number((releasedQty - requestedQty).toFixed(6));
          const mrStages =
            getConstructionStageNamesFromRequest(updatedFormData);
          const otherStages = getOtherStagesWithProduct(
            stageMaterialData,
            updatedFormData?.productId,
            mrStages,
          );
          if (otherStages.length === 0) {
            const productStages = getStagesWithProduct(
              stageMaterialData,
              updatedFormData?.productId,
            );
            const autoExtra =
              allocateExtraToRequestStages(
                updatedFormData?.stageWiseQty ||
                  updatedFormData?.stage_wise_qty ||
                  {},
                overage,
              ) ||
              (mrStages[0] ? { [mrStages[0]]: overage } : null) ||
              (productStages[0] ? { [productStages[0]]: overage } : null);
            updatedFormData.extraStageWiseQty = autoExtra;
            updatedFormData.extra_stage_wise_qty = autoExtra;
          } else {
            // Keep any prior allocation only if it still matches; else clear.
            const existingExtra = getExtraStageWiseQty(updatedFormData);
            if (!isExtraFullyAllocated(existingExtra, overage)) {
              updatedFormData.extraStageWiseQty = null;
              updatedFormData.extra_stage_wise_qty = null;
            }
          }
        } else if (!isSanitaryFlow) {
          updatedFormData.extraStageWiseQty = null;
          updatedFormData.extra_stage_wise_qty = null;
        }

        updatedFormData.releasedQty = releasedQty;
        updatedFormData.released_qty = releasedQty;
        updatedFormData.update_at = new Date();
        break;
      case 4: {
        const conditionChoice =
          goodConditionChoice ||
          (getReceivedInGoodCondition(updatedFormData) === false
            ? "no"
            : getReceivedInGoodCondition(updatedFormData) === true
              ? "yes"
              : null);
        if (!conditionChoice) {
          stopLoading();
          toast.warning(
            'Please select whether material was received in good condition (Yes/No).',
          );
          return false;
        }

        if (conditionChoice === "no") {
          const issueReason =
            resolveReceivingIssueReason() ||
            String(effectiveComment || "").trim();
          if (!issueReason) {
            stopLoading();
            toast.warning(
              "Please provide a reason (damaged, missing items, or other issue).",
            );
            return false;
          }
          updatedFormData.receivedInGoodCondition = false;
          updatedFormData.received_in_good_condition = false;
          updatedFormData.receivingIssueReason = issueReason;
          updatedFormData.receiving_issue_reason = issueReason;
          upsertStage(updatedFormData, "receiving", {
            userId: currentUser?.id || receivingDept?.user_id || 0,
            status: "ISSUE",
            comment: issueReason,
            imageId: uploadedStageImageId ?? receivingDept?.image_id ?? null,
            forwardAt: new Date(),
          });
          upsertStage(updatedFormData, "purchaser_reissue", {
            status: "PENDING",
            userId: asId(purchaserDept?.user_id),
            receivedAt: new Date(),
            comment: `Receiving issue: ${issueReason}`,
          });
          updatedFormData.status = "in_progress";
          break;
        }

        if (!isSanitaryFlow && normalizedReleasedQty < normalizedReceivedQty) {
          stopLoading();
          toast.warning(
            "Released quantity is Less than to Received quantity!",
            {
              position: "top-right",
              autoClose: 5000,
              hideProgressBar: false,
              closeOnClick: false,
              pauseOnHover: true,
              draggable: true,
              progress: undefined,
              theme: "colored",
              transition: Bounce,
            },
          );
          return false;
        }
        const receiveExtraQty = Number(
          Math.max(
            (Number(normalizedReceivedQty) || 0) -
              (Number(resolvedRequestedQty) || 0),
            0,
          ).toFixed(6),
        );
        if (!isSanitaryFlow && receiveExtraQty > 0) {
          const mrStages =
            getConstructionStageNamesFromRequest(updatedFormData);
          const otherStages = getOtherStagesWithProduct(
            stageMaterialData,
            updatedFormData?.productId,
            mrStages,
          );
          let nextExtra = getExtraStageWiseQty(updatedFormData);
          if (otherStages.length > 0) {
            const draftEntries = Object.entries(extraAllocationDraft || {})
              .map(([stage, qty]) => [stage, Number(qty) || 0])
              .filter(([stage, qty]) => stage && qty > 0);
            nextExtra = draftEntries.length
              ? Object.fromEntries(draftEntries)
              : nextExtra;
            if (!isExtraFullyAllocated(nextExtra, receiveExtraQty)) {
              stopLoading();
              toast.warning(
                `Allocate the extra quantity (${receiveExtraQty}) across stage(s) that use this material before finalizing receiving.`,
                {
                  position: "top-right",
                  autoClose: 6000,
                  theme: "colored",
                  transition: Bounce,
                },
              );
              return false;
            }
          } else if (!isExtraFullyAllocated(nextExtra, receiveExtraQty)) {
            const productStages = getStagesWithProduct(
              stageMaterialData,
              updatedFormData?.productId,
            );
            nextExtra =
              allocateExtraToRequestStages(
                updatedFormData?.stageWiseQty ||
                  updatedFormData?.stage_wise_qty ||
                  {},
                receiveExtraQty,
              ) ||
              (mrStages[0] ? { [mrStages[0]]: receiveExtraQty } : null) ||
              (productStages[0]
                ? { [productStages[0]]: receiveExtraQty }
                : null);
          }
          updatedFormData.extraStageWiseQty = nextExtra;
          updatedFormData.extra_stage_wise_qty = nextExtra;
        }
        const isReceivingConflict =
          !isSanitaryFlow &&
          Number.isFinite(normalizedReleasedQty) &&
          Number.isFinite(normalizedReceivedQty) &&
          normalizedReleasedQty > normalizedReceivedQty;
        updatedFormData.receivedInGoodCondition = true;
        updatedFormData.received_in_good_condition = true;
        updatedFormData.receivingIssueReason = null;
        updatedFormData.receiving_issue_reason = null;
        upsertStage(updatedFormData, "receiving", {
          userId: currentUser?.id || receivingDept?.user_id || 0,
          status: isReceivingConflict ? "CONFLICT" : "APPROVED",
          comment: effectiveComment,
          imageId: uploadedStageImageId ?? receivingDept?.image_id ?? null,
          forwardAt: new Date(),
        });
        // Keep both key styles aligned so backend always receives updated qty.
        updatedFormData.receivedQty = normalizedReceivedQty;
        updatedFormData.received_qty = isSanitaryFlow
          ? 1
          : normalizedReceivedQty;
        updatedFormData.status = isReceivingConflict ? "conflict" : "approved";
        break;
      }
      case 5: {
        const reReleased = Number(
          getReReleasedQty(updatedFormData) ||
            updatedFormData?.re_released_qty ||
            0,
        );
        if (!isSanitaryFlow && (!Number.isFinite(reReleased) || reReleased <= 0)) {
          stopLoading();
          toast.warning("Please enter the re-release quantity.");
          return false;
        }
        upsertStage(updatedFormData, "purchaser_reissue", {
          userId:
            currentUser?.id ||
            purchaserReissueDept?.user_id ||
            purchaserDept?.user_id ||
            0,
          status: "APPROVED",
          comment: effectiveComment,
          imageId:
            uploadedStageImageId ?? purchaserReissueDept?.image_id ?? null,
          forwardAt: new Date(),
        });
        upsertStage(updatedFormData, "receiving_reissue", {
          status: "PENDING",
          receivedAt: new Date(),
        });
        updatedFormData.reReleasedQty = reReleased;
        updatedFormData.re_released_qty = reReleased;
        updatedFormData.status = "in_progress";
        break;
      }
      case 6: {
        const reReleased = Number(getReReleasedQty(updatedFormData) || 0);
        const reReceived = Number(
          getReReceivedQty(updatedFormData) ||
            updatedFormData?.re_received_qty ||
            0,
        );
        if (!isSanitaryFlow && (!Number.isFinite(reReceived) || reReceived <= 0)) {
          stopLoading();
          toast.warning("Please enter the re-received quantity.");
          return false;
        }
        if (!isSanitaryFlow && reReleased < reReceived) {
          stopLoading();
          toast.warning(
            "Re-released quantity cannot be less than re-received quantity.",
          );
          return false;
        }
        const isReReceiveConflict =
          !isSanitaryFlow &&
          Number.isFinite(reReleased) &&
          Number.isFinite(reReceived) &&
          reReleased > reReceived;
        upsertStage(updatedFormData, "receiving_reissue", {
          userId: currentUser?.id || receivingReissueDept?.user_id || 0,
          status: isReReceiveConflict ? "CONFLICT" : "APPROVED",
          comment: effectiveComment,
          imageId:
            uploadedStageImageId ?? receivingReissueDept?.image_id ?? null,
          forwardAt: new Date(),
        });
        updatedFormData.reReceivedQty = reReceived;
        updatedFormData.re_received_qty = reReceived;
        // Keep primary received qty aligned with final accepted intake.
        if (!isReReceiveConflict) {
          updatedFormData.receivedQty = reReceived;
          updatedFormData.received_qty = reReceived;
        }
        updatedFormData.status = isReReceiveConflict ? "conflict" : "approved";
        break;
      }
      case 0:
        upsertStage(updatedFormData, "supervisor", {
          userId: currentUser?.id || supervisorDept?.user_id || 0,
          comment: effectiveComment,
        });
        break;
      default:
        console.warn(`Unhandled step: ${activeStep}`);
        break;
    }

    try {
      const res = await updateRequest(
        updatedFormData.id,
        toStageArrayPayload(updatedFormData),
        token,
      );
      if (res.status === 200) {
        const qaStatusAfter = toStageModel(
          getStageFromRequest(res?.data || updatedFormData, "QA"),
        )?.status;
        const accountStatusAfter = toStageModel(
          getStageFromRequest(res?.data || updatedFormData, "ACCOUNT"),
        )?.status;
        const purchaserStatusAfter = toStageModel(
          getStageFromRequest(res?.data || updatedFormData, "PURCHASER"),
        )?.status;
        const prevQaStatus = String(qaDept?.status || "").toLowerCase();
        const prevAccountStatus = String(accountDept?.status || "").toLowerCase();
        const prevReleasedQty = Number(formData?.released_qty || 0);
        const prevReceivedQty = Number(formData?.received_qty || 0);
        const nextStatus = String(res?.data?.status || "").toLowerCase();
        const qaBecameApproved =
          activeStep === 1 &&
          qaStatusAfter === "approved" &&
          prevQaStatus !== "approved";
        const accountBecameApproved =
          activeStep === 2 &&
          accountStatusAfter === "approved" &&
          prevAccountStatus !== "approved";
        const releasedTransitioned =
          activeStep === 3 &&
          Number(res?.data?.released_qty || 0) > 0 &&
          prevReleasedQty <= 0;
        const completedTransitioned =
          activeStep === 4 &&
          Number(res?.data?.received_qty || 0) > 0 &&
          prevReceivedQty <= 0;
        const notificationAction =
          res?.data?.status === "rejected"
            ? "rejected"
            : res?.data?.status === "conflict"
              ? "conflict"
            : qaBecameApproved
              ? "qa_approved"
              : accountBecameApproved
                ? "account_approved"
                : releasedTransitioned
                  ? "released"
                  : completedTransitioned
                    ? "completed"
                    : "updated";
        const shouldKeepStageTransitionAction = [
          "qa_approved",
          "account_approved",
          "released",
          "completed",
          "rejected",
          "conflict",
        ].includes(notificationAction);
        const normalizedNotificationAction =
          shouldKeepStageTransitionAction
            ? notificationAction
            : nextStatus === "pending"
              ? "pending"
              : nextStatus === "in_progress" || nextStatus === "in-progress"
                ? "updated"
                : notificationAction;
        if (nextStatus === "approved") {
          toast.success("Request approved successfully", {
            position: "top-right",
            autoClose: 3000,
            hideProgressBar: false,
            closeOnClick: true,
            pauseOnHover: true,
            draggable: true,
            theme: "colored",
            transition: Bounce,
          });
        }
        const notification = {
          userId: user.data.user.id,
          payload: res.data,
          role: user.data.user.role,
          action: normalizedNotificationAction,
          approvalRole:
            activeStep === 1
              ? "QS"
              : activeStep === 2
                ? "Account"
                : activeStep === 3
                  ? "Purchaser"
                  : activeStep === 4
                    ? "Receiving"
                    : "Approval",
        };
        setFormData(res.data);
        setIsEditingStatus(false);
        setIsEditingMaterial(false);
        setIsEditingComment(false);
        setSelectedViewRequest(res.data);
        setUploadedImage(null);
        setIsUploadedImageVisible(false);
        // Advance step after successful save so flow matches new stage data.
        if (
          activeStep === 1 &&
          qaStatusAfter === "approved"
        ) {
          setActiveStep(2);
        } else if (
          activeStep === 2 &&
          accountStatusAfter === "approved"
        ) {
          setActiveStep(3);
        } else if (
          activeStep === 3 &&
          (Number(res?.data?.released_qty || 0) > 0 ||
            (isSanitaryFlow &&
              purchaserStatusAfter === "approved"))
        ) {
          setActiveStep(4);
        }
        // Refresh stage inventory so remaining qty drops for other same-product requests.
        if (typeof getAllRequests === "function") {
          await getAllRequests();
        }
        // Fire-and-forget so UI response doesn't wait for notifications.
        sendPushNotificationByUserRequestCreate(notification).catch(() => {});
        return true;
      } else {
        toast.error(res?.message || "Update failed");
        return false;
      }
    } catch (err) {
      console.error("Update failed:", err);
      toast.error(err?.response?.data?.message || "Failed to update request");
      return false;
    } finally {
      stopLoading();
    }
  };

  const handleStatusChange = async (nextStatus) => {
    const normalized = String(nextStatus || "").toLowerCase();
    if (normalized === "rejected") {
      if (typeof onOpenRejectModal === "function") {
        onOpenRejectModal();
        return;
      }
    }
    const labelByStatus = {
      approved: "Approving request…",
      rejected: "Rejecting request…",
      pending: "Updating status…",
      conflict: "Marking conflict…",
    };
    setStatusUpdateLabel(labelByStatus[normalized] || "Updating status…");
    const nextData = { ...formData };
    upsertStage(nextData, activeStep === 1 ? "qa" : "account", {
      status: String(nextStatus || "").toUpperCase(),
      userId: currentUser?.id || (activeStep === 1 ? qaDept?.user_id : accountDept?.user_id) || 0,
    });
    await handleUpdateMaterial(nextData);
  };

  const handleRejectWithNote = async (note) => {
    const trimmed = String(note || "").trim();
    if (!trimmed) {
      toast.warning("Please add a rejection note", {
        position: "top-right",
        autoClose: 3500,
        theme: "colored",
        transition: Bounce,
      });
      return false;
    }
    if (![1, 2].includes(activeStep)) {
      toast.info("Rejection is available on the QS or Account step.");
      return false;
    }
    setCommentInput(trimmed);
    setStatusUpdateLabel("Rejecting request…");
    const nextData = { ...formData };
    upsertStage(nextData, activeStep === 1 ? "qa" : "account", {
      status: "REJECTED",
      userId:
        currentUser?.id ||
        (activeStep === 1 ? qaDept?.user_id : accountDept?.user_id) ||
        0,
      comment: trimmed,
    });
    return handleUpdateMaterial(nextData, trimmed);
  };

  const handleApproveFromFooter = async (commentOverride) => {
    if ([1, 2].includes(activeStep)) {
      setStatusUpdateLabel("Approving request…");
      const nextData = { ...formData };
      upsertStage(nextData, activeStep === 1 ? "qa" : "account", {
        status: "APPROVED",
        userId:
          currentUser?.id ||
          (activeStep === 1 ? qaDept?.user_id : accountDept?.user_id) ||
          0,
      });
      return handleUpdateMaterial(nextData);
    }

    if (activeStep === 3) {
      const isSanitaryFlow = String(
        getProductDetailsById(formData?.productId)?.name || "",
      )
        .toLowerCase()
        .includes("sanitary");
      const effectiveApproveComment =
        commentOverride != null
          ? String(commentOverride)
          : String(commentInput || "");
      if (!isSanitaryFlow) {
        const released = Number(getReleasedQty(formData) || 0);
        const requested = Number(formData?.qty ?? request?.qty ?? 0);
        if (!Number.isFinite(released) || released <= 0) {
          toast.warning("Please enter the released quantity", {
            position: "top-right",
            autoClose: 4000,
            theme: "colored",
            transition: Bounce,
          });
          setIsEditingQuantity(true);
          requestAnimationFrame(() => {
            releasedQtyInputRef.current?.scrollIntoView({
              behavior: "smooth",
              block: "center",
            });
            releasedQtyInputRef.current?.focus();
          });
          return false;
        }
        if (released < requested) {
          toast.warning(
            "Released quantity cannot be less than requested quantity.",
            {
              position: "top-right",
              autoClose: 5000,
              theme: "colored",
              transition: Bounce,
            },
          );
          setIsEditingQuantity(true);
          requestAnimationFrame(() => {
            releasedQtyInputRef.current?.scrollIntoView({
              behavior: "smooth",
              block: "center",
            });
            releasedQtyInputRef.current?.focus();
          });
          return false;
        }
        if (released > requested && !effectiveApproveComment.trim()) {
          if (typeof onOpenOverageCommentModal === "function") {
            onOpenOverageCommentModal();
          } else {
            setIsEditingComment(true);
          }
          return false;
        }
      }
      if (effectiveApproveComment.trim()) {
        setCommentInput(effectiveApproveComment.trim());
      }
      setStatusUpdateLabel("Approving request…");
      return handleUpdateMaterial(
        undefined,
        effectiveApproveComment.trim() || undefined,
      );
    }

    if (activeStep === 4) {
      const isSanitaryFlow = String(
        getProductDetailsById(formData?.productId)?.name || "",
      )
        .toLowerCase()
        .includes("sanitary");
      if (!goodConditionChoice) {
        toast.warning(
          "Please select Yes or No for Material Received in Good Condition.",
        );
        return false;
      }
      if (goodConditionChoice === "no") {
        if (!resolveReceivingIssueReason()) {
          toast.warning("Please provide a reason for the receiving issue.");
          return false;
        }
        setStatusUpdateLabel("Logging receiving issue…");
        const issueSaved = await handleUpdateMaterial(
          undefined,
          resolveReceivingIssueReason(),
        );
        return issueSaved ? "keep_open" : false;
      }
      if (!isSanitaryFlow) {
        const received = Number(getReceivedQty(formData) || 0);
        const released = Number(getReleasedQty(formData) || 0);
        if (!Number.isFinite(received) || received !== released) {
          toast.warning("Please enter the received_qty", {
            position: "top-right",
            autoClose: 4000,
            theme: "colored",
            transition: Bounce,
          });
          setIsEditingQuantity(true);
          requestAnimationFrame(() => {
            receivedQtyInputRef.current?.scrollIntoView({
              behavior: "smooth",
              block: "center",
            });
            receivedQtyInputRef.current?.focus();
          });
          return false;
        }
        const extraForReceive = Number(
          Math.max(received - Number(formData?.qty ?? request?.qty ?? 0), 0).toFixed(
            6,
          ),
        );
        if (
          extraForReceive > 0 &&
          otherStagesWithProduct.length > 0 &&
          !isExtraFullyAllocated(
            Object.keys(extraAllocationDraft || {}).length
              ? extraAllocationDraft
              : getExtraStageWiseQty(formData),
            extraForReceive,
          )
        ) {
          toast.warning(
            `Allocate extra quantity (${extraForReceive}) to stage(s) before approving receiving.`,
            {
              position: "top-right",
              autoClose: 5000,
              theme: "colored",
              transition: Bounce,
            },
          );
          return false;
        }
      }
      setStatusUpdateLabel("Finalizing request…");
      return handleUpdateMaterial();
    }

    if (activeStep === 5) {
      const reReleased = Number(getReReleasedQty(formData) || 0);
      if (!Number.isFinite(reReleased) || reReleased <= 0) {
        toast.warning("Please enter the re-release quantity");
        setIsEditingQuantity(true);
        requestAnimationFrame(() => {
          reReleasedQtyInputRef.current?.scrollIntoView({
            behavior: "smooth",
            block: "center",
          });
          reReleasedQtyInputRef.current?.focus();
        });
        return false;
      }
      setStatusUpdateLabel("Re-releasing material…");
      return handleUpdateMaterial(undefined, commentOverride);
    }

    if (activeStep === 6) {
      const reReceived = Number(getReReceivedQty(formData) || 0);
      const reReleased = Number(getReReleasedQty(formData) || 0);
      if (!Number.isFinite(reReceived) || reReceived !== reReleased) {
        toast.warning("Please enter the re-received quantity");
        setIsEditingQuantity(true);
        requestAnimationFrame(() => {
          reReceivedQtyInputRef.current?.scrollIntoView({
            behavior: "smooth",
            block: "center",
          });
          reReceivedQtyInputRef.current?.focus();
        });
        return false;
      }
      setStatusUpdateLabel("Confirming re-receive…");
      return handleUpdateMaterial(undefined, commentOverride);
    }

    // Supervisor step: move forward without API approve.
    setActiveStep((prev) => Math.min(prev + 1, 6));
    return true;
  };

  const validateBeforeApprove = () => {
    const isSanitaryFlow = String(
      getProductDetailsById(formData?.productId)?.name || "",
    )
      .toLowerCase()
      .includes("sanitary");

    if (activeStep === 3) {
      if (isSanitaryFlow) return true;
      const released = Number(getReleasedQty(formData) || 0);
      const requested = Number(formData?.qty ?? request?.qty ?? 0);
      if (!Number.isFinite(released) || released <= 0) {
        toast.warning("Please enter the released quantity", {
          position: "top-right",
          autoClose: 4000,
          theme: "colored",
          transition: Bounce,
        });
        setIsEditingQuantity(true);
        requestAnimationFrame(() => {
          releasedQtyInputRef.current?.scrollIntoView({
            behavior: "smooth",
            block: "center",
          });
          releasedQtyInputRef.current?.focus();
        });
        return false;
      }
      if (released < requested) {
        toast.warning(
          "Released quantity cannot be less than requested quantity.",
          {
            position: "top-right",
            autoClose: 5000,
            theme: "colored",
            transition: Bounce,
          },
        );
        setIsEditingQuantity(true);
        requestAnimationFrame(() => {
          releasedQtyInputRef.current?.scrollIntoView({
            behavior: "smooth",
            block: "center",
          });
          releasedQtyInputRef.current?.focus();
        });
        return false;
      }
      if (released > requested && !String(commentInput || "").trim()) {
        if (typeof onOpenOverageCommentModal === "function") {
          onOpenOverageCommentModal();
        } else {
          setIsEditingComment(true);
        }
        return false;
      }
      return true;
    }

    if (activeStep === 4) {
      if (!goodConditionChoice) {
        toast.warning(
          "Please select Yes or No for Material Received in Good Condition.",
        );
        return false;
      }
      if (goodConditionChoice === "no") {
        if (!resolveReceivingIssueReason()) {
          toast.warning("Please provide a reason for the receiving issue.");
          return false;
        }
        return true;
      }
      if (isSanitaryFlow) return true;
      const received = Number(getReceivedQty(formData) || 0);
      const released = Number(getReleasedQty(formData) || 0);
      if (!Number.isFinite(received) || received !== released) {
        toast.warning("Please enter the received_qty", {
          position: "top-right",
          autoClose: 4000,
          theme: "colored",
          transition: Bounce,
        });
        setIsEditingQuantity(true);
        requestAnimationFrame(() => {
          receivedQtyInputRef.current?.scrollIntoView({
            behavior: "smooth",
            block: "center",
          });
          receivedQtyInputRef.current?.focus();
        });
        return false;
      }
      const extraForReceive = Number(
        Math.max(received - Number(formData?.qty ?? request?.qty ?? 0), 0).toFixed(
          6,
        ),
      );
      if (
        extraForReceive > 0 &&
        otherStagesWithProduct.length > 0 &&
        !isExtraFullyAllocated(
          Object.keys(extraAllocationDraft || {}).length
            ? extraAllocationDraft
            : getExtraStageWiseQty(formData),
          extraForReceive,
        )
      ) {
        toast.warning(
          `Allocate extra quantity (${extraForReceive}) to stage(s) before approving receiving.`,
          {
            position: "top-right",
            autoClose: 5000,
            theme: "colored",
            transition: Bounce,
          },
        );
        return false;
      }
      return true;
    }

    if (activeStep === 5) {
      const reReleased = Number(getReReleasedQty(formData) || 0);
      if (!Number.isFinite(reReleased) || reReleased <= 0) {
        toast.warning("Please enter the re-release quantity");
        setIsEditingQuantity(true);
        return false;
      }
      return true;
    }

    if (activeStep === 6) {
      const reReceived = Number(getReReceivedQty(formData) || 0);
      const reReleased = Number(getReReleasedQty(formData) || 0);
      if (!Number.isFinite(reReceived) || reReceived !== reReleased) {
        toast.warning("Please enter the re-received quantity");
        setIsEditingQuantity(true);
        return false;
      }
      return true;
    }

    return true;
  };

  if (rejectHandlerRef) {
    rejectHandlerRef.current = handleRejectWithNote;
  }
  if (approveHandlerRef) {
    approveHandlerRef.current = handleApproveFromFooter;
  }
  if (validateBeforeApproveRef) {
    validateBeforeApproveRef.current = validateBeforeApprove;
  }

  // Date & time formatting

  useEffect(() => {
    // Auto-lock approved step status only when step/request changes.
    // Do not re-lock on every local formData change so edit button can open mode.
    if (activeStep && getStepStatus() === "approved") {
      setIsEditingStatus(true);
    } else {
      setIsEditingStatus(false);
    }
  }, [activeStep, request?.id]);

  useEffect(() => {
    const releasedQtyValue = Number(getReleasedQty(request) || 0);
    const receivedQtyValue = Number(getReceivedQty(request) || 0);
    const reReleasedQtyValue = Number(getReReleasedQty(request) || 0);
    const reReceivedQtyValue = Number(getReReceivedQty(request) || 0);
    const shouldAutoOpenPurchaserEdit =
      activeStep === 3 && releasedQtyValue <= 0 && canEditStep();
    const shouldAutoOpenReceiverEdit =
      activeStep === 4 &&
      goodConditionChoice === "yes" &&
      receivedQtyValue <= 0 &&
      canEditStep();
    const shouldAutoOpenReissuePurchaserEdit =
      activeStep === 5 && reReleasedQtyValue <= 0 && canEditStep();
    const shouldAutoOpenReissueReceiverEdit =
      activeStep === 6 && reReceivedQtyValue <= 0 && canEditStep();

    // Auto-open edit mode when required quantities are missing.
    setIsEditingQuantity(
      shouldAutoOpenPurchaserEdit ||
        shouldAutoOpenReceiverEdit ||
        shouldAutoOpenReissuePurchaserEdit ||
        shouldAutoOpenReissueReceiverEdit,
    );
  }, [
    activeStep,
    request?.id,
    request?.released_qty,
    request?.received_qty,
    request?.re_released_qty,
    request?.re_received_qty,
    goodConditionChoice,
    currentUser?.role,
    hasDirectorAccess,
  ]);

  useEffect(() => {
    if (!isEditingComment) {
      setCommentInput(getStepComment());
    }
  }, [activeStep, formData, isEditingComment]);

  useEffect(() => {
    const existing = getExtraStageWiseQty(formData) || {};
    const seed = {};
    allocationCandidateStages.forEach((stageName) => {
      seed[stageName] =
        existing[stageName] != null ? String(existing[stageName]) : "";
    });
    setExtraAllocationDraft(seed);
  }, [
    activeStep,
    formData?.id,
    formData?.extraStageWiseQty,
    formData?.extra_stage_wise_qty,
    liveExtraQty,
  ]);
  const handleSelectProduct = (product) => {
    setFormData((prev) => ({
      ...prev,
      productId: product.id,
    }));
    setShowSuggestions(false);
  };

  // FIFO share (internal / validation). Not shown as Estimated QTY in view.
  const siteActualMaterialQty = Number(
    remainingMaterial?.quantity ??
      remainingMaterial?.qty ??
      formData?.total_material ??
      formData?.qty ??
      0,
  );
  const siteRemainingMaterialQty = Number(
    remainingMaterial?.remaining_material ??
      formData?.remaining_material ??
      0,
  );
  // Remaining Material: available stock before this request.
  const siteRemainingFieldQty = Number(
    remainingMaterial?.available_pool ??
      siteRemainingMaterialQty + siteActualMaterialQty,
  );
  const materialUnitLabel =
    getProductDetailsById(formData?.productId)?.unit ||
    formData?.unit ||
    "";
  const formatRemainingMaterialLabel = () =>
    isSanitaryRequestMaterial
      ? "—"
      : `${siteRemainingFieldQty.toLocaleString()}${
          materialUnitLabel ? ` ${materialUnitLabel}` : ""
        }`;
  const stageMaterialByStage = Array.isArray(remainingMaterial?.byStage)
    ? remainingMaterial.byStage
    : [];
  const hasStageWiseInventory = stageMaterialByStage.length > 1;

  const renderStageWiseInventoryTable = () => (
    <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
      <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
        Stage-wise Remaining Material
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-slate-100 text-left text-[10px] uppercase text-slate-400">
              <th className="pb-1.5 pr-2 font-semibold">Stage</th>
              <th className="pb-1.5 text-right font-semibold">
                Remaining Material
                {materialUnitLabel ? ` (${materialUnitLabel})` : ""}
              </th>
            </tr>
          </thead>
          <tbody>
            {stageMaterialByStage.map((row) => (
              <tr key={row.stageName} className="border-b border-slate-50">
                <td className="py-1.5 pr-2 font-medium text-slate-700">
                  {row.stageName}
                </td>
                <td className="py-1.5 text-right font-semibold text-[var(--theme-color)]">
                  {Number(
                    row.available_pool ?? row.remaining_material ?? 0,
                  ).toLocaleString()}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td className="pt-2 pr-2 font-bold text-slate-800">Total</td>
              <td className="pt-2 text-right font-bold text-[var(--theme-color)]">
                {siteRemainingFieldQty.toLocaleString()}
                {materialUnitLabel ? ` ${materialUnitLabel}` : ""}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );

  const renderInventorySummaryCards = () => {
    if (isSanitaryRequestMaterial || isSupervisorRole) return null;
    if (hasStageWiseInventory) {
      return renderStageWiseInventoryTable();
    }
    return (
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--theme-color)]/20 bg-[var(--theme-color)]/10 px-4 py-3 shadow-sm">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--theme-color)]/15 text-[var(--theme-color)]">
            <ClipboardList className="h-5 w-5" />
          </div>
          <span className="text-sm font-medium text-slate-700">
            Remaining Material
          </span>
        </div>
        <span className="text-base font-bold text-[var(--theme-color)]">
          {formatRemainingMaterialLabel()}
        </span>
      </div>
    );
  };

  const renderUnifiedDetailsCard = () => (
    <div className="space-y-2 pt-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {String(formData?.status || "").toLowerCase() !== "approved" &&
          canEditStep() &&
          (!isEditingComment ? (
            <button
              type="button"
              onClick={() => setIsEditingComment(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50"
            >
              <Edit3 className="h-3.5 w-3.5 text-slate-500" />
              Edit Comment
            </button>
          ) : (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setIsEditingComment(false);
                  setCommentInput(getStepComment());
                }}
                className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-200"
              >
                {t("cancel")}
              </button>
              <button
                type="button"
                onClick={handleUpdateMaterial}
                className="rounded-lg bg-[var(--theme-color)] px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:opacity-90"
              >
                {t("save")}
              </button>
            </div>
          ))}
        <div className="ml-auto flex items-center gap-2">
          {canEditStep() && !isEditingMaterial && activeStep === 0 ? (
            <button
              type="button"
              onClick={() => setIsEditingMaterial(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50"
            >
              <Edit3 className="h-3.5 w-3.5 text-slate-500" />
              Edit Material
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setIsCommentsModalOpen(true)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50"
          >
            View Comments ({commentsCount})
          </button>
        </div>
      </div>
      {String(formData?.status || "").toLowerCase() !== "approved" &&
        isEditingComment && (
          <textarea
            value={commentInput}
            onChange={(e) => setCommentInput(e.target.value)}
            rows={3}
            className="w-full resize-none rounded-lg border border-slate-200 px-3 py-2 text-xs shadow-sm transition focus:border-[var(--theme-color)] focus:outline-none focus:ring-1 focus:ring-[var(--theme-color)]"
            placeholder="Add your comments here..."
          />
        )}
    </div>
  );
  return (
    <div className="relative mx-auto h-full w-full min-w-0 overflow-hidden">
      {loading ? (
        <div
          className="absolute inset-0 z-50 flex flex-col items-center justify-center gap-4 rounded-xl bg-white/85 px-4 backdrop-blur-[2px]"
          aria-busy="true"
          aria-live="polite"
        >
          <div className="w-full max-w-sm animate-pulse space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center gap-2">
              <div className="h-5 w-5 rounded-full bg-slate-200" />
              <div className="h-2.5 w-28 rounded bg-slate-200" />
            </div>
            <div className="h-3 w-full rounded bg-slate-100" />
            <div className="h-3 w-[80%] rounded bg-slate-100" />
            <div className="flex gap-2 pt-1">
              <div className="h-7 w-24 rounded-lg bg-slate-200" />
              <div className="h-7 w-20 rounded-lg bg-slate-100" />
            </div>
          </div>
          <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1.5 shadow-sm">
            <Loader2 className="h-4 w-4 animate-spin text-[var(--theme-color)]" />
            <span className="text-xs font-semibold text-slate-700">
              {statusUpdateLabel || "Saving changes…"}
            </span>
          </div>
        </div>
      ) : null}
      <div className="h-full min-w-0 overflow-x-hidden overflow-y-auto">
          <div className="h-full space-y-3 text-xs">
            {/* Step 1: Supervisor Authorization */}
            {activeStep === 0 && (() => {
              const supervisorName = getDisplayUserName(supervisorDept);
              const deliveryDate = formatDateTime(
                supervisorDept?.received_at ||
                  supervisorDept?.forward_at ||
                  formData?.createdAt ||
                  formData?.created_at,
              );
              const deliveryDestination =
                (stageWiseQtyEntries.length
                  ? stageWiseQtyEntries.map(([stageName]) => stageName).join(", ")
                  : formData?.stageName ||
                    formData?.stage_name ||
                    "") || "—";
              const productUnit =
                getProductDetailsById(formData?.productId)?.unit ||
                materialUnitLabel ||
                "";

              return (
                <div className="flex flex-col space-y-3.5">
                  {/* Creator Attribution Row */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/60 bg-white/70 px-3.5 py-2">
                    <div className="flex items-center space-x-3">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--theme-color)]/30 bg-[var(--theme-color)]/15 text-xs font-bold text-[var(--theme-color)] shadow-sm">
                        <User className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-bold text-slate-800">
                            {supervisorName}
                          </span>
                          <span className="rounded-full border border-emerald-100 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-600">
                            ({t("created_by")})
                          </span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-400">
                            Supervisor Stage
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Assigned Group:{" "}
                          <span className="font-medium text-slate-700">
                            {getDisplayUserRole(supervisorDept, "Site Supervisors")}
                          </span>
                        </div>
                      </div>
                    </div>
                    {canEditStep() && !isEditingMaterial ? (
                      <button
                        type="button"
                        onClick={() => setIsEditingMaterial(true)}
                        className="rounded-lg border border-[var(--theme-color)]/30 bg-[var(--theme-color)]/10 px-2.5 py-1 text-xs font-semibold text-[var(--theme-color)] shadow-sm transition-colors hover:bg-[var(--theme-color)]/15"
                      >
                        Edit Material
                      </button>
                    ) : null}
                  </div>

                  {isEditingMaterial ? (
                    <div className="space-y-4 rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm">
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-4">
                        <div className="relative">
                          <label className="mb-2 block text-sm font-semibold text-slate-700">
                            {t("material_name")}
                          </label>
                          <input
                            type="text"
                            value={
                              getProductDetailsById(formData?.productId).name
                            }
                            onChange={(e) => {
                              setFormData((prev) => ({
                                ...prev,
                                productId: e.target.value,
                              }));
                              setShowSuggestions(true);
                            }}
                            className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm shadow-sm transition focus:border-[var(--theme-color)] focus:outline-none focus:ring-1 focus:ring-[var(--theme-color)]"
                            placeholder="Enter material name"
                          />
                          {showSuggestions && products.length > 0 && (
                            <ul className="absolute z-10 mt-1 max-h-60 w-full overflow-y-auto rounded-xl border border-slate-300 bg-white shadow-md">
                              {products.map((product) => (
                                <li
                                  key={product.id}
                                  onClick={() => handleSelectProduct(product)}
                                  className="cursor-pointer px-4 py-2 hover:bg-[var(--theme-color)]/10"
                                >
                                  {product.name} ({product.unit})
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                        <div>
                          <label className="mb-2 block text-sm font-semibold text-slate-700">
                            {t("quantity")}
                          </label>
                          <input
                            type="text"
                            value={formData?.qty}
                            onChange={(e) =>
                              setFormData((prev) => ({
                                ...prev,
                                qty: e.target.value,
                              }))
                            }
                            className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm shadow-sm transition focus:border-[var(--theme-color)] focus:outline-none focus:ring-1 focus:ring-[var(--theme-color)]"
                            placeholder="Enter quantity"
                          />
                        </div>
                      </div>
                      <div className="flex justify-end space-x-3">
                        <button
                          type="button"
                          onClick={() => setIsEditingMaterial(false)}
                          className="rounded-xl bg-slate-100 px-6 py-2.5 font-medium text-slate-600 transition hover:bg-slate-200"
                        >
                          {t("cancel")}
                        </button>
                        <button
                          type="button"
                          onClick={handleUpdateMaterial}
                          className="rounded-xl bg-[var(--theme-color)] px-6 py-2.5 font-medium text-white shadow-sm transition hover:opacity-90"
                        >
                          {t("save")}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      {/* Specification Metrics */}
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="flex items-start space-x-3 rounded-xl border border-[var(--theme-color)]/25 bg-[var(--theme-color)]/10 p-3 shadow-sm sm:col-span-2">
                          <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--theme-color)] text-white shadow-sm">
                            <Package className="h-4 w-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-[11px] font-bold text-[var(--theme-color)]">
                              Material
                            </div>
                            <div className="mt-0.5 text-base font-extrabold text-slate-900">
                              {getRequestMaterialLabel() || "—"}
                            </div>
                            {formData?.nominalId || formData?.nominal_id ? (
                              <div className="mt-0.5 text-[10px] font-medium text-slate-500">
                                Nominal request
                                {productUnit ? ` · ${productUnit}` : ""}
                              </div>
                            ) : null}
                          </div>
                        </div>

                        <div className="flex items-start space-x-3 rounded-xl border border-slate-200/80 bg-white p-3 shadow-sm">
                          <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--theme-color)]/20 bg-[var(--theme-color)]/10 text-[var(--theme-color)]">
                            <Calendar className="h-4 w-4" />
                          </div>
                          <div>
                            <div className="text-[11px] font-medium text-slate-400">
                              Date and Time
                            </div>
                            <div className="mt-0.5 text-xs font-bold text-slate-800">
                              {deliveryDate.date || "—"}
                              {deliveryDate.time ? (
                                <>
                                  {" · "}
                                  <span className="font-semibold text-slate-500">
                                    {deliveryDate.time}
                                  </span>
                                </>
                              ) : null}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-start space-x-3 rounded-xl border border-slate-200/80 bg-white p-3 shadow-sm">
                          <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--theme-color)]/20 bg-[var(--theme-color)]/10 text-[var(--theme-color)]">
                            <MapPin className="h-4 w-4" />
                          </div>
                          <div>
                            <div className="text-[11px] font-medium text-slate-400">
                              Stage Name
                            </div>
                            <div className="mt-0.5 text-xs font-bold text-slate-800">
                              {deliveryDestination}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-start space-x-3 rounded-xl border border-[var(--theme-color)]/25 bg-[var(--theme-color)]/10 p-3 shadow-sm">
                          <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--theme-color)] text-xs font-bold text-white shadow-sm">
                            #
                          </div>
                          <div className="flex-1">
                            <div className="text-[11px] font-bold text-[var(--theme-color)]">
                              Requested Quantity
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-baseline gap-1.5">
                              <span className="text-lg font-extrabold leading-none text-slate-900">
                                {formData?.qty ?? "—"}
                              </span>
                              {productUnit ? (
                                <span className="text-xs font-semibold text-[var(--theme-color)]">
                                  {productUnit}
                                </span>
                              ) : null}
                              {renderSteelItemsButton()}
                              {isSanitaryRequestMaterial
                                ? renderSanitaryImageButton()
                                : null}
                            </div>
                          </div>
                        </div>

                        {!isSupervisorRole ? (
                          <div className="flex items-start space-x-3 rounded-xl border border-slate-200/80 bg-white p-3 shadow-sm">
                            <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-100 text-slate-600">
                              <Package className="h-4 w-4" />
                            </div>
                            <div>
                              <div className="text-[11px] font-medium text-slate-400">
                                Remaining Material
                              </div>
                              <div className="mt-0.5 text-xs font-bold text-slate-800">
                                {formatRemainingMaterialLabel()}
                              </div>
                            </div>
                          </div>
                        ) : null}
                      </div>

                      {/* Action Bar */}
                      <div className="flex flex-col gap-3 border-t border-slate-200/70 pt-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-medium text-slate-500">
                            Workflow Action:
                          </span>
                          <div className="flex items-center space-x-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1">
                            <CheckCircle className="h-3.5 w-3.5 text-emerald-600" />
                            <span className="text-xs font-semibold text-emerald-700">
                              Signed
                            </span>
                          </div>
                          {getRequestMaterialLabel() ? (
                            <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 shadow-sm">
                              {getRequestMaterialLabel()}
                            </span>
                          ) : null}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {String(formData?.status || "").toLowerCase() !==
                            "approved" &&
                          canEditStep() &&
                          !isEditingComment ? (
                            <button
                              type="button"
                              onClick={() => setIsEditingComment(true)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition-colors hover:bg-slate-50"
                            >
                              <Edit3 className="h-3 w-3 text-slate-400" />
                              Add Note
                            </button>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => setIsCommentsModalOpen(true)}
                            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition-colors hover:bg-slate-50"
                          >
                            Comments ({commentsCount})
                          </button>
                        </div>
                      </div>

                      {String(formData?.status || "").toLowerCase() !==
                        "approved" &&
                        isEditingComment && (
                          <div className="space-y-2">
                            <textarea
                              value={commentInput}
                              onChange={(e) => setCommentInput(e.target.value)}
                              rows={3}
                              className="w-full resize-none rounded-lg border border-slate-200 px-3 py-2 text-xs shadow-sm transition focus:border-[var(--theme-color)] focus:outline-none focus:ring-1 focus:ring-[var(--theme-color)]"
                              placeholder="Add supervisor notes..."
                            />
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setIsEditingComment(false);
                                  setCommentInput(getStepComment());
                                }}
                                className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-200"
                              >
                                {t("cancel")}
                              </button>
                              <button
                                type="button"
                                onClick={handleUpdateMaterial}
                                className="rounded-lg bg-[var(--theme-color)] px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:opacity-90"
                              >
                                {t("save")}
                              </button>
                            </div>
                          </div>
                        )}
                    </>
                  )}
                </div>
              );
            })()}

            {/* Step 2: QA Inspection */}
            {activeStep === 1 && (() => {
              const qaReviewerName = getDisplayUserName(qaDept);
              const isQaUnassigned =
                !qaDept?.user_id &&
                (!qaDept?.user_name || qaReviewerName === "Unassigned");
              const deliveryDate = formatDateTime(
                qaDept?.forward_at ||
                  supervisorDept?.forward_at ||
                  formData?.createdAt ||
                  formData?.created_at,
              );
              const deliveryDestination =
                (stageWiseQtyEntries.length
                  ? stageWiseQtyEntries.map(([stageName]) => stageName).join(", ")
                  : formData?.stageName ||
                    formData?.stage_name ||
                    "") || "—";
              const productUnit =
                getProductDetailsById(formData?.productId)?.unit ||
                materialUnitLabel ||
                "";

              return (
                <div className="flex flex-col space-y-3.5">
                  {/* Reviewer Attribution Row */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/60 bg-white/70 px-3.5 py-2">
                    <div className="flex items-center space-x-3">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--theme-color)]/30 bg-[var(--theme-color)]/15 text-xs font-bold text-[var(--theme-color)] shadow-sm">
                        <User className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-bold text-slate-800">
                            {isQaUnassigned
                              ? "Unassigned Reviewer"
                              : qaReviewerName}
                          </span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-400">
                            QA Stage
                          </span>
                          {qaDept?.status === "approved" ? (
                            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-600">
                              {t("approved_by")}
                            </span>
                          ) : qaDept?.status === "rejected" ? (
                            <span className="rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-medium text-red-600">
                              {t("rejected_by")}
                            </span>
                          ) : null}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Assigned Group:{" "}
                          <span className="font-medium text-slate-700">
                            Quality Assurance & Safety Team
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Specification Metrics */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="flex items-start space-x-3 rounded-xl border border-slate-200/80 bg-white p-3 shadow-sm">
                      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--theme-color)]/20 bg-[var(--theme-color)]/10 text-[var(--theme-color)]">
                        <Calendar className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="text-[11px] font-medium text-slate-400">
                          Date and Time
                        </div>
                        <div className="mt-0.5 text-xs font-bold text-slate-800">
                          {deliveryDate.date || "—"}
                          {deliveryDate.time ? (
                            <>
                              {" · "}
                              <span className="font-semibold text-slate-500">
                                {deliveryDate.time}
                              </span>
                            </>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-start space-x-3 rounded-xl border border-slate-200/80 bg-white p-3 shadow-sm">
                      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--theme-color)]/20 bg-[var(--theme-color)]/10 text-[var(--theme-color)]">
                        <MapPin className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="text-[11px] font-medium text-slate-400">
                          Stage Name
                        </div>
                        <div className="mt-0.5 text-xs font-bold text-slate-800">
                          {deliveryDestination}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-start space-x-3 rounded-xl border border-[var(--theme-color)]/25 bg-[var(--theme-color)]/10 p-3 shadow-sm">
                      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--theme-color)] text-xs font-bold text-white shadow-sm">
                        #
                      </div>
                      <div className="flex-1">
                        <div className="text-[11px] font-bold text-[var(--theme-color)]">
                          Requested Quantity
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-baseline gap-1.5">
                          <span className="text-lg font-extrabold leading-none text-slate-900">
                            {formData?.qty ?? "—"}
                          </span>
                          {productUnit ? (
                            <span className="text-xs font-semibold text-[var(--theme-color)]">
                              {productUnit}
                            </span>
                          ) : null}
                          {renderSteelItemsButton()}
                          {isSanitaryRequestMaterial
                            ? renderSanitaryImageButton()
                            : null}
                        </div>
                      </div>
                    </div>

                    {!isSupervisorRole ? (
                      <div className="flex items-start space-x-3 rounded-xl border border-slate-200/80 bg-white p-3 shadow-sm">
                        <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-100 text-slate-600">
                          <Package className="h-4 w-4" />
                        </div>
                        <div>
                          <div className="text-[11px] font-medium text-slate-400">
                            Remaining Material
                          </div>
                          <div className="mt-0.5 text-xs font-bold text-slate-800">
                            {formatRemainingMaterialLabel()}
                          </div>
                        </div>
                      </div>
                    ) : null}
                  </div>

                  {/* Workflow Action Bar */}
                  <div className="flex flex-col gap-3 border-t border-slate-200/70 pt-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-medium text-slate-500">
                        Workflow Action:
                      </span>
                      {!isEditingStatus && canEditStep() ? (
                        <select
                          value={qaDept?.status || ""}
                          onChange={(e) => handleStatusChange(e.target.value)}
                          disabled={loading}
                          className="cursor-pointer rounded-lg border border-slate-300 bg-white py-1.5 pl-3 pr-7 text-xs font-semibold text-slate-800 shadow-sm focus:outline-none focus:ring-1 focus:ring-[var(--theme-color)] disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          <option value="">Select status</option>
                          <option value="pending">Pending Request</option>
                          <option value="approved">Approved Request</option>
                          <option value="rejected">Reject Request</option>
                          <option value="conflict">Conflict</option>
                        </select>
                      ) : (
                        <div className="flex items-center gap-2">
                          <div
                            className={`flex items-center space-x-1 rounded-lg border px-2.5 py-1 ${getStatusColor(
                              getStepStatus(),
                            )}`}
                          >
                            {getStatusIcon(getStepStatus())}
                            <span className="text-xs font-semibold capitalize">
                              {getStepStatus()}
                            </span>
                          </div>
                          {canEditStep() &&
                          (getStepStatus() === "approved" ||
                            getStepStatus() === "rejected" ||
                            getStepStatus() === "conflict") ? (
                            <button
                              type="button"
                              onClick={() => setIsEditingStatus(false)}
                              className="flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 bg-white shadow-sm transition hover:bg-slate-50"
                            >
                              <Edit3 className="h-3.5 w-3.5 text-slate-600" />
                            </button>
                          ) : null}
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {String(formData?.status || "").toLowerCase() !==
                        "approved" &&
                      canEditStep() &&
                      !isEditingComment ? (
                        <button
                          type="button"
                          onClick={() => setIsEditingComment(true)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition-colors hover:bg-slate-50"
                        >
                          <Edit3 className="h-3 w-3 text-slate-400" />
                          Add Note
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => setIsCommentsModalOpen(true)}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition-colors hover:bg-slate-50"
                      >
                        Comments ({commentsCount})
                      </button>
                    </div>
                  </div>

                  {String(formData?.status || "").toLowerCase() !== "approved" &&
                    isEditingComment && (
                      <div className="space-y-2">
                        <textarea
                          value={commentInput}
                          onChange={(e) => setCommentInput(e.target.value)}
                          rows={3}
                          className="w-full resize-none rounded-lg border border-slate-200 px-3 py-2 text-xs shadow-sm transition focus:border-[var(--theme-color)] focus:outline-none focus:ring-1 focus:ring-[var(--theme-color)]"
                          placeholder="Add QA notes or conditional pass remarks..."
                        />
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setIsEditingComment(false);
                              setCommentInput(getStepComment());
                            }}
                            className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-200"
                          >
                            {t("cancel")}
                          </button>
                          <button
                            type="button"
                            onClick={handleUpdateMaterial}
                            className="rounded-lg bg-[var(--theme-color)] px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:opacity-90"
                          >
                            {t("save")}
                          </button>
                        </div>
                      </div>
                    )}
                </div>
              );
            })()}

            {/* Step 3: Account Budget Sign-off */}
            {activeStep === 2 && (() => {
              const accountReviewerName = getDisplayUserName(accountDept);
              const isAccountUnassigned =
                !accountDept?.user_id &&
                (!accountDept?.user_name ||
                  accountReviewerName === "Unassigned");
              const deliveryDate = formatDateTime(
                accountDept?.forward_at ||
                  qaDept?.forward_at ||
                  supervisorDept?.forward_at ||
                  formData?.createdAt ||
                  formData?.created_at,
              );
              const deliveryDestination =
                (stageWiseQtyEntries.length
                  ? stageWiseQtyEntries.map(([stageName]) => stageName).join(", ")
                  : formData?.stageName ||
                    formData?.stage_name ||
                    "") || "—";
              const productUnit =
                getProductDetailsById(formData?.productId)?.unit ||
                materialUnitLabel ||
                "";

              return (
                <div className="flex flex-col space-y-3.5">
                  {/* Reviewer Attribution Row */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/60 bg-white/70 px-3.5 py-2">
                    <div className="flex items-center space-x-3">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--theme-color)]/30 bg-[var(--theme-color)]/15 text-xs font-bold text-[var(--theme-color)] shadow-sm">
                        <User className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-bold text-slate-800">
                            {isAccountUnassigned
                              ? "Unassigned Reviewer"
                              : accountReviewerName}
                          </span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-400">
                            Account Stage
                          </span>
                          {accountDept?.status === "approved" ? (
                            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-600">
                              {t("approved_by")}
                            </span>
                          ) : accountDept?.status === "rejected" ? (
                            <span className="rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-medium text-red-600">
                              {t("rejected_by")}
                            </span>
                          ) : null}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Assigned Group:{" "}
                          <span className="font-medium text-slate-700">
                            {getDisplayUserRole(
                              accountDept,
                              "Finance & Auditing",
                            )}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Specification Metrics */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="flex items-start space-x-3 rounded-xl border border-slate-200/80 bg-white p-3 shadow-sm">
                      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--theme-color)]/20 bg-[var(--theme-color)]/10 text-[var(--theme-color)]">
                        <Calendar className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="text-[11px] font-medium text-slate-400">
                          Date and Time
                        </div>
                        <div className="mt-0.5 text-xs font-bold text-slate-800">
                          {deliveryDate.date || "—"}
                          {deliveryDate.time ? (
                            <>
                              {" · "}
                              <span className="font-semibold text-slate-500">
                                {deliveryDate.time}
                              </span>
                            </>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-start space-x-3 rounded-xl border border-slate-200/80 bg-white p-3 shadow-sm">
                      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--theme-color)]/20 bg-[var(--theme-color)]/10 text-[var(--theme-color)]">
                        <MapPin className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="text-[11px] font-medium text-slate-400">
                          Stage Name
                        </div>
                        <div className="mt-0.5 text-xs font-bold text-slate-800">
                          {deliveryDestination}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-start space-x-3 rounded-xl border border-[var(--theme-color)]/25 bg-[var(--theme-color)]/10 p-3 shadow-sm">
                      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--theme-color)] text-xs font-bold text-white shadow-sm">
                        #
                      </div>
                      <div className="flex-1">
                        <div className="text-[11px] font-bold text-[var(--theme-color)]">
                          Requested Quantity
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-baseline gap-1.5">
                          <span className="text-lg font-extrabold leading-none text-slate-900">
                            {formData?.qty ?? "—"}
                          </span>
                          {productUnit ? (
                            <span className="text-xs font-semibold text-[var(--theme-color)]">
                              {productUnit}
                            </span>
                          ) : null}
                          {renderSteelItemsButton()}
                          {isSanitaryRequestMaterial
                            ? renderSanitaryImageButton()
                            : null}
                        </div>
                      </div>
                    </div>

                    {!isSupervisorRole ? (
                      <div className="flex items-start space-x-3 rounded-xl border border-slate-200/80 bg-white p-3 shadow-sm">
                        <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-100 text-slate-600">
                          <Package className="h-4 w-4" />
                        </div>
                        <div>
                          <div className="text-[11px] font-medium text-slate-400">
                            Remaining Material
                          </div>
                          <div className="mt-0.5 text-xs font-bold text-slate-800">
                            {formatRemainingMaterialLabel()}
                          </div>
                        </div>
                      </div>
                    ) : null}
                  </div>

                  {/* Direct Delivery fulfillment */}
                  {(() => {
                    const fulfillments = Array.isArray(formData?.fulfillments)
                      ? formData.fulfillments
                      : [];
                    const hasLinkedDelivery = fulfillments.some(
                      (f) =>
                        String(f?.status || "posted").toLowerCase() ===
                          "posted" ||
                        Boolean(f?.transactionId || f?.transaction_id),
                    );
                    const requestId = Number(formData?.id || 0);
                    const siteId = Number(
                      formData?.siteId ||
                        formData?.site_id ||
                        formData?.site?.id ||
                        0,
                    );
                    const returnPath =
                      Number.isFinite(siteId) && siteId > 0 && requestId > 0
                        ? `/site-ops/${siteId}/materials?requestId=${requestId}&fulfillment=1`
                        : "";
                    const createHref =
                      requestId > 0
                        ? `/dailybook/client-dispatch?materialRequestId=${requestId}&openCreate=1${
                            returnPath
                              ? `&returnTo=${encodeURIComponent(returnPath)}`
                              : ""
                          }`
                        : "/dailybook/client-dispatch";
                    const openListHref = "/dailybook/client-dispatch";
                    const accountPending =
                      String(accountDept?.status || "").toLowerCase() !==
                        "approved" &&
                      String(accountDept?.status || "").toLowerCase() !==
                        "rejected";
                    const siteArId =
                      formData?.site?.account_receivable_id ||
                      formData?.site?.accountReceivableId ||
                      null;
                    const deliveryActionsLocked = hasLinkedDelivery;

                    return (
                      <div
                        className={`rounded-xl border p-3 shadow-sm ${
                          deliveryActionsLocked
                            ? "border-emerald-200/80 bg-emerald-50/70"
                            : "border-sky-200/80 bg-sky-50/70"
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div
                              className={`flex items-center gap-1.5 text-xs font-bold ${
                                deliveryActionsLocked
                                  ? "text-emerald-900"
                                  : "text-sky-900"
                              }`}
                            >
                              <Truck className="h-3.5 w-3.5 shrink-0" />
                              Direct Delivery
                              {deliveryActionsLocked ? (
                                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                                  Completed
                                </span>
                              ) : null}
                            </div>
                            <p
                              className={`mt-0.5 text-[11px] ${
                                deliveryActionsLocked
                                  ? "text-emerald-800/80"
                                  : "text-sky-800/80"
                              }`}
                            >
                              Material:{" "}
                              <span
                                className={`font-semibold ${
                                  deliveryActionsLocked
                                    ? "text-emerald-950"
                                    : "text-sky-950"
                                }`}
                              >
                                {getRequestMaterialLabel() || "—"}
                              </span>
                              {formData?.qty != null
                                ? ` · qty ${formData.qty}`
                                : ""}
                              {deliveryActionsLocked
                                ? ". Delivery already linked — create/open are disabled."
                                : ". Create a Direct Delivery; after save you return here and Account + Purchaser are approved."}
                            </p>
                            {!siteArId && !deliveryActionsLocked ? (
                              <p className="mt-1 text-[11px] font-medium text-amber-700">
                                This site has no linked client (AR). Link an
                                Account Receivable on the site before dispatch.
                              </p>
                            ) : null}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              disabled={deliveryActionsLocked}
                              onClick={() => {
                                if (deliveryActionsLocked) return;
                                navigate(openListHref);
                              }}
                              title={
                                deliveryActionsLocked
                                  ? "Direct Delivery already linked for this request"
                                  : "Open Direct Delivery list"
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-sky-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-sky-800 shadow-sm transition hover:bg-sky-50 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400 disabled:hover:bg-slate-100"
                            >
                              <ExternalLink className="h-3 w-3" />
                              Open Direct Delivery
                            </button>
                            {![
                              "approved",
                              "rejected",
                              "cancel",
                              "cancelled",
                            ].includes(
                              String(formData?.status || "").toLowerCase(),
                            ) &&
                            (canEditStep() || accountPending) ? (
                              <button
                                type="button"
                                disabled={deliveryActionsLocked}
                                onClick={() => {
                                  if (deliveryActionsLocked) return;
                                  navigate(createHref);
                                }}
                                title={
                                  deliveryActionsLocked
                                    ? "Direct Delivery already linked for this request"
                                    : "Create Direct Delivery"
                                }
                                className="inline-flex items-center gap-1 rounded-lg bg-sky-700 px-2.5 py-1.5 text-[11px] font-semibold text-white shadow-sm transition hover:bg-sky-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:hover:bg-slate-300"
                              >
                                <Truck className="h-3 w-3" />
                                Create Direct Delivery
                              </button>
                            ) : null}
                          </div>
                        </div>
                        {fulfillments.length > 0 ? (
                          <ul className="mt-2 space-y-1.5 border-t border-sky-200/70 pt-2">
                            {fulfillments.map((f) => {
                              const invoice =
                                f?.transaction?.purchase_invoice_number ||
                                f?.transaction?.txn_uid ||
                                f?.transaction_id ||
                                f?.transactionId ||
                                "—";
                              const amount = f?.transaction?.total_amount;
                              return (
                                <li
                                  key={f.id || invoice}
                                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white/80 px-2.5 py-1.5 text-[11px]"
                                >
                                  <span className="font-semibold text-slate-800">
                                    {invoice}
                                    {amount != null ? (
                                      <span className="ml-1.5 font-medium text-slate-500">
                                        · {amount}
                                      </span>
                                    ) : null}
                                  </span>
                                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium capitalize text-emerald-700">
                                    {f.status || "posted"}
                                  </span>
                                </li>
                              );
                            })}
                          </ul>
                        ) : (
                          <p className="mt-2 text-[11px] text-sky-700/70">
                            No Direct Delivery linked yet.
                          </p>
                        )}
                      </div>
                    );
                  })()}

                  {/* Workflow Action Bar */}
                  <div className="flex flex-col gap-3 border-t border-slate-200/70 pt-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-medium text-slate-500">
                        Workflow Action:
                      </span>
                      {!isEditingStatus && canEditStep() ? (
                        <select
                          value={accountDept?.status || ""}
                          onChange={(e) => handleStatusChange(e.target.value)}
                          disabled={loading}
                          className="cursor-pointer rounded-lg border border-slate-300 bg-white py-1.5 pl-3 pr-7 text-xs font-semibold text-slate-800 shadow-sm focus:outline-none focus:ring-1 focus:ring-[var(--theme-color)] disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          <option value="">Select status</option>
                          <option value="pending">Pending Request</option>
                          <option value="approved">Approved Request</option>
                          <option value="rejected">Reject Request</option>
                          <option value="conflict">Conflict</option>
                        </select>
                      ) : (
                        <div className="flex items-center gap-2">
                          <div
                            className={`flex items-center space-x-1 rounded-lg border px-2.5 py-1 ${getStatusColor(
                              getStepStatus(),
                            )}`}
                          >
                            {getStatusIcon(getStepStatus())}
                            <span className="text-xs font-semibold capitalize">
                              {getStepStatus()}
                            </span>
                          </div>
                          {canEditStep() &&
                          (getStepStatus() === "approved" ||
                            getStepStatus() === "rejected" ||
                            getStepStatus() === "conflict") ? (
                            <button
                              type="button"
                              onClick={() => setIsEditingStatus(false)}
                              className="flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 bg-white shadow-sm transition hover:bg-slate-50"
                            >
                              <Edit3 className="h-3.5 w-3.5 text-slate-600" />
                            </button>
                          ) : null}
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {String(formData?.status || "").toLowerCase() !==
                        "approved" &&
                      canEditStep() &&
                      !isEditingComment ? (
                        <button
                          type="button"
                          onClick={() => setIsEditingComment(true)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition-colors hover:bg-slate-50"
                        >
                          <Edit3 className="h-3 w-3 text-slate-400" />
                          Add Note
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => setIsCommentsModalOpen(true)}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition-colors hover:bg-slate-50"
                      >
                        Comments ({commentsCount})
                      </button>
                    </div>
                  </div>

                  {String(formData?.status || "").toLowerCase() !== "approved" &&
                    isEditingComment && (
                      <div className="space-y-2">
                        <textarea
                          value={commentInput}
                          onChange={(e) => setCommentInput(e.target.value)}
                          rows={3}
                          className="w-full resize-none rounded-lg border border-slate-200 px-3 py-2 text-xs shadow-sm transition focus:border-[var(--theme-color)] focus:outline-none focus:ring-1 focus:ring-[var(--theme-color)]"
                          placeholder="Add account sign-off remarks..."
                        />
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setIsEditingComment(false);
                              setCommentInput(getStepComment());
                            }}
                            className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-200"
                          >
                            {t("cancel")}
                          </button>
                          <button
                            type="button"
                            onClick={handleUpdateMaterial}
                            className="rounded-lg bg-[var(--theme-color)] px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:opacity-90"
                          >
                            {t("save")}
                          </button>
                        </div>
                      </div>
                    )}
                </div>
              );
            })()}

            {/* Step 4: Purchasing & PO Dispatch */}
            {activeStep === 3 && (() => {
              const purchaserName = getDisplayUserName(purchaserDept);
              const isPurchaserUnassigned =
                !purchaserDept?.user_id &&
                (!purchaserDept?.user_name || purchaserName === "Unassigned");
              const productUnit =
                getProductDetailsById(formData?.productId)?.unit || "units";
              const canEditPurchaserQty =
                canEditStep() && !isSanitaryRequestMaterial;
              const releasedQtyDisplay = formData?.released_qty ?? "";
              const deliveryDate = formatDateTime(
                purchaserDept?.forward_at ||
                  accountDept?.forward_at ||
                  qaDept?.forward_at ||
                  supervisorDept?.received_at ||
                  formData?.createdAt ||
                  formData?.created_at,
              );
              const deliveryDestination =
                (stageWiseQtyEntries.length
                  ? stageWiseQtyEntries.map(([stageName]) => stageName).join(", ")
                  : formData?.stageName ||
                    formData?.stage_name ||
                    "") || "—";

              return (
                <div className="flex flex-col space-y-3.5">
                  {/* Reviewer Attribution Row */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/60 bg-white/70 px-3.5 py-2">
                    <div className="flex items-center space-x-3">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--theme-color)]/30 bg-[var(--theme-color)]/15 text-xs font-bold text-[var(--theme-color)] shadow-sm">
                        <User className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-bold text-slate-800">
                            {isPurchaserUnassigned
                              ? "Unassigned Purchaser"
                              : purchaserName}
                          </span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-400">
                            Purchaser Stage
                          </span>
                          {Number(formData?.released_qty) > 0 ||
                          Number(request?.released_qty) > 0 ? (
                            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-600">
                              {t("released_by")}
                            </span>
                          ) : null}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Assigned Group:{" "}
                          <span className="font-medium text-slate-700">
                            {getDisplayUserRole(
                              purchaserDept,
                              "Procurement Team",
                            )}
                          </span>
                        </div>
                      </div>
                    </div>
                    {canShowSanitarySaveButton ? (
                      <button
                        type="button"
                        onClick={handleUpdateMaterial}
                        className="rounded-lg border border-[var(--theme-color)]/30 bg-[var(--theme-color)]/10 px-2.5 py-1 text-xs font-semibold text-[var(--theme-color)] shadow-sm transition-colors hover:bg-[var(--theme-color)]/15"
                      >
                        {t("Approved Request")}
                      </button>
                    ) : null}
                  </div>

                  {/* Specification Metrics (same as previous steps) */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="flex items-start space-x-3 rounded-xl border border-slate-200/80 bg-white p-3 shadow-sm">
                      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--theme-color)]/20 bg-[var(--theme-color)]/10 text-[var(--theme-color)]">
                        <Calendar className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="text-[11px] font-medium text-slate-400">
                          Date and Time
                        </div>
                        <div className="mt-0.5 text-xs font-bold text-slate-800">
                          {deliveryDate.date || "—"}
                          {deliveryDate.time ? (
                            <>
                              {" · "}
                              <span className="font-semibold text-slate-500">
                                {deliveryDate.time}
                              </span>
                            </>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-start space-x-3 rounded-xl border border-slate-200/80 bg-white p-3 shadow-sm">
                      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--theme-color)]/20 bg-[var(--theme-color)]/10 text-[var(--theme-color)]">
                        <MapPin className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="text-[11px] font-medium text-slate-400">
                          Stage Name
                        </div>
                        <div className="mt-0.5 text-xs font-bold text-slate-800">
                          {deliveryDestination}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-start space-x-3 rounded-xl border border-[var(--theme-color)]/25 bg-[var(--theme-color)]/10 p-3 shadow-sm">
                      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--theme-color)] text-xs font-bold text-white shadow-sm">
                        #
                      </div>
                      <div className="flex-1">
                        <div className="text-[11px] font-bold text-[var(--theme-color)]">
                          Requested Quantity
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-baseline gap-1.5">
                          <span className="text-lg font-extrabold leading-none text-slate-900">
                            {formData?.qty ?? "—"}
                          </span>
                          {productUnit ? (
                            <span className="text-xs font-semibold text-[var(--theme-color)]">
                              {productUnit}
                            </span>
                          ) : null}
                          {renderSteelItemsButton()}
                          {isSanitaryRequestMaterial
                            ? renderSanitaryImageButton()
                            : null}
                        </div>
                      </div>
                    </div>

                    {!isSupervisorRole ? (
                      <div className="flex items-start space-x-3 rounded-xl border border-slate-200/80 bg-white p-3 shadow-sm">
                        <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-100 text-slate-600">
                          <Package className="h-4 w-4" />
                        </div>
                        <div>
                          <div className="text-[11px] font-medium text-slate-400">
                            Remaining Material
                          </div>
                          <div className="mt-0.5 text-xs font-bold text-slate-800">
                            {formatRemainingMaterialLabel()}
                          </div>
                        </div>
                      </div>
                    ) : null}
                  </div>

                  {nominalSkuOptions.length > 0 ? (
                    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                      <h4 className="mb-2 text-sm font-bold text-slate-800">
                        Release company SKU
                      </h4>
                      <p className="mb-2 text-[11px] text-slate-500">
                        Request asked for a generic material. Choose which
                        inventory SKU to release from.
                      </p>
                      <select
                        value={releaseSkuId}
                        disabled={!canEditPurchaserQty}
                        onChange={(e) => {
                          const next = e.target.value;
                          setReleaseSkuId(next);
                          setFormData((prev) => ({
                            ...prev,
                            productId: next || prev.productId,
                          }));
                        }}
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-900 shadow-sm focus:border-[var(--theme-color)] focus:outline-none focus:ring-1 focus:ring-[var(--theme-color)] disabled:bg-slate-50"
                      >
                        <option value="">Select SKU…</option>
                        {nominalSkuOptions.map((sku) => (
                          <option key={sku.id} value={sku.id}>
                            {sku.name}
                            {sku.brand ? ` · ${sku.brand}` : ""}
                            {sku.company_name ? ` · ${sku.company_name}` : ""}
                            {` · stock ${sku.quantity ?? 0}`}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : null}

                  {/* Released Quantity Card */}
                  {!isSanitaryRequestMaterial ? (
                    <div className="rounded-2xl border border-[var(--theme-color)]/25 bg-white p-4 shadow-sm">
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <h4 className="text-sm font-bold text-slate-800">
                          Released Quantity (Purchaser Fulfillment)
                        </h4>
                        <span className="text-xs font-semibold text-[var(--theme-color)]">
                          Site Inventory Verification
                        </span>
                      </div>

                      {canEditPurchaserQty ? (
                        <div className="relative">
                          <input
                            ref={releasedQtyInputRef}
                            type="text"
                            value={releasedQtyDisplay}
                            onChange={(e) => {
                              const nextValue = e.target.value;
                              if (!isValidDecimalInput(nextValue)) return;
                              setFormData((prev) => ({
                                ...prev,
                                released_qty: nextValue,
                              }));
                            }}
                            className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-3 pr-14 text-sm font-semibold text-slate-900 shadow-sm transition focus:border-[var(--theme-color)] focus:outline-none focus:ring-1 focus:ring-[var(--theme-color)]"
                            placeholder="Enter released quantity"
                          />
                          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs font-medium text-slate-400">
                            {productUnit || "units"}
                          </span>
                        </div>
                      ) : (
                        <div className="relative">
                          <div className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-3 pr-14 text-sm font-semibold text-slate-900">
                            {releasedQtyDisplay || "0"}
                          </div>
                          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs font-medium text-slate-400">
                            {productUnit || "units"}
                          </span>
                        </div>
                      )}

                      {(() => {
                        const releasedNum = Number(
                          releasedQtyDisplay === ""
                            ? NaN
                            : releasedQtyDisplay,
                        );
                        const requestedNum = Number(formData?.qty ?? 0);
                        const overage =
                          Number.isFinite(releasedNum) &&
                          Number.isFinite(requestedNum)
                            ? Number(
                                Math.max(
                                  releasedNum - requestedNum,
                                  0,
                                ).toFixed(6),
                              )
                            : 0;
                        if (overage <= 0) return null;
                        return (
                          <div className="mt-3 space-y-2 rounded-xl border border-amber-200 bg-amber-50/80 p-3">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                              <span className="font-semibold text-amber-900">
                                Extra quantity (min. purchase)
                              </span>
                              <span className="font-extrabold text-amber-800">
                                {overage} {productUnit || "units"}
                              </span>
                            </div>
                            <p className="text-[11px] text-amber-800">
                              Requested {requestedNum} · Purchasing {releasedNum}{" "}
                              · Extra {overage}. A comment explaining why is
                              required.
                              {otherStagesWithProduct.length > 0
                                ? " This material is used in other stages — allocate the extra at Receiving."
                                : " Extra will be tracked on this request’s stage(s) automatically."}
                            </p>
                            {!String(commentInput || "").trim() ? (
                              <button
                                type="button"
                                onClick={() => {
                                  if (
                                    typeof onOpenOverageCommentModal ===
                                    "function"
                                  ) {
                                    onOpenOverageCommentModal();
                                  } else {
                                    setIsEditingComment(true);
                                  }
                                }}
                                className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-800"
                              >
                                Add required comment
                              </button>
                            ) : null}
                          </div>
                        );
                      })()}

                      <div className="mt-3 flex items-start gap-2">
                        <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[var(--theme-color)]/15 text-[var(--theme-color)]">
                          <Check className="h-2.5 w-2.5" strokeWidth={3} />
                        </span>
                        <p className="text-[11px] font-medium text-[var(--theme-color)]">
                          Released quantity must be at least the requested
                          quantity. You can edit it until receiving is done.
                          Over-purchase for supplier minimums needs a comment.
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-[var(--theme-color)]/25 bg-white p-4 shadow-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h4 className="text-sm font-bold text-slate-800">
                            Sanitary Request Fulfillment
                          </h4>
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            Approve purchaser stage for sanitary material flow
                          </p>
                        </div>
                        {renderSanitaryImageButton()}
                      </div>
                    </div>
                  )}

                  {/* Dispatch Receipt Upload */}
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-3">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--theme-color)]/10 text-[var(--theme-color)]">
                        <ImageIcon className="h-4 w-4" />
                      </div>
                      <span className="text-xs font-semibold text-slate-800">
                        Dispatch Receipt / Delivery Slip
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleImageUpload}
                        className="hidden"
                      />
                      {!stageImageId &&
                      (canUploadOnPurchaserStep ||
                        canShowSanitarySaveButton ||
                        canEditStep()) ? (
                        <button
                          type="button"
                          onClick={() => {
                            if (uploadedImage) {
                              setIsUploadedImageVisible((prev) => !prev);
                              return;
                            }
                            handleButtonClick();
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--theme-color)] px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:opacity-90"
                        >
                          <Upload className="h-3.5 w-3.5" />
                          {uploadedImage
                            ? isUploadedImageVisible
                              ? "Hide Image"
                              : "View Image"
                            : "Upload Image"}
                        </button>
                      ) : null}
                      {reviewImageUrl ? (
                        <button
                          type="button"
                          onClick={() => setIsSanitaryImageModalOpen(true)}
                          className="rounded-xl border border-cyan-200 bg-cyan-50 px-3 py-2 text-xs font-semibold text-cyan-700 transition hover:bg-cyan-100"
                        >
                          View Approval Image
                        </button>
                      ) : null}
                    </div>
                  </div>

                  {uploadedImage && isUploadedImageVisible ? (
                    <div className="relative inline-block">
                      <div className="group relative h-28 w-28 md:h-40 md:w-40">
                        <button
                          type="button"
                          onClick={() => setUploadedImage(null)}
                          className="absolute -right-1.5 -top-1.5 z-10 flex h-7 w-7 items-center justify-center rounded-full bg-red-500 text-white shadow-lg transition hover:bg-red-600"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                        <img
                          src={URL.createObjectURL(uploadedImage)}
                          alt="Dispatch receipt"
                          className="h-full w-full rounded-xl border border-slate-200 object-cover shadow-lg"
                        />
                      </div>
                    </div>
                  ) : null}

                  {/* Notes / Comments */}
                  <div className="flex flex-col gap-3 border-t border-slate-200/70 pt-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-medium text-slate-500">
                        Material:
                      </span>
                      <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 shadow-sm">
                        {getProductDetailsById(formData?.productId)?.name ||
                          "—"}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {String(formData?.status || "").toLowerCase() !==
                        "approved" &&
                      canEditStep() &&
                      !isEditingComment ? (
                        <button
                          type="button"
                          onClick={() => setIsEditingComment(true)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition-colors hover:bg-slate-50"
                        >
                          <Edit3 className="h-3 w-3 text-slate-400" />
                          Add Note
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => setIsCommentsModalOpen(true)}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition-colors hover:bg-slate-50"
                      >
                        Comments ({commentsCount})
                      </button>
                    </div>
                  </div>

                  {String(formData?.status || "").toLowerCase() !== "approved" &&
                    isEditingComment && (
                      <div className="space-y-2">
                        <textarea
                          value={commentInput}
                          onChange={(e) => setCommentInput(e.target.value)}
                          rows={3}
                          className="w-full resize-none rounded-lg border border-slate-200 px-3 py-2 text-xs shadow-sm transition focus:border-[var(--theme-color)] focus:outline-none focus:ring-1 focus:ring-[var(--theme-color)]"
                          placeholder="Add purchaser dispatch notes..."
                        />
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setIsEditingComment(false);
                              setCommentInput(getStepComment());
                            }}
                            className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-200"
                          >
                            {t("cancel")}
                          </button>
                          <button
                            type="button"
                            onClick={handleUpdateMaterial}
                            className="rounded-lg bg-[var(--theme-color)] px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:opacity-90"
                          >
                            {t("save")}
                          </button>
                        </div>
                      </div>
                    )}
                </div>
              );
            })()}

            {/* Step 5: Site Logistics & Receiving */}
            {activeStep === 4 && (() => {
              const receivingName = getDisplayUserName(receivingDept);
              const isReceivingUnassigned =
                !receivingDept?.user_id &&
                (!receivingDept?.user_name || receivingName === "Unassigned");
              const productUnit =
                getProductDetailsById(formData?.productId)?.unit || "units";
              const canEditReceivingQty =
                canEditStep() && !isSanitaryRequestMaterial;
              const receivedQtyDisplay = formData?.received_qty ?? "";
              const releasedQtyValue =
                formData?.released_qty ?? getReleasedQty(formData) ?? 0;
              const deliveryDate = formatDateTime(
                receivingDept?.forward_at ||
                  purchaserDept?.forward_at ||
                  accountDept?.forward_at ||
                  formData?.createdAt ||
                  formData?.created_at,
              );
              const deliveryDestination =
                (stageWiseQtyEntries.length
                  ? stageWiseQtyEntries.map(([stageName]) => stageName).join(", ")
                  : formData?.stageName ||
                    formData?.stage_name ||
                    "") || "—";
              const canUploadOnReceivingStep =
                (canEditByRole ||
                  canAdminOverride ||
                  isSupervisorRole ||
                  normalizedUserRole === "purchaser") &&
                String(formData?.status || "").toLowerCase() !== "approved";
              const isRequestApproved =
                String(formData?.status || "").toLowerCase() === "approved";
              // Approved requests already completed receiving — skip the Yes/No gate.
              const showReceivingIntake =
                isRequestApproved || goodConditionChoice === "yes";
              const allocatedExtraEntries = Object.entries(
                extraStageWiseQtyRaw || {},
              ).filter(([, qty]) => Number(qty) > 0);

              return (
                <div className="flex flex-col space-y-3.5">
                  {/* Reviewer Attribution Row */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/60 bg-white/70 px-3.5 py-2">
                    <div className="flex items-center space-x-3">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--theme-color)]/30 bg-[var(--theme-color)]/15 text-xs font-bold text-[var(--theme-color)] shadow-sm">
                        <User className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-bold text-slate-800">
                            {isReceivingUnassigned
                              ? "Unassigned Receiver"
                              : receivingName}
                          </span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-400">
                            Receiving Stage
                          </span>
                          {Number(formData?.received_qty) > 0 ? (
                            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-600">
                              Received
                            </span>
                          ) : (
                            <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-700">
                              Awaiting Gate Arrival
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Assigned Group:{" "}
                          <span className="font-medium text-slate-700">
                            {getDisplayUserRole(
                              receivingDept,
                              "Warehouse / Site Logistics",
                            )}
                          </span>
                        </div>
                      </div>
                    </div>
                    {canShowSanitarySaveButton ? (
                      <button
                        type="button"
                        onClick={handleUpdateMaterial}
                        className="rounded-lg border border-[var(--theme-color)]/30 bg-[var(--theme-color)]/10 px-2.5 py-1 text-xs font-semibold text-[var(--theme-color)] shadow-sm transition-colors hover:bg-[var(--theme-color)]/15"
                      >
                        {t("Approved Request")}
                      </button>
                    ) : null}
                  </div>

                  {/* Specification Metrics */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="flex items-start space-x-3 rounded-xl border border-slate-200/80 bg-white p-3 shadow-sm">
                      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--theme-color)]/20 bg-[var(--theme-color)]/10 text-[var(--theme-color)]">
                        <Calendar className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="text-[11px] font-medium text-slate-400">
                          Date and Time
                        </div>
                        <div className="mt-0.5 text-xs font-bold text-slate-800">
                          {deliveryDate.date || "—"}
                          {deliveryDate.time ? (
                            <>
                              {" · "}
                              <span className="font-semibold text-slate-500">
                                {deliveryDate.time}
                              </span>
                            </>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-start space-x-3 rounded-xl border border-slate-200/80 bg-white p-3 shadow-sm">
                      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--theme-color)]/20 bg-[var(--theme-color)]/10 text-[var(--theme-color)]">
                        <MapPin className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="text-[11px] font-medium text-slate-400">
                          Stage Name
                        </div>
                        <div className="mt-0.5 text-xs font-bold text-slate-800">
                          {deliveryDestination}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-start space-x-3 rounded-xl border border-[var(--theme-color)]/25 bg-[var(--theme-color)]/10 p-3 shadow-sm">
                      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--theme-color)] text-xs font-bold text-white shadow-sm">
                        #
                      </div>
                      <div className="flex-1">
                        <div className="text-[11px] font-bold text-[var(--theme-color)]">
                          Requested Quantity
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-baseline gap-1.5">
                          <span className="text-lg font-extrabold leading-none text-slate-900">
                            {formData?.qty ?? "—"}
                          </span>
                          {productUnit ? (
                            <span className="text-xs font-semibold text-[var(--theme-color)]">
                              {productUnit}
                            </span>
                          ) : null}
                          {renderSteelItemsButton()}
                          {isSanitaryRequestMaterial
                            ? renderSanitaryImageButton()
                            : null}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-start space-x-3 rounded-xl border border-slate-200/80 bg-white p-3 shadow-sm">
                      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-100 text-slate-600">
                        <Package className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="text-[11px] font-medium text-slate-400">
                          Released Quantity
                        </div>
                        <div className="mt-0.5 text-xs font-bold text-slate-800">
                          {isSanitaryRequestMaterial
                            ? "—"
                            : `${releasedQtyValue || 0} ${productUnit || ""}`.trim()}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Inventory Summary */}
                  {renderInventorySummaryCards()}

                  {/* Good condition gate — hidden once request is approved */}
                  {!isRequestApproved ? (
                    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                      <h4 className="text-sm font-bold text-slate-800">
                        Material Received in Good Condition?
                      </h4>
                      <p className="mt-1 text-[11px] text-slate-500">
                        Choose Yes to enter received quantity. Choose No to
                        report an issue and send this request back to Purchaser.
                      </p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {[
                          { value: "yes", label: "Yes" },
                          { value: "no", label: "No" },
                        ].map((opt) => {
                          const selected = goodConditionChoice === opt.value;
                          const locked =
                            String(receivingDept?.status || "").toLowerCase() ===
                            "issue";
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              disabled={locked}
                              onClick={() => setGoodConditionChoice(opt.value)}
                              className={`rounded-xl border px-4 py-2 text-xs font-semibold transition ${
                                selected
                                  ? opt.value === "yes"
                                    ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                                    : "border-rose-300 bg-rose-50 text-rose-800"
                                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                              } disabled:cursor-not-allowed disabled:opacity-60`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>

                      {goodConditionChoice === "no" ? (
                        <div className="mt-3 space-y-2 rounded-xl border border-rose-200 bg-rose-50/70 p-3">
                          <p className="text-[11px] font-semibold text-rose-800">
                            Reason for issue{" "}
                            <span className="text-rose-500">*</span>
                          </p>
                          <select
                            value={receivingIssueOption}
                            onChange={(e) =>
                              setReceivingIssueOption(e.target.value)
                            }
                            disabled={
                              String(
                                receivingDept?.status || "",
                              ).toLowerCase() === "issue"
                            }
                            className="w-full rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
                          >
                            <option value="">Select reason…</option>
                            {RECEIVING_ISSUE_OPTIONS.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                          {receivingIssueOption === "Other" ? (
                            <textarea
                              value={receivingIssueOther}
                              onChange={(e) =>
                                setReceivingIssueOther(e.target.value)
                              }
                              rows={3}
                              disabled={
                                String(
                                  receivingDept?.status || "",
                                ).toLowerCase() === "issue"
                              }
                              placeholder="Describe the issue…"
                              className="w-full resize-none rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs text-slate-800"
                            />
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  {/* Received Quantity Card — Yes path, or always when approved */}
                  {!isSanitaryRequestMaterial && showReceivingIntake ? (
                    <div className="rounded-2xl border border-[var(--theme-color)]/25 bg-white p-4 shadow-sm">
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <h4 className="text-sm font-bold text-slate-800">
                          Received Quantity (Site Intake)
                        </h4>
                        <span className="text-xs font-semibold text-[var(--theme-color)]">
                          Physical Intake Verification
                        </span>
                      </div>

                      {canEditReceivingQty ? (
                        <div className="relative">
                          <input
                            ref={receivedQtyInputRef}
                            type="text"
                            value={receivedQtyDisplay}
                            onChange={(e) => {
                              const nextValue = e.target.value;
                              if (!isValidDecimalInput(nextValue)) return;
                              setFormData((prev) => ({
                                ...prev,
                                received_qty: nextValue,
                              }));
                            }}
                            className="w-full rounded-xl border border-[var(--theme-color)]/40 bg-white py-2.5 pl-3 pr-14 text-sm font-semibold text-slate-900 shadow-sm transition focus:border-[var(--theme-color)] focus:outline-none focus:ring-1 focus:ring-[var(--theme-color)]"
                            placeholder="Enter received quantity"
                          />
                          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs font-medium text-slate-400">
                            {productUnit || "units"}
                          </span>
                        </div>
                      ) : (
                        <div className="relative">
                          <div className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-3 pr-14 text-sm font-semibold text-slate-900">
                            {receivedQtyDisplay || "0"}
                          </div>
                          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs font-medium text-slate-400">
                            {productUnit || "units"}
                          </span>
                        </div>
                      )}

                      <div className="mt-3 flex items-start gap-2">
                        <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[var(--theme-color)]/15 text-[var(--theme-color)]">
                          <Check className="h-2.5 w-2.5" strokeWidth={3} />
                        </span>
                        <p className="text-[11px] font-medium text-[var(--theme-color)]">
                          Confirm physical intake against released quantity (
                          {releasedQtyValue || 0} {productUnit || "units"}).
                        </p>
                      </div>
                    </div>
                  ) : showReceivingIntake && isSanitaryRequestMaterial ? (
                    <div className="rounded-2xl border border-[var(--theme-color)]/25 bg-white p-4 shadow-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h4 className="text-sm font-bold text-slate-800">
                            Sanitary Receiving
                          </h4>
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            Finalize receiving stage for sanitary material flow
                          </p>
                        </div>
                        {renderSanitaryImageButton()}
                      </div>
                    </div>
                  ) : null}

                  {!isSanitaryRequestMaterial &&
                  liveExtraQty > 0 &&
                  showReceivingIntake ? (
                    <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 shadow-sm">
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <h4 className="text-sm font-bold text-amber-950">
                          {isRequestApproved
                            ? "Where extra quantity was added"
                            : "Extra quantity allocation"}
                        </h4>
                        <span className="text-xs font-extrabold text-amber-800">
                          Extra: {liveExtraQty} {productUnit || "units"}
                        </span>
                      </div>
                      <p className="mb-3 text-[11px] text-amber-900">
                        Requested {formData?.qty ?? 0} · Purchased{" "}
                        {releasedQtyValue || 0} · Extra {liveExtraQty}.
                        {isRequestApproved
                          ? " Extra quantity has been adjusted into the stage(s) below."
                          : needsReceivingExtraAllocation
                            ? " Select stage(s) that should receive the extra quantity."
                            : " Allocation is already set for this request’s stage(s)."}
                      </p>
                      {isRequestApproved ||
                      (!needsReceivingExtraAllocation &&
                        !(
                          canEditReceivingQty &&
                          otherStagesWithProduct.length > 0
                        )) ? (
                        <div className="overflow-hidden rounded-xl border border-amber-200 bg-white">
                          <div className="grid grid-cols-4 gap-2 border-b border-amber-100 bg-amber-50/80 px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-amber-800">
                            <span className="col-span-1">Stage</span>
                            <span className="text-right">Requested</span>
                            <span className="text-right">Extra added</span>
                            <span className="text-right">Total</span>
                          </div>
                          {(allocatedExtraEntries.length
                            ? allocatedExtraEntries.map(([stageName]) => stageName)
                            : allocationCandidateStages
                          ).map((stageName) => {
                            const requested = Number(
                              stageWiseQtyRaw?.[stageName] || 0,
                            );
                            const extra = Number(
                              extraStageWiseQtyRaw?.[stageName] || 0,
                            );
                            if (
                              allocatedExtraEntries.length &&
                              extra <= 0
                            ) {
                              return null;
                            }
                            return (
                              <div
                                key={stageName}
                                className="grid grid-cols-4 gap-2 border-b border-amber-50 px-2.5 py-2 text-xs last:border-b-0"
                              >
                                <span className="col-span-1 truncate font-semibold text-slate-800">
                                  {stageName}
                                </span>
                                <span className="text-right text-slate-600">
                                  {requested}
                                </span>
                                <span className="text-right font-bold text-amber-800">
                                  {extra > 0 ? `+${extra}` : "—"}
                                </span>
                                <span className="text-right font-semibold text-slate-900">
                                  {requested + extra}
                                </span>
                              </div>
                            );
                          })}
                          <div className="flex items-center justify-between bg-amber-50/60 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900">
                            <span>Total extra added to stages</span>
                            <span>
                              {sumStageQtyMap(extraStageWiseQtyRaw)}{" "}
                              {productUnit || "units"}
                            </span>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {allocationCandidateStages.map((stageName) => (
                            <div
                              key={stageName}
                              className="flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-white px-2.5 py-2"
                            >
                              <div className="min-w-0">
                                <p className="truncate text-xs font-semibold text-slate-800">
                                  {stageName}
                                </p>
                                <p className="text-[10px] text-slate-500">
                                  Requested on MR:{" "}
                                  {Number(stageWiseQtyRaw?.[stageName] || 0)}
                                  {otherStagesWithProduct.some(
                                    (s) =>
                                      String(s).toUpperCase() ===
                                      String(stageName).toUpperCase(),
                                  )
                                    ? " · Also used on site"
                                    : ""}
                                </p>
                              </div>
                              {canEditReceivingQty ? (
                                <input
                                  type="text"
                                  value={
                                    extraAllocationDraft?.[stageName] ?? ""
                                  }
                                  onChange={(e) => {
                                    const nextValue = e.target.value;
                                    if (!isValidDecimalInput(nextValue)) return;
                                    setExtraAllocationDraft((prev) => ({
                                      ...(prev || {}),
                                      [stageName]: nextValue,
                                    }));
                                  }}
                                  className="w-24 rounded-lg border border-slate-200 px-2 py-1.5 text-right text-xs font-semibold text-slate-900"
                                  placeholder="0"
                                />
                              ) : (
                                <span className="text-xs font-bold text-slate-800">
                                  {Number(
                                    extraStageWiseQtyRaw?.[stageName] || 0,
                                  )}
                                </span>
                              )}
                            </div>
                          ))}
                          <div className="flex items-center justify-between rounded-md border border-amber-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold">
                            <span>Allocated total</span>
                            <span
                              className={
                                isExtraFullyAllocated(
                                  Object.fromEntries(
                                    Object.entries(
                                      extraAllocationDraft || {},
                                    ).map(([k, v]) => [k, Number(v) || 0]),
                                  ),
                                  liveExtraQty,
                                )
                                  ? "text-emerald-700"
                                  : "text-rose-600"
                              }
                            >
                              {sumStageQtyMap(
                                Object.fromEntries(
                                  Object.entries(extraAllocationDraft || {}).map(
                                    ([k, v]) => [k, Number(v) || 0],
                                  ),
                                ),
                              )}{" "}
                              / {liveExtraQty}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  ) : null}

                  {/* Waybill / Receipt Upload */}
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50/80 px-3.5 py-3">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--theme-color)]/20 bg-[var(--theme-color)]/10 text-[var(--theme-color)]">
                        <ImageIcon className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="text-xs font-bold text-slate-800">
                          Upload Delivery Waybill Photo
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Attach stamped receipt or consignment photo
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleImageUpload}
                        className="hidden"
                      />
                      {!stageImageId &&
                      (canUploadOnReceivingStep ||
                        canShowSanitarySaveButton ||
                        canEditStep()) ? (
                        <button
                          type="button"
                          onClick={() => {
                            if (uploadedImage) {
                              setIsUploadedImageVisible((prev) => !prev);
                              return;
                            }
                            handleButtonClick();
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--theme-color)] px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:opacity-90"
                        >
                          <Upload className="h-3.5 w-3.5" />
                          {uploadedImage
                            ? isUploadedImageVisible
                              ? "Hide Image"
                              : "View Image"
                            : "Upload Image"}
                        </button>
                      ) : null}
                      {reviewImageUrl ? (
                        <button
                          type="button"
                          onClick={() => setIsSanitaryImageModalOpen(true)}
                          className="rounded-xl border border-cyan-200 bg-cyan-50 px-3 py-2 text-xs font-semibold text-cyan-700 transition hover:bg-cyan-100"
                        >
                          View Approval Image
                        </button>
                      ) : null}
                    </div>
                  </div>

                  {uploadedImage ? (
                    <div className="relative inline-block">
                      <div className="group relative h-28 w-28 md:h-40 md:w-40">
                        <button
                          type="button"
                          onClick={() => setUploadedImage(null)}
                          className="absolute -right-1.5 -top-1.5 z-10 flex h-7 w-7 items-center justify-center rounded-full bg-red-500 text-white shadow-lg transition hover:bg-red-600"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                        <img
                          src={URL.createObjectURL(uploadedImage)}
                          alt="Delivery waybill"
                          className="h-full w-full rounded-xl border border-slate-200 object-cover shadow-lg"
                        />
                      </div>
                    </div>
                  ) : null}

                  {/* Notes / Comments */}
                  <div className="flex flex-col gap-3 border-t border-slate-200/70 pt-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-medium text-slate-500">
                        Material:
                      </span>
                      <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 shadow-sm">
                        {getProductDetailsById(formData?.productId)?.name ||
                          "—"}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {String(formData?.status || "").toLowerCase() !==
                        "approved" &&
                      canEditStep() &&
                      !isEditingComment ? (
                        <button
                          type="button"
                          onClick={() => setIsEditingComment(true)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition-colors hover:bg-slate-50"
                        >
                          <Edit3 className="h-3 w-3 text-slate-400" />
                          Add Note
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => setIsCommentsModalOpen(true)}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition-colors hover:bg-slate-50"
                      >
                        Comments ({commentsCount})
                      </button>
                    </div>
                  </div>

                  {String(formData?.status || "").toLowerCase() !== "approved" &&
                    isEditingComment && (
                      <div className="space-y-2">
                        <textarea
                          value={commentInput}
                          onChange={(e) => setCommentInput(e.target.value)}
                          rows={3}
                          className="w-full resize-none rounded-lg border border-slate-200 px-3 py-2 text-xs shadow-sm transition focus:border-[var(--theme-color)] focus:outline-none focus:ring-1 focus:ring-[var(--theme-color)]"
                          placeholder="Add receiving intake notes..."
                        />
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setIsEditingComment(false);
                              setCommentInput(getStepComment());
                            }}
                            className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-200"
                          >
                            {t("cancel")}
                          </button>
                          <button
                            type="button"
                            onClick={handleUpdateMaterial}
                            className="rounded-lg bg-[var(--theme-color)] px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:opacity-90"
                          >
                            {t("save")}
                          </button>
                        </div>
                      </div>
                    )}
                </div>
              );
            })()}

            {/* Step 6: Purchaser Reissue */}
            {activeStep === 5 && (() => {
              const reissuePurchaserSource = asId(purchaserReissueDept?.user_id)
                ? purchaserReissueDept
                : purchaserDept;
              const purchaserName = getDisplayUserName(reissuePurchaserSource);
              const isPurchaserUnassigned =
                !reissuePurchaserSource?.user_id &&
                (!reissuePurchaserSource?.user_name ||
                  purchaserName === "Unassigned");
              const productUnit =
                getProductDetailsById(formData?.productId)?.unit || "units";
              const canEditReRelease =
                canEditStep() && !isSanitaryRequestMaterial;
              const reReleasedDisplay = formData?.re_released_qty ?? "";
              const issueReason =
                getReceivingIssueReason(formData) ||
                receivingDept?.comment ||
                "—";
              const deliveryDate = formatDateTime(
                purchaserReissueDept?.forward_at ||
                  purchaserReissueDept?.received_at ||
                  receivingDept?.forward_at ||
                  purchaserDept?.forward_at ||
                  formData?.createdAt ||
                  formData?.created_at,
              );
              const deliveryDestination =
                (stageWiseQtyEntries.length
                  ? stageWiseQtyEntries
                      .map(([stageName]) => stageName)
                      .join(", ")
                  : formData?.stageName || formData?.stage_name || "") || "—";
              const canUploadOnReissuePurchaser =
                (normalizedUserRole === "purchaser" ||
                  canAdminOverride ||
                  isSupervisorRole) &&
                String(formData?.status || "").toLowerCase() !== "approved";

              return (
                <div className="flex flex-col space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/60 bg-white/70 px-3.5 py-2">
                    <div className="flex items-center space-x-3">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--theme-color)]/30 bg-[var(--theme-color)]/15 text-xs font-bold text-[var(--theme-color)] shadow-sm">
                        <User className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-bold text-slate-800">
                            {isPurchaserUnassigned
                              ? "Unassigned Purchaser"
                              : purchaserName}
                          </span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-400">
                            Purchaser Reissue
                          </span>
                          {Number(getReReleasedQty(formData) || 0) > 0 ? (
                            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-600">
                              Re-released
                            </span>
                          ) : (
                            <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-700">
                              Awaiting Reissue
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Assigned Group:{" "}
                          <span className="font-medium text-slate-700">
                            {getDisplayUserRole(
                              reissuePurchaserSource,
                              "Procurement Team",
                            )}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-rose-200 bg-rose-50/80 p-4 shadow-sm">
                    <h4 className="text-sm font-bold text-rose-900">
                      Receiving Issue Reported
                    </h4>
                    <p className="mt-1 whitespace-pre-wrap text-xs text-rose-800">
                      {issueReason}
                    </p>
                    <p className="mt-2 text-[11px] text-rose-700">
                      Original released qty:{" "}
                      <span className="font-bold">
                        {getReleasedQty(formData) || 0} {productUnit}
                      </span>
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="flex items-start space-x-3 rounded-xl border border-slate-200/80 bg-white p-3 shadow-sm">
                      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--theme-color)]/20 bg-[var(--theme-color)]/10 text-[var(--theme-color)]">
                        <Calendar className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="text-[11px] font-medium text-slate-400">
                          Date and Time
                        </div>
                        <div className="mt-0.5 text-xs font-bold text-slate-800">
                          {deliveryDate.date || "—"}
                          {deliveryDate.time ? (
                            <>
                              {" · "}
                              <span className="font-semibold text-slate-500">
                                {deliveryDate.time}
                              </span>
                            </>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-start space-x-3 rounded-xl border border-slate-200/80 bg-white p-3 shadow-sm">
                      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--theme-color)]/20 bg-[var(--theme-color)]/10 text-[var(--theme-color)]">
                        <MapPin className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="text-[11px] font-medium text-slate-400">
                          Stage Name
                        </div>
                        <div className="mt-0.5 text-xs font-bold text-slate-800">
                          {deliveryDestination}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-start space-x-3 rounded-xl border border-[var(--theme-color)]/25 bg-[var(--theme-color)]/10 p-3 shadow-sm">
                      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--theme-color)] text-xs font-bold text-white shadow-sm">
                        #
                      </div>
                      <div className="flex-1">
                        <div className="text-[11px] font-bold text-[var(--theme-color)]">
                          Requested Quantity
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-baseline gap-1.5">
                          <span className="text-lg font-extrabold leading-none text-slate-900">
                            {formData?.qty ?? "—"}
                          </span>
                          {productUnit ? (
                            <span className="text-xs font-semibold text-[var(--theme-color)]">
                              {productUnit}
                            </span>
                          ) : null}
                          {renderSteelItemsButton()}
                          {isSanitaryRequestMaterial
                            ? renderSanitaryImageButton()
                            : null}
                        </div>
                      </div>
                    </div>

                    {!isSupervisorRole ? (
                      <div className="flex items-start space-x-3 rounded-xl border border-slate-200/80 bg-white p-3 shadow-sm">
                        <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-100 text-slate-600">
                          <Package className="h-4 w-4" />
                        </div>
                        <div>
                          <div className="text-[11px] font-medium text-slate-400">
                            Remaining Material
                          </div>
                          <div className="mt-0.5 text-xs font-bold text-slate-800">
                            {formatRemainingMaterialLabel()}
                          </div>
                        </div>
                      </div>
                    ) : null}

                    <div className="flex items-start space-x-3 rounded-xl border border-slate-200/80 bg-white p-3 shadow-sm">
                      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-100 text-slate-600">
                        <Package className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="text-[11px] font-medium text-slate-400">
                          Original Released Quantity
                        </div>
                        <div className="mt-0.5 text-xs font-bold text-slate-800">
                          {getReleasedQty(formData) || 0} {productUnit}
                        </div>
                      </div>
                    </div>
                  </div>

                  {!isSanitaryRequestMaterial ? (
                    <div className="rounded-2xl border border-[var(--theme-color)]/25 bg-white p-4 shadow-sm">
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <h4 className="text-sm font-bold text-slate-800">
                          Re-release Quantity
                        </h4>
                        <span className="text-xs font-semibold text-[var(--theme-color)]">
                          Purchaser Reissue
                        </span>
                      </div>
                      {canEditReRelease ? (
                        <div className="relative">
                          <input
                            ref={reReleasedQtyInputRef}
                            type="text"
                            value={reReleasedDisplay}
                            onChange={(e) => {
                              const nextValue = e.target.value;
                              if (!isValidDecimalInput(nextValue)) return;
                              setFormData((prev) => ({
                                ...prev,
                                re_released_qty: nextValue,
                                reReleasedQty: nextValue,
                              }));
                            }}
                            className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-3 pr-14 text-sm font-semibold text-slate-900 shadow-sm transition focus:border-[var(--theme-color)] focus:outline-none focus:ring-1 focus:ring-[var(--theme-color)]"
                            placeholder="Enter re-release quantity"
                          />
                          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs font-medium text-slate-400">
                            {productUnit}
                          </span>
                        </div>
                      ) : (
                        <div className="relative">
                          <div className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-3 pr-14 text-sm font-semibold text-slate-900">
                            {reReleasedDisplay || "0"}
                          </div>
                          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs font-medium text-slate-400">
                            {productUnit}
                          </span>
                        </div>
                      )}
                      <p className="mt-2 text-[11px] text-slate-500">
                        After re-release, the request moves to Receiving again
                        for confirmation.
                      </p>
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-[var(--theme-color)]/25 bg-white p-4 shadow-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h4 className="text-sm font-bold text-slate-800">
                            Sanitary Reissue
                          </h4>
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            Approve purchaser reissue for sanitary material flow
                          </p>
                        </div>
                        {renderSanitaryImageButton()}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-3">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--theme-color)]/10 text-[var(--theme-color)]">
                        <ImageIcon className="h-4 w-4" />
                      </div>
                      <span className="text-xs font-semibold text-slate-800">
                        Dispatch Receipt / Delivery Slip
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {canUploadOnReissuePurchaser ? (
                        <button
                          type="button"
                          onClick={() => {
                            if (uploadedImage) {
                              setIsUploadedImageVisible((prev) => !prev);
                              return;
                            }
                            handleButtonClick?.();
                          }}
                          className="rounded-xl border border-[var(--theme-color)]/30 bg-[var(--theme-color)]/10 px-3 py-2 text-xs font-semibold text-[var(--theme-color)] transition hover:bg-[var(--theme-color)]/15"
                        >
                          {uploadedImage
                            ? isUploadedImageVisible
                              ? "Hide Image"
                              : "View Image"
                            : "Upload Image"}
                        </button>
                      ) : null}
                      {reviewImageUrl ? (
                        <button
                          type="button"
                          onClick={() => setIsSanitaryImageModalOpen(true)}
                          className="rounded-xl border border-cyan-200 bg-cyan-50 px-3 py-2 text-xs font-semibold text-cyan-700 transition hover:bg-cyan-100"
                        >
                          View Approval Image
                        </button>
                      ) : null}
                    </div>
                  </div>

                  {uploadedImage && isUploadedImageVisible ? (
                    <div className="relative inline-block">
                      <div className="group relative h-28 w-28 md:h-40 md:w-40">
                        <button
                          type="button"
                          onClick={() => setUploadedImage(null)}
                          className="absolute -right-1.5 -top-1.5 z-10 flex h-7 w-7 items-center justify-center rounded-full bg-red-500 text-white shadow-lg transition hover:bg-red-600"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                        <img
                          src={URL.createObjectURL(uploadedImage)}
                          alt="Reissue dispatch receipt"
                          className="h-full w-full rounded-xl border border-slate-200 object-cover shadow-lg"
                        />
                      </div>
                    </div>
                  ) : null}

                  <div className="flex flex-col gap-3 border-t border-slate-200/70 pt-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-medium text-slate-500">
                        Material:
                      </span>
                      <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 shadow-sm">
                        {getProductDetailsById(formData?.productId)?.name ||
                          "—"}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {String(formData?.status || "").toLowerCase() !==
                        "approved" &&
                      canEditStep() &&
                      !isEditingComment ? (
                        <button
                          type="button"
                          onClick={() => setIsEditingComment(true)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition-colors hover:bg-slate-50"
                        >
                          <Edit3 className="h-3 w-3 text-slate-400" />
                          Add Note
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => setIsCommentsModalOpen(true)}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition-colors hover:bg-slate-50"
                      >
                        Comments ({commentsCount})
                      </button>
                    </div>
                  </div>

                  {String(formData?.status || "").toLowerCase() !== "approved" &&
                    isEditingComment && (
                      <div className="space-y-2">
                        <textarea
                          value={commentInput}
                          onChange={(e) => setCommentInput(e.target.value)}
                          rows={3}
                          className="w-full resize-none rounded-lg border border-slate-200 px-3 py-2 text-xs shadow-sm transition focus:border-[var(--theme-color)] focus:outline-none focus:ring-1 focus:ring-[var(--theme-color)]"
                          placeholder="Add purchaser reissue notes..."
                        />
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setIsEditingComment(false);
                              setCommentInput(getStepComment());
                            }}
                            className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-200"
                          >
                            {t("cancel")}
                          </button>
                          <button
                            type="button"
                            onClick={handleUpdateMaterial}
                            className="rounded-lg bg-[var(--theme-color)] px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:opacity-90"
                          >
                            {t("save")}
                          </button>
                        </div>
                      </div>
                    )}
                </div>
              );
            })()}

            {/* Step 7: Receiving Reissue */}
            {activeStep === 6 && (() => {
              const receivingName = getDisplayUserName(receivingReissueDept);
              const isReceivingUnassigned =
                !receivingReissueDept?.user_id &&
                (!receivingReissueDept?.user_name ||
                  receivingName === "Unassigned");
              const productUnit =
                getProductDetailsById(formData?.productId)?.unit || "units";
              const canEditReReceive =
                canEditStep() && !isSanitaryRequestMaterial;
              const reReceivedDisplay = formData?.re_received_qty ?? "";
              const reReleasedValue = getReReleasedQty(formData) || 0;
              const deliveryDate = formatDateTime(
                receivingReissueDept?.forward_at ||
                  receivingReissueDept?.received_at ||
                  purchaserReissueDept?.forward_at ||
                  formData?.createdAt ||
                  formData?.created_at,
              );
              const deliveryDestination =
                (stageWiseQtyEntries.length
                  ? stageWiseQtyEntries
                      .map(([stageName]) => stageName)
                      .join(", ")
                  : formData?.stageName || formData?.stage_name || "") || "—";
              const canUploadOnReissueReceiving =
                (canEditByRole ||
                  canAdminOverride ||
                  isSupervisorRole ||
                  normalizedUserRole === "purchaser") &&
                String(formData?.status || "").toLowerCase() !== "approved";

              return (
                <div className="flex flex-col space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/60 bg-white/70 px-3.5 py-2">
                    <div className="flex items-center space-x-3">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--theme-color)]/30 bg-[var(--theme-color)]/15 text-xs font-bold text-[var(--theme-color)] shadow-sm">
                        <User className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-bold text-slate-800">
                            {isReceivingUnassigned
                              ? "Unassigned Receiver"
                              : receivingName}
                          </span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-400">
                            Receiving Reissue
                          </span>
                          {Number(getReReceivedQty(formData) || 0) > 0 ? (
                            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-600">
                              Re-received
                            </span>
                          ) : (
                            <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-700">
                              Awaiting Re-intake
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Assigned Group:{" "}
                          <span className="font-medium text-slate-700">
                            {getDisplayUserRole(
                              receivingReissueDept,
                              "Warehouse / Site Logistics",
                            )}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-4 shadow-sm">
                    <h4 className="text-sm font-bold text-amber-950">
                      Reissue Receiving
                    </h4>
                    <p className="mt-1 text-xs text-amber-900">
                      Previous issue:{" "}
                      {getReceivingIssueReason(formData) ||
                        receivingDept?.comment ||
                        "—"}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="flex items-start space-x-3 rounded-xl border border-slate-200/80 bg-white p-3 shadow-sm">
                      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--theme-color)]/20 bg-[var(--theme-color)]/10 text-[var(--theme-color)]">
                        <Calendar className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="text-[11px] font-medium text-slate-400">
                          Date and Time
                        </div>
                        <div className="mt-0.5 text-xs font-bold text-slate-800">
                          {deliveryDate.date || "—"}
                          {deliveryDate.time ? (
                            <>
                              {" · "}
                              <span className="font-semibold text-slate-500">
                                {deliveryDate.time}
                              </span>
                            </>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-start space-x-3 rounded-xl border border-slate-200/80 bg-white p-3 shadow-sm">
                      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--theme-color)]/20 bg-[var(--theme-color)]/10 text-[var(--theme-color)]">
                        <MapPin className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="text-[11px] font-medium text-slate-400">
                          Stage Name
                        </div>
                        <div className="mt-0.5 text-xs font-bold text-slate-800">
                          {deliveryDestination}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-start space-x-3 rounded-xl border border-[var(--theme-color)]/25 bg-[var(--theme-color)]/10 p-3 shadow-sm">
                      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--theme-color)] text-xs font-bold text-white shadow-sm">
                        #
                      </div>
                      <div className="flex-1">
                        <div className="text-[11px] font-bold text-[var(--theme-color)]">
                          Requested Quantity
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-baseline gap-1.5">
                          <span className="text-lg font-extrabold leading-none text-slate-900">
                            {formData?.qty ?? "—"}
                          </span>
                          {productUnit ? (
                            <span className="text-xs font-semibold text-[var(--theme-color)]">
                              {productUnit}
                            </span>
                          ) : null}
                          {renderSteelItemsButton()}
                          {isSanitaryRequestMaterial
                            ? renderSanitaryImageButton()
                            : null}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-start space-x-3 rounded-xl border border-slate-200/80 bg-white p-3 shadow-sm">
                      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-100 text-slate-600">
                        <Package className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="text-[11px] font-medium text-slate-400">
                          Re-released Quantity
                        </div>
                        <div className="mt-0.5 text-xs font-bold text-slate-800">
                          {isSanitaryRequestMaterial
                            ? "—"
                            : `${reReleasedValue || 0} ${productUnit || ""}`.trim()}
                        </div>
                      </div>
                    </div>
                  </div>

                  {renderInventorySummaryCards()}

                  {!isSanitaryRequestMaterial ? (
                    <div className="rounded-2xl border border-[var(--theme-color)]/25 bg-white p-4 shadow-sm">
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <h4 className="text-sm font-bold text-slate-800">
                          Re-received Quantity
                        </h4>
                        <span className="text-xs font-semibold text-[var(--theme-color)]">
                          Confirm Replacement Intake
                        </span>
                      </div>
                      {canEditReReceive ? (
                        <div className="relative">
                          <input
                            ref={reReceivedQtyInputRef}
                            type="text"
                            value={reReceivedDisplay}
                            onChange={(e) => {
                              const nextValue = e.target.value;
                              if (!isValidDecimalInput(nextValue)) return;
                              setFormData((prev) => ({
                                ...prev,
                                re_received_qty: nextValue,
                                reReceivedQty: nextValue,
                              }));
                            }}
                            className="w-full rounded-xl border border-[var(--theme-color)]/40 bg-white py-2.5 pl-3 pr-14 text-sm font-semibold text-slate-900 shadow-sm transition focus:border-[var(--theme-color)] focus:outline-none focus:ring-1 focus:ring-[var(--theme-color)]"
                            placeholder="Enter re-received quantity"
                          />
                          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs font-medium text-slate-400">
                            {productUnit}
                          </span>
                        </div>
                      ) : (
                        <div className="relative">
                          <div className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-3 pr-14 text-sm font-semibold text-slate-900">
                            {reReceivedDisplay || "0"}
                          </div>
                          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs font-medium text-slate-400">
                            {productUnit}
                          </span>
                        </div>
                      )}
                      <div className="mt-3 flex items-start gap-2">
                        <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[var(--theme-color)]/15 text-[var(--theme-color)]">
                          <Check className="h-2.5 w-2.5" strokeWidth={3} />
                        </span>
                        <p className="text-[11px] font-medium text-[var(--theme-color)]">
                          Confirm physical intake against re-released quantity (
                          {reReleasedValue || 0} {productUnit || "units"}).
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-[var(--theme-color)]/25 bg-white p-4 shadow-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h4 className="text-sm font-bold text-slate-800">
                            Sanitary Reissue Receiving
                          </h4>
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            Finalize reissue receiving for sanitary material
                            flow
                          </p>
                        </div>
                        {renderSanitaryImageButton()}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-3">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--theme-color)]/10 text-[var(--theme-color)]">
                        <ImageIcon className="h-4 w-4" />
                      </div>
                      <span className="text-xs font-semibold text-slate-800">
                        Upload Delivery Waybill Photo
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {canUploadOnReissueReceiving ? (
                        <button
                          type="button"
                          onClick={() => {
                            if (uploadedImage) {
                              setIsUploadedImageVisible((prev) => !prev);
                              return;
                            }
                            handleButtonClick?.();
                          }}
                          className="rounded-xl border border-[var(--theme-color)]/30 bg-[var(--theme-color)]/10 px-3 py-2 text-xs font-semibold text-[var(--theme-color)] transition hover:bg-[var(--theme-color)]/15"
                        >
                          {uploadedImage
                            ? isUploadedImageVisible
                              ? "Hide Image"
                              : "View Image"
                            : "Upload Image"}
                        </button>
                      ) : null}
                      {reviewImageUrl ? (
                        <button
                          type="button"
                          onClick={() => setIsSanitaryImageModalOpen(true)}
                          className="rounded-xl border border-cyan-200 bg-cyan-50 px-3 py-2 text-xs font-semibold text-cyan-700 transition hover:bg-cyan-100"
                        >
                          View Approval Image
                        </button>
                      ) : null}
                    </div>
                  </div>

                  {uploadedImage && isUploadedImageVisible ? (
                    <div className="relative inline-block">
                      <div className="group relative h-28 w-28 md:h-40 md:w-40">
                        <button
                          type="button"
                          onClick={() => setUploadedImage(null)}
                          className="absolute -right-1.5 -top-1.5 z-10 flex h-7 w-7 items-center justify-center rounded-full bg-red-500 text-white shadow-lg transition hover:bg-red-600"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                        <img
                          src={URL.createObjectURL(uploadedImage)}
                          alt="Reissue delivery waybill"
                          className="h-full w-full rounded-xl border border-slate-200 object-cover shadow-lg"
                        />
                      </div>
                    </div>
                  ) : null}

                  <div className="flex flex-col gap-3 border-t border-slate-200/70 pt-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-medium text-slate-500">
                        Material:
                      </span>
                      <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 shadow-sm">
                        {getProductDetailsById(formData?.productId)?.name ||
                          "—"}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {String(formData?.status || "").toLowerCase() !==
                        "approved" &&
                      canEditStep() &&
                      !isEditingComment ? (
                        <button
                          type="button"
                          onClick={() => setIsEditingComment(true)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition-colors hover:bg-slate-50"
                        >
                          <Edit3 className="h-3 w-3 text-slate-400" />
                          Add Note
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => setIsCommentsModalOpen(true)}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition-colors hover:bg-slate-50"
                      >
                        Comments ({commentsCount})
                      </button>
                    </div>
                  </div>

                  {String(formData?.status || "").toLowerCase() !== "approved" &&
                    isEditingComment && (
                      <div className="space-y-2">
                        <textarea
                          value={commentInput}
                          onChange={(e) => setCommentInput(e.target.value)}
                          rows={3}
                          className="w-full resize-none rounded-lg border border-slate-200 px-3 py-2 text-xs shadow-sm transition focus:border-[var(--theme-color)] focus:outline-none focus:ring-1 focus:ring-[var(--theme-color)]"
                          placeholder="Add reissue receiving notes..."
                        />
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setIsEditingComment(false);
                              setCommentInput(getStepComment());
                            }}
                            className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-200"
                          >
                            {t("cancel")}
                          </button>
                          <button
                            type="button"
                            onClick={handleUpdateMaterial}
                            className="rounded-lg bg-[var(--theme-color)] px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:opacity-90"
                          >
                            {t("save")}
                          </button>
                        </div>
                      </div>
                    )}
                </div>
              );
            })()}
          </div>
        </div>
      {isCommentsModalOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-3">
          <div className="w-full max-w-xl rounded-xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-gray-200 px-4 py-3">
              <h3 className="text-sm font-semibold text-gray-900">Step Comments</h3>
              <button
                type="button"
                onClick={() => setIsCommentsModalOpen(false)}
                className="text-gray-500 hover:text-gray-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-[60vh] space-y-2 overflow-y-auto px-4 py-3">
              {stepComments.map((stepComment) => (
                <div
                  key={`comment-${stepComment.key}`}
                  className="rounded-md border border-gray-200 p-2"
                >
                  <p className="text-[11px] font-semibold text-gray-800">
                    {stepComment.label} - {stepComment.userName}
                  </p>
                  <p className="mt-1 text-sm leading-relaxed text-gray-700">
                    {stepComment.comment.trim() || "No comment"}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
      {isSteelItemsModalOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-3">
          <div className="w-full max-w-xl rounded-xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-gray-200 px-4 py-3">
              <h3 className="text-sm font-semibold text-gray-900">
                Steel Items
              </h3>
              <button
                type="button"
                onClick={() => setIsSteelItemsModalOpen(false)}
                className="text-gray-500 hover:text-gray-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-[60vh] overflow-y-auto px-4 py-3">
              {(() => {
                const totalSteelKg = viewedSteelItems.reduce(
                  (sum, item) => sum + (Number(item?.totalKg) || 0),
                  0
                );
                const totalSteelFt = viewedSteelItems.reduce(
                  (sum, item) => sum + (Number(item?.length) || 0),
                  0
                );
                return (
                  <>
              <div className="grid grid-cols-3 gap-2 text-[10px] font-semibold uppercase tracking-wide text-gray-500">
                <p>Size</p>
                <p>Length (ft)</p>
                <p>Total Kg</p>
              </div>
              <div className="mt-2 space-y-1.5">
                {viewedSteelItems.map((item, index) => (
                  <div
                    key={`steel-item-row-${index}`}
                    className="grid grid-cols-3 gap-2 rounded-md border border-gray-200 bg-gray-50 px-2 py-1.5 text-[11px] text-gray-700"
                  >
                    <p>{item?.size ?? 0}</p>
                    <p>{item?.length ?? 0} </p>
                    <p>{item?.totalKg ?? 0} kg</p>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex items-center justify-between rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1.5 text-[11px] font-semibold text-emerald-700">
                <p>Total</p>
                <p>
                  {Number(totalSteelFt.toFixed(2))} ft / {Number(totalSteelKg.toFixed(2))} kg
                </p>
              </div>
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}
      {isSanitaryImageModalOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-3">
          <div className="w-full max-w-xl rounded-xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-gray-200 px-4 py-3">
              <h3 className="text-sm font-semibold text-gray-900">
                Approval Image
              </h3>
              <button
                type="button"
                onClick={() => setIsSanitaryImageModalOpen(false)}
                className="text-gray-500 hover:text-gray-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-[70vh] overflow-y-auto p-3">
              {reviewImageUrl ? (
                <img
                  src={reviewImageUrl}
                  alt="Approval proof"
                  className="w-full rounded-lg border border-gray-200 object-contain"
                />
              ) : (
                <p className="text-sm text-gray-500">No image available.</p>
              )}
            </div>
          </div>
        </div>
      )}
      {isStageQtyModalOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-3">
          <div className="w-full max-w-sm rounded-xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-gray-200 px-4 py-3">
              <h3 className="text-sm font-semibold text-gray-900">
                Stage-wise Quantity
              </h3>
              <button
                type="button"
                onClick={() => setIsStageQtyModalOpen(false)}
                className="text-gray-500 hover:text-gray-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-[70vh] overflow-y-auto p-3">
              <div className="space-y-1.5">
                {Array.from(
                  new Set([
                    ...stageWiseQtyEntries.map(([stageName]) => stageName),
                    ...Object.keys(extraStageWiseQtyRaw || {}),
                  ]),
                ).map((stageName) => {
                  const requested = Number(stageWiseQtyRaw?.[stageName] || 0);
                  const extra = Number(
                    extraStageWiseQtyRaw?.[stageName] || 0,
                  );
                  return (
                    <div
                      key={stageName}
                      className="rounded-md border border-gray-200 bg-gray-50 px-2 py-1.5 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-gray-700">
                          {stageName}
                        </span>
                        <span className="font-semibold text-gray-900">
                          {requested + extra}
                        </span>
                      </div>
                      <div className="mt-0.5 flex flex-wrap gap-2 text-[10px] text-gray-500">
                        <span>Requested: {requested}</span>
                        {extra > 0 ? (
                          <span className="font-semibold text-amber-700">
                            Extra: {extra}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
                <div className="mt-2 space-y-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1.5 text-xs font-semibold text-emerald-700">
                  <div>
                    Total Requested:{" "}
                    {totalRequestedQtyFromStages || formData?.qty || 0}
                  </div>
                  {liveExtraQty > 0 ? (
                    <div className="text-amber-800">
                      Extra purchased: {liveExtraQty}
                    </div>
                  ) : null}
                  {Number(getReleasedQty(formData) || 0) > 0 ? (
                    <div>
                      Purchased / released: {getReleasedQty(formData) || 0}
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default StepContent;
