import type { DecodeLimits, ImageDimensions } from "../../types/compression";
import type {
  ResizeCalculationResult,
  ResizeConfig,
  ResizePreset,
} from "../../types/resize";
import { checkDimensionLimits } from "../decoding/dimensionParser";

export const RESIZE_PRESET_DIMENSIONS: Record<
  Exclude<ResizePreset, "custom">,
  ImageDimensions
> = {
  hd: { width: 1280, height: 720 },
  "full-hd": { width: 1920, height: 1080 },
  square: { width: 1080, height: 1080 },
  "800x600": { width: 800, height: 600 },
};

function isPositiveFinite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function finalizeTarget(
  source: ImageDimensions,
  rawWidth: number,
  rawHeight: number,
  limits?: DecodeLimits,
): ResizeCalculationResult {
  const width = Math.max(1, Math.round(rawWidth));
  const height = Math.max(1, Math.round(rawHeight));

  const limitFailure = checkDimensionLimits(width, height, limits);
  if (limitFailure) {
    return {
      ok: false,
      code:
        limitFailure.code === "INVALID_HEADER"
          ? "INVALID_RESIZE_DIMENSIONS"
          : limitFailure.code,
      message: limitFailure.message,
    };
  }

  return {
    ok: true,
    dimensions: { width, height },
    upscaled: width > source.width || height > source.height,
  };
}

/**
 * Pure dimension calculator for custom dimensions (with optional aspect lock),
 * percentage scaling, fit-within-box, and named presets.
 */
export function calculateTargetDimensions(
  source: ImageDimensions,
  config: ResizeConfig,
  limits?: DecodeLimits,
): ResizeCalculationResult {
  if (
    !Number.isInteger(source.width) ||
    !Number.isInteger(source.height) ||
    source.width <= 0 ||
    source.height <= 0
  ) {
    return {
      ok: false,
      code: "INVALID_RESIZE_DIMENSIONS",
      message: "Source image dimensions must be positive integers.",
    };
  }

  if (config.mode === "percentage") {
    if (!isPositiveFinite(config.percentage)) {
      return {
        ok: false,
        code: "INVALID_RESIZE_PERCENTAGE",
        message: "Resize percentage must be a positive number.",
      };
    }

    const scale = config.percentage / 100;
    return finalizeTarget(
      source,
      source.width * scale,
      source.height * scale,
      limits,
    );
  }

  if (config.mode === "dimensions") {
    const maintainAspect = config.maintainAspectRatio !== false;
    const hasWidth = config.width !== undefined;
    const hasHeight = config.height !== undefined;

    if (
      (hasWidth && !isPositiveFinite(config.width)) ||
      (hasHeight && !isPositiveFinite(config.height)) ||
      (!hasWidth && !hasHeight)
    ) {
      return {
        ok: false,
        code: "INVALID_RESIZE_DIMENSIONS",
        message: "Enter valid positive width or height dimensions.",
      };
    }

    if (!maintainAspect) {
      if (!hasWidth || !hasHeight) {
        return {
          ok: false,
          code: "INVALID_RESIZE_DIMENSIONS",
          message: "Both width and height are required when aspect ratio is unlocked.",
        };
      }
      return finalizeTarget(source, config.width!, config.height!, limits);
    }

    // Aspect ratio locked: never stretch. If both are provided, fit proportionally.
    if (hasWidth && hasHeight) {
      const scale = Math.min(
        config.width! / source.width,
        config.height! / source.height,
      );
      return finalizeTarget(
        source,
        source.width * scale,
        source.height * scale,
        limits,
      );
    }

    if (hasWidth) {
      const scale = config.width! / source.width;
      return finalizeTarget(source, config.width!, source.height * scale, limits);
    }

    const scale = config.height! / source.height;
    return finalizeTarget(source, source.width * scale, config.height!, limits);
  }

  // Fit or Preset mode: preserve aspect ratio and prevent accidental upscaling by default.
  let boxWidth: number | undefined;
  let boxHeight: number | undefined;

  if (config.mode === "preset") {
    const preset = config.preset ?? "full-hd";
    if (preset === "custom") {
      boxWidth = config.maxWidth ?? config.width;
      boxHeight = config.maxHeight ?? config.height;
    } else {
      const dims = RESIZE_PRESET_DIMENSIONS[preset];
      boxWidth = dims.width;
      boxHeight = dims.height;
    }
  } else {
    boxWidth = config.maxWidth ?? config.width;
    boxHeight = config.maxHeight ?? config.height;
  }

  if (!isPositiveFinite(boxWidth) || !isPositiveFinite(boxHeight)) {
    return {
      ok: false,
      code: "INVALID_RESIZE_DIMENSIONS",
      message: "Maximum width and height must be positive numbers.",
    };
  }

  const rawScale = Math.min(boxWidth / source.width, boxHeight / source.height);
  const scale = config.allowUpscale ? rawScale : Math.min(1, rawScale);

  return finalizeTarget(
    source,
    source.width * scale,
    source.height * scale,
    limits,
  );
}
