/**
 * Client-side product/logo image preparation.
 *
 * Phone photographs are often 3–12 MB and 4000px+ wide. Re-encoding with a
 * canvas before upload keeps the request comfortably inside the server's 5 MB
 * limit while preserving a crisp result for product galleries and logos.
 * The pure helpers are exported for unit testing.
 */

export const ACCEPTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type AcceptedImageType = (typeof ACCEPTED_IMAGE_TYPES)[number];

export const MAX_IMAGE_FILE_BYTES = 5 * 1024 * 1024;
export const DEFAULT_MAX_DIMENSION = 1600;
export const DEFAULT_QUALITY = 0.85;
/** Files at or below this size and within dimensions skip re-encoding. */
export const SKIP_REENCODE_BYTES = 1_200_000;

export function isAcceptedImageType(type: string): type is AcceptedImageType {
  return (ACCEPTED_IMAGE_TYPES as readonly string[]).includes(type);
}

export function describeImageFileError(file: { type: string; size: number }): string | null {
  if (!isAcceptedImageType(file.type)) {
    return 'Only JPG, PNG, or WebP images are supported.';
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return 'The selected image file appears to be empty.';
  }
  if (file.size > MAX_IMAGE_FILE_BYTES * 3) {
    return 'This image is too large to process on a phone. Please choose a photo under 15 MB.';
  }
  return null;
}

export function computeTargetDimensions(
  width: number,
  height: number,
  maxDimension = DEFAULT_MAX_DIMENSION,
): { width: number; height: number; resized: boolean } {
  const safeWidth = Math.max(1, Math.round(Number.isFinite(width) ? width : 1));
  const safeHeight = Math.max(1, Math.round(Number.isFinite(height) ? height : 1));
  const limit = Math.max(64, Math.round(maxDimension));
  const longest = Math.max(safeWidth, safeHeight);
  if (longest <= limit) {
    return { width: safeWidth, height: safeHeight, resized: false };
  }
  const scale = limit / longest;
  return {
    width: Math.max(1, Math.round(safeWidth * scale)),
    height: Math.max(1, Math.round(safeHeight * scale)),
    resized: true,
  };
}

export function readFileAsDataUrl(file: Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.readAsDataURL(file);
  });
}

export interface OptimisedImage {
  dataUrl: string;
  width: number;
  height: number;
  /** Approximate byte size of the data URL payload. */
  sizeBytes: number;
  optimised: boolean;
}

async function loadDrawableImage(
  file: File,
): Promise<{ source: CanvasImageSource; width: number; height: number; release: () => void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        release: () => bitmap.close(),
      };
    } catch {
      // Fall back to <img> below (older Safari / unsupported options).
    }
  }

  const dataUrl = await readFileAsDataUrl(file);
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const element = new Image();
    element.onload = () => resolve(element);
    element.onerror = () => reject(new Error('This image could not be opened. It may be corrupted.'));
    element.src = dataUrl;
  });
  return {
    source: img,
    width: img.naturalWidth || img.width,
    height: img.naturalHeight || img.height,
    release: () => {},
  };
}

export async function optimiseImageFile(
  file: File,
  options: { maxDimension?: number; quality?: number } = {},
): Promise<OptimisedImage> {
  const validationError = describeImageFileError(file);
  if (validationError) throw new Error(validationError);

  const maxDimension = options.maxDimension ?? DEFAULT_MAX_DIMENSION;
  const quality = options.quality ?? DEFAULT_QUALITY;

  const originalDataUrl = await readFileAsDataUrl(file);
  if (typeof document === 'undefined') {
    return {
      dataUrl: originalDataUrl,
      width: 0,
      height: 0,
      sizeBytes: file.size,
      optimised: false,
    };
  }

  const loaded = await loadDrawableImage(file);
  try {
    const target = computeTargetDimensions(loaded.width, loaded.height, maxDimension);
    const canSkipReencode =
      !target.resized &&
      file.size <= SKIP_REENCODE_BYTES &&
      file.type !== 'image/webp';

    if (canSkipReencode) {
      return {
        dataUrl: originalDataUrl,
        width: loaded.width,
        height: loaded.height,
        sizeBytes: file.size,
        optimised: false,
      };
    }

    const canvas = document.createElement('canvas');
    canvas.width = target.width;
    canvas.height = target.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return {
        dataUrl: originalDataUrl,
        width: loaded.width,
        height: loaded.height,
        sizeBytes: file.size,
        optimised: false,
      };
    }

    const paint = () => {
      ctx.clearRect(0, 0, target.width, target.height);
      ctx.drawImage(loaded.source, 0, 0, target.width, target.height);
    };
    paint();

    // Prefer WebP (supports alpha, so transparent logos stay transparent) and
    // keep small PNG logos crisp when resizing was not required.
    let outputType = 'image/webp';
    if (file.type === 'image/png' && !target.resized && file.size <= SKIP_REENCODE_BYTES * 2) {
      outputType = 'image/png';
    }
    let dataUrl = canvas.toDataURL(outputType, quality);
    if (outputType === 'image/webp' && !dataUrl.startsWith('data:image/webp')) {
      // Browser lacks WebP encoding support — fall back to JPEG on a white base.
      ctx.globalCompositeOperation = 'destination-over';
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, target.width, target.height);
      dataUrl = canvas.toDataURL('image/jpeg', quality);
    }

    // Never send a re-encode that is dramatically larger than the original
    // when the original is already within the server's limit.
    const optimisedBytes = Math.round((dataUrl.length - dataUrl.indexOf(',') - 1) * 0.75);
    if (!target.resized && file.size <= MAX_IMAGE_FILE_BYTES && optimisedBytes > file.size * 1.1) {
      return {
        dataUrl: originalDataUrl,
        width: loaded.width,
        height: loaded.height,
        sizeBytes: file.size,
        optimised: false,
      };
    }

    return {
      dataUrl,
      width: target.width,
      height: target.height,
      sizeBytes: optimisedBytes,
      optimised: true,
    };
  } finally {
    loaded.release();
  }
}
