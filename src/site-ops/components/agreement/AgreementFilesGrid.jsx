import React from "react";
import { CloudUpload, FileImage, FileText, Trash2 } from "lucide-react";

export const AgreementFilesGrid = ({
  files,
  onOpen,
  onRequestDelete,
  canDelete,
  isDeleting,
  compactMobile = false,
  emptyMessage = "No agreement file uploaded",
  emptyDescription = "",
}) => {
  if (!Array.isArray(files) || files.length === 0) {
    return (
      <div className="mt-1 flex min-h-[220px] flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 px-6 py-10 text-center">
        <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--theme-color)]/15 text-[var(--theme-color)]">
          <CloudUpload className="h-7 w-7" />
        </div>
        <p className="text-sm font-bold text-slate-800">{emptyMessage}</p>
        {emptyDescription ? (
          <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-400">
            {emptyDescription}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="mt-3 grid w-full grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:items-start sm:gap-4">
      {files.map((file, index) => (
        <div key={`${file.fileName}-${index}`} className="relative">
          <button
            type="button"
            onClick={() => onOpen(file)}
            title={file.fileName}
            className={`group w-full rounded-lg border border-transparent text-center hover:border-slate-300 hover:bg-slate-50 sm:w-[110px] ${
              compactMobile ? "p-1 sm:p-2" : "p-2"
            }`}
          >
            <div
              className={`mx-auto flex items-center justify-center rounded-md border border-slate-200 bg-white text-blue-600 shadow-sm ${
                compactMobile
                  ? "h-[64px] w-[48px] sm:h-[84px] sm:w-[64px]"
                  : "h-[84px] w-[64px]"
              }`}
            >
              {String(file?.mimeType || "")
                .toLowerCase()
                .startsWith("image/") ? (
                <FileImage size={compactMobile ? 22 : 34} />
              ) : (
                <FileText size={compactMobile ? 22 : 34} />
              )}
            </div>
            <p
              className={`line-clamp-3 break-words font-medium text-slate-800 group-hover:text-[var(--theme-color)] ${
                compactMobile
                  ? "mt-1 text-[9px] leading-3 sm:mt-2 sm:text-xs sm:leading-4"
                  : "mt-2 text-xs leading-4"
              }`}
            >
              {file.fileName}
            </p>
          </button>
          {canDelete && (
            <button
              type="button"
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                onRequestDelete(file);
              }}
              className="absolute right-1 top-1 rounded-md bg-red-50 p-1.5 text-red-600 hover:bg-red-100"
              title="Delete agreement"
              disabled={isDeleting}
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      ))}
    </div>
  );
};
