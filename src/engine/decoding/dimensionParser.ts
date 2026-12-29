import type {
  DecodeLimits,
  DimensionFailure,
  DimensionParseResult,
  ImageDimensions,
} from "../../types/compression";
import type { SupportedImageFormat } from "../../types/image";
import { readFileHeader } from "../validation/magicBytes";

export const MAX_DECODE_DIMENSION = 12_000;
export const MAX_DECODE_PIXELS = 25_000_000;

const INITIAL_HEADER_READ_BYTES = 65_536;
const MAX_JPEG_HEADER_READ_BYTES = 524_288;

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;

const JPEG_SOF_MARKERS = new Set([
  0xc0, 0xc1, 0xc2, 0xc3,
  0xc5, 0xc6, 0xc7,
  0xc9, 0xca, 0xcb,
  0xcd, 0xce, 0xcf,
]);

export function checkDimensionLimits(
  width: number,
  height: number,
  limits: DecodeLimits = {},
): DimensionFailure | null {
  const maxDimension = limits.maxDimension ?? MAX_DECODE_DIMENSION;
  const maxPixels = limits.maxPixels ?? MAX_DECODE_PIXELS;

  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return {
      ok: false,
      code: "INVALID_HEADER",
      message: "Image dimensions must be positive integers.",
    };
  }

  if (width > maxDimension || height > maxDimension) {
    return {
      ok: false,
      code: "DIMENSIONS_TOO_LARGE",
      message: `Image dimensions (${width}x${height}) exceed the ${maxDimension} px limit.`,
    };
  }

  // Division check prevents integer multiplication overflow for large inputs.
  if (width > Math.floor(maxPixels / height)) {
    return {
      ok: false,
      code: "DIMENSIONS_TOO_LARGE",
      message: `Image pixel count (${width}x${height}) exceeds the ${maxPixels.toLocaleString("en-US")} pixel limit.`,
    };
  }

  return null;
}

function readAscii(bytes: Uint8Array, offset: number, length: number): string {
  let out = "";
  for (let i = 0; i < length; i++) {
    out += String.fromCharCode(bytes[offset + i] ?? 0);
  }
  return out;
}

function parsePngDimensions(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 24) {
    return null;
  }

  for (let i = 0; i < PNG_SIGNATURE.length; i++) {
    if (bytes[i] !== PNG_SIGNATURE[i]) {
      return null;
    }
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const ihdrLength = view.getUint32(8, false);
  const chunkType = readAscii(bytes, 12, 4);
  if (chunkType !== "IHDR" || ihdrLength < 13) {
    return null;
  }

  const width = view.getUint32(16, false);
  const height = view.getUint32(20, false);
  return { width, height };
}

function parseWebpDimensions(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 16) {
    return null;
  }

  if (readAscii(bytes, 0, 4) !== "RIFF" || readAscii(bytes, 8, 4) !== "WEBP") {
    return null;
  }

  const chunkType = readAscii(bytes, 12, 4);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  if (chunkType === "VP8 ") {
    if (bytes.length < 30) return null;
    // Keyframe bit (bit 0 of frame tag) must be 0, and sync code 9D 01 2A at 23..25.
    const isKeyframe = (bytes[20]! & 0x01) === 0;
    const hasStartCode =
      bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a;
    if (!isKeyframe || !hasStartCode) {
      return null;
    }
    const width = view.getUint16(26, true) & 0x3fff;
    const height = view.getUint16(28, true) & 0x3fff;
    return { width, height };
  }

  if (chunkType === "VP8L") {
    if (bytes.length < 25 || bytes[20] !== 0x2f) {
      return null;
    }
    const bits = view.getUint32(21, true);
    const width = (bits & 0x3fff) + 1;
    const height = ((bits >> 14) & 0x3fff) + 1;
    return { width, height };
  }

  if (chunkType === "VP8X") {
    if (bytes.length < 30) {
      return null;
    }
    const width = (bytes[24]! | (bytes[25]! << 8) | (bytes[26]! << 16)) + 1;
    const height = (bytes[27]! | (bytes[28]! << 8) | (bytes[29]! << 16)) + 1;
    return { width, height };
  }

  return null;
}

function parseJpegDimensions(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return null;
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 2;

  while (offset < bytes.length) {
    // Find next marker prefix 0xFF
    if (bytes[offset] !== 0xff) {
      return null;
    }

    // Skip padding 0xFF bytes
    while (offset < bytes.length && bytes[offset] === 0xff) {
      offset += 1;
    }
    if (offset >= bytes.length) {
      return null;
    }

    const marker = bytes[offset++]!;

    // Byte stuffing or standalone markers without length
    if (
      marker === 0x00 ||
      marker === 0x01 ||
      (marker >= 0xd0 && marker <= 0xd7) ||
      marker === 0xd8
    ) {
      continue;
    }

    // EOI or SOS (SOF must appear before SOS)
    if (marker === 0xd9 || marker === 0xda) {
      return null;
    }

    if (offset + 2 > bytes.length) {
      return null;
    }

    const segmentLength = view.getUint16(offset, false);
    if (segmentLength < 2 || offset + segmentLength > bytes.length) {
      return null;
    }

    if (JPEG_SOF_MARKERS.has(marker)) {
      if (segmentLength < 7 || offset + 7 > bytes.length) {
        return null;
      }
      const height = view.getUint16(offset + 3, false);
      const width = view.getUint16(offset + 5, false);
      return { width, height };
    }

    offset += segmentLength;
  }

  return null;
}

export function parseDimensionsFromBytes(
  bytes: Uint8Array,
  format: SupportedImageFormat,
  limits: DecodeLimits = {},
): DimensionParseResult {
  let dimensions: ImageDimensions | null = null;

  if (format === "image/jpeg") {
    dimensions = parseJpegDimensions(bytes);
  } else if (format === "image/png") {
    dimensions = parsePngDimensions(bytes);
  } else if (format === "image/webp") {
    dimensions = parseWebpDimensions(bytes);
  } else {
    return {
      ok: false,
      code: "UNSUPPORTED_FORMAT",
      message: "Unsupported image format.",
    };
  }

  if (!dimensions) {
    return {
      ok: false,
      code: "INVALID_HEADER",
      message: "Could not read valid image dimensions from file header.",
    };
  }

  const limitFailure = checkDimensionLimits(
    dimensions.width,
    dimensions.height,
    limits,
  );
  if (limitFailure) {
    return limitFailure;
  }

  return {
    ok: true,
    dimensions,
    format,
  };
}

export async function inspectImageDimensions(
  file: Blob,
  format: SupportedImageFormat,
  limits: DecodeLimits = {},
): Promise<DimensionParseResult> {
  try {
    const initialBytes = await readFileHeader(file, INITIAL_HEADER_READ_BYTES);
    const initialResult = parseDimensionsFromBytes(initialBytes, format, limits);

    // JPEG files with large EXIF/ICC segments may place SOF beyond 64 KB.
    if (
      !initialResult.ok &&
      initialResult.code === "INVALID_HEADER" &&
      format === "image/jpeg" &&
      file.size > INITIAL_HEADER_READ_BYTES
    ) {
      const extendedBytes = await readFileHeader(file, MAX_JPEG_HEADER_READ_BYTES);
      return parseDimensionsFromBytes(extendedBytes, format, limits);
    }

    return initialResult;
  } catch {
    return {
      ok: false,
      code: "INVALID_HEADER",
      message: "Could not read image header.",
    };
  }
}
