import type { AlphaCheckResult } from "../../types/compression";

export const ALPHA_STRIP_HEIGHT = 64;

/**
 * Exact strip-based alpha-channel inspection.
 *
 * Scans horizontal strips of at most ALPHA_STRIP_HEIGHT rows so peak temporary
 * ImageData memory stays bounded (e.g., ~3.07 MB at 12,000 px wide instead of
 * ~100 MB for a full 25 MP frame), while still checking every pixel's alpha.
 */
export function inspectCanvasAlpha(
  ctx: Pick<CanvasRenderingContext2D, "getImageData">,
  width: number,
  height: number,
): AlphaCheckResult {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    return {
      ok: false,
      code: "ALPHA_CHECK_FAILED",
      message: "Cannot inspect alpha on invalid canvas dimensions.",
    };
  }

  try {
    for (let y = 0; y < height; y += ALPHA_STRIP_HEIGHT) {
      const stripHeight = Math.min(ALPHA_STRIP_HEIGHT, height - y);
      const imageData = ctx.getImageData(0, y, width, stripHeight);
      const { data } = imageData;

      for (let i = 3; i < data.length; i += 4) {
        if ((data[i] ?? 255) < 255) {
          return { ok: true, hasAlpha: true };
        }
      }
    }

    return { ok: true, hasAlpha: false };
  } catch {
    return {
      ok: false,
      code: "ALPHA_CHECK_FAILED",
      message: "Could not inspect image transparency due to browser memory or canvas limits.",
    };
  }
}
