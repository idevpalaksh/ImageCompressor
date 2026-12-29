import { describe, expect, it } from "vitest";
import { calculateTargetDimensions } from "../../src/engine/resizing/resizeCalculator";

describe("resizeCalculator", () => {
  const landscape = { width: 2000, height: 1000 };
  const small = { width: 640, height: 480 };

  it("maintains aspect ratio when width or height is given in dimensions mode", () => {
    const byWidth = calculateTargetDimensions(landscape, {
      mode: "dimensions",
      width: 1000,
      maintainAspectRatio: true,
    });
    expect(byWidth).toEqual({
      ok: true,
      dimensions: { width: 1000, height: 500 },
      upscaled: false,
    });

    const byHeight = calculateTargetDimensions(landscape, {
      mode: "dimensions",
      height: 250,
      maintainAspectRatio: true,
    });
    expect(byHeight).toEqual({
      ok: true,
      dimensions: { width: 500, height: 250 },
      upscaled: false,
    });
  });

  it("never stretches when aspect ratio is locked and both dimensions are provided", () => {
    const res = calculateTargetDimensions(landscape, {
      mode: "dimensions",
      width: 1000,
      height: 1000,
      maintainAspectRatio: true,
    });
    expect(res).toEqual({
      ok: true,
      dimensions: { width: 1000, height: 500 },
      upscaled: false,
    });
  });

  it("allows exact dimensions when aspect ratio is unlocked", () => {
    const res = calculateTargetDimensions(landscape, {
      mode: "dimensions",
      width: 800,
      height: 800,
      maintainAspectRatio: false,
    });
    expect(res).toEqual({
      ok: true,
      dimensions: { width: 800, height: 800 },
      upscaled: false,
    });
  });

  it("calculates percentage resizing and prevents zero-sized output", () => {
    const half = calculateTargetDimensions(landscape, {
      mode: "percentage",
      percentage: 50,
    });
    expect(half).toEqual({
      ok: true,
      dimensions: { width: 1000, height: 500 },
      upscaled: false,
    });

    const tiny = calculateTargetDimensions(
      { width: 10, height: 10 },
      { mode: "percentage", percentage: 1 },
    );
    expect(tiny).toEqual({
      ok: true,
      dimensions: { width: 1, height: 1 },
      upscaled: false,
    });
  });

  it("prevents accidental upscaling by default in Fit and Preset modes, and supports explicit upscaling", () => {
    const fitNoUpscale = calculateTargetDimensions(small, {
      mode: "fit",
      maxWidth: 1920,
      maxHeight: 1080,
      allowUpscale: false,
    });
    expect(fitNoUpscale).toEqual({
      ok: true,
      dimensions: { width: 640, height: 480 },
      upscaled: false,
    });

    const presetUpscale = calculateTargetDimensions(small, {
      mode: "preset",
      preset: "full-hd",
      allowUpscale: true,
    });
    expect(presetUpscale).toEqual({
      ok: true,
      dimensions: { width: 1440, height: 1080 },
      upscaled: true,
    });
  });

  it("rejects zero, negative, non-finite, and safety-limit-exceeding dimensions", () => {
    expect(
      calculateTargetDimensions(landscape, { mode: "dimensions", width: 0 }),
    ).toMatchObject({ ok: false, code: "INVALID_RESIZE_DIMENSIONS" });

    expect(
      calculateTargetDimensions(landscape, { mode: "percentage", percentage: -10 }),
    ).toMatchObject({ ok: false, code: "INVALID_RESIZE_PERCENTAGE" });

    expect(
      calculateTargetDimensions(landscape, {
        mode: "dimensions",
        width: 15000,
        height: 15000,
        maintainAspectRatio: false,
      }),
    ).toMatchObject({ ok: false, code: "DIMENSIONS_TOO_LARGE" });
  });
});
