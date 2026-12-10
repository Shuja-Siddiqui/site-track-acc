/** Re-export island toast shim so existing `../lib/toast` imports keep working. */
export {
  toast,
  notify,
  Bounce,
  TOAST_POSITION,
  formatToastMessage,
} from "../shims/toast";

import toastDefault from "../shims/toast";
export default toastDefault;
