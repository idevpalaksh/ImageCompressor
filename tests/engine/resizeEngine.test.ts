import { describe, expect, it, vi } from "vitest";
import { resizeImageFile } from "../../src/engine/resizing/resizeEngine";
import type { DecodedBitmapSource } from "../../src/types/compression";

function makeFile(name: string, type: string, size = 1000): File {
  return new File([new Uint8Array(size)], name, { type });
}

function makeDecodedSource(width = 1600, height = 800) {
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

describe("resizeImageFile", () => {
  it("decodes, calculates target dimensions, encodes, and releases decoded resources", async () => {
    const { source, closeSpy } = makeDecodedSource(1600, 800);
    const outBlob = new Blob([new Uint8Array(400)], { type: "image/webp" });

    const decode = vi.fn().mockResolvedValue({ ok: true, image: source });
    const encode = vi.fn().mockResolvedValue({
      ok: true,
      blob: outBlob,
      outputFormat: "image/webp",
      dimensions: { width: 800, height: 400 },
      requestedQuality: 85,
      alphaFlattened: false,
    });

    const response = await resizeImageFile(
      {
        file: makeFile("photo.png", "image/png", 1000),
        detectedFormat: "image/png",
        outputFormat: "image/webp",
        resize: { mode: "percentage", percentage: 50 },
        quality: 85,
      },
      { decode, encode },
    );

    expect(response.ok).toBe(true);
    if (!response.ok) return;

    expect(encode).toHaveBeenCalledWith(
      expect.objectContaining({
        targetWidth: 800,
        targetHeight: 400,
        outputFormat: "image/webp",
        quality: 85,
      }),
    );
    expect(response.result.originalDimensions).toEqual({ width: 1600, height: 800 });
    expect(response.result.outputDimensions).toEqual({ width: 800, height: 400 });
    expect(response.result.upscaled).toBe(false);
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });

  it("propagates transparency confirmation errors and still closes decoded bitmap", async () => {
    const { source, closeSpy } = makeDecodedSource(800, 800);
    const decode = vi.fn().mockResolvedValue({ ok: true, image: source });
    const encode = vi.fn().mockResolvedValue({
      ok: false,
      code: "TRANSPARENCY_REQUIRES_CONFIRMATION",
      message: "Confirm flattening.",
    });

    const response = await resizeImageFile(
      {
        file: makeFile("badge.png", "image/png"),
        detectedFormat: "image/png",
        outputFormat: "image/jpeg",
        resize: { mode: "preset", preset: "800x600" },
        allowAlphaFlatten: false,
      },
      { decode, encode },
    );

    expect(response).toEqual({
      ok: false,
      code: "TRANSPARENCY_REQUIRES_CONFIRMATION",
      message: "Confirm flattening.",
    });
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });

  it("handles pre-aborted and mid-flight AbortSignal cancellations safely", async () => {
    const controller = new AbortController();
    controller.abort();

    const decode = vi.fn();
    const encode = vi.fn();

    const preAborted = await resizeImageFile(
      {
        file: makeFile("a.jpg", "image/jpeg"),
        detectedFormat: "image/jpeg",
        resize: { mode: "percentage", percentage: 50 },
        signal: controller.signal,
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

    const midAborted = await resizeImageFile(
      {
        file: makeFile("b.jpg", "image/jpeg"),
        detectedFormat: "image/jpeg",
        resize: { mode: "percentage", percentage: 50 },
        signal: midController.signal,
      },
      { decode: midDecode, encode },
    );

    expect(midAborted).toMatchObject({ ok: false, code: "CANCELLED" });
    expect(encode).not.toHaveBeenCalled();
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });
});
