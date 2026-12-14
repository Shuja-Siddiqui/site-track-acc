import { useState, useRef, useEffect } from "react";
import { Check, ChevronLeft, ChevronRight, X } from "lucide-react";
import StepContent from "./StepContent";
import { updateRequest } from "../../api/request";
import { toast, Bounce } from "../../lib/toast";
import { useIsMobile } from "../../hooks/useIsMobile";
import { useTranslation } from "react-i18next";
import { useSelector } from "react-redux";
import {
  getStageFromRequest,
  getReleasedQty,
  getReceivedQty,
  getReReleasedQty,
  getReReceivedQty,
  getReceivedInGoodCondition,
  getReceivingIssueReason,
  hasReceivingReissueFlow,
  toStageArrayPayload,
} from "../../utils/materialRequestMapper";

const toStageModel = (stage) => ({
  status: String(stage?.status || "pending").toLowerCase(),
  user_id: stage?.userId || stage?.user_id || 0,
  user_name: stage?.user?.name || stage?.user_name || "",
  user_role: stage?.user?.role || stage?.user_role || "",
  comment: stage?.comment || "",
  forward_at: stage?.forwardAt || stage?.forward_at || null,
  received_at: stage?.receivedAt || stage?.received_at || null,
});

const StepperView = ({
  setIsRequestView,
  selectedViewRequest,
  setSelectedViewRequest,
  getAllRequests,
  remainingMaterial,
  stageMaterialData = null,
  openRequestsForRemaining = [],
  isContentLoading = false,
}) => {
  const currentUser = JSON.parse(localStorage.getItem("user"));
  const normalizedUserRole = String(
    currentUser?.data?.user?.role || currentUser?.role || "",
  )
    .toLowerCase()
    .trim();
  const isSupervisorRole =
    normalizedUserRole === "supervisor" ||
    normalizedUserRole === "site supervisor" ||
    normalizedUserRole === "super visor";
  const isQaRole = normalizedUserRole === "qa";
  const isAccountRole =
    normalizedUserRole === "account" || normalizedUserRole === "accountant";
  const isPurchaserRole = normalizedUserRole === "purchaser";
  const canOverrideReject =
    normalizedUserRole === "admin" ||
    normalizedUserRole === "super_admin" ||
    normalizedUserRole === "director" ||
    normalizedUserRole === "sr_engineer" ||
    normalizedUserRole === "sr engineer" ||
    normalizedUserRole === "site engineer" ||
    normalizedUserRole === "site_engineer";
  const [isLoading, setIsLoading] = useState();
  const [activeStep, setActiveStep] = useState(0);
  const [completedSteps, setCompletedSteps] = useState([]);
  const [uploadedImage, setUploadedImage] = useState(null);
  const [isRejectNoteModalOpen, setIsRejectNoteModalOpen] = useState(false);
  const [isRejectConfirmModalOpen, setIsRejectConfirmModalOpen] = useState(false);
  const [isApproveConfirmModalOpen, setIsApproveConfirmModalOpen] = useState(false);
  const [isOverageCommentModalOpen, setIsOverageCommentModalOpen] = useState(false);
  const [rejectNote, setRejectNote] = useState("");
  const [overageComment, setOverageComment] = useState("");
  const [isRejecting, setIsRejecting] = useState(false);
  const [isApproving, setIsApproving] = useState(false);
  const fileInputRef = useRef(null);
  const rejectHandlerRef = useRef(null);
  const approveHandlerRef = useRef(null);
  const validateBeforeApproveRef = useRef(null);
  const isMobile = useIsMobile();
  const { t } = useTranslation();
  const userList = useSelector((state) => state.user.list);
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
  const formatRole = (value) => {
    const normalized = String(value || "").trim().toLowerCase();
    if (normalized === "qa") return "QS";
    return String(value || "")
      .replace(/_/g, " ")
      .toLowerCase()
      .replace(/\b\w/g, (char) => char.toUpperCase());
  };
  const getUserRoleById = (id) => {
    const user = userList.find((u) => u.id === id);
    return user?.role ? formatRole(user.role) : null;
  };
  const getUserNameById = (id) => {
    const user = userList.find((u) => u.id === id);
    return user?.name || null;
  };

  const capitalize = (str) => str.charAt(0).toUpperCase() + str.slice(1);
  const supervisorDept = toStageModel(getStageFromRequest(selectedViewRequest, "SUPERVISOR"));
  const qaDept = toStageModel(getStageFromRequest(selectedViewRequest, "QA"));
  const accountDept = toStageModel(getStageFromRequest(selectedViewRequest, "ACCOUNT"));
  const purchaserDept = toStageModel(getStageFromRequest(selectedViewRequest, "PURCHASER"));
  const receivingDept = toStageModel(getStageFromRequest(selectedViewRequest, "RECEIVING"));
  const purchaserReissueDept = toStageModel(
    getStageFromRequest(selectedViewRequest, "PURCHASER_REISSUE"),
  );
  const receivingReissueDept = toStageModel(
    getStageFromRequest(selectedViewRequest, "RECEIVING_REISSUE"),
  );
  const releasedQty = getReleasedQty(selectedViewRequest);
  const receivedQty = getReceivedQty(selectedViewRequest);
  const reReleasedQty = getReReleasedQty(selectedViewRequest);
  const reReceivedQty = getReReceivedQty(selectedViewRequest);
  const showReissueSteps = hasReceivingReissueFlow(selectedViewRequest);
  const hasDirectDeliveryFulfillment = (
    Array.isArray(selectedViewRequest?.fulfillments)
      ? selectedViewRequest.fulfillments
      : []
  ).some(
    (f) =>
      String(f?.status || "posted").toLowerCase() === "posted" ||
      Boolean(f?.transactionId || f?.transaction_id),
  );

  const stepTitles = [
    formatRole(supervisorDept?.user_role) ||
      getUserRoleById(supervisorDept?.user_id) ||
      t("supervisors"),
    formatRole(qaDept?.user_role) ||
      getUserRoleById(qaDept?.user_id) ||
      (isMobile ? t("qa") : t("quality_assurance")),
    formatRole(accountDept?.user_role) || getUserRoleById(accountDept?.user_id) || t("account"),
    formatRole(purchaserDept?.user_role) ||
      getUserRoleById(purchaserDept?.user_id) ||
      t("purchase"),
    formatRole(receivingDept?.user_role) || getUserRoleById(receivingDept?.user_id) || t("receiving"),
    ...(showReissueSteps
      ? [
          formatRole(purchaserReissueDept?.user_role) ||
            getUserRoleById(purchaserReissueDept?.user_id) ||
            "Purchaser Reissue",
          formatRole(receivingReissueDept?.user_role) ||
            getUserRoleById(receivingReissueDept?.user_id) ||
            "Receiving Reissue",
        ]
      : []),
  ];
  const stepUserNames = [
    getUserNameById(supervisorDept?.user_id) || supervisorDept?.user_name || "Unassigned",
    getUserNameById(qaDept?.user_id) || qaDept?.user_name || "Unassigned",
    getUserNameById(accountDept?.user_id) || accountDept?.user_name || "Unassigned",
    getUserNameById(purchaserDept?.user_id) || purchaserDept?.user_name || "Unassigned",
    getUserNameById(receivingDept?.user_id) ||
      receivingDept?.user_name ||
      "Unassigned",
    ...(showReissueSteps
      ? [
          getUserNameById(purchaserReissueDept?.user_id) ||
            purchaserReissueDept?.user_name ||
            getUserNameById(purchaserDept?.user_id) ||
            "Unassigned",
          getUserNameById(receivingReissueDept?.user_id) ||
            receivingReissueDept?.user_name ||
            "Unassigned",
        ]
      : []),
  ];
  const stepRoles = [
    formatRole(supervisorDept?.user_role) || getUserRoleById(supervisorDept?.user_id) || "Supervisor",
    formatRole(qaDept?.user_role) || getUserRoleById(qaDept?.user_id) || "QS",
    formatRole(accountDept?.user_role) || getUserRoleById(accountDept?.user_id) || "Account",
    formatRole(purchaserDept?.user_role) || getUserRoleById(purchaserDept?.user_id) || "Purchaser",
    formatRole(receivingDept?.user_role) || getUserRoleById(receivingDept?.user_id) || "Receiving",
    ...(showReissueSteps
      ? [
          formatRole(purchaserReissueDept?.user_role) ||
            getUserRoleById(purchaserReissueDept?.user_id) ||
            "Purchaser",
          formatRole(receivingReissueDept?.user_role) ||
            getUserRoleById(receivingReissueDept?.user_id) ||
            "Receiving",
        ]
      : []),
  ];

  const blockedStatuses = ["pending", "cancel", "disapproved", "rejected"];

  const getSteps = () => [
    supervisorDept,
    qaDept,
    accountDept,
    purchaserDept,
    receivingDept,
    ...(showReissueSteps ? [purchaserReissueDept, receivingReissueDept] : []),
  ];

  const getNormalizedStatus = (value) => String(value || "").toLowerCase();

  const isApprovedStatus = (value) =>
    getNormalizedStatus(value) === "approved" || getNormalizedStatus(value) === "completed";

  const isRejectedStatus = (value) => getNormalizedStatus(value) === "rejected";

  const isPurchaserStepComplete = (purchaserStatus) =>
    isApprovedStatus(purchaserStatus) ||
    Number(releasedQty) > 0 ||
    hasDirectDeliveryFulfillment;

  const getCurrentStepIndex = (steps) => {
    // Supervisor step is treated as completed by default in view mode.
    // Start from QA so users land on the latest incomplete workflow step.
    for (let index = 1; index <= 2; index += 1) {
      const status = steps[index]?.status;
      if (isRejectedStatus(status) || !isApprovedStatus(status)) {
        return index;
      }
    }

    // Purchaser: approved stage, released qty, or linked Direct Delivery.
    if (!isPurchaserStepComplete(steps[3]?.status)) {
      return 3;
    }
    if (isRejectedStatus(steps[3]?.status)) {
      return 3;
    }

    const receivingStatus = getNormalizedStatus(steps[4]?.status);
    if (isRejectedStatus(steps[4]?.status) || receivingStatus === "issue") {
      if (showReissueSteps) {
        const rePurchaserApproved =
          isApprovedStatus(steps[5]?.status) || Number(reReleasedQty) > 0;
        if (!rePurchaserApproved) return 5;
        return 6;
      }
      return 4;
    }
    if (!isApprovedStatus(steps[4]?.status)) {
      return 4;
    }

    if (showReissueSteps) {
      const rePurchaserApproved =
        isApprovedStatus(steps[5]?.status) || Number(reReleasedQty) > 0;
      if (!rePurchaserApproved) return 5;
      if (!isApprovedStatus(steps[6]?.status)) return 6;
      return 6;
    }

    return 4;
  };

  const handleButtonClick = () => fileInputRef.current?.click();

  const handleImageUpload = (e) => {
    if (e.target.files?.[0]) setUploadedImage(e.target.files[0]);
  };

  const openApproveConfirm = () => {
    const steps = getSteps();
    for (let i = 1; i <= activeStep; i++) {
      const status = steps[i]?.status?.toLowerCase();
      if (blockedStatuses.includes(status) && i < activeStep) {
        toast.warning(`Step ${i + 1} is "${status}". Cannot proceed.`, {
          position: "top-right",
          autoClose: 4000,
          theme: "colored",
          transition: Bounce,
        });
        return;
      }
    }

    if (
      validateBeforeApproveRef.current &&
      !validateBeforeApproveRef.current()
    ) {
      return;
    }

    // Fresh approve path (no overage modal) — don't reuse a previous draft note.
    setOverageComment("");
    setIsApproveConfirmModalOpen(true);
  };

  const handleConfirmApprove = async () => {
    if (!approveHandlerRef.current) {
      toast.error("Unable to approve request right now");
      return;
    }
    setIsApproving(true);
    try {
      const commentForApprove = String(overageComment || "").trim() || undefined;
      const ok = await approveHandlerRef.current(commentForApprove);
      if (ok) {
        if (!completedSteps.includes(activeStep)) {
          setCompletedSteps((prev) => [...prev, activeStep]);
        }
        setIsApproveConfirmModalOpen(false);
        setOverageComment("");
        // Receiving-issue handoff opens Purchaser Reissue — keep modal open.
        if (ok === "keep_open") {
          return;
        }
        // Final receiving step: close view modal after successful approve.
        if (activeStep === stepTitles.length - 1) {
          setIsRequestView?.(false);
        }
      }
    } finally {
      setIsApproving(false);
    }
  };

  const handlePrevious = () => {
    if (activeStep > 0) setActiveStep((prev) => prev - 1);
  };
  // manage all steps
  useEffect(() => {
    const steps = getSteps();
    // Step 1 (Supervisor) is always considered approved/completed in UI.
    const completed = [0];

    // Complete supervisor/qa/account step-by-step until first non-approved stage.
    for (let index = 1; index <= 2; index += 1) {
      if (isApprovedStatus(steps[index]?.status)) {
        completed.push(index);
      } else {
        break;
      }
    }

    // Purchaser completion: released qty, approved stage, or Direct Delivery link.
    if (completed.includes(2) && isPurchaserStepComplete(steps[3]?.status)) {
      completed.push(3);
    }

    // Receiving completion: approved intake OR issue logged (moves to reissue).
    const released = Number(releasedQty || 0);
    const received = Number(receivedQty || 0);
    const receivingStatus = getNormalizedStatus(steps[4]?.status);
    if (
      completed.includes(3) &&
      (receivingStatus === "issue" ||
        (released > 0 && received >= released) ||
        isApprovedStatus(steps[4]?.status))
    ) {
      completed.push(4);
    }

    if (showReissueSteps && completed.includes(4)) {
      if (Number(reReleasedQty) > 0 || isApprovedStatus(steps[5]?.status)) {
        completed.push(5);
      }
      if (
        completed.includes(5) &&
        ((Number(reReleasedQty) > 0 &&
          Number(reReceivedQty) >= Number(reReleasedQty)) ||
          isApprovedStatus(steps[6]?.status))
      ) {
        completed.push(6);
      }
    }

    setCompletedSteps(completed);
    setActiveStep(getCurrentStepIndex(steps));
  }, [
    selectedViewRequest,
    releasedQty,
    receivedQty,
    reReleasedQty,
    reReceivedQty,
    showReissueSteps,
    hasDirectDeliveryFulfillment,
  ]);

  const getStatusColor = (status) => {
    const s = status?.toLowerCase();
    const colorMap = {
      approved: "bg-green-100 text-green-800 px-2",
      pending: "bg-yellow-100 text-yellow-800 px-2",
      rejected: "bg-red-100 text-red-800 px-2 ",
      processed: "bg-blue-100 text-blue-800 px-2",
      completed: "bg-[var(--theme-color)]/15 text-[var(--theme-color)] px-2",
      incomplete: " bg-orange-100 text-orange-500 px-2",
      low: "bg-yellow-100 px-4 text-yellow-800",
      medium: " bg-orange-100  text-orange-500",
      high: " bg-red-100 px-4 text-red-600",
    };
    return colorMap[s] || "bg-gray-100 text-gray-800 px-2";
  };
  // update call
  const updateRequestCall = async () => {
    setIsLoading(true);
    const token = localStorage.getItem("token");

    try {
      const updatedRequest = toStageArrayPayload({ ...selectedViewRequest });
      if (
        updatedRequest.releasedQty !== undefined &&
        updatedRequest.receivedQty !== undefined &&
        updatedRequest.releasedQty === updatedRequest.receivedQty
      ) {
        updatedRequest.status = "approved";
      } else {
        updatedRequest.status = "incomplete";
      }

      const res = await updateRequest(
        updatedRequest?.id,
        updatedRequest,
        token,
      );

      if (res.status === 200) {
        setSelectedViewRequest(res.data);
        setIsRequestView(false);
        getAllRequests();
        setIsLoading(false);
      }
    } catch (err) {
      console.error("Update failed:", err);
    }
  };

  const ChangeIndexInClickStep = (index) => {
    const normalized = (value) => String(value || "").toLowerCase();
    const approved = (value) =>
      normalized(value) === "approved" || normalized(value) === "completed";
    const isSanitaryRequest = String(
      selectedViewRequest?.product?.name ||
        getProductDetailsById(selectedViewRequest?.productId)?.name ||
        "",
    )
      .toLowerCase()
      .includes("sanitary");
    const qaApproved = approved(qaDept?.status);
    const acctApproved = approved(accountDept?.status);
    const purchaserApproved = approved(purchaserDept?.status);
    const hasReleasedQty = Number(releasedQty || 0) > 0;

    // Trying to go beyond QA (step 1) while QA isn't approved
    if (index > 1 && !qaApproved) {
      toast.error("Cannot proceed: QS step is not approved.", {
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
      setActiveStep(1);
      return;
    }

    // Trying to go beyond Accounts (step 2) while Accounts isn't approved
    if (index > 2 && !acctApproved) {
      toast.error("Cannot proceed: Accounts step is not approved.", {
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
      setActiveStep(2);
      return;
    }
    if (
      index > 3 &&
      !(
        isSanitaryRequest
          ? purchaserApproved || hasDirectDeliveryFulfillment
          : hasReleasedQty ||
            purchaserApproved ||
            hasDirectDeliveryFulfillment
      )
    ) {
      toast.error(
        isSanitaryRequest
          ? "Cannot proceed: Purchaser step is not approved."
          : "Cannot proceed: Released quantity is missing.",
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
      setActiveStep(3);
      return;
    }

    // Safe to go to selected step
    setActiveStep(index);
  };

  const steps = getSteps();
  const stepStatus = steps[activeStep]?.status?.toLowerCase();
  const productName =
    getProductDetailsById(selectedViewRequest?.productId)?.name || "-";
  const pipelineLabels = [
    "Supervisor Authorization",
    "QA Inspection",
    "Account Budget Sign-off",
    "Purchasing & PO Dispatch",
    "Site Logistics & Receiving",
    ...(showReissueSteps
      ? ["Purchaser Reissue", "Receiving Reissue"]
      : []),
  ];
  const isStepApproved = (index) => {
    if (index === 0) return true;
    if (index === 3) {
      return isPurchaserStepComplete(steps[3]?.status);
    }
    if (index === 4) {
      const status = getNormalizedStatus(steps[4]?.status);
      if (status === "issue") return true; // move workflow into reissue steps
      return isApprovedStatus(steps[4]?.status);
    }
    if (index === 5 && showReissueSteps) {
      return (
        isApprovedStatus(steps[5]?.status) || Number(reReleasedQty) > 0
      );
    }
    return isApprovedStatus(steps[index]?.status);
  };
  const isRequestFullyApproved =
    String(selectedViewRequest?.status || "").toLowerCase() === "approved" ||
    String(selectedViewRequest?.status || "").toLowerCase() === "completed";
  const isCurrentStepApproved =
    isStepApproved(activeStep) || isRequestFullyApproved;
  const isNextStepApproved =
    activeStep < stepTitles.length - 1 && isStepApproved(activeStep + 1);
  const receivingStatus = getNormalizedStatus(receivingDept?.status);
  const receivingHasLockedPurchase =
    Number(receivedQty || 0) > 0 ||
    receivingStatus === "approved" ||
    receivingStatus === "issue";
  // Each operational role may approve only their own step.
  // Override roles (admin / director / site engineer) can approve any pending step.
  const canApproveOwnStep =
    canOverrideReject ||
    (isSupervisorRole &&
      (activeStep === 0 ||
        activeStep === 4 ||
        (showReissueSteps && activeStep === 6))) ||
    (isQaRole && activeStep === 1) ||
    (isAccountRole && activeStep === 2) ||
    (isPurchaserRole &&
      (activeStep === 3 || (showReissueSteps && activeStep === 5)));
  // Keep Approve on purchaser step until receiving locks the released qty,
  // so purchaser can still update releasedQty and save.
  const showNavigateNextOnly =
    activeStep < stepTitles.length - 1 &&
    (isCurrentStepApproved || isNextStepApproved || isRequestFullyApproved) &&
    !(activeStep === 3 && !receivingHasLockedPurchase);
  // Keep approve/finalize button mounted; disable when role cannot act on this step
  // (avoids flash/hide when supervisor opens on QA step).
  const showApproveButton =
    activeStep < stepTitles.length - 1 &&
    !showNavigateNextOnly &&
    !isCurrentStepApproved &&
    !isRequestFullyApproved &&
    stepStatus !== "rejected";
  const isApproveEnabled =
    canApproveOwnStep && !isApproving && !isRejecting && !isContentLoading;
  const showFinalizeButton =
    activeStep === stepTitles.length - 1 &&
    !isCurrentStepApproved &&
    !isRequestFullyApproved &&
    stepStatus !== "rejected";
  const isFinalizeEnabled =
    canApproveOwnStep && !isApproving && !isRejecting && !isContentLoading;
  const showFinalizeDisabled =
    activeStep === stepTitles.length - 1 &&
    (isCurrentStepApproved || isRequestFullyApproved);
  const handleNavigateNextOnly = () => {
    if (activeStep < stepTitles.length - 1) {
      setActiveStep((prev) => prev + 1);
    }
  };
  const currentStepNumber = Math.min(activeStep + 1, stepTitles.length);
  const priorityKey = String(selectedViewRequest?.priority || "").toLowerCase();
  const statusKey = String(selectedViewRequest?.status || "").toLowerCase();
  const priorityBadgeClass =
    priorityKey === "high"
      ? "bg-rose-50 text-rose-700 border-rose-200/60"
      : priorityKey === "medium"
        ? "bg-amber-50 text-amber-700 border-amber-200/60"
        : "bg-slate-50 text-slate-600 border-slate-200";
  const statusBadgeClass =
    (activeStep === 1 || activeStep === 2) &&
    !(statusKey === "approved" || statusKey === "completed" || statusKey === "rejected")
      ? "bg-amber-50 text-amber-700 border-amber-200/60"
      : statusKey === "approved" || statusKey === "completed"
        ? "bg-emerald-50 text-emerald-700 border-emerald-200/60"
        : statusKey === "rejected"
          ? "bg-rose-50 text-rose-700 border-rose-200/60"
          : "bg-amber-50 text-amber-700 border-amber-200/60";
  const statusBadgeLabel =
    activeStep === 1 &&
    !(
      String(qaDept?.status || "").toLowerCase() === "approved" ||
      String(qaDept?.status || "").toLowerCase() === "rejected"
    )
      ? "Pending QA"
      : activeStep === 2 &&
          !(
            String(accountDept?.status || "").toLowerCase() === "approved" ||
            String(accountDept?.status || "").toLowerCase() === "rejected"
          )
        ? "Pending Account"
        : selectedViewRequest?.status || "pending";

  const isOwnRoleStep = (index) =>
    (isSupervisorRole &&
      (index === 0 || index === 4 || (showReissueSteps && index === 6))) ||
    (isQaRole && index === 1) ||
    (isAccountRole && index === 2) ||
    (isPurchaserRole &&
      (index === 3 || (showReissueSteps && index === 5)));

  const renderPipelineStep = (index, withConnector) => {
    const currentStepStatus = steps[index]?.status?.toLowerCase();
    const isRejected = currentStepStatus === "rejected";
    const isDone = completedSteps.includes(index);
    const isActive = index === activeStep;
    const isCurrentUserStep = isActive && isOwnRoleStep(index);
    const useCompactScrollLayout = stepTitles.length > 5;
    const statusLabel = isDone
      ? "Signed"
      : isRejected
        ? "Rejected"
        : isActive
          ? "In Review"
          : "Pending";
    const statusChipClass = isDone
      ? "text-emerald-700 bg-emerald-100/70"
      : isRejected
        ? "text-rose-700 bg-rose-100/70"
        : isActive
          ? "text-[var(--theme-color)] bg-[var(--theme-color)]/20 border border-[var(--theme-color)]/30"
          : "text-slate-500 bg-slate-100";

    return (
      <div
        key={`pipeline-${index}`}
        className={`relative flex items-center gap-2.5 rounded-xl px-2 py-1.5 transition-all duration-300 ${
          useCompactScrollLayout
            ? "min-h-[3.25rem] shrink-0"
            : "min-h-0 flex-1"
        } ${
          isCurrentUserStep
            ? "border-2 border-[var(--theme-color)] shadow-md"
            : isActive
              ? "border border-[var(--theme-color)] shadow-sm"
              : "border border-transparent"
        }`}
        style={
          isActive
            ? {
                backgroundColor: isCurrentUserStep
                  ? "color-mix(in srgb, var(--theme-color) 28%, white)"
                  : "color-mix(in srgb, var(--theme-color) 18%, white)",
              }
            : undefined
        }
      >
        {withConnector ? (
          <div
            className={`absolute left-[1.2rem] top-[calc(50%+0.85rem)] w-0.5 transition-colors duration-300 ${
              useCompactScrollLayout ? "bottom-[-0.85rem]" : "bottom-[-50%]"
            } ${isDone ? "bg-emerald-500" : "bg-slate-200"}`}
          />
        ) : null}
        <button
          type="button"
          onClick={() => ChangeIndexInClickStep(index)}
          className={`relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold shadow-sm transition-all duration-300 ${
            isDone && !isActive
              ? "bg-emerald-500 text-white ring-4 ring-emerald-50"
              : isRejected
                ? "bg-rose-500 text-white ring-4 ring-rose-50"
                : isActive
                  ? "animate-pulse bg-[var(--theme-color)] text-white ring-4 ring-[var(--theme-color)]/20 shadow-md"
                  : "border border-slate-200 bg-slate-100 text-slate-400"
          }`}
        >
          {isDone && !isActive ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : index + 1}
        </button>
        <button
          type="button"
          onClick={() => ChangeIndexInClickStep(index)}
          className={`flex min-w-0 flex-1 flex-col justify-center text-left leading-snug transition-opacity duration-300 ${
            !isDone && !isActive ? "opacity-75" : "opacity-100"
          }`}
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`text-xs font-bold transition-colors duration-300 ${
                isActive
                  ? "text-[var(--theme-color)]"
                  : isDone
                    ? "text-slate-900"
                    : "text-slate-700"
              }`}
            >
              {pipelineLabels[index]}
            </span>
            <span
              className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${statusChipClass}`}
            >
              {statusLabel}
            </span>
          </div>
          <span
            className={`mt-0.5 truncate text-[11px] ${
              isActive ? "font-semibold text-slate-700" : "font-medium text-slate-500"
            }`}
          >
            {isDone
              ? `Approved by ${stepUserNames[index]}`
              : isActive
                ? stepUserNames[index] === "Unassigned"
                  ? `Unassigned ${stepRoles[index]}`
                  : stepUserNames[index]
                : stepRoles[index]}
          </span>
          {isActive ? (
            <span className="mt-0.5 truncate text-[10px] font-medium text-amber-600">
              Awaiting specification check
            </span>
          ) : null}
        </button>
      </div>
    );
  };

  return (
    <div className="flex h-full min-h-0 w-full flex-col bg-white">
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
        {/* Mobile compact step pills */}
        <div className="shrink-0 border-b border-slate-100 px-3 pb-3 pt-3 md:hidden">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Pipeline
            </span>
            <span className="rounded-full border border-emerald-100 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-600">
              {currentStepNumber}/{stepTitles.length}
            </span>
          </div>
          <div className="flex gap-1.5 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {stepTitles.map((_, index) => {
              const currentStepStatus = steps[index]?.status?.toLowerCase();
              const isRejected = currentStepStatus === "rejected";
              const isDone = completedSteps.includes(index);
              const isActive = index === activeStep;
              const isCurrentUserStep = isActive && isOwnRoleStep(index);
              const userName = stepUserNames[index] || "Unassigned";
              const userLabel =
                index === 0
                  ? userName === "Unassigned"
                    ? "Created by —"
                    : `Created by ${userName}`
                  : isDone
                    ? userName === "Unassigned"
                      ? "Approved"
                      : `Approved by ${userName}`
                    : isActive
                      ? userName === "Unassigned"
                        ? `Unassigned ${stepRoles[index]}`
                        : userName
                      : stepRoles[index];
              return (
                <button
                  key={`mobile-pill-${index}`}
                  type="button"
                  onClick={() => ChangeIndexInClickStep(index)}
                  className={`inline-flex min-w-[7.5rem] shrink-0 flex-col items-start gap-0.5 rounded-xl border px-2.5 py-1.5 text-left transition-all duration-300 ${
                    isCurrentUserStep
                      ? "border-2 border-[var(--theme-color)] text-[var(--theme-color)] shadow-md"
                      : isActive
                        ? "border-[var(--theme-color)] text-[var(--theme-color)] shadow-sm"
                        : isDone
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                          : isRejected
                            ? "border-rose-200 bg-rose-50 text-rose-700"
                            : "border-slate-200 bg-white text-slate-500"
                  }`}
                  style={
                    isActive
                      ? {
                          backgroundColor: isCurrentUserStep
                            ? "color-mix(in srgb, var(--theme-color) 28%, white)"
                            : "color-mix(in srgb, var(--theme-color) 18%, white)",
                        }
                      : undefined
                  }
                >
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold">
                    <span
                      className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold ${
                        isActive
                          ? "bg-[var(--theme-color)] text-white"
                          : isDone
                            ? "bg-emerald-500 text-white"
                            : isRejected
                              ? "bg-rose-500 text-white"
                              : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {isDone && !isActive ? (
                        <Check className="h-3 w-3" strokeWidth={3} />
                      ) : (
                        index + 1
                      )}
                    </span>
                    <span className="max-w-[5.5rem] truncate">
                      {pipelineLabels[index]}
                    </span>
                  </span>
                  <span
                    className={`max-w-[7rem] truncate pl-6 text-[9px] font-medium ${
                      isActive
                        ? "text-slate-700"
                        : isDone
                          ? "text-emerald-600"
                          : "text-slate-400"
                    }`}
                  >
                    {userLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Desktop vertical pipeline — scroll when more than 5 steps (e.g. reissue) */}
        <aside className="hidden min-h-0 w-[34%] shrink-0 flex-col overflow-hidden border-r border-slate-100 px-3 py-3 md:flex">
          <div className="mb-2 flex shrink-0 items-center justify-between border-b border-slate-100 pb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Approval Pipeline
            </span>
            <span className="rounded-full border border-emerald-100 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-600">
              Step {currentStepNumber} of {stepTitles.length}
            </span>
          </div>
          <div
            className={`relative flex min-h-0 flex-1 flex-col gap-1 py-0.5 ${
              stepTitles.length > 5
                ? "justify-start overflow-y-auto overscroll-contain pr-1"
                : "justify-between overflow-hidden"
            }`}
          >
            {stepTitles.map((_, index) =>
              renderPipelineStep(index, index !== stepTitles.length - 1),
            )}
          </div>
        </aside>

        {/* Details column */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col space-y-3 overflow-y-auto p-3 md:space-y-4 md:p-5">
          <div className="flex shrink-0 flex-col justify-between gap-2 sm:flex-row sm:items-center sm:gap-3">
            <div className="min-w-0">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Material
              </span>
              {isContentLoading ? (
                <div className="mt-1 h-4 w-36 animate-pulse rounded bg-slate-200 sm:h-5 sm:w-48" />
              ) : (
                <h3 className="truncate text-sm font-extrabold tracking-tight text-slate-900 sm:text-base">
                  {productName}
                </h3>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              {isContentLoading ? (
                <>
                  <div className="h-6 w-20 animate-pulse rounded-full bg-slate-200" />
                  <div className="h-6 w-24 animate-pulse rounded-full bg-slate-200" />
                </>
              ) : (
                <>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold capitalize sm:px-2.5 sm:text-xs ${priorityBadgeClass}`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        priorityKey === "high"
                          ? "bg-rose-500"
                          : priorityKey === "medium"
                            ? "bg-amber-500"
                            : "bg-slate-400"
                      }`}
                    />
                    {selectedViewRequest?.priority
                      ? String(selectedViewRequest.priority)
                      : "Priority"}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold capitalize sm:px-2.5 sm:text-xs ${statusBadgeClass}`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        (activeStep === 1 || activeStep === 2) &&
                        !(
                          statusKey === "approved" ||
                          statusKey === "completed" ||
                          statusKey === "rejected"
                        )
                          ? "animate-pulse bg-amber-500"
                          : statusKey === "approved" || statusKey === "completed"
                            ? "bg-emerald-500"
                            : statusKey === "rejected"
                              ? "bg-rose-500"
                              : "bg-amber-500"
                      }`}
                    />
                    {statusBadgeLabel}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-col space-y-3 rounded-xl border border-slate-200/80 bg-slate-50/80 p-3 shadow-sm sm:space-y-3.5 sm:rounded-2xl sm:p-4">
            {isContentLoading ? (
              <div className="animate-pulse space-y-3.5" aria-hidden="true">
                {/* Attribution row */}
                <div className="flex items-center gap-3 rounded-xl border border-slate-200/60 bg-white/70 px-3.5 py-2.5">
                  <div className="h-8 w-8 shrink-0 rounded-full bg-slate-200" />
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <div className="h-3 w-32 rounded bg-slate-200" />
                      <div className="h-4 w-20 rounded bg-slate-100" />
                    </div>
                    <div className="h-2.5 w-40 rounded bg-slate-100" />
                  </div>
                </div>

                {/* Metric cards — matches Date and Time / Stage Name / Qty / Actual */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {[0, 1, 2, 3].map((i) => (
                    <div
                      key={i}
                      className="flex items-start gap-3 rounded-xl border border-slate-200/80 bg-white p-3 shadow-sm"
                    >
                      <div className="mt-0.5 h-7 w-7 shrink-0 rounded-lg bg-slate-200" />
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="h-2.5 w-24 rounded bg-slate-100" />
                        <div className="h-3.5 w-28 rounded bg-slate-200" />
                      </div>
                    </div>
                  ))}
                </div>

                {/* Inventory summary cards */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-100 bg-emerald-50/40 px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <div className="h-9 w-9 rounded-lg bg-emerald-100/80" />
                      <div className="h-3 w-24 rounded bg-slate-200/80" />
                    </div>
                    <div className="h-4 w-12 rounded bg-slate-200" />
                  </div>
                  <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <div className="h-9 w-9 rounded-lg bg-slate-200" />
                      <div className="h-3 w-28 rounded bg-slate-100" />
                    </div>
                    <div className="h-4 w-12 rounded bg-slate-200" />
                  </div>
                </div>
              </div>
            ) : (
              <StepContent
                activeStep={activeStep}
                setActiveStep={setActiveStep}
                request={selectedViewRequest}
                uploadedImage={uploadedImage}
                setUploadedImage={setUploadedImage}
                fileInputRef={fileInputRef}
                handleButtonClick={handleButtonClick}
                handleImageUpload={handleImageUpload}
                currentUser={currentUser?.data?.user ?? currentUser?.user ?? null}
                setSelectedViewRequest={setSelectedViewRequest}
                getAllRequests={getAllRequests}
                remainingMaterial={remainingMaterial}
                stageMaterialData={stageMaterialData}
                openRequestsForRemaining={openRequestsForRemaining}
                rejectHandlerRef={rejectHandlerRef}
                approveHandlerRef={approveHandlerRef}
                validateBeforeApproveRef={validateBeforeApproveRef}
                onOpenRejectModal={() => {
                  setRejectNote("");
                  setIsRejectNoteModalOpen(true);
                }}
                onOpenOverageCommentModal={() => {
                  setOverageComment("");
                  setIsOverageCommentModalOpen(true);
                }}
              />
            )}
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center justify-between gap-2 border-t border-slate-200 bg-white px-3 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] shadow-[0_-4px_12px_rgba(15,23,42,0.06)] sm:gap-2.5 sm:px-6 sm:py-3.5">
        <button
          type="button"
          onClick={handlePrevious}
          disabled={activeStep === 0 || isContentLoading}
          className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-2 text-[11px] font-semibold shadow-sm transition sm:gap-1.5 sm:px-3.5 sm:text-xs ${
            activeStep === 0
              ? "cursor-not-allowed border-slate-200 bg-white text-slate-400"
              : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
          }`}
        >
          <ChevronLeft className="h-3.5 w-3.5 text-slate-500" />
          <span className="sm:hidden">Prev</span>
          <span className="hidden sm:inline">
            {activeStep === 0 ? "Previous Request" : "Previous Step"}
          </span>
        </button>

        <div className="flex items-center gap-1.5 sm:gap-2.5">
          {!isSupervisorRole &&
          !isPurchaserRole &&
          !isCurrentStepApproved &&
          !isRequestFullyApproved &&
          ((isQaRole && activeStep === 1) ||
            (isAccountRole && activeStep === 2) ||
            (canOverrideReject && [1, 2].includes(activeStep))) &&
          stepStatus !== "rejected" ? (
            <button
              type="button"
              onClick={() => {
                setRejectNote("");
                setIsRejectConfirmModalOpen(false);
                setIsRejectNoteModalOpen(true);
              }}
              disabled={isRejecting || isApproving}
              className="rounded-xl border border-rose-200/60 bg-white px-2.5 py-2 text-[11px] font-semibold text-rose-600 shadow-sm transition hover:bg-rose-50 hover:text-rose-700 disabled:cursor-not-allowed disabled:opacity-60 sm:px-3.5 sm:text-xs"
            >
              <span className="sm:hidden">Reject Request</span>
              <span className="hidden sm:inline">Reject Request</span>
            </button>
          ) : null}
          {showNavigateNextOnly ? (
            <button
              type="button"
              onClick={handleNavigateNextOnly}
              className="inline-flex items-center gap-1 rounded-xl bg-[var(--theme-color)] px-3 py-2 text-[11px] font-bold text-white shadow-md transition hover:opacity-90 active:opacity-80 sm:gap-1.5 sm:px-5 sm:text-xs"
            >
              Next Step
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          ) : null}
          {showApproveButton ? (
            <button
              type="button"
              onClick={openApproveConfirm}
              disabled={!isApproveEnabled}
              title={
                !canApproveOwnStep
                  ? "You can only approve your own step"
                  : undefined
              }
              className="inline-flex items-center gap-1 rounded-xl bg-[var(--theme-color)] px-3 py-2 text-[11px] font-bold text-white shadow-md transition hover:opacity-90 active:opacity-80 disabled:cursor-not-allowed disabled:opacity-45 sm:gap-1.5 sm:px-5 sm:text-xs"
            >
              <span className="sm:hidden">Approve & Next Step</span>
              <span className="hidden sm:inline">Approve & Next Step</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          ) : null}
          {showFinalizeButton ? (
            <button
              type="button"
              onClick={openApproveConfirm}
              disabled={!isFinalizeEnabled}
              title={
                !canApproveOwnStep
                  ? "You can only approve your own step"
                  : undefined
              }
              className="inline-flex items-center gap-1 rounded-xl bg-[var(--theme-color)] px-3 py-2 text-[11px] font-bold text-white shadow-md transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 sm:gap-1.5 sm:px-5 sm:text-xs"
            >
              <span className="sm:hidden">Finalize & Receive</span>
              <span className="hidden sm:inline">Finalize & Receive</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          ) : null}
          {showFinalizeDisabled ? (
            <button
              type="button"
              disabled
              className="inline-flex cursor-not-allowed items-center gap-1 rounded-xl bg-[var(--theme-color)] px-3 py-2 text-[11px] font-bold text-white opacity-50 shadow-md sm:gap-1.5 sm:px-5 sm:text-xs"
            >
              Approved
              <Check className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>
      </div>

      {/* Purchaser overage comment modal */}
      {isOverageCommentModalOpen ? (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-4">
          <div
            className="absolute inset-0 bg-slate-900/50 backdrop-blur-[1px]"
            onClick={() => {
              if (isApproving) return;
              setIsOverageCommentModalOpen(false);
            }}
            aria-hidden
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="overage-comment-title"
            className="relative z-10 w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-4 py-3.5 sm:px-5">
              <div>
                <h3
                  id="overage-comment-title"
                  className="text-base font-semibold text-slate-900"
                >
                  Extra Quantity Comment
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Purchased quantity is greater than requested. Explain why the
                  extra quantity is required (e.g. supplier minimum).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsOverageCommentModalOpen(false)}
                disabled={isApproving}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="px-4 py-4 sm:px-5">
              <label
                htmlFor="overage-comment-input"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500"
              >
                Comment <span className="text-rose-500">*</span>
              </label>
              <textarea
                id="overage-comment-input"
                rows={4}
                value={overageComment}
                onChange={(e) => setOverageComment(e.target.value)}
                placeholder="e.g. Supplier minimum order is 50 units..."
                className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-800 outline-none ring-[var(--theme-color)]/30 placeholder:text-slate-400 focus:bg-white focus:ring-2"
                autoFocus
              />
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50 px-4 py-3 sm:px-5">
              <button
                type="button"
                onClick={() => setIsOverageCommentModalOpen(false)}
                disabled={isApproving}
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!String(overageComment || "").trim()) {
                    toast.warning("Please add a comment for the extra quantity", {
                      position: "top-right",
                      autoClose: 3000,
                      theme: "colored",
                      transition: Bounce,
                    });
                    return;
                  }
                  setIsOverageCommentModalOpen(false);
                  setIsApproveConfirmModalOpen(true);
                }}
                className="rounded-xl bg-[var(--theme-color)] px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:opacity-90"
              >
                Continue to Approve
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Reject note modal */}
      {isRejectNoteModalOpen ? (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-4">
          <div
            className="absolute inset-0 bg-slate-900/50 backdrop-blur-[1px]"
            onClick={() => {
              if (isRejecting) return;
              setIsRejectNoteModalOpen(false);
            }}
            aria-hidden
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="reject-note-title"
            className="relative z-10 w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-4 py-3.5 sm:px-5">
              <div>
                <h3
                  id="reject-note-title"
                  className="text-base font-semibold text-slate-900"
                >
                  Rejection Note
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Add a note explaining why this request is being rejected.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsRejectNoteModalOpen(false)}
                disabled={isRejecting}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="px-4 py-4 sm:px-5">
              <label
                htmlFor="reject-note-input"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500"
              >
                Note <span className="text-rose-500">*</span>
              </label>
              <textarea
                id="reject-note-input"
                rows={4}
                value={rejectNote}
                onChange={(e) => setRejectNote(e.target.value)}
                placeholder="Enter rejection reason..."
                className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-800 outline-none ring-[var(--theme-color)]/30 placeholder:text-slate-400 focus:bg-white focus:ring-2"
              />
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50 px-4 py-3 sm:px-5">
              <button
                type="button"
                onClick={() => setIsRejectNoteModalOpen(false)}
                disabled={isRejecting}
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!String(rejectNote || "").trim()) {
                    toast.warning("Please add a rejection note", {
                      position: "top-right",
                      autoClose: 3000,
                      theme: "colored",
                      transition: Bounce,
                    });
                    return;
                  }
                  setIsRejectNoteModalOpen(false);
                  setIsRejectConfirmModalOpen(true);
                }}
                className="rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-rose-700"
              >
                Continue
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Approve confirm modal */}
      {isApproveConfirmModalOpen ? (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-4">
          <div
            className="absolute inset-0 bg-slate-900/50 backdrop-blur-[1px]"
            onClick={() => {
              if (isApproving) return;
              setIsApproveConfirmModalOpen(false);
            }}
            aria-hidden
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="approve-confirm-title"
            className="relative z-10 w-full max-w-sm overflow-hidden rounded-2xl bg-white shadow-2xl"
          >
            <div className="px-5 py-5">
              <h3
                id="approve-confirm-title"
                className="text-base font-semibold text-slate-900"
              >
                Confirm Approval
              </h3>
              <p className="mt-2 text-sm text-slate-600">
                {activeStep === stepTitles.length - 1
                  ? "Are you sure you want to finalize and receive this material request?"
                  : "Are you sure you want to approve this step and move to the next one?"}
              </p>
              <p className="mt-2 text-xs font-medium text-slate-500">
                Current step: {pipelineLabels[activeStep] || stepTitles[activeStep]}
              </p>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50 px-4 py-3 sm:px-5">
              <button
                type="button"
                onClick={() => setIsApproveConfirmModalOpen(false)}
                disabled={isApproving}
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
              >
                No
              </button>
              <button
                type="button"
                onClick={handleConfirmApprove}
                disabled={isApproving}
                className="rounded-xl bg-[var(--theme-color)] px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isApproving ? "Approving..." : "Yes, Approve"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Reject confirm modal */}
      {isRejectConfirmModalOpen ? (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-4">
          <div
            className="absolute inset-0 bg-slate-900/50 backdrop-blur-[1px]"
            onClick={() => {
              if (isRejecting) return;
              setIsRejectConfirmModalOpen(false);
            }}
            aria-hidden
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="reject-confirm-title"
            className="relative z-10 w-full max-w-sm overflow-hidden rounded-2xl bg-white shadow-2xl"
          >
            <div className="px-5 py-5">
              <h3
                id="reject-confirm-title"
                className="text-base font-semibold text-slate-900"
              >
                Confirm Rejection
              </h3>
              <p className="mt-2 text-sm text-slate-600">
                Are you sure you want to reject this material request?
              </p>
              {String(rejectNote || "").trim() ? (
                <div className="mt-3 rounded-xl border border-rose-100 bg-rose-50/70 px-3 py-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-rose-500">
                    Note
                  </p>
                  <p className="mt-1 whitespace-pre-wrap text-xs text-slate-700">
                    {rejectNote.trim()}
                  </p>
                </div>
              ) : null}
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50 px-4 py-3 sm:px-5">
              <button
                type="button"
                onClick={() => {
                  setIsRejectConfirmModalOpen(false);
                  setIsRejectNoteModalOpen(true);
                }}
                disabled={isRejecting}
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
              >
                Back
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (!rejectHandlerRef.current) {
                    toast.error("Unable to reject request right now");
                    return;
                  }
                  setIsRejecting(true);
                  try {
                    const ok = await rejectHandlerRef.current(rejectNote);
                    if (ok) {
                      setIsRejectConfirmModalOpen(false);
                      setRejectNote("");
                    }
                  } finally {
                    setIsRejecting(false);
                  }
                }}
                disabled={isRejecting}
                className="rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isRejecting ? "Rejecting..." : "Yes, Reject"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};

export default StepperView;
