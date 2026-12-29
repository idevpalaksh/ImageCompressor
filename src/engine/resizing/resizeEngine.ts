import type { ResizeRequest, ResizeResponse } from "../../types/resize";
import { encodeWithCanvas } from "../compression/canvasEncoder";
import { calculateCompressionMetrics } from "../compression/compressionEngine";
import { decodeImageFile } from "../decoding/imageDecoder";
import { calculateTargetDimensions } from "./resizeCalculator";

export interface ResizeEngineDeps {
  decode: typeof decodeImageFile;
  encode: typeof encodeWithCanvas;
}

const DEFAULT_DEPS: ResizeEngineDeps = {
  decode: decodeImageFile,
  encode: encodeWithCanvas,
};

function cancelledResponse(): ResizeResponse {
  return {
    ok: false,
    code: "CANCELLED",
    message: "Resize was cancelled.",
  };
}

/**
 * Decodes an image safely, computes target dimensions, encodes via Canvas,
 * and always releases decoded bitmap/element resources.
 */
export async function resizeImageFile(
  request: ResizeRequest,
  deps: ResizeEngineDeps = DEFAULT_DEPS,
): Promise<ResizeResponse> {
  const {
    file,
    detectedFormat,
    outputFormat = detectedFormat,
    resize,
    quality,
    allowAlphaFlatten,
    flattenBackground,
    limits,
    signal,
  } = request;

  if (signal?.aborted) {
    return cancelledResponse();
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

      const originalDimensions = {
        width: decoded.width,
        height: decoded.height,
      };

      const targetCalc = calculateTargetDimensions(
        originalDimensions,
        resize,
        limits,
      );

      if (!targetCalc.ok) {
        return {
          ok: false,
          code: targetCalc.code,
          message: targetCalc.message,
        };
      }

      const encodeResult = await deps.encode({
        source: decoded,
        sourceFormat: detectedFormat,
        outputFormat,
        targetWidth: targetCalc.dimensions.width,
        targetHeight: targetCalc.dimensions.height,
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

      const metrics = calculateCompressionMetrics(
        file.size,
        encodeResult.blob.size,
      );
      const warnings: string[] = [];

      if (encodeResult.alphaFlattened) {
        warnings.push(
          "Transparent areas were flattened onto a solid background for JPEG output.",
        );
      }

      if (targetCalc.upscaled) {
        warnings.push(
          "Output dimensions are larger than the original image (upscaled).",
        );
      }

      if (metrics.status === "larger-than-original") {
        warnings.push("Resized output file size is larger than the original file.");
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
          originalDimensions,
          outputDimensions: encodeResult.dimensions,
          upscaled: targetCalc.upscaled,
          requestedQuality: encodeResult.requestedQuality,
          appliedConfig: resize,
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
      message: "An unexpected error occurred while resizing the image.",
    };
  }
}
