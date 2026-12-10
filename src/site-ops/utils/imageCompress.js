export const MAX_ORIGINAL_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_COMPRESSED_IMAGE_BYTES = 200 * 1024; // 200 KB
export const MAX_PDF_BYTES = 5 * 1024 * 1024; // 5 MB

const INITIAL_QUALITY = 0.82;
const MIN_QUALITY = 0.35;
const QUALITY_STEP = 0.08;
const INITIAL_MAX_DIMENSION = 1920;
const MIN_DIMENSION = 640;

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

const canvasToWebpBlob = (canvas, quality) =>
  new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("Failed to compress image to WebP"));
          return;
        }
        resolve(blob);
      },
      "image/webp",
      quality,
    );
  });

const drawScaledImage = (image, maxDimension) => {
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  const scale = Math.min(1, maxDimension / Math.max(width, height, 1));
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
  return canvas;
};

/**
 * Convert an image File/Blob to a compressed WebP Blob (<= 200KB target).
 */
export const compressImageToWebP = async (file, options = {}) => {
  const maxOutputBytes = Number.isFinite(options.maxOutputBytes)
    ? options.maxOutputBytes
    : MAX_COMPRESSED_IMAGE_BYTES;

  const image = await loadImageElement(file);
  let maxDimension = Number.isFinite(options.maxDimension)
    ? options.maxDimension
    : INITIAL_MAX_DIMENSION;

  let bestBlob = null;

  while (maxDimension >= MIN_DIMENSION) {
    const canvas = drawScaledImage(image, maxDimension);

    for (
      let quality = INITIAL_QUALITY;
      quality >= MIN_QUALITY - 0.001;
      quality -= QUALITY_STEP
    ) {
      const blob = await canvasToWebpBlob(canvas, Math.max(MIN_QUALITY, quality));
      if (!bestBlob || blob.size < bestBlob.size) {
        bestBlob = blob;
      }
      if (blob.size <= maxOutputBytes) {
        return blob;
      }
    }

    maxDimension = Math.floor(maxDimension * 0.75);
  }

  if (!bestBlob) {
    throw new Error("Failed to compress image to WebP");
  }

  // Last attempt at minimum settings
  if (bestBlob.size > maxOutputBytes) {
    const canvas = drawScaledImage(image, MIN_DIMENSION);
    bestBlob = await canvasToWebpBlob(canvas, MIN_QUALITY);
  }

  if (bestBlob.size > maxOutputBytes) {
    throw new Error(
      `Unable to compress image under ${Math.round(maxOutputBytes / 1024)}KB. Please choose a smaller image.`,
    );
  }

  return bestBlob;
};

export const formatBytes = (bytes) => {
  const size = Number(bytes) || 0;
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(2)} MB`;
};

export const prepareUploadFile = async (file) => {
  const mimeType = String(file?.type || "").toLowerCase();
  const isImage = mimeType.startsWith("image/");
  const isPdf = mimeType === "application/pdf";
  const baseName = String(file?.name || "daily-update-photo").replace(
    /\.[^/.]+$/,
    "",
  );
  const originalSize = Number(file?.size) || 0;

  if (isPdf) {
    if (originalSize > MAX_PDF_BYTES) {
      throw new Error(
        `PDF "${file.name}" is larger than 5MB. Please upload a smaller file.`,
      );
    }
    return {
      file,
      fileName: file?.name || "document.pdf",
      mimeType: "application/pdf",
      compressed: false,
      originalSize,
      compressedSize: originalSize,
    };
  }

  if (!isImage) {
    throw new Error("Only images and PDF files are allowed");
  }

  if (originalSize > MAX_ORIGINAL_IMAGE_BYTES) {
    throw new Error(
      `Image "${file.name}" is larger than 5MB. Please upload a smaller image.`,
    );
  }

  const webpBlob = await compressImageToWebP(file, {
    maxOutputBytes: MAX_COMPRESSED_IMAGE_BYTES,
  });

  if (webpBlob.size > MAX_COMPRESSED_IMAGE_BYTES) {
    throw new Error(
      `Compressed image is still over 200KB (${formatBytes(webpBlob.size)}). Please choose a smaller image.`,
    );
  }

  const fileName = `${baseName || "daily-update-photo"}.webp`;
  const compressedFile = new File([webpBlob], fileName, {
    type: "image/webp",
    lastModified: Date.now(),
  });

  return {
    file: compressedFile,
    fileName,
    mimeType: "image/webp",
    compressed: true,
    originalSize,
    compressedSize: compressedFile.size || 0,
  };
};
