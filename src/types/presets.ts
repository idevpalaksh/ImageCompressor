import type { OutputFormatOption } from "../components/compression/CompressionSettings";
import type {
  CompressionMode,
  TargetSizePreset,
  TargetSizeUnit,
} from "./compression";
import type { SupportedImageFormat } from "./image";
import type { ResizeMode, ResizePreset } from "./resize";

export type ToolMode = "compress" | "resize" | "convert";

export type SmartPresetId =
  | "web-optimized"
  | "small-file-200kb"
  | "email-friendly-100kb"
  | "high-quality"
  | "full-hd-resize"
  | "webp-convert";

export interface CompressDefaultSettings {
  mode: CompressionMode;
  outputFormat: OutputFormatOption;
  quality: number;
  targetPreset: TargetSizePreset;
  customTargetValue: string;
  customTargetUnit: TargetSizeUnit;
  allowAlphaFlatten: boolean;
}

export interface ResizeDefaultSettings {
  resizeMode: ResizeMode;
  widthInput: string;
  heightInput: string;
  maintainAspectRatio: boolean;
  percentageInput: string;
  maxWidthInput: string;
  maxHeightInput: string;
  preset: ResizePreset;
  allowUpscale: boolean;
  outputFormat: OutputFormatOption;
  allowAlphaFlatten: boolean;
}

export interface ConvertDefaultSettings {
  targetFormat: SupportedImageFormat;
  quality: number;
  allowAlphaFlatten: boolean;
}

export type SmartPreset =
  | {
      id: SmartPresetId;
      name: string;
      description: string;
      toolMode: "compress";
      settings: {
        mode: CompressionMode;
        outputFormat: OutputFormatOption;
        quality?: number;
        targetPreset?: TargetSizePreset;
        allowAlphaFlatten: false;
      };
    }
  | {
      id: SmartPresetId;
      name: string;
      description: string;
      toolMode: "resize";
      settings: {
        resizeMode: ResizeMode;
        preset: ResizePreset;
        allowUpscale: false;
        outputFormat: OutputFormatOption;
        allowAlphaFlatten: false;
      };
    }
  | {
      id: SmartPresetId;
      name: string;
      description: string;
      toolMode: "convert";
      settings: {
        targetFormat: SupportedImageFormat;
        quality: number;
        allowAlphaFlatten: false;
      };
    };

export interface CurrentSettingsSnapshot {
  toolMode: ToolMode;
  compress: CompressDefaultSettings;
  resize: ResizeDefaultSettings;
  convert: ConvertDefaultSettings;
}
