import type { SupportedImageFormat } from "../../types/image";

export const HEADER_BYTE_LENGTH = 12;

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
const RIFF_SIGNATURE = [0x52, 0x49, 0x46, 0x46] as const; // "RIFF"
const WEBP_SIGNATURE = [0x57, 0x45, 0x42, 0x50] as const; // "WEBP"

function matchesBytes(
  bytes: Uint8Array,
  offset: number,
  expected: readonly number[],
): boolean {
  if (bytes.length < offset + expected.length) {
    return false;
  }
  for (let i = 0; i < expected.length; i++) {
    if (bytes[offset + i] !== expected[i]) {
      return false;
    }
  }
  return true;
}

export function detectImageFormatFromBytes(
  bytes: Uint8Array,
): SupportedImageFormat | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }

  if (matchesBytes(bytes, 0, PNG_SIGNATURE)) {
    return "image/png";
  }

  if (matchesBytes(bytes, 0, RIFF_SIGNATURE) && matchesBytes(bytes, 8, WEBP_SIGNATURE)) {
    return "image/webp";
  }

  return null;
}

export async function readFileHeader(
  file: Blob,
  byteLength: number = HEADER_BYTE_LENGTH,
): Promise<Uint8Array> {
  const slice = file.slice(0, byteLength);
  if (typeof slice.arrayBuffer === "function") {
    const buffer = await slice.arrayBuffer();
    return new Uint8Array(buffer);
  }

  return new Promise<Uint8Array>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(new Uint8Array(reader.result));
      } else {
        reject(new Error("Failed to read file header as ArrayBuffer."));
      }
    };
    reader.onerror = () => {
      reject(reader.error ?? new Error("Failed to read file header."));
    };
    reader.readAsArrayBuffer(slice);
  });
}

export async function detectImageFormat(
  file: Blob,
): Promise<SupportedImageFormat | null> {
  const header = await readFileHeader(file, HEADER_BYTE_LENGTH);
  return detectImageFormatFromBytes(header);
}
