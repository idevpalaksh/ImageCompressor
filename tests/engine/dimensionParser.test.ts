import { describe, expect, it } from "vitest";
import {
  checkDimensionLimits,
  MAX_DECODE_DIMENSION,
  MAX_DECODE_PIXELS,
  parseDimensionsFromBytes,
} from "../../src/engine/decoding/dimensionParser";
import type { SupportedImageFormat } from "../../src/types/image";

function buildPngHeader(width: number, height: number): Uint8Array {
  const buf = new Uint8Array(24);
  buf.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  const view = new DataView(buf.buffer);
  view.setUint32(8, 13, false);
  buf.set([0x49, 0x48, 0x44, 0x52], 12); // IHDR
  view.setUint32(16, width, false);
  view.setUint32(20, height, false);
  return buf;
}

function buildJpegWithSof(
  sofMarker: number,
  width: number,
  height: number,
  extraApp1Payload: number[] = [],
): Uint8Array {
  const segments: number[] = [0xff, 0xd8]; // SOI

  if (extraApp1Payload.length > 0) {
    const appLen = extraApp1Payload.length + 2;
    segments.push(0xff, 0xe1, (appLen >> 8) & 0xff, appLen & 0xff, ...extraApp1Payload);
  }

  // SOF segment: length = 11 (2 + 1 + 2 + 2 + 1 + 3)
  segments.push(
    0xff,
    sofMarker,
    0x00,
    0x0b,
    0x08, // precision
    (height >> 8) & 0xff,
    height & 0xff,
    (width >> 8) & 0xff,
    width & 0xff,
    0x01, // components
    0x01,
    0x11,
    0x00,
  );

  return new Uint8Array(segments);
}

describe("dimensionParser (unit tests)", () => {
  it("parses PNG IHDR dimensions", () => {
    const result = parseDimensionsFromBytes(buildPngHeader(1920, 1080), "image/png");
    expect(result).toEqual({
      ok: true,
      dimensions: { width: 1920, height: 1080 },
      format: "image/png",
    });
  });

  it("parses JPEG SOF0 and SOF2 variants", () => {
    const r0 = parseDimensionsFromBytes(buildJpegWithSof(0xc0, 800, 600), "image/jpeg");
    const r2 = parseDimensionsFromBytes(buildJpegWithSof(0xc2, 1600, 900), "image/jpeg");

    expect(r0).toEqual({
      ok: true,
      dimensions: { width: 800, height: 600 },
      format: "image/jpeg",
    });
    expect(r2).toEqual({
      ok: true,
      dimensions: { width: 1600, height: 900 },
      format: "image/jpeg",
    });
  });

  it("skips JPEG segments containing marker-like bytes in payload", () => {
    // APP1 payload contains FF C0 00 0B ... fake SOF bytes that must be skipped!
    const fakeSofInsideApp1 = [0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x10, 0x00, 0x10];
    const bytes = buildJpegWithSof(0xc0, 1280, 720, fakeSofInsideApp1);

    const result = parseDimensionsFromBytes(bytes, "image/jpeg");
    expect(result).toEqual({
      ok: true,
      dimensions: { width: 1280, height: 720 },
      format: "image/jpeg",
    });
  });

  it("parses WebP VP8, VP8L, and VP8X headers", () => {
    // VP8 lossy
    const vp8 = new Uint8Array(30);
    vp8.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
    vp8.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
    vp8.set([0x56, 0x50, 0x38, 0x20], 12); // "VP8 "
    vp8[20] = 0x00; // keyframe bit = 0
    vp8[23] = 0x9d;
    vp8[24] = 0x01;
    vp8[25] = 0x2a;
    new DataView(vp8.buffer).setUint16(26, 640, true);
    new DataView(vp8.buffer).setUint16(28, 480, true);
    expect(parseDimensionsFromBytes(vp8, "image/webp")).toEqual({
      ok: true,
      dimensions: { width: 640, height: 480 },
      format: "image/webp",
    });

    // VP8L lossless
    const vp8l = new Uint8Array(25);
    vp8l.set([0x52, 0x49, 0x46, 0x46], 0);
    vp8l.set([0x57, 0x45, 0x42, 0x50], 8);
    vp8l.set([0x56, 0x50, 0x38, 0x4c], 12); // "VP8L"
    vp8l[20] = 0x2f;
    const packed = ((300 - 1) & 0x3fff) | (((200 - 1) & 0x3fff) << 14);
    new DataView(vp8l.buffer).setUint32(21, packed, true);
    expect(parseDimensionsFromBytes(vp8l, "image/webp")).toEqual({
      ok: true,
      dimensions: { width: 300, height: 200 },
      format: "image/webp",
    });

    // VP8X extended
    const vp8x = new Uint8Array(30);
    vp8x.set([0x52, 0x49, 0x46, 0x46], 0);
    vp8x.set([0x57, 0x45, 0x42, 0x50], 8);
    vp8x.set([0x56, 0x50, 0x38, 0x58], 12); // "VP8X"
    const wMinus1 = 1024 - 1;
    const hMinus1 = 768 - 1;
    vp8x[24] = wMinus1 & 0xff;
    vp8x[25] = (wMinus1 >> 8) & 0xff;
    vp8x[26] = (wMinus1 >> 16) & 0xff;
    vp8x[27] = hMinus1 & 0xff;
    vp8x[28] = (hMinus1 >> 8) & 0xff;
    vp8x[29] = (hMinus1 >> 16) & 0xff;
    expect(parseDimensionsFromBytes(vp8x, "image/webp")).toEqual({
      ok: true,
      dimensions: { width: 1024, height: 768 },
      format: "image/webp",
    });
  });

  it("rejects truncated, malformed, zero-dimension, and unknown WebP chunks", () => {
    expect(parseDimensionsFromBytes(new Uint8Array([0x89, 0x50]), "image/png")).toMatchObject({
      ok: false,
      code: "INVALID_HEADER",
    });
    expect(parseDimensionsFromBytes(buildPngHeader(0, 100), "image/png")).toMatchObject({
      ok: false,
      code: "INVALID_HEADER",
    });

    const unknownWebp = new Uint8Array(30);
    unknownWebp.set([0x52, 0x49, 0x46, 0x46], 0);
    unknownWebp.set([0x57, 0x45, 0x42, 0x50], 8);
    unknownWebp.set([0x41, 0x4e, 0x49, 0x4d], 12); // ANIM
    expect(parseDimensionsFromBytes(unknownWebp, "image/webp")).toMatchObject({
      ok: false,
      code: "INVALID_HEADER",
    });

    expect(
      parseDimensionsFromBytes(
        new Uint8Array(10),
        "image/gif" as unknown as SupportedImageFormat,
      ),
    ).toMatchObject({ ok: false, code: "UNSUPPORTED_FORMAT" });

    // Malformed VP8 sync code
    const badVp8 = new Uint8Array(30);
    badVp8.set([0x52, 0x49, 0x46, 0x46], 0);
    badVp8.set([0x57, 0x45, 0x42, 0x50], 8);
    badVp8.set([0x56, 0x50, 0x38, 0x20], 12);
    badVp8[20] = 0x00;
    expect(parseDimensionsFromBytes(badVp8, "image/webp")).toMatchObject({
      ok: false,
      code: "INVALID_HEADER",
    });

    // Invalid VP8L signature byte (missing 0x2F)
    const badVp8l = new Uint8Array(25);
    badVp8l.set([0x52, 0x49, 0x46, 0x46], 0);
    badVp8l.set([0x57, 0x45, 0x42, 0x50], 8);
    badVp8l.set([0x56, 0x50, 0x38, 0x4c], 12);
    badVp8l[20] = 0x00;
    expect(parseDimensionsFromBytes(badVp8l, "image/webp")).toMatchObject({
      ok: false,
      code: "INVALID_HEADER",
    });

    // JPEG SOS (0xDA) or EOI (0xD9) before SOF
    expect(
      parseDimensionsFromBytes(new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0x00, 0x02]), "image/jpeg"),
    ).toMatchObject({ ok: false, code: "INVALID_HEADER" });
    expect(
      parseDimensionsFromBytes(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), "image/jpeg"),
    ).toMatchObject({ ok: false, code: "INVALID_HEADER" });
  });

  it("enforces max dimension, max pixel limits, and multiplication overflow safely", () => {
    expect(MAX_DECODE_DIMENSION).toBe(12_000);
    expect(MAX_DECODE_PIXELS).toBe(25_000_000);

    expect(checkDimensionLimits(12_001, 100)).toMatchObject({
      ok: false,
      code: "DIMENSIONS_TOO_LARGE",
    });
    expect(checkDimensionLimits(6_000, 5_000)).toMatchObject({
      ok: false,
      code: "DIMENSIONS_TOO_LARGE",
    });
    expect(checkDimensionLimits(0xffffffff, 0xffffffff)).toMatchObject({
      ok: false,
      code: "DIMENSIONS_TOO_LARGE",
    });
    expect(checkDimensionLimits(5_000, 5_000)).toBeNull();
  });
});
