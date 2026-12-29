import type { ConvertRequest, ConvertResponse } from "../../types/convert";
import type { SupportedImageFormat } from "../../types/image";
import { encodeWithCanvas } from "../compression/canvasEncoder";
import { calculateCompressionMetrics } from "../compression/compressionEngine";
import { decodeImageFile } from "../decoding/imageDecoder";

export const DEFAULT_CONVERT_QUALITY = 92;

const SUPPORTED_CONVERT_FORMATS = new Set<SupportedImageFormat>([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export interface ConvertEngineDeps {
  decode: typeof decodeImageFile;
  encode: typeof encodeWithCanvas;
}

const DEFAULT_DEPS: ConvertEngineDeps = {
  decode: decodeImageFile,
  encode: encodeWithCanvas,
};

function cancelledResponse(): ConvertResponse {
  return {
    ok: false,
    code: "CANCELLED",
    message: "Conversion was cancelled.",
  };
}

/**
 * Converts an uploaded image File to another supported format (JPEG, PNG, WebP),
 * preserving original dimensions, EXIF orientation, and transparency where supported.
 */
export async function convertImageFile(
  request: ConvertRequest,
  deps: ConvertEngineDeps = DEFAULT_DEPS,
): Promise<ConvertResponse> {
  const {
    file,
    detectedFormat,
    outputFormat,
    quality = DEFAULT_CONVERT_QUALITY,
    allowAlphaFlatten,
    flattenBackground,
    limits,
    signal,
  } = request;

  if (signal?.aborted) {
    return cancelledResponse();
  }

  if (!SUPPORTED_CONVERT_FORMATS.has(outputFormat)) {
    return {
      ok: false,
      code: "UNSUPPORTED_OUTPUT_FORMAT",
      message: `Unsupported target format: ${String(outputFormat)}.`,
    };
  }

  if (detectedFormat === outputFormat) {
    return {
      ok: true,
      noop: true,
      format: outputFormat,
      message: "Already in the selected format (no conversion needed).",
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

      const encodeResult = await deps.encode({
        source: decoded,
        sourceFormat: detectedFormat,
        outputFormat,
        targetWidth: decoded.width,
        targetHeight: decoded.height,
        quality: outputFormat === "image/png" ? undefined : quality,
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

      const metrics = calculateCompressionMetrics(
        file.size,
        encodeResult.blob.size,
      );
      const warnings: string[] = [];

      if (encodeResult.alphaFlattened) {
        warnings.push(
          "Transparent areas were flattened onto a white background for JPEG output.",
        );
      }

      if (metrics.status === "larger-than-original") {
        warnings.push(
          "Converted output file size is larger than the original file.",
        );
      }

      return {
        ok: true,
        noop: false,
        result: {
          blob: encodeResult.blob,
          sourceFormat: detectedFormat,
          outputFormat: encodeResult.outputFormat,
          originalBytes: metrics.originalBytes,
          outputBytes: metrics.outputBytes,
          bytesSaved: metrics.bytesSaved,
          bytesDelta: metrics.bytesDelta,
          percentSaved: metrics.percentSaved,
          status: metrics.status,
          dimensions: encodeResult.dimensions,
          requestedQuality: encodeResult.requestedQuality,
          alphaFlattened: encodeResult.alphaFlattened,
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
      message: "An unexpected error occurred while converting the image.",
    };
  }
}
