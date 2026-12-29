import type { CropRequest, CropResponse } from "../../types/crop";
import { encodeWithCanvas } from "../compression/canvasEncoder";
import { calculateCompressionMetrics } from "../compression/compressionEngine";
import { checkDimensionLimits } from "../decoding/dimensionParser";
import { decodeImageFile } from "../decoding/imageDecoder";
import { validateCropRect } from "./cropCalculator";

export interface CropEngineDeps {
  decode: typeof decodeImageFile;
  encode: typeof encodeWithCanvas;
}

const DEFAULT_DEPS: CropEngineDeps = {
  decode: decodeImageFile,
  encode: encodeWithCanvas,
};

function cancelledResponse(): CropResponse {
  return {
    ok: false,
    code: "CANCELLED",
    message: "Crop was cancelled.",
  };
}

/**
 * Decodes an original image File (with EXIF orientation), validates the crop
 * rectangle against decoded dimensions, encodes the cropped region via Canvas,
 * and always releases decoded bitmap/element resources.
 */
export async function cropImageFile(
  request: CropRequest,
  deps: CropEngineDeps = DEFAULT_DEPS,
): Promise<CropResponse> {
  const {
    file,
    detectedFormat,
    outputFormat = detectedFormat,
    crop,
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

      const validation = validateCropRect(crop, originalDimensions);
      if (!validation.ok) {
        return validation;
      }

      const validCrop = validation.crop;
      const limitFailure = checkDimensionLimits(
        validCrop.width,
        validCrop.height,
        limits,
      );
      if (limitFailure) {
        return {
          ok: false,
          code:
            limitFailure.code === "INVALID_HEADER"
              ? "INVALID_CROP_RECT"
              : limitFailure.code,
          message: limitFailure.message,
        };
      }

      const encodeResult = await deps.encode({
        source: decoded,
        sourceFormat: detectedFormat,
        outputFormat,
        sourceRect: validCrop,
        targetWidth: validCrop.width,
        targetHeight: validCrop.height,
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

      if (metrics.status === "larger-than-original") {
        warnings.push("Cropped output file size is larger than the original file.");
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
          appliedCrop: validCrop,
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
      message: "An unexpected error occurred while cropping the image.",
    };
  }
}
