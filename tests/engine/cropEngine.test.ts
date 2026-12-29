import { describe, expect, it, vi } from "vitest";
import { cropImageFile } from "../../src/engine/cropping/cropEngine";
import type { DecodedBitmapSource } from "../../src/types/compression";

function makeFile(name: string, type: string, size = 1000): File {
  return new File([new Uint8Array(size)], name, { type });
}

function makeDecodedSource(width = 1600, height = 900) {
  const closeSpy = vi.fn();
  const source: DecodedBitmapSource = {
    kind: "bitmap",
    bitmap: { width, height, close: vi.fn() } as unknown as ImageBitmap,
    width,
    height,
    orientationApplied: "from-image",
    close: closeSpy,
  };
  return { source, closeSpy };
}

describe("cropImageFile", () => {
  it("decodes, validates crop against EXIF-oriented dimensions, encodes with sourceRect, and releases resources", async () => {
    const { source, closeSpy } = makeDecodedSource(1600, 900);
    const outBlob = new Blob([new Uint8Array(450)], { type: "image/webp" });

    const decode = vi.fn().mockResolvedValue({ ok: true, image: source });
    const encode = vi.fn().mockResolvedValue({
      ok: true,
      blob: outBlob,
      outputFormat: "image/webp",
      dimensions: { width: 800, height: 450 },
      requestedQuality: 85,
      alphaFlattened: false,
    });

    const response = await cropImageFile(
      {
        file: makeFile("photo.png", "image/png", 1000),
        detectedFormat: "image/png",
        outputFormat: "image/webp",
        crop: { x: 100, y: 50, width: 800, height: 450 },
        quality: 85,
      },
      { decode, encode },
    );

    expect(response.ok).toBe(true);
    if (!response.ok) return;

    expect(encode).toHaveBeenCalledWith(
      expect.objectContaining({
        sourceFormat: "image/png",
        outputFormat: "image/webp",
        sourceRect: { x: 100, y: 50, width: 800, height: 450 },
        targetWidth: 800,
        targetHeight: 450,
        quality: 85,
      }),
    );
    expect(response.result.originalDimensions).toEqual({ width: 1600, height: 900 });
    expect(response.result.outputDimensions).toEqual({ width: 800, height: 450 });
    expect(response.result.appliedCrop).toEqual({ x: 100, y: 50, width: 800, height: 450 });
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });

  it("rejects out-of-bounds or invalid crop rectangles and still closes decoded bitmap", async () => {
    const { source, closeSpy } = makeDecodedSource(800, 600);
    const decode = vi.fn().mockResolvedValue({ ok: true, image: source });
    const encode = vi.fn();

    const response = await cropImageFile(
      {
        file: makeFile("small.jpg", "image/jpeg"),
        detectedFormat: "image/jpeg",
        crop: { x: 500, y: 100, width: 400, height: 200 },
      },
      { decode, encode },
    );

    expect(response).toMatchObject({ ok: false, code: "INVALID_CROP_RECT" });
    expect(encode).not.toHaveBeenCalled();
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });

  it("propagates JPEG transparency confirmation and flattening behavior", async () => {
    const { source, closeSpy } = makeDecodedSource(800, 800);
    const decode = vi.fn().mockResolvedValue({ ok: true, image: source });
    const encode = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        code: "TRANSPARENCY_REQUIRES_CONFIRMATION",
        message: "Confirm flattening.",
      })
      .mockResolvedValueOnce({
        ok: true,
        blob: new Blob([new Uint8Array(300)], { type: "image/jpeg" }),
        outputFormat: "image/jpeg",
        dimensions: { width: 400, height: 400 },
        requestedQuality: 80,
        alphaFlattened: true,
      });

    const blocked = await cropImageFile(
      {
        file: makeFile("alpha.png", "image/png"),
        detectedFormat: "image/png",
        outputFormat: "image/jpeg",
        crop: { x: 0, y: 0, width: 400, height: 400 },
        allowAlphaFlatten: false,
      },
      { decode, encode },
    );
    expect(blocked).toMatchObject({
      ok: false,
      code: "TRANSPARENCY_REQUIRES_CONFIRMATION",
    });

    const flattened = await cropImageFile(
      {
        file: makeFile("alpha.png", "image/png"),
        detectedFormat: "image/png",
        outputFormat: "image/jpeg",
        crop: { x: 0, y: 0, width: 400, height: 400 },
        allowAlphaFlatten: true,
      },
      { decode, encode },
    );
    expect(flattened.ok).toBe(true);
    if (flattened.ok) {
      expect(flattened.result.alphaFlattened).toBe(true);
    }
    expect(closeSpy).toHaveBeenCalledTimes(2);
  });

  it("handles pre-aborted and mid-flight AbortSignal cancellation cleanly", async () => {
    const preController = new AbortController();
    preController.abort();
    const decode = vi.fn();
    const encode = vi.fn();

    const preAborted = await cropImageFile(
      {
        file: makeFile("a.jpg", "image/jpeg"),
        detectedFormat: "image/jpeg",
        crop: { x: 0, y: 0, width: 100, height: 100 },
        signal: preController.signal,
      },
      { decode, encode },
    );
    expect(preAborted).toMatchObject({ ok: false, code: "CANCELLED" });
    expect(decode).not.toHaveBeenCalled();

    const midController = new AbortController();
    const { source, closeSpy } = makeDecodedSource(1000, 500);
    const midDecode = vi.fn().mockImplementation(async () => {
      midController.abort();
      return { ok: true, image: source };
    });

    const midAborted = await cropImageFile(
      {
        file: makeFile("b.jpg", "image/jpeg"),
        detectedFormat: "image/jpeg",
        crop: { x: 0, y: 0, width: 100, height: 100 },
        signal: midController.signal,
      },
      { decode: midDecode, encode },
    );
    expect(midAborted).toMatchObject({ ok: false, code: "CANCELLED" });
    expect(encode).not.toHaveBeenCalled();
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });
});
