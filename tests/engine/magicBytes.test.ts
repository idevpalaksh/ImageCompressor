import { describe, expect, it } from "vitest";
import {
  detectImageFormat,
  detectImageFormatFromBytes,
  readFileHeader,
} from "../../src/engine/validation/magicBytes";

const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
const WEBP_BYTES = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, // RIFF
  0x24, 0x00, 0x00, 0x00,
  0x57, 0x45, 0x42, 0x50, // WEBP
]);

describe("magicBytes", () => {
  it("detects valid JPEG, PNG, and WebP signatures", () => {
    expect(detectImageFormatFromBytes(JPEG_BYTES)).toBe("image/jpeg");
    expect(detectImageFormatFromBytes(PNG_BYTES)).toBe("image/png");
    expect(detectImageFormatFromBytes(WEBP_BYTES)).toBe("image/webp");
  });

  it("returns null for truncated or malformed signatures", () => {
    expect(detectImageFormatFromBytes(new Uint8Array([]))).toBeNull();
    expect(detectImageFormatFromBytes(new Uint8Array([0xff, 0xd8]))).toBeNull();
    expect(
      detectImageFormatFromBytes(new Uint8Array([0x89, 0x50, 0x4e, 0x47])),
    ).toBeNull();
    // RIFF container that is WAV, not WEBP
    expect(
      detectImageFormatFromBytes(
        new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x41, 0x56, 0x45]),
      ),
    ).toBeNull();
  });

  it("returns null for unsupported formats (GIF, PDF, ZIP, plain text)", () => {
    const gif = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]); // GIF89a
    const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]); // %PDF-
    const zip = new Uint8Array([0x50, 0x4b, 0x03, 0x04]); // PK..
    const text = new TextEncoder().encode("hello world!");

    expect(detectImageFormatFromBytes(gif)).toBeNull();
    expect(detectImageFormatFromBytes(pdf)).toBeNull();
    expect(detectImageFormatFromBytes(zip)).toBeNull();
    expect(detectImageFormatFromBytes(text)).toBeNull();
  });

  it("reads only the initial header bytes from a File/Blob", async () => {
    const payload = new Uint8Array(1024);
    payload.set(PNG_BYTES, 0);
    const file = new File([payload], "photo.png", { type: "image/png" });

    const header = await readFileHeader(file);
    expect(header.length).toBe(12);
    expect(await detectImageFormat(file)).toBe("image/png");
  });
});
