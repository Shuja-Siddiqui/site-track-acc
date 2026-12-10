import React from "react";
import { Loader2 } from "lucide-react";

export const AgreementDeleteModal = ({ open, onCancel, onConfirm, isDeleting }) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30">
      <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
        <h4 className="text-lg font-semibold text-slate-900">Delete Agreement</h4>
        <p className="mt-2 text-sm text-slate-600">
          Are you sure you want to delete this agreement file?
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <button
            onClick={onCancel}
            className="rounded-md bg-slate-200 px-4 py-2 text-sm text-slate-700"
            disabled={isDeleting}
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            className="inline-flex items-center gap-2 rounded-md bg-red-600 px-4 py-2 text-sm text-white"
            disabled={isDeleting}
          >
            {isDeleting && <Loader2 className="h-4 w-4 animate-spin" />}
            {isDeleting ? "Deleting..." : "Delete"}
          </button>
        </div>
      </div>
    </div>
  );
};
