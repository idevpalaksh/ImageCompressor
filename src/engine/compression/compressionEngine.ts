import type {
  CompressionRequest,
  CompressionResponse,
  CompressionStatus,
} from "../../types/compression";
import { decodeImageFile } from "../decoding/imageDecoder";
import { encodeWithCanvas } from "./canvasEncoder";
import { isValidTargetBytes, searchTargetSize } from "./targetSizeSearch";

export interface CompressionEngineDeps {
  decode: typeof decodeImageFile;
  encode: typeof encodeWithCanvas;
}

const DEFAULT_DEPS: CompressionEngineDeps = {
  decode: decodeImageFile,
  encode: encodeWithCanvas,
};

function cancelledResponse(): CompressionResponse {
  return {
    ok: false,
    code: "CANCELLED",
    message: "Compression was cancelled.",
  };
}

export function calculateCompressionMetrics(
  originalBytesRaw: number,
  outputBytesRaw: number,
): {
  originalBytes: number;
  outputBytes: number;
  bytesSaved: number;
  bytesDelta: number;
  percentSaved: number;
  status: CompressionStatus;
} {
  const originalBytes = Number.isFinite(originalBytesRaw) ? Math.max(0, originalBytesRaw) : 0;
  const outputBytes = Number.isFinite(outputBytesRaw) ? Math.max(0, outputBytesRaw) : 0;
  const bytesDelta = outputBytes - originalBytes;
  const bytesSaved = Math.max(0, originalBytes - outputBytes);
  const percentSaved =
    bytesSaved > 0 && originalBytes > 0
      ? Number(((bytesSaved / originalBytes) * 100).toFixed(1))
      : 0;

  let status: CompressionStatus;
  if (outputBytes < originalBytes) {
    status = "compressed";
  } else if (outputBytes === originalBytes) {
    status = "no-savings";
  } else {
    status = "larger-than-original";
  }

  return {
    originalBytes,
    outputBytes,
    bytesSaved,
    bytesDelta,
    percentSaved,
    status,
  };
}

export async function compressImageFile(
  request: CompressionRequest,
  deps: CompressionEngineDeps = DEFAULT_DEPS,
): Promise<CompressionResponse> {
  const {
    file,
    detectedFormat,
    outputFormat = detectedFormat,
    mode = "quality",
    quality,
    targetBytes,
    allowAlphaFlatten,
    flattenBackground,
    limits,
    signal,
  } = request;

  if (signal?.aborted) {
    return cancelledResponse();
  }

  if (mode === "target-size" && !isValidTargetBytes(targetBytes)) {
    return {
      ok: false,
      code: "INVALID_TARGET_SIZE",
      message: "Target size must be between 5 KB and 50 MB.",
    };
  }

  try {
    const decodeResult = await deps.decode(file, detectedFormat, { limits, signal });
    if (!decodeResult.ok) {
      return {
        ok: false,
        code: decodeResult.code,
        message: decodeResult.message,
      };
    }

    const decoded = decodeResult.image;
    try {
      if (signal?.aborted) {
        return cancelledResponse();
      }

      if (mode === "target-size") {
        const searchResult = await searchTargetSize({
          source: decoded,
          sourceFormat: detectedFormat,
          outputFormat,
          targetBytes: targetBytes!,
          allowAlphaFlatten,
          flattenBackground,
          signal,
          encode: deps.encode,
        });

        if (signal?.aborted) {
          return cancelledResponse();
        }

        if (!searchResult.ok) {
          return {
            ok: false,
            code: searchResult.code,
            message: searchResult.message,
          };
        }

        const { encodeResult, targetReached, attemptsUsed } = searchResult;
        const metrics = calculateCompressionMetrics(file.size, encodeResult.blob.size);
        const warnings: string[] = [];

        if (encodeResult.alphaFlattened) {
          warnings.push(
            "Transparent areas were flattened onto a solid background for JPEG output.",
          );
        }

        if (!targetReached) {
          warnings.push(
            outputFormat === "image/png"
              ? "PNG uses lossless encoding and could not reach the target size. Consider converting to WebP or JPEG."
              : "Target size could not be reached within the quality range (5%–95%). Returning the smallest sampled output.",
          );
        }

        if (metrics.status === "larger-than-original") {
          warnings.push("Compressed output is larger than the original file.");
        }

        return {
          ok: true,
          result: {
            blob: encodeResult.blob,
            outputFormat: encodeResult.outputFormat,
            originalBytes: metrics.originalBytes,
            outputBytes: metrics.outputBytes,
            bytesSaved: metrics.bytesSaved,
            bytesDelta: metrics.bytesDelta,
            percentSaved: metrics.percentSaved,
            status: metrics.status,
            requestedQuality: encodeResult.requestedQuality,
            targetReached,
            attemptsUsed,
            targetBytes: searchResult.targetBytes,
            dimensions: encodeResult.dimensions,
            warnings,
          },
        };
      }

      const encodeResult = await deps.encode({
        source: decoded,
        sourceFormat: detectedFormat,
        outputFormat,
        quality,
        allowAlphaFlatten,
        flattenBackground,
      });

      if (signal?.aborted) {
        return cancelledResponse();
      }

      if (!encodeResult.ok) {
        return {
          ok: false,
          code: encodeResult.code,
          message: encodeResult.message,
        };
      }

      const metrics = calculateCompressionMetrics(file.size, encodeResult.blob.size);
      const warnings: string[] = [];

      if (encodeResult.alphaFlattened) {
        warnings.push(
          "Transparent areas were flattened onto a solid background for JPEG output.",
        );
      }

      if (metrics.status === "larger-than-original") {
        warnings.push("Compressed output is larger than the original file.");
      }

      return {
        ok: true,
        result: {
          blob: encodeResult.blob,
          outputFormat: encodeResult.outputFormat,
          originalBytes: metrics.originalBytes,
          outputBytes: metrics.outputBytes,
          bytesSaved: metrics.bytesSaved,
          bytesDelta: metrics.bytesDelta,
          percentSaved: metrics.percentSaved,
          status: metrics.status,
          requestedQuality: encodeResult.requestedQuality,
          dimensions: encodeResult.dimensions,
          warnings,
        },
      };
    } finally {
      decoded.close();
    }
  } catch {
    if (signal?.aborted) {
      return cancelledResponse();
    }
    return {
      ok: false,
      code: "ENCODE_FAILED",
      message: "An unexpected error occurred while compressing the image.",
    };
  }
}
