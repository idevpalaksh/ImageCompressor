import { afterEach, describe, expect, it, vi } from "vitest";
import { decodeImageFile } from "../../src/engine/decoding/imageDecoder";

function buildPngFile(width: number, height: number, name = "test.png"): File {
  const buf = new Uint8Array(24);
  buf.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  const view = new DataView(buf.buffer);
  view.setUint32(8, 13, false);
  buf.set([0x49, 0x48, 0x44, 0x52], 12);
  view.setUint32(16, width, false);
  view.setUint32(20, height, false);
  return new File([buf], name, { type: "image/png" });
}

describe("imageDecoder (unit tests with mocked browser APIs)", () => {
  const originalCreateImageBitmap = globalThis.createImageBitmap;
  const originalImage = globalThis.Image;

  afterEach(() => {
    globalThis.createImageBitmap = originalCreateImageBitmap;
    globalThis.Image = originalImage;
    vi.restoreAllMocks();
  });

  it("decodes via createImageBitmap with from-image orientation and returns owner close()", async () => {
    const closeSpy = vi.fn();
    const createBitmapSpy = vi.fn().mockResolvedValue({
      width: 800,
      height: 600,
      close: closeSpy,
    });
    globalThis.createImageBitmap = createBitmapSpy as unknown as typeof createImageBitmap;

    const result = await decodeImageFile(buildPngFile(800, 600), "image/png");
    expect(createBitmapSpy).toHaveBeenCalledWith(expect.any(File), {
      imageOrientation: "from-image",
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.image.kind).toBe("bitmap");
      expect(result.image.width).toBe(800);
      expect(result.image.height).toBe(600);
      expect(result.image.orientationApplied).toBe("from-image");
      expect(closeSpy).not.toHaveBeenCalled();

      // Calling close() multiple times closes the bitmap once
      result.image.close();
      result.image.close();
      expect(closeSpy).toHaveBeenCalledTimes(1);
    }
  });

  it("rejects oversized headers pre-decode without calling createImageBitmap", async () => {
    const createBitmapSpy = vi.fn();
    globalThis.createImageBitmap = createBitmapSpy as unknown as typeof createImageBitmap;

    const result = await decodeImageFile(buildPngFile(20_000, 100), "image/png");
    expect(result).toMatchObject({
      ok: false,
      code: "DIMENSIONS_TOO_LARGE",
    });
    expect(createBitmapSpy).not.toHaveBeenCalled();
  });

  it("closes bitmap if post-decode dimensions exceed limits", async () => {
    const closeSpy = vi.fn();
    globalThis.createImageBitmap = vi.fn().mockResolvedValue({
      width: 15_000,
      height: 15_000,
      close: closeSpy,
    }) as unknown as typeof createImageBitmap;

    const result = await decodeImageFile(buildPngFile(800, 600), "image/png");
    expect(result).toMatchObject({
      ok: false,
      code: "DIMENSIONS_TOO_LARGE",
    });
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });

  it("handles decode failures cleanly without retrying non-TypeError rejections", async () => {
    const createBitmapSpy = vi
      .fn()
      .mockRejectedValue(new DOMException("Corrupt stream", "EncodingError"));
    globalThis.createImageBitmap = createBitmapSpy as unknown as typeof createImageBitmap;

    const result = await decodeImageFile(buildPngFile(800, 600), "image/png");
    expect(result).toMatchObject({
      ok: false,
      code: "DECODE_FAILED",
    });
    expect(createBitmapSpy).toHaveBeenCalledTimes(1);
  });

  it("retries once without options on TypeError and reports browser-default orientation", async () => {
    const closeSpy = vi.fn();
    const createBitmapSpy = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("Unsupported ImageBitmapOptions"))
      .mockResolvedValueOnce({ width: 800, height: 600, close: closeSpy });
    globalThis.createImageBitmap = createBitmapSpy as unknown as typeof createImageBitmap;

    const result = await decodeImageFile(buildPngFile(800, 600), "image/png");
    expect(createBitmapSpy).toHaveBeenCalledTimes(2);
    expect(createBitmapSpy).toHaveBeenNthCalledWith(1, expect.any(File), {
      imageOrientation: "from-image",
    });
    expect(createBitmapSpy).toHaveBeenNthCalledWith(2, expect.any(File));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.image.orientationApplied).toBe("browser-default");
      result.image.close();
      expect(closeSpy).toHaveBeenCalledTimes(1);
    }
  });

  it("preserves DECODE_FAILED when TypeError fallback also fails", async () => {
    const createBitmapSpy = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("Unsupported options"))
      .mockRejectedValueOnce(new Error("Corrupt fallback"));
    globalThis.createImageBitmap = createBitmapSpy as unknown as typeof createImageBitmap;

    const result = await decodeImageFile(buildPngFile(800, 600), "image/png");
    expect(createBitmapSpy).toHaveBeenCalledTimes(2);
    expect(result).toMatchObject({
      ok: false,
      code: "DECODE_FAILED",
    });
  });

  it("does not retry after TypeError if signal was aborted", async () => {
    const controller = new AbortController();
    const createBitmapSpy = vi.fn().mockImplementation(async () => {
      controller.abort();
      throw new TypeError("Unsupported options");
    });
    globalThis.createImageBitmap = createBitmapSpy as unknown as typeof createImageBitmap;

    const result = await decodeImageFile(buildPngFile(800, 600), "image/png", {
      signal: controller.signal,
    });
    expect(createBitmapSpy).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ ok: false, code: "CANCELLED" });
  });

  it("returns DECODE_FAILED and closes bitmap for zero decoded dimensions", async () => {
    const closeSpy = vi.fn();
    globalThis.createImageBitmap = vi.fn().mockResolvedValue({
      width: 0,
      height: 600,
      close: closeSpy,
    }) as unknown as typeof createImageBitmap;

    const result = await decodeImageFile(buildPngFile(800, 600), "image/png");
    expect(result).toMatchObject({
      ok: false,
      code: "DECODE_FAILED",
    });
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });

  it("aborts before decoding without invoking createImageBitmap", async () => {
    const createBitmapSpy = vi.fn();
    globalThis.createImageBitmap = createBitmapSpy as unknown as typeof createImageBitmap;
    const controller = new AbortController();
    controller.abort();

    const result = await decodeImageFile(buildPngFile(800, 600), "image/png", {
      signal: controller.signal,
    });
    expect(result).toMatchObject({ ok: false, code: "CANCELLED" });
    expect(createBitmapSpy).not.toHaveBeenCalled();
  });

  it("closes late bitmap result immediately when aborted during decoding", async () => {
    const closeSpy = vi.fn();
    const controller = new AbortController();

    globalThis.createImageBitmap = vi.fn().mockImplementation(async () => {
      controller.abort();
      return { width: 800, height: 600, close: closeSpy };
    }) as unknown as typeof createImageBitmap;

    const result = await decodeImageFile(buildPngFile(800, 600), "image/png", {
      signal: controller.signal,
    });
    expect(result).toMatchObject({ ok: false, code: "CANCELLED" });
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });

  it("falls back to HTMLImageElement, revokes object URL, and cleans handlers", async () => {
    // @ts-expect-error simulating browser without createImageBitmap
    globalThis.createImageBitmap = undefined;

    const revokeSpy = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const createSpy = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:mock-1");

    let createdImg: {
      naturalWidth: number;
      naturalHeight: number;
      onload: (() => void) | null;
      onerror: (() => void) | null;
      src: string;
    } | null = null;

    class MockImage {
      naturalWidth = 640;
      naturalHeight = 480;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      private _src = "";
      constructor() {
        createdImg = this;
      }
      get src() {
        return this._src;
      }
      set src(val: string) {
        this._src = val;
        if (val.startsWith("blob:")) {
          queueMicrotask(() => this.onload?.());
        }
      }
    }
    globalThis.Image = MockImage as unknown as typeof Image;

    const result = await decodeImageFile(buildPngFile(640, 480), "image/png");
    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(revokeSpy).toHaveBeenCalledWith("blob:mock-1");
    expect(createdImg!.onload).toBeNull();
    expect(createdImg!.onerror).toBeNull();
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.image.kind).toBe("element");
      result.image.close();
      expect(createdImg!.src).toBe("");
    }
  });

  it("cleans up object URL and listeners on HTMLImageElement error and mid-load abort", async () => {
    // @ts-expect-error simulating browser without createImageBitmap
    globalThis.createImageBitmap = undefined;

    const revokeSpy = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:mock-err");

    let lastImg: {
      onload: (() => void) | null;
      onerror: (() => void) | null;
      src: string;
    } | null = null;

    class ErrorImage {
      naturalWidth = 0;
      naturalHeight = 0;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      private _src = "";
      constructor() {
        lastImg = this;
      }
      get src() {
        return this._src;
      }
      set src(val: string) {
        this._src = val;
        if (val.startsWith("blob:")) {
          queueMicrotask(() => this.onerror?.());
        }
      }
    }
    globalThis.Image = ErrorImage as unknown as typeof Image;

    const errResult = await decodeImageFile(buildPngFile(640, 480), "image/png");
    expect(errResult).toMatchObject({ ok: false, code: "DECODE_FAILED" });
    expect(revokeSpy).toHaveBeenCalledWith("blob:mock-err");
    expect(lastImg!.onload).toBeNull();
    expect(lastImg!.onerror).toBeNull();

    // Mid-load abort test
    const controller = new AbortController();
    class PendingImage {
      naturalWidth = 640;
      naturalHeight = 480;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      private _src = "";
      constructor() {
        lastImg = this;
      }
      get src() {
        return this._src;
      }
      set src(val: string) {
        this._src = val;
        if (val.startsWith("blob:")) {
          queueMicrotask(() => controller.abort());
        }
      }
    }
    globalThis.Image = PendingImage as unknown as typeof Image;

    const abortResult = await decodeImageFile(buildPngFile(640, 480), "image/png", {
      signal: controller.signal,
    });
    expect(abortResult).toMatchObject({ ok: false, code: "CANCELLED" });
    expect(revokeSpy).toHaveBeenCalledTimes(2);
    expect(lastImg!.onload).toBeNull();
    expect(lastImg!.onerror).toBeNull();
    expect(lastImg!.src).toBe("");
  });

  it("returns DECODER_UNAVAILABLE when neither createImageBitmap nor Image exists", async () => {
    // @ts-expect-error simulating environment without createImageBitmap
    globalThis.createImageBitmap = undefined;
    // @ts-expect-error simulating environment without Image
    globalThis.Image = undefined;

    const result = await decodeImageFile(buildPngFile(640, 480), "image/png");
    expect(result).toMatchObject({
      ok: false,
      code: "DECODER_UNAVAILABLE",
    });
  });
});
