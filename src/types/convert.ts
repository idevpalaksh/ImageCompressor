import type {
  CompressionErrorCode,
  CompressionStatus,
  DecodeLimits,
  ImageDimensions,
} from "./compression";
import type { SupportedImageFormat } from "./image";

export type ConvertErrorCode = CompressionErrorCode;

export interface ConvertRequest {
  file: File;
  detectedFormat: SupportedImageFormat;
  outputFormat: SupportedImageFormat;
  quality?: number;
  allowAlphaFlatten?: boolean;
  flattenBackground?: string;
  limits?: DecodeLimits;
  signal?: AbortSignal;
}

export interface ConvertResult {
  blob: Blob;
  sourceFormat: SupportedImageFormat;
  outputFormat: SupportedImageFormat;
  originalBytes: number;
  outputBytes: number;
  bytesSaved: number;
  bytesDelta: number;
  percentSaved: number;
  status: CompressionStatus;
  dimensions: ImageDimensions;
  requestedQuality?: number;
  alphaFlattened: boolean;
  warnings: string[];
}

export type ConvertResponse =
  | {
      ok: true;
      noop: false;
      result: ConvertResult;
    }
  | {
      ok: true;
      noop: true;
      format: SupportedImageFormat;
      message: string;
    }
  | {
      ok: false;
      code: ConvertErrorCode;
      message: string;
    };
