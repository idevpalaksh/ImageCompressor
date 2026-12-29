import { afterEach, describe, expect, it, vi } from "vitest";
import {
  encodeWithCanvas,
  normalizeQuality,
} from "../../src/engine/compression/canvasEncoder";
import type {
  DecodedBitmapSource,
  DecodedImageSource,
} from "../../src/types/compression";

function makeDecodedSource(width = 100, height = 80): DecodedImageSource {
  return {
    kind: "bitmap",
    bitmap: { width, height, close: vi.fn() } as unknown as ImageBitmap,
    width,
    height,
    orientationApplied: "from-image",
    close: vi.fn(),
  };
}

function setupMockCanvas(options: {
  ctxNull?: boolean;
  hasAlpha?: boolean;
  getImageDataThrows?: boolean;
  drawThrows?: boolean;
  toBlobResult?: Blob | null;
}) {
  const callOrder: string[] = [];
  const compositeHistory: string[] = [];

  let currentComposite = "source-over";
  const mockCtx = {
    fillStyle: "",
    get globalCompositeOperation() {
      return currentComposite;
    },
    set globalCompositeOperation(val: string) {
      currentComposite = val;
      compositeHistory.push(val);
    },
    drawImage: vi.fn(() => {
      callOrder.push("drawImage");
      if (options.drawThrows) {
        throw new Error("draw failed");
      }
    }),
    getImageData: vi.fn((_x: number, _y: number, w: number, h: number) => {
      callOrder.push("getImageData");
      if (options.getImageDataThrows) {
        throw new RangeError("Memory exhausted");
      }
      const data = new Uint8ClampedArray(w * h * 4).fill(255);
      if (options.hasAlpha) {
        data[3] = 0;
      }
      return { data };
    }),
    fillRect: vi.fn(() => {
      callOrder.push(`fillRect:${currentComposite}`);
    }),
  };

  const toBlobSpy = vi.fn(
    (cb: BlobCallback, _type?: string, _quality?: number) => {
      callOrder.push("toBlob");
      cb(options.toBlobResult === undefined ? new Blob(["ok"], { type: "image/jpeg" }) : options.toBlobResult);
    },
  );

  const mockCanvas = {
    width: 0,
    height: 0,
    getContext: vi.fn(() => (options.ctxNull ? null : mockCtx)),
    toBlob: toBlobSpy,
  };

  const origCreateElement = document.createElement.bind(document);
  const createElementSpy = vi
    .spyOn(document, "createElement")
    .mockImplementation(((tagName: string) => {
      if (tagName === "canvas") {
        return mockCanvas as unknown as HTMLCanvasElement;
      }
      return origCreateElement(tagName);
    }) as typeof document.createElement);

  return {
    mockCanvas,
    mockCtx,
    toBlobSpy,
    createElementSpy,
    callOrder,
    compositeHistory,
  };
}

describe("canvasEncoder (mocked Canvas unit tests)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("maps UI quality 1-100 to 0.01-1.0 cleanly", () => {
    expect(normalizeQuality(80)).toEqual({ uiQuality: 80, browserQuality: 0.8 });
    expect(normalizeQuality(0)).toEqual({ uiQuality: 1, browserQuality: 0.01 });
    expect(normalizeQuality(150)).toEqual({ uiQuality: 100, browserQuality: 1 });
    expect(normalizeQuality(Number.NaN)).toEqual({ uiQuality: 80, browserQuality: 0.8 });
  });

  it("encodes PNG without passing a quality argument and resets canvas dimensions", async () => {
    const pngBlob = new Blob(["png"], { type: "image/png" });
    const { mockCanvas, toBlobSpy, createElementSpy, callOrder } = setupMockCanvas({
      toBlobResult: pngBlob,
    });

    const result = await encodeWithCanvas({
      source: makeDecodedSource(),
      sourceFormat: "image/png",
      outputFormat: "image/png",
      quality: 50,
    });

    expect(createElementSpy).toHaveBeenCalledTimes(1);
    expect(toBlobSpy).toHaveBeenCalledWith(expect.any(Function), "image/png");
    expect(toBlobSpy.mock.calls[0]?.length).toBe(2);
    expect(callOrder).toEqual(["drawImage", "toBlob"]); // alphaCheck skipped for PNG->PNG
    expect(mockCanvas.width).toBe(0);
    expect(mockCanvas.height).toBe(0);
    expect(result).toMatchObject({
      ok: true,
      outputFormat: "image/png",
      requestedQuality: undefined,
      alphaFlattened: false,
    });
  });

  it("requires confirmation for transparent PNG->JPEG without calling toBlob", async () => {
    const { mockCanvas, toBlobSpy, callOrder } = setupMockCanvas({
      hasAlpha: true,
    });

    const result = await encodeWithCanvas({
      source: makeDecodedSource(),
      sourceFormat: "image/png",
      outputFormat: "image/jpeg",
      quality: 80,
      allowAlphaFlatten: false,
    });

    expect(result).toMatchObject({
      ok: false,
      code: "TRANSPARENCY_REQUIRES_CONFIRMATION",
    });
    expect(callOrder).toEqual(["drawImage", "getImageData"]);
    expect(toBlobSpy).not.toHaveBeenCalled();
    expect(mockCanvas.width).toBe(0);
    expect(mockCanvas.height).toBe(0);
  });

  it("composites background via destination-over on the same canvas when confirmed", async () => {
    const jpgBlob = new Blob(["jpg"], { type: "image/jpeg" });
    const { mockCanvas, createElementSpy, callOrder, compositeHistory, toBlobSpy } =
      setupMockCanvas({
        hasAlpha: true,
        toBlobResult: jpgBlob,
      });

    const result = await encodeWithCanvas({
      source: makeDecodedSource(),
      sourceFormat: "image/png",
      outputFormat: "image/jpeg",
      quality: 75,
      allowAlphaFlatten: true,
      flattenBackground: "#ffffff",
    });

    expect(createElementSpy).toHaveBeenCalledTimes(1);
    expect(callOrder).toEqual([
      "drawImage",
      "getImageData",
      "fillRect:destination-over",
      "toBlob",
    ]);
    expect(compositeHistory).toEqual(["destination-over", "source-over"]);
    expect(toBlobSpy).toHaveBeenCalledWith(expect.any(Function), "image/jpeg", 0.75);
    expect(mockCanvas.width).toBe(0);
    expect(mockCanvas.height).toBe(0);
    expect(result).toMatchObject({
      ok: true,
      outputFormat: "image/jpeg",
      requestedQuality: 75,
      alphaFlattened: true,
    });
  });

  it("rejects silent MIME fallback (e.g. WebP returning image/png)", async () => {
    const fallbackPng = new Blob(["png"], { type: "image/png" });
    const { mockCanvas } = setupMockCanvas({ toBlobResult: fallbackPng });

    const result = await encodeWithCanvas({
      source: makeDecodedSource(),
      sourceFormat: "image/webp",
      outputFormat: "image/webp",
      quality: 80,
    });

    expect(result).toMatchObject({
      ok: false,
      code: "UNSUPPORTED_OUTPUT_FORMAT",
    });
    expect(mockCanvas.width).toBe(0);
    expect(mockCanvas.height).toBe(0);
  });

  it("handles null Blob, unavailable 2D context, draw errors, and alpha read errors with cleanup", async () => {
    const c1 = setupMockCanvas({ toBlobResult: null });
    expect(
      await encodeWithCanvas({
        source: makeDecodedSource(),
        sourceFormat: "image/jpeg",
        outputFormat: "image/jpeg",
      }),
    ).toMatchObject({ ok: false, code: "ENCODE_FAILED" });
    expect(c1.mockCanvas.width).toBe(0);
    vi.restoreAllMocks();

    const c2 = setupMockCanvas({ ctxNull: true });
    expect(
      await encodeWithCanvas({
        source: makeDecodedSource(),
        sourceFormat: "image/jpeg",
        outputFormat: "image/jpeg",
      }),
    ).toMatchObject({ ok: false, code: "CANVAS_CONTEXT_UNAVAILABLE" });
    expect(c2.mockCanvas.width).toBe(0);
    vi.restoreAllMocks();

    const c3 = setupMockCanvas({ drawThrows: true });
    expect(
      await encodeWithCanvas({
        source: makeDecodedSource(),
        sourceFormat: "image/jpeg",
        outputFormat: "image/jpeg",
      }),
    ).toMatchObject({ ok: false, code: "ENCODE_FAILED" });
    expect(c3.mockCanvas.width).toBe(0);
    vi.restoreAllMocks();

    const c4 = setupMockCanvas({ getImageDataThrows: true });
    expect(
      await encodeWithCanvas({
        source: makeDecodedSource(),
        sourceFormat: "image/png",
        outputFormat: "image/jpeg",
      }),
    ).toMatchObject({ ok: false, code: "ALPHA_CHECK_FAILED" });
    expect(c4.mockCanvas.width).toBe(0);
  });

  it("draws the full source with 5-arg drawImage when sourceRect is omitted and 9-arg drawImage when sourceRect is provided", async () => {
    const webpBlob = new Blob(["webp"], { type: "image/webp" });
    const uncropped = setupMockCanvas({ toBlobResult: webpBlob });
    const source = makeDecodedSource(200, 120);

    const resUncropped = await encodeWithCanvas({
      source,
      sourceFormat: "image/png",
      outputFormat: "image/webp",
    });
    expect(resUncropped.ok).toBe(true);
    expect(uncropped.mockCtx.drawImage).toHaveBeenCalledWith(
      (source as DecodedBitmapSource).bitmap,
      0,
      0,
      200,
      120,
    );
    vi.restoreAllMocks();

    const cropped = setupMockCanvas({ toBlobResult: webpBlob });
    const resCropped = await encodeWithCanvas({
      source,
      sourceFormat: "image/png",
      outputFormat: "image/webp",
      sourceRect: { x: 20, y: 10, width: 100, height: 60 },
    });
    expect(resCropped).toMatchObject({
      ok: true,
      dimensions: { width: 100, height: 60 },
    });
    expect(cropped.mockCtx.drawImage).toHaveBeenCalledWith(
      (source as DecodedBitmapSource).bitmap,
      20,
      10,
      100,
      60,
      0,
      0,
      100,
      60,
    );
    expect(cropped.mockCanvas.width).toBe(0);
    vi.restoreAllMocks();

    const invalid = setupMockCanvas({ toBlobResult: webpBlob });
    const resInvalid = await encodeWithCanvas({
      source,
      sourceFormat: "image/png",
      outputFormat: "image/webp",
      sourceRect: { x: 150, y: 10, width: 100, height: 60 },
    });
    expect(resInvalid).toMatchObject({ ok: false, code: "ENCODE_FAILED" });
    expect(invalid.mockCanvas.width).toBe(0);
  });
});
