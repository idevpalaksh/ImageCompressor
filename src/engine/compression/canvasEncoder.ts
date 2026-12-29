import type { EncodeOptions, EncodeResult } from "../../types/compression";
import { inspectCanvasAlpha } from "./alphaCheck";

export const DEFAULT_QUALITY = 80;
export const DEFAULT_FLATTEN_BACKGROUND = "#ffffff";

export function normalizeQuality(quality: number = DEFAULT_QUALITY): {
  uiQuality: number;
  browserQuality: number;
} {
  const finite = Number.isFinite(quality) ? quality : DEFAULT_QUALITY;
  const uiQuality = Math.min(100, Math.max(1, Math.round(finite)));
  return {
    uiQuality,
    browserQuality: uiQuality / 100,
  };
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality?: number,
): Promise<Blob | null> {
  return new Promise((resolve, reject) => {
    try {
      if (quality === undefined) {
        canvas.toBlob((blob) => resolve(blob), mimeType);
      } else {
        canvas.toBlob((blob) => resolve(blob), mimeType, quality);
      }
    } catch (error) {
      reject(error);
    }
  });
}

export async function encodeWithCanvas(options: EncodeOptions): Promise<EncodeResult> {
  const {
    source,
    sourceFormat,
    outputFormat,
    sourceRect,
    targetWidth = sourceRect ? sourceRect.width : source.width,
    targetHeight = sourceRect ? sourceRect.height : source.height,
    quality,
    allowAlphaFlatten = false,
    flattenBackground = DEFAULT_FLATTEN_BACKGROUND,
  } = options;

  if (typeof document === "undefined" || typeof document.createElement !== "function") {
    return {
      ok: false,
      code: "CANVAS_CONTEXT_UNAVAILABLE",
      message: "Canvas encoding is unavailable in this environment.",
    };
  }

  const canvas = document.createElement("canvas");

  try {
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return {
        ok: false,
        code: "CANVAS_CONTEXT_UNAVAILABLE",
        message: "Could not acquire a 2D canvas context for encoding.",
      };
    }

    const drawable = source.kind === "bitmap" ? source.bitmap : source.element;
    try {
      if (sourceRect) {
        if (
          !Number.isFinite(sourceRect.x) ||
          !Number.isFinite(sourceRect.y) ||
          !Number.isFinite(sourceRect.width) ||
          !Number.isFinite(sourceRect.height) ||
          sourceRect.x < 0 ||
          sourceRect.y < 0 ||
          sourceRect.width <= 0 ||
          sourceRect.height <= 0 ||
          sourceRect.x + sourceRect.width > source.width ||
          sourceRect.y + sourceRect.height > source.height
        ) {
          return {
            ok: false,
            code: "ENCODE_FAILED",
            message: "Source crop rectangle is outside image bounds.",
          };
        }
        ctx.drawImage(
          drawable,
          sourceRect.x,
          sourceRect.y,
          sourceRect.width,
          sourceRect.height,
          0,
          0,
          targetWidth,
          targetHeight,
        );
      } else {
        ctx.drawImage(drawable, 0, 0, targetWidth, targetHeight);
      }
    } catch {
      return {
        ok: false,
        code: "ENCODE_FAILED",
        message: "Failed to draw decoded image onto canvas.",
      };
    }

    let alphaFlattened = false;

    if (outputFormat === "image/jpeg" && sourceFormat !== "image/jpeg") {
      const alphaCheck = inspectCanvasAlpha(ctx, targetWidth, targetHeight);
      if (!alphaCheck.ok) {
        return alphaCheck;
      }

      if (alphaCheck.hasAlpha) {
        if (!allowAlphaFlatten) {
          return {
            ok: false,
            code: "TRANSPARENCY_REQUIRES_CONFIRMATION",
            message:
              "This image contains transparency, which JPEG does not support. Confirm flattening onto a background color or choose PNG/WebP.",
          };
        }

        const previousComposite = ctx.globalCompositeOperation;
        try {
          ctx.globalCompositeOperation = "destination-over";
          ctx.fillStyle = flattenBackground;
          ctx.fillRect(0, 0, targetWidth, targetHeight);
          alphaFlattened = true;
        } catch {
          return {
            ok: false,
            code: "ENCODE_FAILED",
            message: "Failed to flatten transparent background before JPEG encoding.",
          };
        } finally {
          ctx.globalCompositeOperation = previousComposite;
        }
      }
    }

    const isLossyFormat = outputFormat === "image/jpeg" || outputFormat === "image/webp";
    const normalized = isLossyFormat ? normalizeQuality(quality) : undefined;

    let blob: Blob | null;
    try {
      blob = await canvasToBlob(canvas, outputFormat, normalized?.browserQuality);
    } catch {
      return {
        ok: false,
        code: "ENCODE_FAILED",
        message: `Browser failed while encoding ${outputFormat}.`,
      };
    }

    if (!blob) {
      return {
        ok: false,
        code: "ENCODE_FAILED",
        message: `Browser returned an empty result when encoding ${outputFormat}.`,
      };
    }

    const actualType = blob.type.trim().toLowerCase();
    if (actualType !== outputFormat) {
      return {
        ok: false,
        code: "UNSUPPORTED_OUTPUT_FORMAT",
        message: `Requested ${outputFormat}, but the browser encoded ${actualType || "an unknown format"} instead.`,
      };
    }

    return {
      ok: true,
      blob,
      outputFormat,
      dimensions: { width: targetWidth, height: targetHeight },
      requestedQuality: normalized?.uiQuality,
      alphaFlattened,
    };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}
