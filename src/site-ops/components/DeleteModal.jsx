import React from "react";
import { createPortal } from "react-dom";
import FormButton from "./material/MaterialForm/FormButton";
import { t } from "i18next";

export const DeleteModal = ({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  isLoading = false,
}) => {
  if (!isOpen || typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-black/50"
        onClick={isLoading ? undefined : onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        className="relative z-10 w-full max-w-sm rounded-lg bg-white p-4 shadow-lg"
      >
        <h2 className="mb-4 text-xl font-semibold">
          {title || t("confirm_delete")}
        </h2>
        <p className="mb-6 text-center text-sm">
          {message || t("confirm_delete_message")}
        </p>
        <div className="flex justify-end space-x-4">
          <FormButton
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={isLoading}
          >
            {t("cancel")}
          </FormButton>
          <FormButton
            type="button"
            variant="delete"
            onClick={onConfirm}
            disabled={isLoading}
          >
            {isLoading
              ? t("deleting", { defaultValue: "Deleting..." })
              : t("delete")}
          </FormButton>
        </div>
      </div>
    </div>,
    document.body,
  );
};
