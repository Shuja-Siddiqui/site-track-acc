import { Slide, toast as baseToast } from "react-toastify";

/** Kept for legacy call sites that still pass `transition: Bounce`. */
export { Slide as Bounce };

export const TOAST_POSITION = "top-right";

const BASE_OPTIONS = {
  position: TOAST_POSITION,
  autoClose: 4000,
  hideProgressBar: false,
  closeOnClick: true,
  pauseOnHover: true,
  draggable: false,
  newestOnTop: true,
  theme: "light",
  transition: Slide,
  className: "app-toast",
  bodyClassName: "app-toast__body",
  progressClassName: "app-toast__progress",
};

const SUCCESS_OPTIONS = {
  ...BASE_OPTIONS,
  autoClose: 3500,
  className: "app-toast app-toast--success",
};

const ERROR_OPTIONS = {
  ...BASE_OPTIONS,
  autoClose: 5000,
  className: "app-toast app-toast--error",
};

const INFO_OPTIONS = {
  ...BASE_OPTIONS,
  className: "app-toast app-toast--info",
};

const WARNING_OPTIONS = {
  ...BASE_OPTIONS,
  autoClose: 4500,
  className: "app-toast app-toast--warning",
};

function ensureSentence(text) {
  const trimmed = String(text || "").trim();
  if (!trimmed) return "Something went wrong. Please try again.";
  if (/[.!?]$/.test(trimmed)) return trimmed;
  return `${trimmed}.`;
}

export function formatToastMessage(message) {
  if (message == null) return "Something went wrong. Please try again.";
  if (typeof message !== "string") {
    if (message?.message && typeof message.message === "string") {
      return formatToastMessage(message.message);
    }
    return "Something went wrong. Please try again.";
  }
  const raw = message.trim();
  if (!raw) return "Something went wrong. Please try again.";
  return ensureSentence(raw);
}

function mergeOptions(defaults, options = {}) {
  const { position: _ignored, theme: _theme, transition: _transition, ...rest } =
    options || {};
  return {
    ...defaults,
    ...rest,
    position: TOAST_POSITION,
    theme: defaults.theme,
    transition: defaults.transition,
    className: defaults.className,
    bodyClassName: defaults.bodyClassName,
    progressClassName: defaults.progressClassName,
  };
}

function extractApiMessage(errorOrResponse) {
  if (!errorOrResponse) return null;
  if (typeof errorOrResponse === "string") return errorOrResponse;
  return (
    errorOrResponse?.response?.data?.message ||
    errorOrResponse?.data?.message ||
    errorOrResponse?.message ||
    null
  );
}

export const toast = {
  success(message, options) {
    return baseToast.success(
      formatToastMessage(message),
      mergeOptions(SUCCESS_OPTIONS, options),
    );
  },
  error(message, options) {
    return baseToast.error(
      formatToastMessage(message),
      mergeOptions(ERROR_OPTIONS, options),
    );
  },
  info(message, options) {
    return baseToast.info(
      formatToastMessage(message),
      mergeOptions(INFO_OPTIONS, options),
    );
  },
  warning(message, options) {
    return baseToast.warning(
      formatToastMessage(message),
      mergeOptions(WARNING_OPTIONS, options),
    );
  },
  fromError(error, fallback = "Something went wrong. Please try again.") {
    const msg = extractApiMessage(error) || fallback;
    return this.error(msg);
  },
  dismiss: baseToast.dismiss,
};

export const notify = toast;
export default toast;
