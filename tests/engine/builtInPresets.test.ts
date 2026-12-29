import { describe, expect, it } from "vitest";
import {
  BUILT_IN_PRESETS,
  getActivePresetId,
  getDefaultCompressSettings,
  getDefaultConvertSettings,
  getDefaultResizeSettings,
} from "../../src/engine/presets/builtInPresets";
import type { CurrentSettingsSnapshot } from "../../src/types/presets";

function makeDefaultSnapshot(): CurrentSettingsSnapshot {
  return {
    toolMode: "compress",
    compress: getDefaultCompressSettings(),
    resize: getDefaultResizeSettings(),
    convert: getDefaultConvertSettings(),
  };
}

describe("builtInPresets", () => {
  it("defines the six approved built-in presets with alpha flattening disabled", () => {
    expect(BUILT_IN_PRESETS.map((p) => p.name)).toEqual([
      "Web Optimized",
      "Small File (200 KB)",
      "Email Friendly (100 KB)",
      "High Quality",
      "Full HD Resize",
      "WebP Convert",
    ]);

    for (const preset of BUILT_IN_PRESETS) {
      expect(preset.settings.allowAlphaFlatten).toBe(false);
    }
  });

  it("derives active preset ID purely from current settings and clears on manual edit", () => {
    const snap = makeDefaultSnapshot();
    expect(getActivePresetId(snap)).toBeNull();

    // Web Optimized
    snap.compress.mode = "quality";
    snap.compress.outputFormat = "image/webp";
    snap.compress.quality = 80;
    expect(getActivePresetId(snap)).toBe("web-optimized");

    // Manual quality change clears active preset
    snap.compress.quality = 75;
    expect(getActivePresetId(snap)).toBeNull();

    // Full HD Resize
    snap.toolMode = "resize";
    snap.resize.resizeMode = "preset";
    snap.resize.preset = "full-hd";
    snap.resize.allowUpscale = false;
    snap.resize.outputFormat = "original";
    expect(getActivePresetId(snap)).toBe("full-hd-resize");

    // WebP Convert (default convert settings match WebP Convert!)
    snap.toolMode = "convert";
    expect(getActivePresetId(snap)).toBe("webp-convert");

    snap.convert.targetFormat = "image/jpeg";
    expect(getActivePresetId(snap)).toBeNull();
  });
});
