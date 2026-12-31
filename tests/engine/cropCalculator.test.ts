import { describe, expect, it } from "vitest";
import {
  clampCropRect,
  createInitialCropRect,
  moveCropRect,
  naturalToPreviewRect,
  previewDeltaToNaturalDelta,
  resizeCropRectFromHandle,
  resolveAspectRatio,
  validateCropRect,
} from "../../src/engine/cropping/cropCalculator";

describe("cropCalculator", () => {
  const source = { width: 1600, height: 900 };

  it("resolves all supported aspect ratio presets", () => {
    expect(resolveAspectRatio("free", source)).toBeNull();
    expect(resolveAspectRatio("original", source)).toBeCloseTo(1600 / 900);
    expect(resolveAspectRatio("1:1", source)).toBe(1);
    expect(resolveAspectRatio("4:3", source)).toBeCloseTo(4 / 3);
    expect(resolveAspectRatio("3:2", source)).toBeCloseTo(1.5);
    expect(resolveAspectRatio("16:9", source)).toBeCloseTo(16 / 9);
    expect(resolveAspectRatio("9:16", source)).toBeCloseTo(9 / 16);
  });

  it("creates centered maximal initial crops within bounds for aspect presets", () => {
    expect(createInitialCropRect(source, "free")).toEqual({
      x: 0,
      y: 0,
      width: 1600,
      height: 900,
    });

    const square = createInitialCropRect(source, "1:1");
    expect(square).toEqual({ x: 350, y: 0, width: 900, height: 900 });

    const portrait = createInitialCropRect(source, "9:16");
    expect(portrait.height).toBe(900);
    expect(portrait.width).toBe(506);
    expect(portrait.x + portrait.width).toBeLessThanOrEqual(source.width);
  });

  it("validates integer bounds and rejects zero, negative, fractional, or out-of-bounds crops", () => {
    expect(
      validateCropRect({ x: 10, y: 20, width: 200, height: 100 }, source),
    ).toEqual({
      ok: true,
      crop: { x: 10, y: 20, width: 200, height: 100 },
    });

    expect(
      validateCropRect({ x: 0, y: 0, width: 0, height: 100 }, source),
    ).toMatchObject({ ok: false, code: "INVALID_CROP_RECT" });

    expect(
      validateCropRect({ x: -1, y: 0, width: 100, height: 100 }, source),
    ).toMatchObject({ ok: false, code: "INVALID_CROP_RECT" });

    expect(
      validateCropRect({ x: 1500, y: 0, width: 200, height: 100 }, source),
    ).toMatchObject({ ok: false, code: "INVALID_CROP_RECT" });

    expect(
      validateCropRect({ x: 10.5, y: 0, width: 100, height: 100 }, source),
    ).toMatchObject({ ok: false, code: "INVALID_CROP_RECT" });
  });

  it("clamps and moves crop rects without leaving image boundaries", () => {
    expect(
      clampCropRect({ x: -20, y: 850, width: 2000, height: 200 }, source),
    ).toEqual({ x: 0, y: 700, width: 1600, height: 200 });

    expect(
      moveCropRect({ x: 100, y: 100, width: 400, height: 300 }, 2000, -500, source),
    ).toEqual({ x: 1200, y: 0, width: 400, height: 300 });
  });

  it("resizes from handles with minimum size and optional aspect ratio lock", () => {
    const freeResized = resizeCropRectFromHandle(
      { x: 100, y: 100, width: 400, height: 300 },
      "se",
      -500,
      -500,
      source,
      null,
      16,
    );
    expect(freeResized).toEqual({ x: 100, y: 100, width: 16, height: 16 });

    const lockedResized = resizeCropRectFromHandle(
      { x: 200, y: 100, width: 400, height: 400 },
      "nw",
      -100,
      -50,
      source,
      1,
      16,
    );
    expect(lockedResized.width).toBe(lockedResized.height);
    expect(lockedResized.x + lockedResized.width).toBe(600);
    expect(lockedResized.y + lockedResized.height).toBe(500);
    expect(lockedResized.x).toBeGreaterThanOrEqual(0);
    expect(lockedResized.y).toBeGreaterThanOrEqual(0);
  });

  it("enforces minimum crop size across all 8 handles when aspect ratio is locked", () => {
    const handles = ["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const;
    for (const handle of handles) {
      const start = { x: 300, y: 200, width: 200, height: 200 };
      const shrunk = resizeCropRectFromHandle(
        start,
        handle,
        handle.includes("w") ? 500 : -500,
        handle.includes("n") ? 500 : -500,
        source,
        1,
        16,
      );
      expect(shrunk.width).toBeGreaterThanOrEqual(16);
      expect(shrunk.height).toBeGreaterThanOrEqual(16);
      expect(shrunk.width).toBe(shrunk.height);
      expect(validateCropRect(shrunk, source).ok).toBe(true);
    }

    // Source smaller than minSize remains valid without exceeding source bounds
    const tinySource = { width: 10, height: 10 };
    const tinyResized = resizeCropRectFromHandle(
      { x: 0, y: 0, width: 10, height: 10 },
      "se",
      -20,
      -20,
      tinySource,
      1,
      16,
    );
    expect(tinyResized).toEqual({ x: 0, y: 0, width: 10, height: 10 });
    expect(validateCropRect(tinyResized, tinySource).ok).toBe(true);
  });

  it("maps natural pixels to object-fit: contain preview boxes and back", () => {
    const previewBox = { left: 40, top: 20, width: 800, height: 450 };
    const previewRect = naturalToPreviewRect(
      { x: 160, y: 90, width: 800, height: 450 },
      source,
      previewBox,
    );
    expect(previewRect).toEqual({ left: 120, top: 65, width: 400, height: 225 });

    const naturalDelta = previewDeltaToNaturalDelta(100, 45, source, previewBox);
    expect(naturalDelta).toEqual({ dx: 200, dy: 90 });
  });
});
