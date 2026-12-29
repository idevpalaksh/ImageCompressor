export interface RgbHistogram {
  r: Uint32Array;
  g: Uint32Array;
  b: Uint32Array;
  maxCount: number;
}

const MAX_HISTOGRAM_SAMPLE_DIM = 160;

/**
 * Computes 256-bin R, G, B channel histograms from RGBA pixel data.
 */
export function computeRgbHistogramFromPixels(
  data: Uint8ClampedArray,
): RgbHistogram {
  const r = new Uint32Array(256);
  const g = new Uint32Array(256);
  const b = new Uint32Array(256);

  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3];
    if (alpha === 0) continue;
    r[data[i]] += 1;
    g[data[i + 1]] += 1;
    b[data[i + 2]] += 1;
  }

  let maxCount = 1;
  for (let i = 1; i < 255; i += 1) {
    if (r[i] > maxCount) maxCount = r[i];
    if (g[i] > maxCount) maxCount = g[i];
    if (b[i] > maxCount) maxCount = b[i];
  }
  if (maxCount === 1) {
    for (const idx of [0, 255]) {
      if (r[idx] > maxCount) maxCount = r[idx];
      if (g[idx] > maxCount) maxCount = g[idx];
      if (b[idx] > maxCount) maxCount = b[idx];
    }
  }

  return { r, g, b, maxCount };
}

/**
 * Computes a bounded-memory RGB histogram by drawing the image onto a small
 * 160x160 max scratch canvas so large images never allocate full-frame ImageData.
 */
export async function computeRgbHistogramFromBlob(
  blob: Blob,
  signal?: AbortSignal,
): Promise<RgbHistogram | null> {
  if (signal?.aborted || typeof document === "undefined") {
    return null;
  }

  let objectUrl: string | null = null;
  let bitmap: ImageBitmap | null = null;

  try {
    let sourceWidth = 0;
    let sourceHeight = 0;
    let drawSource: CanvasImageSource | null = null;

    if (typeof createImageBitmap === "function") {
      try {
        bitmap = await createImageBitmap(blob);
        sourceWidth = bitmap.width;
        sourceHeight = bitmap.height;
        drawSource = bitmap;
      } catch {
        bitmap = null;
      }
    }

    if (!drawSource) {
      objectUrl = URL.createObjectURL(blob);
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Failed to decode image for histogram"));
        el.src = objectUrl!;
      });
      sourceWidth = img.naturalWidth || img.width;
      sourceHeight = img.naturalHeight || img.height;
      drawSource = img;
    }

    if (signal?.aborted || sourceWidth <= 0 || sourceHeight <= 0) {
      return null;
    }

    const scale = Math.min(
      1,
      MAX_HISTOGRAM_SAMPLE_DIM / Math.max(sourceWidth, sourceHeight),
    );
    const width = Math.max(1, Math.round(sourceWidth * scale));
    const height = Math.max(1, Math.round(sourceHeight * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) {
      return null;
    }

    ctx.drawImage(drawSource, 0, 0, width, height);
    const imageData = ctx.getImageData(0, 0, width, height);
    return computeRgbHistogramFromPixels(imageData.data);
  } catch {
    return null;
  } finally {
    if (bitmap) {
      bitmap.close();
    }
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}
