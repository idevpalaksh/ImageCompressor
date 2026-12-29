import type {
  CompressionErrorCode,
  CompressionStatus,
  DecodeLimits,
  ImageDimensions,
} from "./compression";
import type { SupportedImageFormat } from "./image";

export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CropPreviewBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

export type CropAspectPreset =
  | "free"
  | "original"
  | "1:1"
  | "4:3"
  | "3:2"
  | "16:9"
  | "9:16";

export type CropHandle =
  | "n"
  | "s"
  | "e"
  | "w"
  | "nw"
  | "ne"
  | "sw"
  | "se";

export type CropErrorCode = CompressionErrorCode | "INVALID_CROP_RECT";

export interface CropRequest {
  file: File;
  detectedFormat: SupportedImageFormat;
  outputFormat?: SupportedImageFormat;
  crop: CropRect;
  quality?: number;
  allowAlphaFlatten?: boolean;
  flattenBackground?: string;
  limits?: DecodeLimits;
  signal?: AbortSignal;
}

export interface CropResult {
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
  appliedCrop: CropRect;
  requestedQuality?: number;
  alphaFlattened: boolean;
  warnings: string[];
}

export type CropResponse =
  | {
      ok: true;
      result: CropResult;
    }
  | {
      ok: false;
      code: CropErrorCode;
      message: string;
    };
