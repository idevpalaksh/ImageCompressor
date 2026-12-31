import type { ImageDimensions } from "../../types/compression";
import type {
  CropAspectPreset,
  CropHandle,
  CropPreviewBox,
  CropRect,
} from "../../types/crop";

export const DEFAULT_MIN_CROP_SIZE = 16;

export type CropValidationResult =
  | { ok: true; crop: CropRect }
  | { ok: false; code: "INVALID_CROP_RECT"; message: string };

export function isValidSourceDimensions(source: ImageDimensions): boolean {
  return (
    Number.isInteger(source.width) &&
    Number.isInteger(source.height) &&
    source.width > 0 &&
    source.height > 0
  );
}

/**
 * Resolves a numeric width/height aspect ratio for a preset, or null for freeform.
 */
export function resolveAspectRatio(
  preset: CropAspectPreset,
  source: ImageDimensions,
): number | null {
  switch (preset) {
    case "free":
      return null;
    case "original":
      return isValidSourceDimensions(source)
        ? source.width / source.height
        : null;
    case "1:1":
      return 1;
    case "4:3":
      return 4 / 3;
    case "3:2":
      return 3 / 2;
    case "16:9":
      return 16 / 9;
    case "9:16":
      return 9 / 16;
  }
}

/**
 * Validates that a crop rectangle uses finite integer natural-image pixel
 * coordinates strictly inside [0..source.width, 0..source.height].
 */
export function validateCropRect(
  rect: CropRect,
  source: ImageDimensions,
): CropValidationResult {
  if (!isValidSourceDimensions(source)) {
    return {
      ok: false,
      code: "INVALID_CROP_RECT",
      message: "Source image dimensions must be positive integers.",
    };
  }

  const { x, y, width, height } = rect;
  if (
    !Number.isInteger(x) ||
    !Number.isInteger(y) ||
    !Number.isInteger(width) ||
    !Number.isInteger(height)
  ) {
    return {
      ok: false,
      code: "INVALID_CROP_RECT",
      message: "Crop coordinates and dimensions must be integers.",
    };
  }

  if (width <= 0 || height <= 0) {
    return {
      ok: false,
      code: "INVALID_CROP_RECT",
      message: "Crop width and height must be greater than zero.",
    };
  }

  if (x < 0 || y < 0 || x + width > source.width || y + height > source.height) {
    return {
      ok: false,
      code: "INVALID_CROP_RECT",
      message: `Crop rectangle (${x}, ${y}, ${width}×${height}) exceeds image bounds (${source.width}×${source.height}).`,
    };
  }

  return { ok: true, crop: { x, y, width, height } };
}

/**
 * Clamps any numeric rectangle to integer coordinates within image bounds.
 */
export function clampCropRect(
  rect: CropRect,
  source: ImageDimensions,
  minSize: number = DEFAULT_MIN_CROP_SIZE,
): CropRect {
  if (!isValidSourceDimensions(source)) {
    return { x: 0, y: 0, width: 1, height: 1 };
  }

  const minW = Math.min(source.width, Math.max(1, Math.round(minSize)));
  const minH = Math.min(source.height, Math.max(1, Math.round(minSize)));

  const rawW = Number.isFinite(rect.width) ? Math.round(rect.width) : source.width;
  const rawH = Number.isFinite(rect.height) ? Math.round(rect.height) : source.height;
  const width = Math.max(minW, Math.min(source.width, rawW));
  const height = Math.max(minH, Math.min(source.height, rawH));

  const rawX = Number.isFinite(rect.x) ? Math.round(rect.x) : 0;
  const rawY = Number.isFinite(rect.y) ? Math.round(rect.y) : 0;
  const x = Math.max(0, Math.min(source.width - width, rawX));
  const y = Math.max(0, Math.min(source.height - height, rawY));

  return { x, y, width, height };
}

/**
 * Creates a centered maximal crop rectangle for the given aspect preset.
 */
export function createInitialCropRect(
  source: ImageDimensions,
  preset: CropAspectPreset = "free",
): CropRect {
  if (!isValidSourceDimensions(source)) {
    return { x: 0, y: 0, width: 1, height: 1 };
  }

  const ratio = resolveAspectRatio(preset, source);
  if (ratio === null || !Number.isFinite(ratio) || ratio <= 0) {
    return { x: 0, y: 0, width: source.width, height: source.height };
  }

  let width = source.width;
  let height = Math.round(width / ratio);

  if (height > source.height) {
    height = source.height;
    width = Math.round(height * ratio);
  }

  width = Math.max(1, Math.min(source.width, width));
  height = Math.max(1, Math.min(source.height, height));

  const x = Math.floor((source.width - width) / 2);
  const y = Math.floor((source.height - height) / 2);

  return { x, y, width, height };
}

/**
 * Moves a crop rectangle by (dx, dy) without altering its size or leaving bounds.
 */
export function moveCropRect(
  rect: CropRect,
  dx: number,
  dy: number,
  source: ImageDimensions,
): CropRect {
  if (!isValidSourceDimensions(source)) {
    return { x: 0, y: 0, width: 1, height: 1 };
  }
  const width = Math.max(1, Math.min(source.width, Math.round(rect.width)));
  const height = Math.max(1, Math.min(source.height, Math.round(rect.height)));
  const stepX = Number.isFinite(dx) ? Math.round(dx) : 0;
  const stepY = Number.isFinite(dy) ? Math.round(dy) : 0;

  const x = Math.max(0, Math.min(source.width - width, Math.round(rect.x) + stepX));
  const y = Math.max(0, Math.min(source.height - height, Math.round(rect.y) + stepY));

  return { x, y, width, height };
}

/**
 * Resizes a crop rectangle from a corner or edge handle, respecting minimum size,
 * image bounds, and optional aspect-ratio lock.
 */
export function resizeCropRectFromHandle(
  rect: CropRect,
  handle: CropHandle,
  dx: number,
  dy: number,
  source: ImageDimensions,
  aspectRatio: number | null,
  minSize: number = DEFAULT_MIN_CROP_SIZE,
): CropRect {
  if (!isValidSourceDimensions(source)) {
    return { x: 0, y: 0, width: 1, height: 1 };
  }

  const minW = Math.min(source.width, Math.max(1, Math.round(minSize)));
  const minH = Math.min(source.height, Math.max(1, Math.round(minSize)));
  const deltaX = Number.isFinite(dx) ? Math.round(dx) : 0;
  const deltaY = Number.isFinite(dy) ? Math.round(dy) : 0;

  let left = rect.x;
  let right = rect.x + rect.width;
  let top = rect.y;
  let bottom = rect.y + rect.height;

  const movesLeft = handle === "w" || handle === "nw" || handle === "sw";
  const movesRight = handle === "e" || handle === "ne" || handle === "se";
  const movesTop = handle === "n" || handle === "nw" || handle === "ne";
  const movesBottom = handle === "s" || handle === "sw" || handle === "se";

  if (movesLeft) {
    left = Math.max(0, Math.min(right - minW, left + deltaX));
  }
  if (movesRight) {
    right = Math.min(source.width, Math.max(left + minW, right + deltaX));
  }
  if (movesTop) {
    top = Math.max(0, Math.min(bottom - minH, top + deltaY));
  }
  if (movesBottom) {
    bottom = Math.min(source.height, Math.max(top + minH, bottom + deltaY));
  }

  if (aspectRatio === null || !Number.isFinite(aspectRatio) || aspectRatio <= 0) {
    return clampCropRect(
      { x: left, y: top, width: right - left, height: bottom - top },
      source,
      minSize,
    );
  }

  // Aspect-ratio locked resizing
  let width = right - left;
  let height = bottom - top;

  const resolveLockedMin = (maxW: number, maxH: number) => {
    let lMinW = Math.min(maxW, minW);
    let lMinH = Math.max(1, Math.round(lMinW / aspectRatio));
    if (lMinH < minH) {
      lMinH = Math.min(maxH, minH);
      lMinW = Math.max(1, Math.round(lMinH * aspectRatio));
    }
    if (lMinW > maxW) {
      lMinW = maxW;
      lMinH = Math.max(1, Math.round(lMinW / aspectRatio));
    }
    if (lMinH > maxH) {
      lMinH = maxH;
      lMinW = Math.max(1, Math.round(lMinH * aspectRatio));
    }
    return {
      lMinW: Math.max(1, Math.min(maxW, lMinW)),
      lMinH: Math.max(1, Math.min(maxH, lMinH)),
    };
  };

  if (handle === "n" || handle === "s") {
    const maxAvailH = handle === "n" ? bottom : source.height - top;
    const { lMinH } = resolveLockedMin(source.width, maxAvailH);
    height = Math.max(lMinH, Math.min(maxAvailH, height));
    width = Math.round(height * aspectRatio);
    if (width > source.width) {
      width = source.width;
      height = Math.max(1, Math.round(width / aspectRatio));
    }
    const centerX = (left + right) / 2;
    left = Math.max(0, Math.min(source.width - width, Math.round(centerX - width / 2)));
    if (handle === "n") {
      top = Math.max(0, bottom - height);
    } else {
      bottom = Math.min(source.height, top + height);
    }
    return clampCropRect({ x: left, y: top, width, height }, source, Math.min(minSize, width, height));
  }

  if (handle === "w" || handle === "e") {
    const maxAvailW = handle === "w" ? right : source.width - left;
    const { lMinW } = resolveLockedMin(maxAvailW, source.height);
    width = Math.max(lMinW, Math.min(maxAvailW, width));
    height = Math.round(width / aspectRatio);
    if (height > source.height) {
      height = source.height;
      width = Math.max(1, Math.round(height * aspectRatio));
    }
    const centerY = (top + bottom) / 2;
    top = Math.max(0, Math.min(source.height - height, Math.round(centerY - height / 2)));
    if (handle === "w") {
      left = Math.max(0, right - width);
    } else {
      right = Math.min(source.width, left + width);
    }
    return clampCropRect({ x: left, y: top, width, height }, source, Math.min(minSize, width, height));
  }

  // Corner handles: anchor opposite corner and fit within available space
  const anchorX = movesLeft ? right : left;
  const anchorY = movesTop ? bottom : top;
  const maxAvailW = movesLeft ? anchorX : source.width - anchorX;
  const maxAvailH = movesTop ? anchorY : source.height - anchorY;
  const { lMinW, lMinH } = resolveLockedMin(maxAvailW, maxAvailH);

  if (Math.abs(deltaX) >= Math.abs(deltaY)) {
    width = Math.min(maxAvailW, Math.max(lMinW, width));
    height = Math.round(width / aspectRatio);
    if (height > maxAvailH) {
      height = maxAvailH;
      width = Math.round(height * aspectRatio);
    }
  } else {
    height = Math.min(maxAvailH, Math.max(lMinH, height));
    width = Math.round(height * aspectRatio);
    if (width > maxAvailW) {
      width = maxAvailW;
      height = Math.round(width / aspectRatio);
    }
  }

  width = Math.max(1, Math.min(maxAvailW, width));
  height = Math.max(1, Math.min(maxAvailH, height));

  const finalX = movesLeft ? anchorX - width : anchorX;
  const finalY = movesTop ? anchorY - height : anchorY;

  return clampCropRect({ x: finalX, y: finalY, width, height }, source, Math.min(minSize, width, height));
}

/**
 * Converts a natural-pixel CropRect into CSS coordinates inside the rendered
 * object-fit: contain image content box.
 */
export function naturalToPreviewRect(
  crop: CropRect,
  source: ImageDimensions,
  previewBox: CropPreviewBox,
): CropPreviewBox {
  if (!isValidSourceDimensions(source) || previewBox.width <= 0 || previewBox.height <= 0) {
    return { left: 0, top: 0, width: 0, height: 0 };
  }

  const scaleX = previewBox.width / source.width;
  const scaleY = previewBox.height / source.height;

  return {
    left: previewBox.left + crop.x * scaleX,
    top: previewBox.top + crop.y * scaleY,
    width: crop.width * scaleX,
    height: crop.height * scaleY,
  };
}

/**
 * Converts a CSS pointer delta into natural-image pixel delta using the actual
 * rendered image content box dimensions.
 */
export function previewDeltaToNaturalDelta(
  dx: number,
  dy: number,
  source: ImageDimensions,
  previewBox: CropPreviewBox,
): { dx: number; dy: number } {
  if (!isValidSourceDimensions(source) || previewBox.width <= 0 || previewBox.height <= 0) {
    return { dx: 0, dy: 0 };
  }

  return {
    dx: (dx * source.width) / previewBox.width,
    dy: (dy * source.height) / previewBox.height,
  };
}
