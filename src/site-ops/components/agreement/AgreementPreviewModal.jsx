import React, { useMemo, useState, useEffect } from "react";
import * as XLSX from "xlsx";
import { Download, FileText, Printer, RotateCcw, X, ZoomIn, ZoomOut } from "lucide-react";

export const AgreementPreviewModal = ({
  open,
  file,
  dataUrl,
  zoom,
  isDragging,
  previewScrollRef,
  onClose,
  onDownload,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  onWheelZoom,
  onMouseDown,
  onMouseMove,
  onMouseUpOrLeave,
}) => {
  const [sheetPreview, setSheetPreview] = useState([]);
  const [sheetError, setSheetError] = useState("");
  const [pdfObjectUrl, setPdfObjectUrl] = useState("");
  const [isMobileViewport, setIsMobileViewport] = useState(false);
  const fileName = String(file?.fileName || "Agreement file");

  const mimeType = String(file?.mimeType || "").toLowerCase();
  const isPdfFile =
    mimeType === "application/pdf" ||
    String(fileName).toLowerCase().endsWith(".pdf");

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const mediaQuery = window.matchMedia("(max-width: 640px)");
    const updateViewport = () => setIsMobileViewport(mediaQuery.matches);
    updateViewport();
    if (typeof mediaQuery.addEventListener === "function") {
      mediaQuery.addEventListener("change", updateViewport);
      return () => mediaQuery.removeEventListener("change", updateViewport);
    }
    mediaQuery.addListener(updateViewport);
    return () => mediaQuery.removeListener(updateViewport);
  }, []);

  useEffect(() => {
    if (!open || !isPdfFile) {
      setPdfObjectUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return "";
      });
      return undefined;
    }

    // Already have blob:/http preview from uploads fetch — nothing else to build
    if (
      (typeof dataUrl === "string" &&
        (dataUrl.startsWith("blob:") || dataUrl.startsWith("http"))) ||
      file?.previewObjectUrl ||
      file?.fileUrl
    ) {
      setPdfObjectUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return "";
      });
      return undefined;
    }

    // Legacy PDFs still stored as base64 in DB
    if (!file?.data) {
      setPdfObjectUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return "";
      });
      return undefined;
    }

    try {
      const binary = atob(file.data);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) {
        bytes[i] = binary.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: "application/pdf" });
      const objectUrl = URL.createObjectURL(blob);
      setPdfObjectUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return objectUrl;
      });
      return () => URL.revokeObjectURL(objectUrl);
    } catch {
      setPdfObjectUrl("");
      return undefined;
    }
  }, [open, isPdfFile, file?.data, file?.fileUrl, file?.previewObjectUrl, dataUrl]);

  const pdfPreviewSrc = useMemo(() => {
    if (!isPdfFile) return dataUrl;
    // Prefer blob object URL (from uploads fetch), then http uploads URL, then legacy base64 blob
    const baseSrc =
      (dataUrl?.startsWith("blob:") ? dataUrl : "") ||
      file?.previewObjectUrl ||
      pdfObjectUrl ||
      (dataUrl?.startsWith("http") ? dataUrl : "") ||
      file?.fileUrl ||
      dataUrl;
    if (!baseSrc) return "";
    // Fit PDF to screen width on mobile so it is not overly zoomed in.
    const pdfViewerOptions = isMobileViewport
      ? "toolbar=0&navpanes=0&scrollbar=1&view=FitH&zoom=page-width"
      : "toolbar=0&navpanes=0&scrollbar=1";
    return `${baseSrc}#${pdfViewerOptions}`;
  }, [dataUrl, isPdfFile, pdfObjectUrl, file?.previewObjectUrl, file?.fileUrl, isMobileViewport]);

  const isSpreadsheetFile = useMemo(() => {
    const currentFileName = String(file?.fileName || "").toLowerCase();
    return (
      mimeType.includes("spreadsheetml") ||
      mimeType.includes("ms-excel") ||
      currentFileName.endsWith(".xlsx") ||
      currentFileName.endsWith(".xls")
    );
  }, [file, mimeType]);

  useEffect(() => {
    if (!isSpreadsheetFile) {
      setSheetPreview([]);
      setSheetError("");
      return undefined;
    }

    let cancelled = false;

    const loadSheet = async () => {
      try {
        let bytes = null;
        if (file?.previewObjectUrl || (dataUrl && dataUrl.startsWith("blob:"))) {
          const response = await fetch(file?.previewObjectUrl || dataUrl);
          const buffer = await response.arrayBuffer();
          bytes = new Uint8Array(buffer);
        } else if (file?.data) {
          const binary = atob(file.data);
          bytes = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i += 1) {
            bytes[i] = binary.charCodeAt(i);
          }
        }

        if (!bytes || cancelled) {
          if (!cancelled && !file?.previewObjectUrl && !file?.data) {
            setSheetPreview([]);
            setSheetError("");
          }
          return;
        }

        const workbook = XLSX.read(bytes, { type: "array" });
        const firstSheetName = workbook.SheetNames?.[0];
        if (!firstSheetName) {
          if (!cancelled) {
            setSheetError("No sheets found in this file.");
            setSheetPreview([]);
          }
          return;
        }
        const rows = XLSX.utils.sheet_to_json(workbook.Sheets[firstSheetName], {
          header: 1,
          defval: "",
        });
        if (!cancelled) {
          setSheetPreview(Array.isArray(rows) ? rows.slice(0, 100) : []);
          setSheetError("");
        }
      } catch (error) {
        if (!cancelled) {
          setSheetPreview([]);
          setSheetError("Unable to preview Excel file.");
        }
      }
    };

    loadSheet();
    return () => {
      cancelled = true;
    };
  }, [file, isSpreadsheetFile, dataUrl, file?.previewObjectUrl, file?.data]);

  const handlePdfPrint = () => {
    if (typeof window === "undefined" || !dataUrl) return;
    const printWindow = window.open(dataUrl, "_blank", "noopener,noreferrer");
    if (!printWindow) return;
    printWindow.focus();
    setTimeout(() => {
      printWindow.print();
    }, 400);
  };

  // PDFs are stored on disk (filePath/fileUrl) with empty base64 `data`
  const hasPreviewSource = Boolean(
    file?.data ||
      file?.fileUrl ||
      file?.filePath ||
      file?.previewObjectUrl ||
      dataUrl,
  );

  if (!open || !file || !hasPreviewSource) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm">
      <div className="h-screen w-screen rounded-none bg-slate-100 shadow-2xl">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-200 bg-white/95 px-3 py-1.5 shadow-sm sm:px-4">
          <div className="min-w-0">
            <p className="flex items-center gap-1 text-xs font-medium text-slate-900 sm:text-sm">
              <FileText className="h-3.5 w-3.5 text-slate-500" />
              <span className="truncate">{fileName}</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-1">
            {mimeType.startsWith("image/") && (
              <>
                <button
                  type="button"
                  onClick={onZoomOut}
                  title="Zoom Out"
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-1.5 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-50"
                >
                  <ZoomOut className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={onZoomIn}
                  title="Zoom In"
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-1.5 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-50"
                >
                  <ZoomIn className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={onResetZoom}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-1.5 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-50"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset
                </button>
                <span className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-1 text-[11px] font-semibold text-slate-600">
                  {Math.round(zoom * 100)}%
                </span>
              </>
            )}
            {/* Print / Download hidden for PDF, Excel, and other file previews
            {isPdfFile && (
              <button
                type="button"
                onClick={handlePdfPrint}
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                <Printer className="h-3 w-3" />
                Print
              </button>
            )}
            <button
              type="button"
              onClick={onDownload}
              className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2 py-1 text-[11px] font-medium text-white transition-colors hover:bg-slate-700"
            >
              <Download className="h-3 w-3" />
              Download
            </button>
            */}
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-50"
            >
              <X className="h-3 w-3" />
              Close
            </button>
          </div>
        </div>
        <div className="h-[calc(100vh-58px)] overflow-auto p-0">
          {mimeType.startsWith("image/") && (
            <div
              ref={previewScrollRef}
              className={`flex min-h-full w-full items-start justify-center overflow-auto ${
                zoom > 1 ? (isDragging ? "cursor-grabbing" : "cursor-grab") : "cursor-default"
              }`}
              onWheel={onWheelZoom}
              onMouseDown={onMouseDown}
              onMouseMove={onMouseMove}
              onMouseUp={onMouseUpOrLeave}
              onMouseLeave={onMouseUpOrLeave}
            >
              <div className="flex justify-center" style={{ transform: `scale(${zoom})`, transformOrigin: "top center" }}>
                <img
                  src={dataUrl}
                  alt="Agreement preview"
                  className="max-h-[calc(85vh-110px)] max-w-full border border-slate-200 bg-white object-contain shadow-sm"
                />
              </div>
            </div>
          )}
          {isPdfFile && (
            <div className="h-full w-full overflow-hidden bg-white">
              {pdfPreviewSrc ? (
                <iframe
                  key={pdfPreviewSrc}
                  src={pdfPreviewSrc}
                  title="Agreement preview"
                  className="h-full w-full border-0"
                />
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-slate-600">
                  Loading PDF…
                </div>
              )}
            </div>
          )}
          {isSpreadsheetFile && (
            <div className="overflow-auto rounded-xl border border-slate-200 bg-white shadow-sm">
              {sheetError ? (
                <div className="p-4 text-sm text-red-600">{sheetError}</div>
              ) : sheetPreview.length > 0 ? (
                <table className="min-w-full border-collapse text-xs">
                  <tbody>
                    {sheetPreview.map((row, rowIdx) => (
                      <tr key={`row-${rowIdx}`} className="border-b border-slate-100">
                        {row.map((cell, colIdx) => (
                          <td
                            key={`cell-${rowIdx}-${colIdx}`}
                            className="max-w-[160px] border-r border-slate-100 px-2 py-1 text-[11px] text-slate-700 sm:max-w-[220px] sm:text-xs"
                          >
                            {String(cell ?? "")}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div className="p-4 text-sm text-slate-600">No data to preview.</div>
              )}
            </div>
          )}
          {mimeType.startsWith("text/") && (
            <iframe
              src={dataUrl}
              title="Agreement preview"
              className="h-full w-full rounded-md border border-slate-200"
            />
          )}
          {!mimeType.startsWith("image/") &&
            !isPdfFile &&
            !isSpreadsheetFile &&
            !mimeType.startsWith("text/") && (
              <div className="flex h-full items-center justify-center">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-center">
                  <p className="text-sm text-slate-700">
                    Preview is not available for this file type.
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Use Download to open this agreement file.
                  </p>
                </div>
              </div>
            )}
        </div>
      </div>
    </div>
  );
};
