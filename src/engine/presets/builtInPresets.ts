import type {
  CompressDefaultSettings,
  ConvertDefaultSettings,
  CurrentSettingsSnapshot,
  ResizeDefaultSettings,
  SmartPreset,
  SmartPresetId,
} from "../../types/presets";
import { DEFAULT_CONVERT_QUALITY } from "../converting/convertEngine";

export function getDefaultCompressSettings(): CompressDefaultSettings {
  return {
    mode: "quality",
    outputFormat: "original",
    quality: 80,
    targetPreset: "200kb",
    customTargetValue: "",
    customTargetUnit: "KB",
    allowAlphaFlatten: false,
  };
}

export function getDefaultResizeSettings(): ResizeDefaultSettings {
  return {
    resizeMode: "dimensions",
    widthInput: "1280",
    heightInput: "",
    maintainAspectRatio: true,
    percentageInput: "50",
    maxWidthInput: "1920",
    maxHeightInput: "1080",
    preset: "full-hd",
    allowUpscale: false,
    outputFormat: "original",
    allowAlphaFlatten: false,
  };
}

export function getDefaultConvertSettings(): ConvertDefaultSettings {
  return {
    targetFormat: "image/webp",
    quality: DEFAULT_CONVERT_QUALITY,
    allowAlphaFlatten: false,
  };
}

export const BUILT_IN_PRESETS: readonly SmartPreset[] = [
  {
    id: "web-optimized",
    name: "Web Optimized",
    description: "WebP at 80% quality for fast page loads.",
    toolMode: "compress",
    settings: {
      mode: "quality",
      outputFormat: "image/webp",
      quality: 80,
      allowAlphaFlatten: false,
    },
  },
  {
    id: "small-file-200kb",
    name: "Small File (200 KB)",
    description: "Target 200 KB limit while preserving original format.",
    toolMode: "compress",
    settings: {
      mode: "target-size",
      targetPreset: "200kb",
      outputFormat: "original",
      allowAlphaFlatten: false,
    },
  },
  {
    id: "email-friendly-100kb",
    name: "Email Friendly (100 KB)",
    description: "Target 100 KB JPEG for email and portal uploads.",
    toolMode: "compress",
    settings: {
      mode: "target-size",
      targetPreset: "100kb",
      outputFormat: "image/jpeg",
      allowAlphaFlatten: false,
    },
  },
  {
    id: "high-quality",
    name: "High Quality",
    description: "92% quality in original format for crisp detail.",
    toolMode: "compress",
    settings: {
      mode: "quality",
      outputFormat: "original",
      quality: 92,
      allowAlphaFlatten: false,
    },
  },
  {
    id: "full-hd-resize",
    name: "Full HD Resize",
    description: "Fit within 1920×1080 without upscaling.",
    toolMode: "resize",
    settings: {
      resizeMode: "preset",
      preset: "full-hd",
      allowUpscale: false,
      outputFormat: "original",
      allowAlphaFlatten: false,
    },
  },
  {
    id: "webp-convert",
    name: "WebP Convert",
    description: "Convert to WebP at 92% quality.",
    toolMode: "convert",
    settings: {
      targetFormat: "image/webp",
      quality: 92,
      allowAlphaFlatten: false,
    },
  },
];

export function matchesPreset(
  snapshot: CurrentSettingsSnapshot,
  preset: SmartPreset,
): boolean {
  if (snapshot.toolMode !== preset.toolMode) {
    return false;
  }

  if (preset.toolMode === "compress") {
    const cur = snapshot.compress;
    const target = preset.settings;
    if (
      cur.mode !== target.mode ||
      cur.outputFormat !== target.outputFormat ||
      cur.allowAlphaFlatten !== target.allowAlphaFlatten
    ) {
      return false;
    }
    if (target.mode === "quality") {
      return cur.quality === target.quality;
    }
    return cur.targetPreset === target.targetPreset;
  }

  if (preset.toolMode === "resize") {
    const cur = snapshot.resize;
    const target = preset.settings;
    return (
      cur.resizeMode === target.resizeMode &&
      cur.preset === target.preset &&
      cur.allowUpscale === target.allowUpscale &&
      cur.outputFormat === target.outputFormat &&
      cur.allowAlphaFlatten === target.allowAlphaFlatten
    );
  }

  const cur = snapshot.convert;
  const target = preset.settings;
  return (
    cur.targetFormat === target.targetFormat &&
    cur.quality === target.quality &&
    cur.allowAlphaFlatten === target.allowAlphaFlatten
  );
}

export function getActivePresetId(
  snapshot: CurrentSettingsSnapshot,
): SmartPresetId | null {
  for (const preset of BUILT_IN_PRESETS) {
    if (matchesPreset(snapshot, preset)) {
      return preset.id;
    }
  }
  return null;
}
