import { describe, expect, it, vi } from "vitest";
import {
  MAX_SEARCH_ATTEMPTS,
  MAX_SEARCH_QUALITY,
  MIN_SEARCH_QUALITY,
  searchTargetSize,
} from "../../src/engine/compression/targetSizeSearch";
import type { DecodedImageSource, EncodeOptions, EncodeResult } from "../../src/types/compression";

function makeSource(): DecodedImageSource {
  return {
    kind: "bitmap",
    bitmap: { width: 800, height: 600, close: vi.fn() } as unknown as ImageBitmap,
    width: 800,
    height: 600,
    orientationApplied: "from-image",
    close: vi.fn(),
  };
}

function makeEncodeResult(
  bytes: number,
  quality?: number,
  format: "image/jpeg" | "image/png" | "image/webp" = "image/jpeg",
): EncodeResult {
  return {
    ok: true,
    blob: new Blob([new Uint8Array(bytes)], { type: format }),
    outputFormat: format,
    dimensions: { width: 800, height: 600 },
    requestedQuality: quality,
    alphaFlattened: false,
  };
}

describe("targetSizeSearch (mocked encoder unit tests)", () => {
  it("reaches target on first attempt when midpoint is under target and climbs to highest quality", async () => {
    const encode = vi.fn(async (opts: EncodeOptions) =>
      makeEncodeResult((opts.quality ?? 80) * 1000, opts.quality),
    );

    const res = await searchTargetSize({
      source: makeSource(),
      sourceFormat: "image/jpeg",
      outputFormat: "image/jpeg",
      targetBytes: 100_000,
      encode,
    });

    expect(encode.mock.calls.length).toBeLessThanOrEqual(MAX_SEARCH_ATTEMPTS);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.targetReached).toBe(true);
      expect(res.encodeResult.requestedQuality).toBe(95);
      expect(res.encodeResult.blob.size).toBe(95_000);
      expect(res.attemptsUsed).toBe(encode.mock.calls.length);
    }
  });

  it("converges to best sampled under-target candidate after multiple attempts", async () => {
    // 100 KB target: linear size = quality * 2000 -> q=50 gives 100KB (exact), or q=60 -> 120KB
    const encode = vi.fn(async (opts: EncodeOptions) =>
      makeEncodeResult((opts.quality ?? 80) * 2000, opts.quality),
    );

    const res = await searchTargetSize({
      source: makeSource(),
      sourceFormat: "image/webp",
      outputFormat: "image/webp",
      targetBytes: 102_400, // 100 KB -> max quality <= 51
      encode,
    });

    expect(encode.mock.calls.length).toBeGreaterThan(1);
    expect(encode.mock.calls.length).toBeLessThanOrEqual(MAX_SEARCH_ATTEMPTS);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.targetReached).toBe(true);
      expect(res.encodeResult.requestedQuality).toBe(51);
      expect(res.encodeResult.blob.size).toBe(102_000);
    }
  });

  it("returns smallest overall candidate with targetReached: false when no candidate meets target", async () => {
    const encode = vi.fn(async (opts: EncodeOptions) =>
      makeEncodeResult(150_000 + (opts.quality ?? 80) * 1000, opts.quality),
    );

    const res = await searchTargetSize({
      source: makeSource(),
      sourceFormat: "image/jpeg",
      outputFormat: "image/jpeg",
      targetBytes: 51_200,
      encode,
    });

    expect(encode.mock.calls.length).toBeLessThanOrEqual(MAX_SEARCH_ATTEMPTS);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.targetReached).toBe(false);
      expect(res.encodeResult.requestedQuality).toBe(MIN_SEARCH_QUALITY);
      expect(res.encodeResult.blob.size).toBe(155_000);
    }
  });

  it("handles non-monotonic output sizes without discarding a better candidate", async () => {
    const sizeByQuality: Record<number, number> = {
      50: 110_000, // over target -> search lower (5..49, mid=27)
      27: 80_000,  // under target -> bestUnderTarget=q27, search higher (28..49, mid=38)
      38: 95_000,  // under target -> bestUnderTarget=q38, search higher (39..49, mid=44)
      44: 120_000, // non-monotonic spike over target -> must NOT discard q38!
      41: 99_000,  // under target -> bestUnderTarget=q41
      42: 105_000, // over target
      43: 108_000, // over target
    };

    const encode = vi.fn(async (opts: EncodeOptions) => {
      const q = opts.quality ?? 50;
      expect(q).toBeGreaterThanOrEqual(MIN_SEARCH_QUALITY);
      expect(q).toBeLessThanOrEqual(MAX_SEARCH_QUALITY);
      return makeEncodeResult(sizeByQuality[q] ?? 120_000, q);
    });

    const res = await searchTargetSize({
      source: makeSource(),
      sourceFormat: "image/jpeg",
      outputFormat: "image/jpeg",
      targetBytes: 100_000,
      encode,
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.targetReached).toBe(true);
      expect(res.encodeResult.requestedQuality).toBe(41);
      expect(res.encodeResult.blob.size).toBe(99_000);
    }
  });

  it("performs exactly one lossless encode for PNG and reports targetReached accurately", async () => {
    const encode = vi.fn(async () => makeEncodeResult(150_000, undefined, "image/png"));

    const res = await searchTargetSize({
      source: makeSource(),
      sourceFormat: "image/png",
      outputFormat: "image/png",
      targetBytes: 100_000,
      encode,
    });

    expect(encode).toHaveBeenCalledTimes(1);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.targetReached).toBe(false);
      expect(res.attemptsUsed).toBe(1);
      expect(res.encodeResult.outputFormat).toBe("image/png");
    }
  });

  it("stops immediately on cancellation before or after an attempt", async () => {
    const controller = new AbortController();
    const encode = vi.fn(async (opts: EncodeOptions) => {
      controller.abort();
      return makeEncodeResult(120_000, opts.quality);
    });

    const res = await searchTargetSize({
      source: makeSource(),
      sourceFormat: "image/jpeg",
      outputFormat: "image/jpeg",
      targetBytes: 100_000,
      signal: controller.signal,
      encode,
    });

    expect(encode).toHaveBeenCalledTimes(1);
    expect(res).toMatchObject({ ok: false, code: "CANCELLED" });
  });

  it("stops immediately on non-recoverable errors without retrying", async () => {
    const encode = vi.fn(async () => ({
      ok: false as const,
      code: "TRANSPARENCY_REQUIRES_CONFIRMATION" as const,
      message: "Confirm alpha flatten",
    }));

    const res = await searchTargetSize({
      source: makeSource(),
      sourceFormat: "image/png",
      outputFormat: "image/jpeg",
      targetBytes: 100_000,
      encode,
    });

    expect(encode).toHaveBeenCalledTimes(1);
    expect(res).toMatchObject({
      ok: false,
      code: "TRANSPARENCY_REQUIRES_CONFIRMATION",
    });
  });

  it("rejects invalid targetBytes without encoding", async () => {
    const encode = vi.fn();
    const res = await searchTargetSize({
      source: makeSource(),
      sourceFormat: "image/jpeg",
      outputFormat: "image/jpeg",
      targetBytes: 100, // below 5 KB
      encode,
    });

    expect(encode).not.toHaveBeenCalled();
    expect(res).toMatchObject({ ok: false, code: "INVALID_TARGET_SIZE" });
  });
});
