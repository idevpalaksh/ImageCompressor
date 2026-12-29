import type {
  CompressionErrorCode,
  CompressionStatus,
  DecodeLimits,
  ImageDimensions,
} from "./compression";
import type { SupportedImageFormat } from "./image";

export type ResizeMode = "dimensions" | "percentage" | "fit" | "preset";

export type ResizePreset = "hd" | "full-hd" | "square" | "800x600" | "custom";

export interface ResizeConfig {
  mode: ResizeMode;
  width?: number;
  height?: number;
  maintainAspectRatio?: boolean;
  percentage?: number;
  maxWidth?: number;
  maxHeight?: number;
  preset?: ResizePreset;
  allowUpscale?: boolean;
}

export type ResizeErrorCode =
  | CompressionErrorCode
  | "INVALID_RESIZE_DIMENSIONS"
  | "INVALID_RESIZE_PERCENTAGE";

export type ResizeCalculationResult =
  | {
      ok: true;
      dimensions: ImageDimensions;
      upscaled: boolean;
    }
  | {
      ok: false;
      code: ResizeErrorCode;
      message: string;
    };

export interface ResizeRequest {
  file: File;
  detectedFormat: SupportedImageFormat;
  outputFormat?: SupportedImageFormat;
  resize: ResizeConfig;
  quality?: number;
  allowAlphaFlatten?: boolean;
  flattenBackground?: string;
  limits?: DecodeLimits;
  signal?: AbortSignal;
}

export interface ResizeResult {
  blob: Blob;
  outputFormat: SupportedImageFormat;
  originalBytes: number;
  outputBytes: number;
  bytesSaved: number;
  bytesDelta: number;
  percentSaved: number;
  status: CompressionStatus;
  originalDimensions: ImageDimensions;
  outputDimensions: ImageDimensions;
  upscaled: boolean;
  requestedQuality?: number;
  appliedConfig: ResizeConfig;
  warnings: string[];
}

export type ResizeResponse =
  | {
      ok: true;
      result: ResizeResult;
    }
  | {
      ok: false;
      code: ResizeErrorCode;
      message: string;
    };
