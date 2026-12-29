import { describe, expect, it, vi } from "vitest";
import {
  ALPHA_STRIP_HEIGHT,
  inspectCanvasAlpha,
} from "../../src/engine/compression/alphaCheck";

describe("alphaCheck (unit tests)", () => {
  it("returns hasAlpha: false for fully opaque multi-strip image", () => {
    const getImageData = vi.fn((_x: number, _y: number, w: number, h: number) => ({
      data: new Uint8ClampedArray(w * h * 4).fill(255),
    })) as unknown as CanvasRenderingContext2D["getImageData"];

    const height = ALPHA_STRIP_HEIGHT * 2 + 10;
    const result = inspectCanvasAlpha({ getImageData }, 10, height);

    expect(result).toEqual({ ok: true, hasAlpha: false });
    expect(getImageData).toHaveBeenCalledTimes(3);
    expect(getImageData).toHaveBeenNthCalledWith(1, 0, 0, 10, ALPHA_STRIP_HEIGHT);
    expect(getImageData).toHaveBeenNthCalledWith(
      2,
      0,
      ALPHA_STRIP_HEIGHT,
      10,
      ALPHA_STRIP_HEIGHT,
    );
    expect(getImageData).toHaveBeenNthCalledWith(3, 0, ALPHA_STRIP_HEIGHT * 2, 10, 10);
  });

  it("detects alpha in a later strip and stops scanning immediately", () => {
    const getImageData = vi.fn((_x: number, y: number, w: number, h: number) => {
      const data = new Uint8ClampedArray(w * h * 4).fill(255);
      if (y === ALPHA_STRIP_HEIGHT) {
        data[3] = 128; // semi-transparent pixel in second strip
      }
      return { data };
    }) as unknown as CanvasRenderingContext2D["getImageData"];

    const height = ALPHA_STRIP_HEIGHT * 3;
    const result = inspectCanvasAlpha({ getImageData }, 10, height);

    expect(result).toEqual({ ok: true, hasAlpha: true });
    expect(getImageData).toHaveBeenCalledTimes(2);
  });

  it("returns ALPHA_CHECK_FAILED when getImageData throws", () => {
    const getImageData = vi.fn(() => {
      throw new RangeError("Out of memory");
    }) as unknown as CanvasRenderingContext2D["getImageData"];

    const result = inspectCanvasAlpha({ getImageData }, 100, 100);
    expect(result).toMatchObject({
      ok: false,
      code: "ALPHA_CHECK_FAILED",
    });
  });

  it("returns ALPHA_CHECK_FAILED for invalid dimensions", () => {
    const getImageData = vi.fn() as unknown as CanvasRenderingContext2D["getImageData"];
    expect(inspectCanvasAlpha({ getImageData }, 0, 10)).toMatchObject({
      ok: false,
      code: "ALPHA_CHECK_FAILED",
    });
    expect(getImageData).not.toHaveBeenCalled();
  });
});
