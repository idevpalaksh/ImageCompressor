import type {
  DecodeLimits,
  DecodeResult,
  OrientationBehavior,
} from "../../types/compression";
import type { SupportedImageFormat } from "../../types/image";
import {
  checkDimensionLimits,
  inspectImageDimensions,
} from "./dimensionParser";

export interface DecodeImageOptions {
  limits?: DecodeLimits;
  signal?: AbortSignal;
}

function cancelledResult(): DecodeResult {
  return {
    ok: false,
    code: "CANCELLED",
    message: "Image decoding was cancelled.",
  };
}

async function decodeWithImageBitmap(
  file: File,
  signal?: AbortSignal,
): Promise<{ bitmap: ImageBitmap; orientationApplied: OrientationBehavior }> {
  try {
    const bitmap = await createImageBitmap(file, {
      imageOrientation: "from-image",
    });
    return { bitmap, orientationApplied: "from-image" };
  } catch (error) {
    // Only retry without options when options dictionary is unsupported (TypeError)
    // and decoding was not cancelled.
    if (signal?.aborted || !(error instanceof TypeError)) {
      throw error;
    }
    const bitmap = await createImageBitmap(file);
    return { bitmap, orientationApplied: "browser-default" };
  }
}

function validateDecodedDimensions(
  width: number,
  height: number,
  limits?: DecodeLimits,
): DecodeResult | null {
  const limitFailure = checkDimensionLimits(width, height, limits);
  if (!limitFailure) {
    return null;
  }

  return {
    ok: false,
    code: limitFailure.code === "INVALID_HEADER" ? "DECODE_FAILED" : limitFailure.code,
    message:
      limitFailure.code === "INVALID_HEADER"
        ? "Decoded image has invalid dimensions."
        : limitFailure.message,
  };
}

async function decodeWithImageElement(
  file: File,
  signal?: AbortSignal,
): Promise<HTMLImageElement> {
  const objectUrl = URL.createObjectURL(file);

  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();

    const cleanup = () => {
      img.onload = null;
      img.onerror = null;
      signal?.removeEventListener("abort", handleAbort);
      URL.revokeObjectURL(objectUrl);
    };

    const handleAbort = () => {
      cleanup();
      img.src = "";
      reject(new DOMException("Aborted", "AbortError"));
    };

    if (signal?.aborted) {
      handleAbort();
      return;
    }

    signal?.addEventListener("abort", handleAbort, { once: true });

    img.onload = () => {
      cleanup();
      resolve(img);
    };

    img.onerror = () => {
      cleanup();
      reject(new Error("Failed to decode image element."));
    };

    img.src = objectUrl;
  });
}

export async function decodeImageFile(
  file: File,
  detectedFormat: SupportedImageFormat,
  options: DecodeImageOptions = {},
): Promise<DecodeResult> {
  const { limits, signal } = options;

  if (signal?.aborted) {
    return cancelledResult();
  }

  const headerCheck = await inspectImageDimensions(file, detectedFormat, limits);
  if (signal?.aborted) {
    return cancelledResult();
  }

  if (!headerCheck.ok) {
    return {
      ok: false,
      code: headerCheck.code,
      message: headerCheck.message,
    };
  }

  if (typeof createImageBitmap === "function") {
    let bitmap: ImageBitmap | null = null;
    try {
      const decoded = await decodeWithImageBitmap(file, signal);
      bitmap = decoded.bitmap;

      if (signal?.aborted) {
        bitmap.close();
        bitmap = null;
        return cancelledResult();
      }

      const dimensionFailure = validateDecodedDimensions(
        bitmap.width,
        bitmap.height,
        limits,
      );
      if (dimensionFailure) {
        bitmap.close();
        bitmap = null;
        return dimensionFailure;
      }

      const ownedBitmap = bitmap;
      let closed = false;
      return {
        ok: true,
        image: {
          kind: "bitmap",
          bitmap: ownedBitmap,
          width: ownedBitmap.width,
          height: ownedBitmap.height,
          orientationApplied: decoded.orientationApplied,
          close: () => {
            if (!closed) {
              closed = true;
              ownedBitmap.close();
            }
          },
        },
      };
    } catch {
      bitmap?.close();
      if (signal?.aborted) {
        return cancelledResult();
      }
      return {
        ok: false,
        code: "DECODE_FAILED",
        message: `Could not decode "${file.name}". The file may be corrupt.`,
      };
    }
  }

  if (
    typeof Image !== "undefined" &&
    typeof URL !== "undefined" &&
    typeof URL.createObjectURL === "function"
  ) {
    let img: HTMLImageElement | null = null;
    try {
      img = await decodeWithImageElement(file, signal);

      if (signal?.aborted) {
        img.src = "";
        return cancelledResult();
      }

      const dimensionFailure = validateDecodedDimensions(
        img.naturalWidth,
        img.naturalHeight,
        limits,
      );
      if (dimensionFailure) {
        img.src = "";
        return dimensionFailure;
      }

      const ownedElement = img;
      let closed = false;
      return {
        ok: true,
        image: {
          kind: "element",
          element: ownedElement,
          width: ownedElement.naturalWidth,
          height: ownedElement.naturalHeight,
          orientationApplied: "browser-default",
          close: () => {
            if (!closed) {
              closed = true;
              ownedElement.src = "";
            }
          },
        },
      };
    } catch (error) {
      if (signal?.aborted || (error instanceof DOMException && error.name === "AbortError")) {
        return cancelledResult();
      }
      return {
        ok: false,
        code: "DECODE_FAILED",
        message: `Could not decode "${file.name}". The file may be corrupt.`,
      };
    }
  }

  return {
    ok: false,
    code: "DECODER_UNAVAILABLE",
    message: "This browser does not support image decoding.",
  };
}
