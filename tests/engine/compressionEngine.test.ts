import { describe, expect, it, vi } from "vitest";
import {
  calculateCompressionMetrics,
  compressImageFile,
  type CompressionEngineDeps,
} from "../../src/engine/compression/compressionEngine";
import type { DecodedImageSource } from "../../src/types/compression";

function makeDecoded(closeSpy = vi.fn()): DecodedImageSource {
  return {
    kind: "bitmap",
    bitmap: { width: 800, height: 600, close: closeSpy } as unknown as ImageBitmap,
    width: 800,
    height: 600,
    orientationApplied: "from-image",
    close: closeSpy,
  };
}

function makeFile(size: number, name = "photo.jpg", type = "image/jpeg"): File {
  return new File([new Uint8Array(size)], name, { type });
}

describe("calculateCompressionMetrics", () => {
  it("calculates compressed, no-savings, and larger-than-original states accurately", () => {
    expect(calculateCompressionMetrics(1000, 400)).toEqual({
      originalBytes: 1000,
      outputBytes: 400,
      bytesSaved: 600,
      bytesDelta: -600,
      percentSaved: 60,
      status: "compressed",
    });

    expect(calculateCompressionMetrics(1000, 1000)).toEqual({
      originalBytes: 1000,
      outputBytes: 1000,
      bytesSaved: 0,
      bytesDelta: 0,
      percentSaved: 0,
      status: "no-savings",
    });

    expect(calculateCompressionMetrics(1000, 1250)).toEqual({
      originalBytes: 1000,
      outputBytes: 1250,
      bytesSaved: 0,
      bytesDelta: 250,
      percentSaved: 0,
      status: "larger-than-original",
    });
  });

  it("handles zero-byte original input defensively without division by zero", () => {
    expect(calculateCompressionMetrics(0, 100)).toEqual({
      originalBytes: 0,
      outputBytes: 100,
      bytesSaved: 0,
      bytesDelta: 100,
      percentSaved: 0,
      status: "larger-than-original",
    });

    expect(calculateCompressionMetrics(0, 0)).toEqual({
      originalBytes: 0,
      outputBytes: 0,
      bytesSaved: 0,
      bytesDelta: 0,
      percentSaved: 0,
      status: "no-savings",
    });
  });
});

describe("compressImageFile (mocked decoder & encoder unit tests)", () => {
  it("orchestrates JPEG, PNG, and WebP compression and closes decoded source", async () => {
    for (const [format, ext] of [
      ["image/jpeg", "jpg"],
      ["image/png", "png"],
      ["image/webp", "webp"],
    ] as const) {
      const closeSpy = vi.fn();
      const outBlob = new Blob([new Uint8Array(400)], { type: format });
      const deps: CompressionEngineDeps = {
        decode: vi.fn().mockResolvedValue({ ok: true, image: makeDecoded(closeSpy) }),
        encode: vi.fn().mockResolvedValue({
          ok: true,
          blob: outBlob,
          outputFormat: format,
          dimensions: { width: 800, height: 600 },
          requestedQuality: format === "image/png" ? undefined : 75,
          alphaFlattened: false,
        }),
      };

      const res = await compressImageFile(
        {
          file: makeFile(1000, `img.${ext}`, format),
          detectedFormat: format,
          quality: 75,
        },
        deps,
      );

      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.result.outputFormat).toBe(format);
        expect(res.result.status).toBe("compressed");
        expect(res.result.bytesSaved).toBe(600);
        expect(res.result.percentSaved).toBe(60);
        expect(res.result.requestedQuality).toBe(format === "image/png" ? undefined : 75);
      }
      expect(closeSpy).toHaveBeenCalledTimes(1);
    }
  });

  it("forwards alpha-flatten settings and includes transparency and larger-than-original warnings", async () => {
    const closeSpy = vi.fn();
    const encodeSpy = vi.fn().mockResolvedValue({
      ok: true,
      blob: new Blob([new Uint8Array(1200)], { type: "image/jpeg" }),
      outputFormat: "image/jpeg",
      dimensions: { width: 800, height: 600 },
      requestedQuality: 85,
      alphaFlattened: true,
    });
    const deps: CompressionEngineDeps = {
      decode: vi.fn().mockResolvedValue({ ok: true, image: makeDecoded(closeSpy) }),
      encode: encodeSpy,
    };

    const res = await compressImageFile(
      {
        file: makeFile(1000, "logo.png", "image/png"),
        detectedFormat: "image/png",
        outputFormat: "image/jpeg",
        quality: 85,
        allowAlphaFlatten: true,
        flattenBackground: "#000000",
      },
      deps,
    );

    expect(encodeSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        sourceFormat: "image/png",
        outputFormat: "image/jpeg",
        quality: 85,
        allowAlphaFlatten: true,
        flattenBackground: "#000000",
      }),
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.result.status).toBe("larger-than-original");
      expect(res.result.warnings).toHaveLength(2);
    }
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });

  it("propagates decoder failure without calling encode or close", async () => {
    const encodeSpy = vi.fn();
    const deps: CompressionEngineDeps = {
      decode: vi.fn().mockResolvedValue({
        ok: false,
        code: "DIMENSIONS_TOO_LARGE",
        message: "Too large",
      }),
      encode: encodeSpy,
    };

    const res = await compressImageFile(
      { file: makeFile(1000), detectedFormat: "image/jpeg" },
      deps,
    );
    expect(res).toEqual({
      ok: false,
      code: "DIMENSIONS_TOO_LARGE",
      message: "Too large",
    });
    expect(encodeSpy).not.toHaveBeenCalled();
  });

  it("propagates encoder failure and still closes decoded image", async () => {
    const closeSpy = vi.fn();
    const deps: CompressionEngineDeps = {
      decode: vi.fn().mockResolvedValue({ ok: true, image: makeDecoded(closeSpy) }),
      encode: vi.fn().mockResolvedValue({
        ok: false,
        code: "UNSUPPORTED_OUTPUT_FORMAT",
        message: "WebP unsupported",
      }),
    };

    const res = await compressImageFile(
      { file: makeFile(1000), detectedFormat: "image/webp" },
      deps,
    );
    expect(res).toEqual({
      ok: false,
      code: "UNSUPPORTED_OUTPUT_FORMAT",
      message: "WebP unsupported",
    });
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });

  it("handles cancellation before decode, after decode, and after encode resolves", async () => {
    // 1. Before decode
    const decodeSpy1 = vi.fn();
    const c1 = new AbortController();
    c1.abort();
    const r1 = await compressImageFile(
      { file: makeFile(1000), detectedFormat: "image/jpeg", signal: c1.signal },
      { decode: decodeSpy1, encode: vi.fn() },
    );
    expect(r1).toMatchObject({ ok: false, code: "CANCELLED" });
    expect(decodeSpy1).not.toHaveBeenCalled();

    // 2. After decode
    const closeSpy2 = vi.fn();
    const encodeSpy2 = vi.fn();
    const c2 = new AbortController();
    const r2 = await compressImageFile(
      { file: makeFile(1000), detectedFormat: "image/jpeg", signal: c2.signal },
      {
        decode: vi.fn().mockImplementation(async () => {
          c2.abort();
          return { ok: true, image: makeDecoded(closeSpy2) };
        }),
        encode: encodeSpy2,
      },
    );
    expect(r2).toMatchObject({ ok: false, code: "CANCELLED" });
    expect(encodeSpy2).not.toHaveBeenCalled();
    expect(closeSpy2).toHaveBeenCalledTimes(1);

    // 3. After encode resolves (late result discarded)
    const closeSpy3 = vi.fn();
    const c3 = new AbortController();
    const r3 = await compressImageFile(
      { file: makeFile(1000), detectedFormat: "image/jpeg", signal: c3.signal },
      {
        decode: vi.fn().mockResolvedValue({ ok: true, image: makeDecoded(closeSpy3) }),
        encode: vi.fn().mockImplementation(async () => {
          c3.abort();
          return {
            ok: true,
            blob: new Blob([new Uint8Array(500)], { type: "image/jpeg" }),
            outputFormat: "image/jpeg",
            dimensions: { width: 800, height: 600 },
            alphaFlattened: false,
          };
        }),
      },
    );
    expect(r3).toMatchObject({ ok: false, code: "CANCELLED" });
    expect(closeSpy3).toHaveBeenCalledTimes(1);
  });

  it("catches unexpected exceptions safely and still closes decoded image", async () => {
    const closeSpy = vi.fn();
    const deps: CompressionEngineDeps = {
      decode: vi.fn().mockResolvedValue({ ok: true, image: makeDecoded(closeSpy) }),
      encode: vi.fn().mockRejectedValue(new Error("Internal stack detail")),
    };

    const res = await compressImageFile(
      { file: makeFile(1000), detectedFormat: "image/jpeg" },
      deps,
    );
    expect(res).toMatchObject({
      ok: false,
      code: "ENCODE_FAILED",
    });
    if (!res.ok) {
      expect(res.message).not.toContain("Internal stack detail");
    }
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });

  it("decodes once and closes once in target-size mode with target metadata", async () => {
    const closeSpy = vi.fn();
    const decodeSpy = vi.fn().mockResolvedValue({ ok: true, image: makeDecoded(closeSpy) });
    const encodeSpy = vi.fn().mockImplementation(async (opts) => ({
      ok: true as const,
      blob: new Blob([new Uint8Array((opts.quality ?? 80) * 1000)], { type: "image/jpeg" }),
      outputFormat: "image/jpeg" as const,
      dimensions: { width: 800, height: 600 },
      requestedQuality: opts.quality,
      alphaFlattened: false,
    }));

    const res = await compressImageFile(
      {
        file: makeFile(120_000, "large.jpg", "image/jpeg"),
        detectedFormat: "image/jpeg",
        mode: "target-size",
        targetBytes: 102_400,
      },
      { decode: decodeSpy, encode: encodeSpy },
    );

    expect(decodeSpy).toHaveBeenCalledTimes(1);
    expect(closeSpy).toHaveBeenCalledTimes(1);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.result.targetReached).toBe(true);
      expect(res.result.targetBytes).toBe(102_400);
      expect(res.result.attemptsUsed).toBeLessThanOrEqual(7);
      expect(res.result.status).toBe("compressed");
    }
  });

  it("preserves larger-than-original status when original file is already smaller than target", async () => {
    const closeSpy = vi.fn();
    const res = await compressImageFile(
      {
        file: makeFile(30_000, "small.jpg", "image/jpeg"),
        detectedFormat: "image/jpeg",
        mode: "target-size",
        targetBytes: 102_400,
      },
      {
        decode: vi.fn().mockResolvedValue({ ok: true, image: makeDecoded(closeSpy) }),
        encode: vi.fn().mockResolvedValue({
          ok: true,
          blob: new Blob([new Uint8Array(45_000)], { type: "image/jpeg" }),
          outputFormat: "image/jpeg",
          dimensions: { width: 800, height: 600 },
          requestedQuality: 95,
          alphaFlattened: false,
        }),
      },
    );

    expect(closeSpy).toHaveBeenCalledTimes(1);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.result.targetReached).toBe(true);
      expect(res.result.status).toBe("larger-than-original");
      expect(res.result.bytesSaved).toBe(0);
    }
  });

  it("rejects invalid targetBytes before decoding", async () => {
    const decodeSpy = vi.fn();
    const res = await compressImageFile(
      {
        file: makeFile(50_000),
        detectedFormat: "image/jpeg",
        mode: "target-size",
        targetBytes: 0,
      },
      { decode: decodeSpy, encode: vi.fn() },
    );

    expect(decodeSpy).not.toHaveBeenCalled();
    expect(res).toMatchObject({ ok: false, code: "INVALID_TARGET_SIZE" });
  });
});
