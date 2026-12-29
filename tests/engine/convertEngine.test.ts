import { describe, expect, it, vi } from "vitest";
import {
  convertImageFile,
  DEFAULT_CONVERT_QUALITY,
} from "../../src/engine/converting/convertEngine";
import { buildOutputFilename } from "../../src/engine/utils/download";
import type { DecodedBitmapSource } from "../../src/types/compression";
import type { SupportedImageFormat } from "../../src/types/image";

function makeFile(name: string, type: string, size = 1000): File {
  return new File([new Uint8Array(size)], name, { type });
}

function makeDecodedSource(width = 1200, height = 800) {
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

describe("convertImageFile", () => {
  it.each<[SupportedImageFormat, SupportedImageFormat, string, string]>([
    ["image/jpeg", "image/png", "photo.jpg", "photo.png"],
    ["image/jpeg", "image/webp", "photo.jpg", "photo.webp"],
    ["image/png", "image/jpeg", "badge.png", "badge.jpg"],
    ["image/png", "image/webp", "badge.png", "badge.webp"],
    ["image/webp", "image/jpeg", "card.webp", "card.jpg"],
    ["image/webp", "image/png", "card.webp", "card.png"],
  ])(
    "converts %s -> %s preserving dimensions, MIME, extension, and releasing resources",
    async (sourceFormat, outputFormat, inputName, expectedName) => {
      const { source, closeSpy } = makeDecodedSource(1200, 800);
      const outBlob = new Blob([new Uint8Array(600)], { type: outputFormat });

      const decode = vi.fn().mockResolvedValue({ ok: true, image: source });
      const encode = vi.fn().mockResolvedValue({
        ok: true,
        blob: outBlob,
        outputFormat,
        dimensions: { width: 1200, height: 800 },
        requestedQuality: outputFormat === "image/png" ? undefined : DEFAULT_CONVERT_QUALITY,
        alphaFlattened: outputFormat === "image/jpeg" && sourceFormat !== "image/jpeg",
      });

      const response = await convertImageFile(
        {
          file: makeFile(inputName, sourceFormat, 1000),
          detectedFormat: sourceFormat,
          outputFormat,
          allowAlphaFlatten: outputFormat === "image/jpeg",
        },
        { decode, encode },
      );

      expect(response.ok).toBe(true);
      if (!response.ok || response.noop) return;

      expect(encode).toHaveBeenCalledWith(
        expect.objectContaining({
          sourceFormat,
          outputFormat,
          targetWidth: 1200,
          targetHeight: 800,
          quality: outputFormat === "image/png" ? undefined : DEFAULT_CONVERT_QUALITY,
        }),
      );
      expect(response.result.outputFormat).toBe(outputFormat);
      expect(response.result.blob.type).toBe(outputFormat);
      expect(response.result.dimensions).toEqual({ width: 1200, height: 800 });
      expect(buildOutputFilename(inputName, response.result.outputFormat)).toBe(
        expectedName,
      );
      expect(closeSpy).toHaveBeenCalledTimes(1);
    },
  );

  it("returns a clean no-op response when source and target formats match", async () => {
    const decode = vi.fn();
    const encode = vi.fn();

    const response = await convertImageFile(
      {
        file: makeFile("photo.webp", "image/webp"),
        detectedFormat: "image/webp",
        outputFormat: "image/webp",
      },
      { decode, encode },
    );

    expect(response).toEqual({
      ok: true,
      noop: true,
      format: "image/webp",
      message: "Already in the selected format (no conversion needed).",
    });
    expect(decode).not.toHaveBeenCalled();
    expect(encode).not.toHaveBeenCalled();
  });

  it("rejects unsupported output formats and browser fallback MIME types", async () => {
    const decode = vi.fn();
    const encode = vi.fn();

    const unsupported = await convertImageFile(
      {
        file: makeFile("photo.jpg", "image/jpeg"),
        detectedFormat: "image/jpeg",
        outputFormat: "image/avif" as SupportedImageFormat,
      },
      { decode, encode },
    );
    expect(unsupported).toMatchObject({
      ok: false,
      code: "UNSUPPORTED_OUTPUT_FORMAT",
    });

    const { source, closeSpy } = makeDecodedSource(800, 600);
    const decode2 = vi.fn().mockResolvedValue({ ok: true, image: source });
    const encodeFallback = vi.fn().mockResolvedValue({
      ok: false,
      code: "UNSUPPORTED_OUTPUT_FORMAT",
      message: "Requested image/webp, but the browser encoded image/png instead.",
    });

    const fallbackRes = await convertImageFile(
      {
        file: makeFile("photo.jpg", "image/jpeg"),
        detectedFormat: "image/jpeg",
        outputFormat: "image/webp",
      },
      { decode: decode2, encode: encodeFallback },
    );
    expect(fallbackRes).toMatchObject({
      ok: false,
      code: "UNSUPPORTED_OUTPUT_FORMAT",
    });
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });

  it("propagates JPEG transparency confirmation and quality settings", async () => {
    const { source, closeSpy } = makeDecodedSource(500, 500);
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
        dimensions: { width: 500, height: 500 },
        requestedQuality: 88,
        alphaFlattened: true,
      });

    const blocked = await convertImageFile(
      {
        file: makeFile("alpha.png", "image/png"),
        detectedFormat: "image/png",
        outputFormat: "image/jpeg",
        allowAlphaFlatten: false,
      },
      { decode, encode },
    );
    expect(blocked).toMatchObject({
      ok: false,
      code: "TRANSPARENCY_REQUIRES_CONFIRMATION",
    });

    const flattened = await convertImageFile(
      {
        file: makeFile("alpha.png", "image/png"),
        detectedFormat: "image/png",
        outputFormat: "image/jpeg",
        quality: 88,
        allowAlphaFlatten: true,
      },
      { decode, encode },
    );
    expect(flattened.ok).toBe(true);
    if (flattened.ok && !flattened.noop) {
      expect(flattened.result.alphaFlattened).toBe(true);
      expect(flattened.result.requestedQuality).toBe(88);
    }
    expect(closeSpy).toHaveBeenCalledTimes(2);
  });

  it("handles AbortSignal cancellation and cleans up decoded resources on failure", async () => {
    const preController = new AbortController();
    preController.abort();
    const decode = vi.fn();
    const encode = vi.fn();

    const preAborted = await convertImageFile(
      {
        file: makeFile("a.png", "image/png"),
        detectedFormat: "image/png",
        outputFormat: "image/webp",
        signal: preController.signal,
      },
      { decode, encode },
    );
    expect(preAborted).toMatchObject({ ok: false, code: "CANCELLED" });
    expect(decode).not.toHaveBeenCalled();

    const midController = new AbortController();
    const { source, closeSpy } = makeDecodedSource(400, 400);
    const midDecode = vi.fn().mockImplementation(async () => {
      midController.abort();
      return { ok: true, image: source };
    });

    const midAborted = await convertImageFile(
      {
        file: makeFile("b.png", "image/png"),
        detectedFormat: "image/png",
        outputFormat: "image/webp",
        signal: midController.signal,
      },
      { decode: midDecode, encode },
    );
    expect(midAborted).toMatchObject({ ok: false, code: "CANCELLED" });
    expect(encode).not.toHaveBeenCalled();
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });
});
