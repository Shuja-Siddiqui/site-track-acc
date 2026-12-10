import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "../../lib/toast";
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  CloudUpload,
  Download,
  Eye,
  FileText,
  LayoutGrid,
  List,
  Loader2,
  Pencil,
  Trash2,
  X,
} from "lucide-react";
import {
  deleteDailyUpdatePhoto,
  getDailyUpdatePhotoUrl,
  getSiteGalleryPhotos,
  updateDailyUpdatePhotoNote,
  uploadDailyUpdatePhotos,
} from "../../api/dailyUpdate";
import {
  formatBytes as formatFileBytes,
  prepareUploadFile,
} from "../../utils/imageCompress";
import { formatDate, formatTime } from "../../utils/dateFormat";
import { DeleteModal } from "../DeleteModal";
import { TableSkeleton } from "../TableSkeleton";
import { TablePagination } from "../TablePagination";
import { useLiveTableUpdates } from "../../hooks/useLiveTableUpdates";

const DEFAULT_PAGE_SIZE = 10;

const todayString = () => {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const toDateOnly = (value) => {
  if (!value) return "";
  const raw = String(value);
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const isMobileDevice = () => {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  const touch =
    typeof window !== "undefined" &&
    ("ontouchstart" in window || navigator.maxTouchPoints > 0);
  return (
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua) ||
    (touch && /Mobile|Tablet/i.test(ua))
  );
};

// Damage Report is only created from the Issues section (not selectable here).
const CATEGORY_OPTIONS = [
  { value: "delivery_slip", label: "Delivery Proof" },
  { value: "site_progress", label: "Site Progress" },
  { value: "other", label: "Other" },
];

const CATEGORY_LABELS = {
  delivery_slip: "Delivery Proof",
  damage_report: "Damage Report",
  site_progress: "Site Progress",
  other: "Other",
};

const CATEGORY_BADGE_CLASS = {
  delivery_slip: "bg-emerald-600 text-white",
  damage_report: "bg-rose-600 text-white",
  site_progress: "bg-indigo-600 text-white",
  other: "bg-slate-600 text-white",
};

const formatBytes = formatFileBytes;

const truncateFileName = (name, maxChars = 10) => {
  const value = String(name || "").trim();
  if (value.length <= maxChars) return value;
  return `${value.slice(0, maxChars)}...`;
};

const isImageMime = (mimeType) =>
  String(mimeType || "")
    .toLowerCase()
    .startsWith("image/");

const getMediaKind = (mimeType) =>
  isImageMime(mimeType) ? "photos" : "documents";

const DayStripThumb = ({ photo, token }) => {
  const [src, setSrc] = useState("");

  useEffect(() => {
    let objectUrl = "";
    let cancelled = false;
    const load = async () => {
      try {
        const response = await fetch(
          photo?.url || getDailyUpdatePhotoUrl(photo?.id),
          { headers: { Authorization: `Bearer ${token}` } },
        );
        if (!response.ok || cancelled) return;
        const blob = await response.blob();
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setSrc(objectUrl);
      } catch {
        // ignore
      }
    };
    load();
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [photo?.id, photo?.url, token]);

  if (!src) {
    return <div className="h-full w-full animate-pulse bg-slate-200" />;
  }
  return (
    <img
      src={src}
      alt={photo?.fileName || "Photo"}
      className="h-full w-full object-cover"
    />
  );
};

export const DailyUpdatePhotosSection = ({
  selectedSite,
  token,
  refreshRef,
  onBackToMaterial,
  onFilesCountChange,
  embedded = false,
  focusPhotoId = null,
  focusPhotoDate = null,
  onFocusPhotoHandled,
}) => {
  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);
  const cameraVideoRef = useRef(null);
  const cameraStreamRef = useRef(null);
  const [photos, setPhotos] = useState([]);
  const [loading, setLoading] = useState(false);
  const [preparingFiles, setPreparingFiles] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [savingNote, setSavingNote] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [actionLoadingId, setActionLoadingId] = useState(null);
  const [actionType, setActionType] = useState("");
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [category, setCategory] = useState("site_progress");
  const [viewMode, setViewMode] = useState("grid"); // table | grid
  const [filterMode, setFilterMode] = useState("all"); // all | date
  const [filterDate, setFilterDate] = useState(todayString());
  const [page, setPage] = useState(1);
  const uploadDate = todayString();
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [dragActive, setDragActive] = useState(false);
  const [preview, setPreview] = useState(null);
  const [noteModal, setNoteModal] = useState(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const photosResetPollingRef = useRef(null);
  // noteModal: { mode: 'upload'|'edit', note, pendingFiles?, previewUrls?, photo? }

  const fetchPhotos = useCallback(
    async (options = {}) => {
      const { silent = false } = options;
      if (!selectedSite?.id || !token) return;
      if (!silent) setLoading(true);
      try {
        // Load all site images (not date-filtered); uploads still use today only.
        const res = await getSiteGalleryPhotos(selectedSite.id, token, {
          all: true,
        });
        if (res?.status === 200) {
          const list = Array.isArray(res?.data) ? res.data : [];
          setPhotos(list);
          onFilesCountChange?.(list.length);
        } else {
          setPhotos([]);
          onFilesCountChange?.(0);
        }
      } catch (error) {
        console.error("Failed to fetch daily update photos:", error);
        setPhotos([]);
        onFilesCountChange?.(0);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [selectedSite?.id, token, onFilesCountChange],
  );

  useEffect(() => {
    fetchPhotos();
  }, [fetchPhotos]);

  useEffect(() => {
    if (!refreshRef) return undefined;
    refreshRef.current = async () => {
      await fetchPhotos({ silent: true });
      photosResetPollingRef.current?.();
    };
    return () => {
      refreshRef.current = null;
    };
  }, [refreshRef, fetchPhotos]);

  useLiveTableUpdates({
    refresh: ({ silent = true } = {}) => fetchPhotos({ silent }),
    channelKey: `daily-photos-section-${selectedSite?.id || "none"}`,
    postgresWatch:
      Number.isFinite(Number(selectedSite?.id)) && Number(selectedSite?.id) > 0
        ? [
            {
              schema: "public",
              table:
                process.env.REACT_APP_SUPABASE_DAILY_PHOTOS_TABLE ||
                "DailyUpdatePhoto",
              filter: `siteId=eq.${Number(selectedSite.id)}`,
            },
          ]
        : [],
    tables: [],
    enabled: Boolean(selectedSite?.id && token),
    dependencies: [selectedSite?.id, token],
    resetPollingRef: photosResetPollingRef,
  });

  const filteredPhotos = useMemo(() => {
    if (filterMode !== "date" || !filterDate) return photos;
    const selected = toDateOnly(filterDate);
    return photos.filter(
      (photo) => toDateOnly(photo?.date) === selected,
    );
  }, [photos, filterMode, filterDate]);

  const totalSize = useMemo(
    () =>
      filteredPhotos.reduce(
        (sum, photo) => sum + (Number(photo.size) || 0),
        0,
      ),
    [filteredPhotos],
  );

  /** Filtered site images (used by lightbox prev/next). */
  const dayImagePhotos = useMemo(
    () => filteredPhotos.filter((photo) => isImageMime(photo?.mimeType)),
    [filteredPhotos],
  );

  useEffect(() => {
    setPage(1);
  }, [selectedSite?.id, viewMode, filterMode, filterDate]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredPhotos.length / Math.max(1, pageSize)),
  );
  const currentPage = Math.min(page, totalPages);

  const paginatedPhotos = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredPhotos.slice(start, start + pageSize);
  }, [filteredPhotos, currentPage, pageSize]);

  const fromRow =
    filteredPhotos.length === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const toRow = Math.min(currentPage * pageSize, filteredPhotos.length);

  const closeNoteModal = () => {
    if (noteModal?.previewUrls?.length) {
      noteModal.previewUrls.forEach((url) => URL.revokeObjectURL(url));
    }
    setNoteModal(null);
  };

  const stopCameraStream = () => {
    if (cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach((track) => track.stop());
      cameraStreamRef.current = null;
    }
    if (cameraVideoRef.current) {
      cameraVideoRef.current.srcObject = null;
    }
  };

  const closeCamera = () => {
    stopCameraStream();
    setCameraOpen(false);
    setCameraStarting(false);
    setCameraError("");
  };

  const openNativeCameraPicker = () => {
    // Prefer capture input so mobile OS opens the camera app
    if (cameraInputRef.current) {
      cameraInputRef.current.value = "";
      cameraInputRef.current.click();
      return;
    }
    fileInputRef.current?.click();
  };

  const attachStreamToVideo = async (stream) => {
    const video = cameraVideoRef.current;
    if (!video || !stream) return;
    video.srcObject = stream;
    try {
      await video.play();
    } catch {
      // Autoplay can fail briefly; user can still capture once frames arrive
    }
  };

  const openLiveCamera = async () => {
    if (!navigator?.mediaDevices?.getUserMedia) {
      openNativeCameraPicker();
      return;
    }
    setCameraError("");
    setCameraStarting(true);
    setCameraOpen(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
      });
      cameraStreamRef.current = stream;
      // Video mounts after cameraOpen; attach on next paint
      requestAnimationFrame(() => {
        attachStreamToVideo(stream);
      });
    } catch (error) {
      console.error("Camera access failed:", error);
      setCameraOpen(false);
      setCameraError("");
      openNativeCameraPicker();
      if (error?.name === "NotAllowedError") {
        toast.error(
          "Camera permission denied. Allow camera access to take photos.",
        );
      }
    } finally {
      setCameraStarting(false);
    }
  };

  const handleTakePhotoClick = () => {
    if (isBusy) return;
    if (isMobileDevice()) {
      // Mobile: try in-app rear camera; falls back to OS camera capture input
      openLiveCamera();
      return;
    }
    // Desktop: capture input usually opens a file picker
    openNativeCameraPicker();
  };

  useEffect(() => {
    if (!cameraOpen || cameraStarting || !cameraStreamRef.current) return;
    attachStreamToVideo(cameraStreamRef.current);
  }, [cameraOpen, cameraStarting]);

  useEffect(() => {
    return () => {
      stopCameraStream();
    };
  }, []);

  const handleFiles = async (fileList) => {
    const selected = Array.from(fileList || []);
    if (!selected.length) return;
    if (!selectedSite?.id || !uploadDate || !token) {
      toast.error("Site is required before uploading");
      return;
    }

    const accepted = selected.filter((file) => {
      const type = String(file.type || "").toLowerCase();
      return type.startsWith("image/") || type === "application/pdf";
    });

    if (accepted.length === 0) {
      toast.error("Only images and PDF files are allowed");
      return;
    }

    setPreparingFiles(true);
    try {
      const prepared = [];
      const previewUrls = [];
      const sizeMeta = [];
      for (const file of accepted) {
        const result = await prepareUploadFile(file);
        prepared.push(result.file);
        sizeMeta.push({
          fileName: result.fileName,
          originalSize: result.originalSize || file.size || 0,
          compressedSize: result.compressedSize || result.file.size || 0,
          compressed: Boolean(result.compressed),
        });
        if (String(result.file.type || "").startsWith("image/")) {
          // Preview uses the compressed WebP (same bytes that will be saved)
          previewUrls.push(URL.createObjectURL(result.file));
        } else {
          previewUrls.push("");
        }
      }

      setNoteModal({
        mode: "upload",
        note: "",
        pendingFiles: prepared,
        previewUrls,
        sizeMeta,
      });
    } catch (error) {
      console.error("Failed to prepare files:", error);
      toast.error(error?.message || "Failed to prepare files");
    } finally {
      setPreparingFiles(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
      if (cameraInputRef.current) cameraInputRef.current.value = "";
    }
  };

  const capturePhotoFromCamera = async () => {
    const video = cameraVideoRef.current;
    if (!video || !video.videoWidth) {
      toast.error("Camera is not ready yet");
      return;
    }
    try {
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas unavailable");
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      const blob = await new Promise((resolve, reject) => {
        canvas.toBlob(
          (result) => {
            if (!result) reject(new Error("Failed to capture photo"));
            else resolve(result);
          },
          "image/jpeg",
          0.92,
        );
      });

      const file = new File([blob], `camera-${Date.now()}.jpg`, {
        type: "image/jpeg",
        lastModified: Date.now(),
      });
      closeCamera();
      await handleFiles([file]);
    } catch (error) {
      console.error(error);
      toast.error(error?.message || "Failed to capture photo");
    }
  };

  const openEditNoteModal = (photo) => {
    setNoteModal({
      mode: "edit",
      note: photo?.caption || "",
      photo,
    });
  };

  const handleSaveNoteModal = async () => {
    if (!noteModal) return;
    const noteText = String(noteModal.note || "").trim();

    if (noteModal.mode === "edit") {
      const photoId = noteModal.photo?.id;
      if (!photoId) return;
      setSavingNote(true);
      try {
        const res = await updateDailyUpdatePhotoNote(photoId, noteText, token);
        if (res?.status === 200) {
          toast.success("Note updated");
          setPhotos((prev) =>
            prev.map((item) =>
              item.id === photoId
                ? { ...item, caption: noteText || "" }
                : item,
            ),
          );
          closeNoteModal();
        } else {
          toast.error(res?.message || "Failed to update note");
        }
      } catch (error) {
        console.error(error);
        toast.error("Failed to update note");
      } finally {
        setSavingNote(false);
      }
      return;
    }

    // upload mode — always save against today's date only
    if (!noteModal.pendingFiles?.length) {
      toast.error("No files to upload");
      return;
    }
    if (!selectedSite?.id || !uploadDate || !token) {
      toast.error("Site is required");
      return;
    }

    setUploading(true);
    try {
      const res = await uploadDailyUpdatePhotos(
        {
          siteId: selectedSite.id,
          date: uploadDate,
          category,
          caption: noteText,
          files: noteModal.pendingFiles,
        },
        token,
      );

      if (res?.status === 201 || res?.status === 200) {
        toast.success(
          `${Array.isArray(res?.data) ? res.data.length : noteModal.pendingFiles.length} file(s) uploaded`,
        );
        closeNoteModal();
        await fetchPhotos();
      } else {
        toast.error(res?.message || "Failed to upload files");
      }
    } catch (error) {
      console.error("Failed to upload daily update files:", error);
      toast.error(error?.message || "Failed to compress/upload files");
    } finally {
      setUploading(false);
    }
  };

  const requestDelete = (photo) => {
    if (!photo?.id) return;
    setDeleteTarget(photo);
  };

  const confirmDelete = async () => {
    const photoId = deleteTarget?.id;
    if (!photoId || !token) return;
    setDeleting(true);
    setActionLoadingId(photoId);
    setActionType("delete");
    try {
      const res = await deleteDailyUpdatePhoto(photoId, token);
      if (res?.status === 200) {
        toast.success("File deleted");
        setPhotos((prev) => {
          const next = prev.filter((item) => item.id !== photoId);
          onFilesCountChange?.(next.length);
          return next;
        });
        if (preview?.id === photoId) closePreview();
        setDeleteTarget(null);
      } else {
        toast.error(res?.message || "Failed to delete file");
      }
    } catch (error) {
      console.error("Failed to delete file:", error);
      toast.error("Failed to delete file");
    } finally {
      setDeleting(false);
      setActionLoadingId(null);
      setActionType("");
    }
  };

  const openPreview = async (photo) => {
    if (!photo?.id) return;
    setActionLoadingId(photo.id);
    setActionType("preview");
    try {
      // Use backend url / fileUrl as-is (no FE .env host rewrite)
      const url = photo?.url || getDailyUpdatePhotoUrl(photo?.id);
      const isPdf =
        String(photo?.mimeType || "").toLowerCase() === "application/pdf" ||
        String(photo?.fileName || "").toLowerCase().endsWith(".pdf");
      const isUploadsUrl =
        isPdf &&
        String(url || "").length > 0 &&
        !String(url).includes("/dailyUpdate/photos/file/");

      // PDF → fetch from backend file URL
      if (isUploadsUrl) {
        const response = await fetch(url);
        if (!response.ok) throw new Error("Preview failed");
        const blob = await response.blob();
        const objectUrl = URL.createObjectURL(
          new Blob([blob], { type: "application/pdf" }),
        );
        setPreview((prev) => {
          if (prev?.objectUrl) URL.revokeObjectURL(prev.objectUrl);
          return { ...photo, objectUrl, url };
        });
        return;
      }

      // Images / other formats → previous API blob logic
      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error("Preview failed");
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      setPreview((prev) => {
        if (prev?.objectUrl) URL.revokeObjectURL(prev.objectUrl);
        return { ...photo, objectUrl };
      });
    } catch (error) {
      console.error(error);
      toast.error("Unable to preview file");
    } finally {
      setActionLoadingId(null);
      setActionType("");
    }
  };

  const previewImageIndex = useMemo(() => {
    if (!preview?.id) return -1;
    return dayImagePhotos.findIndex(
      (item) => Number(item?.id) === Number(preview.id),
    );
  }, [dayImagePhotos, preview?.id]);

  const showPreviewNav =
    Boolean(preview) &&
    isImageMime(preview?.mimeType) &&
    dayImagePhotos.length > 1;

  const goPreviewRelative = (delta) => {
    if (!showPreviewNav || previewImageIndex < 0) return;
    const nextIndex =
      (previewImageIndex + delta + dayImagePhotos.length) %
      dayImagePhotos.length;
    const nextPhoto = dayImagePhotos[nextIndex];
    if (nextPhoto) openPreview(nextPhoto);
  };

  useEffect(() => {
    if (!focusPhotoId || loading) return;

    // Keep card view; open the focused photo from the full site list.
    setViewMode("grid");

    const target = photos.find(
      (item) => Number(item?.id) === Number(focusPhotoId),
    );
    if (target) {
      openPreview(target);
      onFocusPhotoHandled?.();
      return;
    }
    onFocusPhotoHandled?.();
  }, [focusPhotoId, focusPhotoDate, loading, photos]);

  const closePreview = () => {
    if (preview?.objectUrl) URL.revokeObjectURL(preview.objectUrl);
    setPreview(null);
  };

  useEffect(() => {
    if (!preview || !showPreviewNav) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        goPreviewRelative(-1);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        goPreviewRelative(1);
      } else if (event.key === "Escape") {
        closePreview();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [preview, showPreviewNav, previewImageIndex, dayImagePhotos]);

  const downloadPhoto = async (photo) => {
    if (!photo?.id) return;
    setActionLoadingId(photo.id);
    setActionType("download");
    try {
      const url = photo?.url || getDailyUpdatePhotoUrl(photo?.id);
      const isPdf =
        String(photo?.mimeType || "").toLowerCase() === "application/pdf" ||
        String(photo?.fileName || "").toLowerCase().endsWith(".pdf");
      const isUploadsUrl =
        isPdf &&
        String(url || "").length > 0 &&
        !String(url).includes("/dailyUpdate/photos/file/");

      // PDF → download from backend file URL as-is
      if (isUploadsUrl) {
        const link = document.createElement("a");
        link.href = url;
        link.download = photo.fileName || "daily-update-file";
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        document.body.appendChild(link);
        link.click();
        link.remove();
        return;
      }

      // Images / other formats → previous API blob logic
      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error("Download failed");
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = photo.fileName || "daily-update-file";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(objectUrl);
    } catch (error) {
      console.error(error);
      toast.error("Unable to download file");
    } finally {
      setActionLoadingId(null);
      setActionType("");
    }
  };

  const isBusy = preparingFiles || uploading || savingNote || deleting;

  return (
    <div className={embedded ? "space-y-6" : "space-y-6 p-5 md:p-6"}>
      <div className="border-b border-slate-200 pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {onBackToMaterial ? (
            <button
              type="button"
              onClick={onBackToMaterial}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-600 shadow-sm transition-colors hover:bg-indigo-100"
            >
              ← Back to Material Request
            </button>
          ) : (
            <p className="text-sm font-semibold text-slate-800">
              Image Upload & Media
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-medium text-slate-600">
                Upload date
              </span>
              <input
                type="date"
                value={uploadDate}
                readOnly
                disabled
                title="New uploads are saved for today's date only"
                className="w-36 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow-sm disabled:opacity-80"
              />
            </div>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              disabled={isBusy}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 shadow-sm disabled:opacity-60"
            >
              {CATEGORY_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={isBusy || cameraStarting}
              onClick={handleTakePhotoClick}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition-colors hover:bg-slate-100 disabled:opacity-60"
            >
              {preparingFiles || cameraStarting ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Camera size={14} />
              )}
              {cameraStarting
                ? "Opening camera..."
                : preparingFiles
                  ? "Preparing..."
                  : "Take Photo"}
            </button>
          </div>
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,application/pdf"
        multiple
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => handleFiles(e.target.files)}
      />
      {/* Mobile OS camera — capture attr opens rear camera; avoid display:none which blocks capture on some devices */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => handleFiles(e.target.files)}
      />

      <div
        onDragEnter={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          setDragActive(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          handleFiles(e.dataTransfer.files);
        }}
        onClick={() => !isBusy && fileInputRef.current?.click()}
        className={`cursor-pointer rounded-xl border-2 border-dashed bg-white p-6 text-center shadow-sm transition-colors group ${
          isBusy ? "pointer-events-none opacity-70 " : ""
        }${
          dragActive
            ? "border-indigo-500"
            : "border-indigo-200 hover:border-indigo-500"
        }`}
      >
        <div className="flex flex-col items-center justify-center space-y-2.5">
          <div className="rounded-full border border-indigo-100 bg-indigo-50 p-2.5 text-indigo-600 transition-colors group-hover:text-indigo-700">
            {preparingFiles ? (
              <Loader2 size={22} className="animate-spin" />
            ) : (
              <CloudUpload size={22} />
            )}
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-800">
              {preparingFiles
                ? "Preparing files..."
                : "Drag & drop photos or "}
              {!preparingFiles && (
                <span className="font-bold text-indigo-600 underline">
                  browse files
                </span>
              )}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              PNG/JPG max 5MB → WebP ≤200KB · PDF max 5MB
            </p>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center overflow-hidden rounded-lg border border-slate-200 bg-white p-0.5">
            <button
              type="button"
              onClick={() => setFilterMode("all")}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                filterMode === "all"
                  ? "bg-[var(--theme-color)] text-white shadow-sm"
                  : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => {
                setFilterMode("date");
                if (!filterDate) setFilterDate(todayString());
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                filterMode === "date"
                  ? "bg-[var(--theme-color)] text-white shadow-sm"
                  : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              By Date
            </button>
          </div>
          {filterMode === "date" ? (
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-medium text-slate-600">Date</span>
              <input
                type="date"
                value={filterDate || ""}
                max={uploadDate}
                onChange={(e) => setFilterDate(e.target.value)}
                className="w-36 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow-sm focus:border-indigo-500 focus:ring-indigo-500"
              />
            </div>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs text-slate-600 shadow-sm">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            <span className="font-medium">
              {filteredPhotos.length} files ({formatBytes(totalSize)})
              {filterMode === "date" && filterDate
                ? ` · ${formatDate(filterDate)}`
                : ""}
            </span>
          </div>
          <div className="flex items-center overflow-hidden rounded-lg border border-slate-200 bg-white p-0.5">
            <button
              type="button"
              title="Table View"
              onClick={() => setViewMode("table")}
              className={`rounded p-1.5 ${
                viewMode === "table"
                  ? "bg-[var(--theme-color)]/10 text-[var(--theme-color)]"
                  : "text-slate-400 hover:text-slate-700"
              }`}
            >
              <List className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Card Grid View"
              onClick={() => setViewMode("grid")}
              className={`rounded p-1.5 ${
                viewMode === "grid"
                  ? "bg-[var(--theme-color)]/10 text-[var(--theme-color)]"
                  : "text-slate-400 hover:text-slate-700"
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {loading ? (
          viewMode === "table" ? (
            <div className="p-4">
              <TableSkeleton rows={5} />
            </div>
          ) : (
            <div className="p-4">
              <PhotoCardsSkeleton count={6} />
            </div>
          )
        ) : photos.length === 0 ? (
          <div className="flex flex-col items-center gap-3 px-4 py-10 text-center">
            <p className="text-sm text-slate-500">
              No files uploaded for this site yet.
            </p>
          </div>
        ) : filteredPhotos.length === 0 ? (
          <div className="flex flex-col items-center gap-3 px-4 py-10 text-center">
            <p className="text-sm text-slate-500">
              No files found for {formatDate(filterDate)}.
            </p>
          </div>
        ) : viewMode === "table" ? (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs sm:text-sm">
              <thead className="bg-slate-50/75 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3" scope="col">
                    File
                  </th>
                  <th className="px-4 py-3" scope="col">
                    Category
                  </th>
                  <th className="hidden px-4 py-3 sm:table-cell" scope="col">
                    Date
                  </th>
                  <th className="hidden px-4 py-3 md:table-cell" scope="col">
                    Size
                  </th>
                  <th className="hidden px-4 py-3 md:table-cell" scope="col">
                    Uploaded By
                  </th>
                  <th className="hidden px-4 py-3 lg:table-cell" scope="col">
                    Time
                  </th>
                  <th className="px-4 py-3" scope="col">
                    Note
                  </th>
                  <th className="px-4 py-3 text-right" scope="col">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {paginatedPhotos.map((photo) => (
                  <MediaTableRow
                    key={photo.id}
                    photo={photo}
                    token={token}
                    busy={isBusy}
                    actionLoading={actionLoadingId === photo.id}
                    actionType={
                      actionLoadingId === photo.id ? actionType : ""
                    }
                    onPreview={() => openPreview(photo)}
                    onDownload={() => downloadPhoto(photo)}
                    onDelete={() => requestDelete(photo)}
                    onEditNote={() => openEditNoteModal(photo)}
                  />
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2 xl:grid-cols-3">
            {paginatedPhotos.map((photo) => (
              <MediaCard
                key={photo.id}
                photo={photo}
                token={token}
                busy={isBusy}
                actionLoading={actionLoadingId === photo.id}
                actionType={actionLoadingId === photo.id ? actionType : ""}
                onPreview={() => openPreview(photo)}
                onDownload={() => downloadPhoto(photo)}
                onDelete={() => requestDelete(photo)}
                onEditNote={() => openEditNoteModal(photo)}
              />
            ))}
          </div>
        )}

        {!loading && filteredPhotos.length > 0 && (
          <TablePagination
            page={currentPage}
            totalPages={totalPages}
            onPageChange={setPage}
            fromRow={fromRow}
            toRow={toRow}
            total={filteredPhotos.length}
            label="files"
            pageSize={pageSize}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
            className="border-t border-slate-200"
          />
        )}
      </div>

      {noteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/50"
            onClick={() => !isBusy && closeNoteModal()}
          />
          <div className="relative z-10 w-full max-w-lg overflow-hidden rounded-xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <div>
                <h4 className="text-sm font-bold text-slate-900">
                  {noteModal.mode === "edit" ? "Edit Note" : "Add Note & Save"}
                </h4>
                <p className="text-xs text-slate-500">
                  {noteModal.mode === "edit"
                    ? "Update the note for this file."
                    : `Add a note, then save to upload ${noteModal.pendingFiles?.length || 0} file(s).`}
                </p>
              </div>
              <button
                type="button"
                disabled={isBusy}
                onClick={closeNoteModal}
                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-50"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-4 p-4">
              {noteModal.mode === "upload" && (
                <div className="space-y-3">
                  <div className="flex flex-wrap gap-2">
                    {(noteModal.pendingFiles || []).map((file, index) => (
                      <div
                        key={`${file.name}-${index}`}
                        className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50"
                      >
                        {noteModal.previewUrls?.[index] ? (
                          <img
                            src={noteModal.previewUrls[index]}
                            alt={file.name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <FileText size={20} className="text-slate-400" />
                        )}
                      </div>
                    ))}
                  </div>
                  <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                    {(noteModal.sizeMeta || []).map((meta, index) => (
                      <p
                        key={`${meta.fileName}-${index}`}
                        className="text-[11px] text-slate-600"
                      >
                        <span className="font-semibold text-slate-800">
                          {meta.fileName}
                        </span>
                        {": "}
                        {meta.compressed ? (
                          <>
                            Original {formatBytes(meta.originalSize)} →{" "}
                            <span className="font-semibold text-emerald-700">
                              Compressed {formatBytes(meta.compressedSize)}
                            </span>
                          </>
                        ) : (
                          <>Size {formatBytes(meta.originalSize)}</>
                        )}
                      </p>
                    ))}
                    <p className="text-[10px] text-slate-400">
                      Saved file is the compressed WebP. Viewing/preview shows
                      that same image.
                    </p>
                  </div>
                </div>
              )}

              {noteModal.mode === "edit" && (
                <p className="truncate text-xs font-medium text-slate-600">
                  {noteModal.photo?.fileName}
                </p>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Note
                </label>
                <textarea
                  value={noteModal.note}
                  onChange={(e) =>
                    setNoteModal((prev) =>
                      prev ? { ...prev, note: e.target.value } : prev,
                    )
                  }
                  rows={4}
                  placeholder="Add remarks or notes..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  autoFocus
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3">
              <button
                type="button"
                disabled={isBusy}
                onClick={closeNoteModal}
                className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={handleSaveNoteModal}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#4942e4] px-4 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-[#3f38cf] disabled:opacity-60"
              >
                {(noteModal.mode === "edit" ? savingNote : uploading) && (
                  <Loader2 size={14} className="animate-spin" />
                )}
                {noteModal.mode === "edit"
                  ? savingNote
                    ? "Saving..."
                    : "Save Note"
                  : uploading
                    ? "Uploading..."
                    : "Save & Upload"}
              </button>
            </div>
          </div>
        </div>
      )}

      {cameraOpen && (
        <div className="fixed inset-0 z-[60] flex flex-col bg-black">
          <div className="flex items-center justify-between px-4 py-3 text-white">
            <p className="text-sm font-semibold">Take Photo</p>
            <button
              type="button"
              onClick={closeCamera}
              className="rounded-lg border border-white/30 px-3 py-1.5 text-xs font-semibold text-white"
            >
              Close
            </button>
          </div>
          <div className="relative flex flex-1 items-center justify-center overflow-hidden bg-black">
            <video
              ref={cameraVideoRef}
              autoPlay
              playsInline
              muted
              className="h-full w-full object-cover"
            />
            {cameraStarting ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/70 text-white">
                <Loader2 className="h-8 w-8 animate-spin" />
                <p className="text-xs">Starting camera...</p>
              </div>
            ) : null}
            {cameraError ? (
              <p className="absolute bottom-24 left-4 right-4 text-center text-xs text-red-300">
                {cameraError}
              </p>
            ) : null}
          </div>
          <div className="flex items-center justify-center gap-4 px-4 py-6">
            <button
              type="button"
              disabled={cameraStarting || preparingFiles}
              onClick={capturePhotoFromCamera}
              className="flex h-16 w-16 items-center justify-center rounded-full border-4 border-white bg-white/20 text-white shadow-lg disabled:opacity-50"
              title="Capture"
            >
              <span className="h-12 w-12 rounded-full bg-white" />
            </button>
          </div>
          <p className="pb-4 text-center text-[11px] text-white/70">
            Use your phone camera, then tap the shutter to capture
          </p>
        </div>
      )}

      <DeleteModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => {
          if (deleting) return;
          setDeleteTarget(null);
        }}
        onConfirm={confirmDelete}
        isLoading={deleting}
        title="Delete file?"
        message={
          deleteTarget?.fileName
            ? `Are you sure you want to delete "${deleteTarget.fileName}"? This action cannot be undone.`
            : "Are you sure you want to delete this file? This action cannot be undone."
        }
      />

      {preview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/50" onClick={closePreview} />
          <div className="relative z-10 max-h-[90vh] w-11/12 max-w-4xl overflow-hidden rounded-xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <div>
                <p className="text-sm font-semibold text-slate-900">
                  {preview.fileName}
                </p>
                <p className="text-xs text-slate-500">
                  {CATEGORY_LABELS[preview.category] || preview.category}
                  {preview.date
                    ? ` · ${formatDate(preview.date)}`
                    : ""}
                  {showPreviewNav
                    ? ` · ${previewImageIndex + 1} / ${dayImagePhotos.length}`
                    : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={closePreview}
                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
              >
                <X size={16} />
              </button>
            </div>
            <div className="relative flex max-h-[65vh] items-center justify-center bg-slate-50 p-4">
              {showPreviewNav ? (
                <button
                  type="button"
                  onClick={() => goPreviewRelative(-1)}
                  className="absolute left-2 z-10 rounded-full border border-slate-200 bg-white/95 p-2 text-slate-700 shadow-sm hover:bg-white"
                  aria-label="Previous image"
                >
                  <ChevronLeft size={18} />
                </button>
              ) : null}
              {isImageMime(preview.mimeType) ? (
                <img
                  src={preview.objectUrl}
                  alt={preview.fileName}
                  className="max-h-[60vh] max-w-full object-contain"
                />
              ) : (
                <iframe
                  title={preview.fileName}
                  src={preview.objectUrl}
                  className="h-[60vh] w-full rounded border border-slate-200 bg-white"
                />
              )}
              {showPreviewNav ? (
                <button
                  type="button"
                  onClick={() => goPreviewRelative(1)}
                  className="absolute right-2 z-10 rounded-full border border-slate-200 bg-white/95 p-2 text-slate-700 shadow-sm hover:bg-white"
                  aria-label="Next image"
                >
                  <ChevronRight size={18} />
                </button>
              ) : null}
            </div>
            {dayImagePhotos.length > 0 && isImageMime(preview.mimeType) ? (
              <div className="border-t border-slate-200 bg-white px-3 py-2">
                <p className="mb-1.5 text-[11px] font-semibold text-slate-500">
                  {filterMode === "date" && filterDate
                    ? `Images for ${formatDate(filterDate)}`
                    : "All site images"}
                </p>
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {dayImagePhotos.map((photo) => {
                    const active = Number(photo.id) === Number(preview.id);
                    return (
                      <button
                        key={`preview-strip-${photo.id}`}
                        type="button"
                        onClick={() => openPreview(photo)}
                        className={`h-14 w-14 shrink-0 overflow-hidden rounded-lg border-2 ${
                          active
                            ? "border-[var(--theme-color)]"
                            : "border-slate-200 hover:border-slate-300"
                        }`}
                        title={photo.fileName}
                      >
                        <DayStripThumb photo={photo} token={token} />
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
};

const PhotoCardsSkeleton = ({ count = 3 }) => (
  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
    {Array.from({ length: count }).map((_, index) => (
      <div
        key={`photo-skeleton-${index}`}
        className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"
      >
        <div className="h-36 animate-pulse bg-slate-200" />
        <div className="space-y-2 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="h-3 w-2/3 animate-pulse rounded bg-slate-200" />
            <div className="h-3 w-10 animate-pulse rounded bg-slate-200" />
          </div>
          <div className="flex items-center justify-between gap-2">
            <div className="h-2.5 w-1/2 animate-pulse rounded bg-slate-200" />
            <div className="h-2.5 w-12 animate-pulse rounded bg-slate-200" />
          </div>
          <div className="space-y-2 rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-2">
            <div className="h-2.5 w-10 animate-pulse rounded bg-slate-200" />
            <div className="h-2.5 w-full animate-pulse rounded bg-slate-200" />
            <div className="h-2.5 w-4/5 animate-pulse rounded bg-slate-200" />
          </div>
        </div>
      </div>
    ))}
  </div>
);

const usePhotoThumb = (photo, token) => {
  const [thumbUrl, setThumbUrl] = useState("");
  const [thumbLoading, setThumbLoading] = useState(() =>
    isImageMime(photo?.mimeType),
  );

  useEffect(() => {
    let objectUrl = "";
    let cancelled = false;

    const loadThumb = async () => {
      if (!isImageMime(photo?.mimeType)) {
        setThumbLoading(false);
        setThumbUrl("");
        return;
      }
      setThumbLoading(true);
      setThumbUrl("");
      try {
        const response = await fetch(
          photo.url || getDailyUpdatePhotoUrl(photo.id),
          { headers: { Authorization: `Bearer ${token}` } },
        );
        if (!response.ok) {
          if (!cancelled) setThumbLoading(false);
          return;
        }
        const blob = await response.blob();
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setThumbUrl(objectUrl);
      } catch (_) {
        // ignore
      } finally {
        if (!cancelled) setThumbLoading(false);
      }
    };

    loadThumb();
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [photo?.id, photo?.url, photo?.mimeType, token]);

  return { thumbUrl, thumbLoading };
};

const MediaTableRow = ({
  photo,
  token,
  busy = false,
  actionLoading = false,
  actionType = "",
  onPreview,
  onDownload,
  onDelete,
  onEditNote,
}) => {
  const { thumbUrl, thumbLoading } = usePhotoThumb(photo, token);
  const kind = getMediaKind(photo.mimeType);

  return (
    <tr className="transition-colors hover:bg-slate-50/60">
      <td className="px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
            {kind === "photos" && thumbLoading ? (
              <div className="h-full w-full animate-pulse bg-slate-200" />
            ) : kind === "photos" && thumbUrl ? (
              <img
                src={thumbUrl}
                alt={photo.fileName}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-slate-400">
                <FileText size={16} />
              </div>
            )}
          </div>
          <div className="min-w-0">
            <p
              className="font-semibold text-slate-900"
              title={photo.fileName}
            >
              {truncateFileName(photo.fileName, 10)}
            </p>
            <p className="text-[11px] text-slate-400 md:hidden">
              {formatBytes(photo.size)}
            </p>
          </div>
        </div>
      </td>
      <td className="px-4 py-3">
        <span
          className={`inline-flex rounded px-2 py-0.5 text-[10px] font-semibold ${
            CATEGORY_BADGE_CLASS[photo.category] || CATEGORY_BADGE_CLASS.other
          }`}
        >
          {CATEGORY_LABELS[photo.category] || photo.category}
        </span>
      </td>
      <td className="hidden px-4 py-3 text-slate-600 sm:table-cell">
        {formatDate(photo.date)}
      </td>
      <td className="hidden px-4 py-3 text-slate-600 md:table-cell">
        {formatBytes(photo.size)}
      </td>
      <td className="hidden px-4 py-3 text-slate-600 md:table-cell">
        {photo.uploadedByName || "User"}
      </td>
      <td className="hidden px-4 py-3 text-slate-500 lg:table-cell">
        {formatTime(photo.createdAt)}
      </td>
      <td className="max-w-[180px] px-4 py-3">
        <p className="truncate text-slate-600" title={photo.caption || ""}>
          {photo.caption?.trim() ? photo.caption : "—"}
        </p>
      </td>
      <td className="px-4 py-3">
        <div className="flex items-center justify-end gap-1">
          <button
            type="button"
            disabled={busy}
            title="Preview"
            onClick={onPreview}
            className="inline-flex items-center justify-center rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-60"
          >
            {actionLoading && actionType === "preview" ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <Eye size={14} />
            )}
          </button>
          <button
            type="button"
            disabled={busy}
            title="Download"
            onClick={onDownload}
            className="inline-flex items-center justify-center rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-60"
          >
            {actionLoading && actionType === "download" ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <Download size={14} />
            )}
          </button>
          <button
            type="button"
            disabled={busy}
            title="Edit note"
            onClick={onEditNote}
            className="inline-flex items-center justify-center rounded-md border border-slate-200 bg-white p-1.5 text-indigo-600 hover:bg-indigo-50 disabled:opacity-60"
          >
            <Pencil size={14} />
          </button>
          <button
            type="button"
            disabled={busy}
            title="Delete"
            onClick={onDelete}
            className="inline-flex items-center justify-center rounded-md border border-slate-200 bg-white p-1.5 text-red-600 hover:bg-red-50 disabled:opacity-60"
          >
            {actionLoading && actionType === "delete" ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <Trash2 size={14} />
            )}
          </button>
        </div>
      </td>
    </tr>
  );
};

const MediaCard = ({
  photo,
  token,
  busy = false,
  actionLoading = false,
  actionType = "",
  onPreview,
  onDownload,
  onDelete,
  onEditNote,
}) => {
  const { thumbUrl, thumbLoading } = usePhotoThumb(photo, token);
  const kind = getMediaKind(photo.mimeType);

  return (
    <article className="flex flex-col justify-between overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="group relative flex h-36 items-center justify-center overflow-hidden bg-slate-100">
        {kind === "photos" && thumbLoading ? (
          <div className="absolute inset-0 animate-pulse bg-slate-200" />
        ) : kind === "photos" && thumbUrl ? (
          <img
            alt={photo.fileName}
            src={thumbUrl}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex flex-col items-center justify-center gap-2 text-slate-400">
            <FileText size={28} />
            <span className="text-[11px] font-medium">Document</span>
          </div>
        )}

        {!thumbLoading && (
          <span
            className={`absolute left-2 top-2 rounded px-2 py-0.5 text-[10px] font-semibold shadow-sm ${
              CATEGORY_BADGE_CLASS[photo.category] || CATEGORY_BADGE_CLASS.other
            }`}
          >
            {CATEGORY_LABELS[photo.category] || photo.category}
          </span>
        )}

        {!thumbLoading && (
          <div className="absolute inset-0 flex items-center justify-center gap-2 bg-slate-900/40 opacity-0 transition-opacity group-hover:opacity-100">
            <button
              type="button"
              disabled={busy}
              onClick={onPreview}
              className="inline-flex items-center gap-1 rounded-md bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 shadow hover:bg-slate-100 disabled:opacity-60"
            >
              {actionLoading && actionType === "preview" ? (
                <Loader2 size={12} className="animate-spin" />
              ) : null}
              Preview
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={onDownload}
              className="inline-flex items-center gap-1 rounded-md bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 shadow hover:bg-slate-100 disabled:opacity-60"
            >
              {actionLoading && actionType === "download" ? (
                <Loader2 size={12} className="animate-spin" />
              ) : null}
              Download
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={onDelete}
              className="inline-flex items-center gap-1 rounded-md bg-white px-2.5 py-1 text-xs font-semibold text-red-600 shadow hover:bg-red-50 disabled:opacity-60"
            >
              {actionLoading && actionType === "delete" ? (
                <Loader2 size={12} className="animate-spin" />
              ) : null}
              Delete
            </button>
          </div>
        )}
      </div>

      <div className="space-y-2 p-3.5">
        <div className="flex items-center justify-between text-xs font-semibold text-slate-800">
          <span className="truncate pr-2 font-bold" title={photo.fileName}>
            {photo.fileName}
          </span>
          <span className="shrink-0 font-normal text-slate-400">
            {formatBytes(photo.size)}
          </span>
        </div>
        <div className="flex items-center justify-between text-[11px] text-slate-400">
          <span>
            Uploaded by:{" "}
            <strong className="text-slate-600">
              {photo.uploadedByName || "User"}
            </strong>
          </span>
          <span>
            {formatDate(photo.date)}
            {photo.createdAt ? ` · ${formatTime(photo.createdAt)}` : ""}
          </span>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2">
          <div className="mb-1 flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
              Note
            </span>
            <button
              type="button"
              disabled={busy}
              onClick={onEditNote}
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold text-indigo-600 hover:bg-indigo-50 disabled:opacity-60"
            >
              <Pencil size={12} />
              Edit
            </button>
          </div>
          <p className="text-[11px] text-slate-600">
            {photo.caption?.trim()
              ? photo.caption
              : "No note added yet."}
          </p>
        </div>
      </div>
    </article>
  );
};
