import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  createOrUpdateAgreementData,
  deleteAgreementFileBySiteId,
  getAgreementDataBySiteId,
  getAgreementFileUrl,
} from "../api/agreementData";
import { useLiveTableUpdates } from "./useLiveTableUpdates";


const WEBP_QUALITY = 0.75;
const MAX_IMAGE_DIMENSION = 1920;
const MAX_ZOOM_LEVEL = 8;
const MAX_AGREEMENT_FILE_BYTES = 20 * 1024 * 1024; // 20MB

const isPdfAgreementFile = (file) => {
  const mime = String(file?.mimeType || "").toLowerCase();
  const name = String(file?.fileName || "").toLowerCase();
  return mime === "application/pdf" || name.endsWith(".pdf");
};

/** Prefer backend fileUrl; fall back to authenticated content endpoint for DB-stored files. */
const resolveAgreementFileUrl = (file) => {
  const fromApi = String(file?.fileUrl || "").trim();
  if (fromApi) return fromApi;
  const id = Number(file?.id);
  if (Number.isFinite(id) && id > 0) return getAgreementFileUrl(id);
  return "";
};

const isDiskPublicUrl = (url) => {
  const value = String(url || "");
  return Boolean(value) && !value.includes("/agreementData/file/");
};

export const useAgreementLifecycle = ({
  siteId,
  token,
  enabled = true,
  canUpload = false,
  canDelete = false,
}) => {
  const shouldLoad =
    enabled && Number.isFinite(siteId) && siteId > 0;

  const [files, setFiles] = useState([]);
  const [selectedFile, setSelectedFile] = useState(null);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(shouldLoad);
  const [isUploading, setIsUploading] = useState(false);
  const loadedForSiteRef = useRef(null);
  const resetPollingRef = useRef(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);
  const [pendingDeleteFile, setPendingDeleteFile] = useState(null);
  const [zoom, setZoom] = useState(1);
  const [isDragging, setIsDragging] = useState(false);
  const previewScrollRef = useRef(null);
  const dragStartRef = useRef({ x: 0, y: 0, left: 0, top: 0 });

  useLayoutEffect(() => {
    if (!shouldLoad) {
      setIsLoading(false);
      return;
    }
    if (loadedForSiteRef.current !== siteId) {
      setIsLoading(true);
    }
  }, [shouldLoad, siteId]);

  const loadFiles = useCallback(
    async (options = {}) => {
      const { silent = false } = options;
      if (!enabled) {
        setIsLoading(false);
        loadedForSiteRef.current = null;
        return;
      }
      if (!Number.isFinite(siteId) || siteId <= 0) {
        setIsLoading(false);
        return;
      }
      if (!silent && loadedForSiteRef.current !== siteId) {
        setIsLoading(true);
      }
      try {
        const res = await getAgreementDataBySiteId(siteId, token);
        const incomingAgreements = Array.isArray(res?.data?.agreements)
          ? res.data.agreements
          : res?.data?.agreement && typeof res.data.agreement === "object"
            ? [res.data.agreement]
            : [];
        setFiles(
          incomingAgreements.map((item) => {
            const mapped = {
              id: Number(item.id) || undefined,
              fileName: String(item.fileName || "").trim(),
              mimeType: String(item.mimeType || "application/octet-stream").trim(),
              size: Number(item.size) || 0,
              // List API is lean — no base64 payload
              data: "",
              filePath: String(item.filePath || "").trim(),
              fileUrl: String(item.fileUrl || "").trim(),
              hasData: Boolean(item.hasData),
              siteId: Number(item.siteId) || siteId || undefined,
              category:
                String(item.category || "agreement").trim().toLowerCase() ||
                "agreement",
              persisted: true,
            };
            mapped.fileUrl = resolveAgreementFileUrl(mapped) || mapped.fileUrl;
            return mapped;
          }),
        );
      } catch {
        setFiles([]);
      } finally {
        loadedForSiteRef.current = siteId;
        if (!silent) {
          setIsLoading(false);
        }
      }
    },
    [enabled, siteId, token],
  );

  useEffect(() => {
    loadFiles();
  }, [loadFiles]);

  const refreshAgreements = useCallback(
    (options = {}) => loadFiles(options),
    [loadFiles],
  );

  const agreementPostgresWatch = useMemo(() => {
    if (!Number.isFinite(siteId) || siteId <= 0) return [];
    const table =
      process.env.REACT_APP_SUPABASE_AGREEMENT_DATA_TABLE || "AgreementData";
    return [
      {
        schema: "public",
        table,
        filter: `siteId=eq.${siteId}`,
      },
    ];
  }, [siteId]);

  // Supabase Realtime (postgres_changes) + polling fallback — enable "AgreementData" in
  // Live updates via Socket.IO db:change events for AgreementData.
  useLiveTableUpdates({
    refresh: refreshAgreements,
    channelKey: `agreement-site-${siteId}`,
    postgresWatch: agreementPostgresWatch,
    tables: [],
    enabled: Boolean(enabled && Number.isFinite(siteId) && siteId > 0),
    dependencies: [enabled, siteId, token],
    resetPollingRef,
  });

  const convertFileToBase64 = (file) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || "");
        const base64Data = result.includes(",") ? result.split(",")[1] : "";
        resolve(base64Data);
      };
      reader.onerror = () => reject(new Error("Failed to read agreement file"));
      reader.readAsDataURL(file);
    });

  const convertBlobToBase64 = (blob) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || "");
        const base64Data = result.includes(",") ? result.split(",")[1] : "";
        resolve(base64Data);
      };
      reader.onerror = () => reject(new Error("Failed to read compressed agreement file"));
      reader.readAsDataURL(blob);
    });

  const loadImageElement = (file) =>
    new Promise((resolve, reject) => {
      const objectUrl = URL.createObjectURL(file);
      const image = new Image();
      image.onload = () => {
        URL.revokeObjectURL(objectUrl);
        resolve(image);
      };
      image.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        reject(new Error("Failed to load image for compression"));
      };
      image.src = objectUrl;
    });

  const compressImageToWebP = async (file) => {
    const image = await loadImageElement(file);
    const width = image.naturalWidth || image.width;
    const height = image.naturalHeight || image.height;
    const scale = Math.min(1, MAX_IMAGE_DIMENSION / Math.max(width, height));
    const targetWidth = Math.max(1, Math.round(width * scale));
    const targetHeight = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("Failed to initialize image compression canvas");
    }
    context.drawImage(image, 0, 0, targetWidth, targetHeight);

    const webpBlob = await new Promise((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new Error("Failed to compress image"));
            return;
          }
          resolve(blob);
        },
        "image/webp",
        WEBP_QUALITY
      );
    });

    return webpBlob;
  };
   // old upload fuction
  // const uploadFiles = async (fileList) => {
  //   if (!canUpload) return;
  //   const selectedFiles = Array.from(fileList || []);
  //   if (selectedFiles.length === 0) return;
  //   try {
  //     setError("");
  //     setIsUploading(true);
  //     const converted = [];
  //     for (const file of selectedFiles) {
  //       const isImageFile = String(file.type || "").toLowerCase().startsWith("image/");
  //       const baseName = String(file.name || "agreement-image").replace(/\.[^/.]+$/, "");
  //       const processedFileName = isImageFile ? `${baseName}.webp` : file.name;
  //       const processedMimeType = isImageFile ? "image/webp" : file.type || "application/octet-stream";
  //       const processedBlob = isImageFile ? await compressImageToWebP(file) : null;
  //       const base64Data = processedBlob
  //         ? await convertBlobToBase64(processedBlob)
  //         : await convertFileToBase64(file);
  //       if (!base64Data) continue;
  //       converted.push({
  //         fileName: processedFileName,
  //         mimeType: processedMimeType,
  //         size: processedBlob?.size || file.size || 0,
  //         data: base64Data,
  //       });
  //     }
  //     if (converted.length === 0) return;
  //     await createOrUpdateAgreementData(
  //       {
  //         siteId,
  //         agreements: converted,
  //       },
  //       token
  //     );
  //     await loadFiles();
  //   } catch (err) {
  //     setError("Unable to read selected file. Please try again.");
  //   } finally {
  //     setIsUploading(false);
  //   }
  // };

  const uploadFiles = async (fileList, category = "agreement") => {
    if (!canUpload) return;
  
    const selectedFiles = Array.from(fileList || []);
  
    if (selectedFiles.length === 0) return;
  
    try {
      setError("");
      setIsUploading(true);
  
      const converted = [];
  
      for (const file of selectedFiles) {
        const originalSize = Number(file?.size) || 0;
        if (originalSize > MAX_AGREEMENT_FILE_BYTES) {
          setError(
            `"${file.name}" exceeds 20MB. Please upload a smaller file.`,
          );
          continue;
        }

        const isImageFile = String(file.type || "")
          .toLowerCase()
          .startsWith("image/");
  
        const baseName = String(file.name || "agreement-image").replace(
          /\.[^/.]+$/,
          ""
        );
  
        const processedFileName = isImageFile
          ? `${baseName}.webp`
          : file.name;
  
        const processedMimeType = isImageFile
          ? "image/webp"
          : file.type || "application/octet-stream";
  
        const processedBlob = isImageFile
          ? await compressImageToWebP(file)
          : null;
  
        const base64Data = processedBlob
          ? await convertBlobToBase64(processedBlob)
          : await convertFileToBase64(file);
  
        if (!base64Data) continue;
  
        converted.push({
          fileName: processedFileName,
          mimeType: processedMimeType,
          size: processedBlob?.size || file.size || 0,
          data: base64Data,
          category: category,
        });
      }
  
      if (converted.length === 0) return;
  
      await createOrUpdateAgreementData(
        {
          siteId,
          agreements: converted,
        },
        token
      );
  
      await loadFiles();
    } catch (err) {
      setError("Unable to read selected file. Please try again.");
    } finally {
      setIsUploading(false);
    }
  };

  const requestDelete = (file) => {
    if (!canDelete) return;
    setPendingDeleteFile(file);
    setIsDeleteConfirmOpen(true);
  };

  const confirmDelete = async () => {
    if (!canDelete) return;
    if (!pendingDeleteFile?.id) return;
    if (!Number.isFinite(siteId) || siteId <= 0) return;

    setIsDeleting(true);
    await deleteAgreementFileBySiteId(
      siteId,
      pendingDeleteFile.id,
      token,
      pendingDeleteFile.fileName
    );
    setFiles((prev) => prev.filter((item) => item.id !== pendingDeleteFile.id));
    if (selectedFile?.id === pendingDeleteFile.id) {
      setSelectedFile(null);
      setIsPreviewOpen(false);
    }
    setPendingDeleteFile(null);
    setIsDeleteConfirmOpen(false);
    setIsDeleting(false);
  };

  const openPreview = async (file) => {
    const resolvedUrl = resolveAgreementFileUrl(file);
    const next = {
      ...file,
      fileUrl: resolvedUrl || file.fileUrl || "",
      // ensure PDF mime so modal treats it as PDF even if DB mime is empty
      mimeType: isPdfAgreementFile(file)
        ? "application/pdf"
        : file.mimeType || "application/octet-stream",
    };

    // Open modal immediately — content loads in background (list API has no base64)
    if (selectedFile?.previewObjectUrl) {
      URL.revokeObjectURL(selectedFile.previewObjectUrl);
    }
    setSelectedFile(next);
    setIsPreviewOpen(true);
    setError("");

    if (!next.fileUrl) return;

    try {
      const needsAuth = !isDiskPublicUrl(next.fileUrl);
      const response = await fetch(next.fileUrl, {
        headers: needsAuth ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!response.ok) throw new Error("File fetch failed");
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(
        isPdfAgreementFile(next)
          ? new Blob([blob], { type: "application/pdf" })
          : blob,
      );
      setSelectedFile((prev) => {
        if (!prev || prev.id !== next.id) {
          URL.revokeObjectURL(objectUrl);
          return prev;
        }
        if (prev.previewObjectUrl) URL.revokeObjectURL(prev.previewObjectUrl);
        return { ...prev, previewObjectUrl: objectUrl };
      });
    } catch (err) {
      console.error("Agreement preview failed:", err);
      setError("Unable to load file from backend.");
    }
  };

  const closePreview = () => {
    setSelectedFile((prev) => {
      if (prev?.previewObjectUrl) URL.revokeObjectURL(prev.previewObjectUrl);
      return prev;
    });
    setIsPreviewOpen(false);
  };

  const downloadFile = async (file = selectedFile) => {
    if (!file) return;

    const contentUrl = resolveAgreementFileUrl(file);

    // Public disk URL (PDF uploads) → direct download
    if (contentUrl && isDiskPublicUrl(contentUrl)) {
      const link = document.createElement("a");
      link.href = contentUrl;
      link.download = file.fileName || "agreement-file";
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      return;
    }

    // Auth content endpoint or already-fetched preview blob
    try {
      let objectUrl = file.previewObjectUrl || "";
      let shouldRevoke = false;
      if (!objectUrl && contentUrl) {
        const response = await fetch(contentUrl, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok) throw new Error("Download failed");
        const blob = await response.blob();
        objectUrl = URL.createObjectURL(blob);
        shouldRevoke = true;
      }
      if (!objectUrl && file?.data) {
        const byteCharacters = atob(file.data);
        const byteNumbers = new Array(byteCharacters.length);
        for (let i = 0; i < byteCharacters.length; i += 1) {
          byteNumbers[i] = byteCharacters.charCodeAt(i);
        }
        const byteArray = new Uint8Array(byteNumbers);
        objectUrl = URL.createObjectURL(
          new Blob([byteArray], {
            type: file.mimeType || "application/octet-stream",
          }),
        );
        shouldRevoke = true;
      }
      if (!objectUrl) return;
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = file.fileName || "agreement-file";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      if (shouldRevoke) URL.revokeObjectURL(objectUrl);
    } catch (err) {
      console.error("Agreement download failed:", err);
      setError("Unable to download file.");
    }
  };

  const dataUrl = useMemo(() => {
    if (!selectedFile) return "";
    if (selectedFile.previewObjectUrl) return selectedFile.previewObjectUrl;
    const resolved = resolveAgreementFileUrl(selectedFile);
    if (resolved && isDiskPublicUrl(resolved)) return resolved;
    if (selectedFile?.data) {
      const mimeType = selectedFile.mimeType || "application/octet-stream";
      return `data:${mimeType};base64,${selectedFile.data}`;
    }
    return "";
  }, [selectedFile]);

  useEffect(() => {
    if (isPreviewOpen) {
      setZoom(1);
      setIsDragging(false);
    }
  }, [isPreviewOpen, selectedFile]);

  const zoomIn = () => setZoom((prev) => Math.min(prev + 0.25, MAX_ZOOM_LEVEL));
  const zoomOut = () => setZoom((prev) => Math.max(prev - 0.2, 0.5));
  const resetZoom = () => setZoom(1);

  const onWheelZoom = (event) => {
    event.preventDefault();
    if (event.deltaY < 0) {
      setZoom((prev) => Math.min(prev + 0.15, MAX_ZOOM_LEVEL));
    } else {
      setZoom((prev) => Math.max(prev - 0.1, 0.5));
    }
  };

  const onMouseDown = (event) => {
    if (zoom <= 1) return;
    if (event.button !== 0) return;
    const container = previewScrollRef.current;
    if (!container) return;
    setIsDragging(true);
    dragStartRef.current = {
      x: event.clientX,
      y: event.clientY,
      left: container.scrollLeft,
      top: container.scrollTop,
    };
  };

  const onMouseMove = (event) => {
    if (!isDragging) return;
    const container = previewScrollRef.current;
    if (!container) return;
    const deltaX = event.clientX - dragStartRef.current.x;
    const deltaY = event.clientY - dragStartRef.current.y;
    container.scrollLeft = dragStartRef.current.left - deltaX;
    container.scrollTop = dragStartRef.current.top - deltaY;
  };

  const onMouseUpOrLeave = () => {
    if (!isDragging) return;
    setIsDragging(false);
  };

  return {
    files,
    selectedFile,
    error,
    isLoading,
    isUploading,
    isDeleting,
    isPreviewOpen,
    isDeleteConfirmOpen,
    pendingDeleteFile,
    zoom,
    isDragging,
    previewScrollRef,
    dataUrl,
    loadFiles,
    refreshAgreements,
    resetPolling: () => resetPollingRef.current?.(),
    uploadFiles,
    requestDelete,
    confirmDelete,
    openPreview,
    closePreview,
    closeDeleteConfirm: () => setIsDeleteConfirmOpen(false),
    downloadFile,
    zoomIn,
    zoomOut,
    resetZoom,
    onWheelZoom,
    onMouseDown,
    onMouseMove,
    onMouseUpOrLeave,
  };
};
