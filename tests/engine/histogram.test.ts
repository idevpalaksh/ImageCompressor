import { describe, expect, it } from "vitest";
import { computeRgbHistogramFromPixels } from "../../src/engine/utils/histogram";

describe("RGB histogram utility", () => {
  it("computes per-channel 256-bin counts while ignoring fully transparent pixels", () => {
    const pixels = new Uint8ClampedArray([
      255, 0, 0, 255,   // opaque red
      255, 0, 0, 255,   // opaque red
      10, 200, 50, 255, // opaque green-ish
      12, 34, 56, 0,    // fully transparent -> ignored
    ]);

    const hist = computeRgbHistogramFromPixels(pixels);
    expect(hist.r[255]).toBe(2);
    expect(hist.r[10]).toBe(1);
    expect(hist.r[12]).toBe(0);
    expect(hist.g[200]).toBe(1);
    expect(hist.b[50]).toBe(1);
    expect(hist.maxCount).toBe(2);
  });
});
