import type {
  CompressionErrorCode,
  DecodedImageSource,
  EncodeOptions,
  EncodeResult,
  EncodeSuccess,
} from "../../types/compression";
import type { SupportedImageFormat } from "../../types/image";
import { encodeWithCanvas } from "./canvasEncoder";
import { MAX_TARGET_BYTES, MIN_TARGET_BYTES } from "./targetSizeParser";

export const MIN_SEARCH_QUALITY = 5;
export const MAX_SEARCH_QUALITY = 95;
export const MAX_SEARCH_ATTEMPTS = 7;

export interface TargetSizeSearchOptions {
  source: DecodedImageSource;
  sourceFormat: SupportedImageFormat;
  outputFormat: SupportedImageFormat;
  targetBytes: number;
  allowAlphaFlatten?: boolean;
  flattenBackground?: string;
  signal?: AbortSignal;
  encode?: (options: EncodeOptions) => Promise<EncodeResult>;
}

export type TargetSizeSearchResult =
  | {
      ok: true;
      encodeResult: EncodeSuccess;
      targetReached: boolean;
      attemptsUsed: number;
      targetBytes: number;
    }
  | {
      ok: false;
      code: CompressionErrorCode;
      message: string;
    };

function cancelledSearch(): TargetSizeSearchResult {
  return {
    ok: false,
    code: "CANCELLED",
    message: "Compression was cancelled.",
  };
}

export function isValidTargetBytes(targetBytes: number | undefined): targetBytes is number {
  return (
    typeof targetBytes === "number" &&
    Number.isFinite(targetBytes) &&
    targetBytes >= MIN_TARGET_BYTES &&
    targetBytes <= MAX_TARGET_BYTES
  );
}

/**
 * Bounded binary-search-style quality sampler for JPEG and WebP target-size
 * compression (and single-pass lossless check for PNG).
 *
 * Returns the best sampled candidate within MAX_SEARCH_ATTEMPTS, not a global
 * optimum guarantee, because browser encoder output sizes may be non-monotonic.
 */
export async function searchTargetSize(
  options: TargetSizeSearchOptions,
): Promise<TargetSizeSearchResult> {
  const {
    source,
    sourceFormat,
    outputFormat,
    targetBytes,
    allowAlphaFlatten,
    flattenBackground,
    signal,
    encode = encodeWithCanvas,
  } = options;

  if (!isValidTargetBytes(targetBytes)) {
    return {
      ok: false,
      code: "INVALID_TARGET_SIZE",
      message: "Target size must be between 5 KB and 50 MB.",
    };
  }

  if (signal?.aborted) {
    return cancelledSearch();
  }

  if (outputFormat === "image/png") {
    const pngResult = await encode({
      source,
      sourceFormat,
      outputFormat,
      allowAlphaFlatten,
      flattenBackground,
    });

    if (signal?.aborted) {
      return cancelledSearch();
    }

    if (!pngResult.ok) {
      return {
        ok: false,
        code: pngResult.code,
        message: pngResult.message,
      };
    }

    return {
      ok: true,
      encodeResult: pngResult,
      targetReached: pngResult.blob.size <= targetBytes,
      attemptsUsed: 1,
      targetBytes,
    };
  }

  if (outputFormat !== "image/jpeg" && outputFormat !== "image/webp") {
    return {
      ok: false,
      code: "UNSUPPORTED_OUTPUT_FORMAT",
      message: "Target-size compression supports JPEG, WebP, and lossless PNG.",
    };
  }

  let low = MIN_SEARCH_QUALITY;
  let high = MAX_SEARCH_QUALITY;
  let attemptsUsed = 0;

  let bestUnderTarget: EncodeSuccess | null = null;
  let smallestOverall: EncodeSuccess | null = null;

  while (low <= high && attemptsUsed < MAX_SEARCH_ATTEMPTS) {
    if (signal?.aborted) {
      bestUnderTarget = null;
      smallestOverall = null;
      return cancelledSearch();
    }

    const mid = Math.floor((low + high) / 2);
    attemptsUsed += 1;

    const res = await encode({
      source,
      sourceFormat,
      outputFormat,
      quality: mid,
      allowAlphaFlatten,
      flattenBackground,
    });

    if (signal?.aborted) {
      bestUnderTarget = null;
      smallestOverall = null;
      return cancelledSearch();
    }

    if (!res.ok) {
      bestUnderTarget = null;
      smallestOverall = null;
      return {
        ok: false,
        code: res.code,
        message: res.message,
      };
    }

    if (!smallestOverall || res.blob.size < smallestOverall.blob.size) {
      smallestOverall = res;
    }

    if (res.blob.size <= targetBytes) {
      if (
        !bestUnderTarget ||
        mid > (bestUnderTarget.requestedQuality ?? 0) ||
        (mid === bestUnderTarget.requestedQuality &&
          res.blob.size < bestUnderTarget.blob.size)
      ) {
        bestUnderTarget = res;
      }
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  if (bestUnderTarget) {
    smallestOverall = null;
    return {
      ok: true,
      encodeResult: bestUnderTarget,
      targetReached: true,
      attemptsUsed,
      targetBytes,
    };
  }

  if (smallestOverall) {
    return {
      ok: true,
      encodeResult: smallestOverall,
      targetReached: false,
      attemptsUsed,
      targetBytes,
    };
  }

  return {
    ok: false,
    code: "ENCODE_FAILED",
    message: "Failed to encode a valid image candidate.",
  };
}
