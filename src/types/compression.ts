import type { SupportedImageFormat } from "./image";

export interface ImageDimensions {
  width: number;
  height: number;
}

export interface DecodeLimits {
  maxDimension?: number;
  maxPixels?: number;
}

export type DimensionErrorCode =
  | "INVALID_HEADER"
  | "UNSUPPORTED_FORMAT"
  | "DIMENSIONS_TOO_LARGE";

export interface DimensionFailure {
  ok: false;
  code: DimensionErrorCode;
  message: string;
}

export type DimensionParseResult =
  | {
      ok: true;
      dimensions: ImageDimensions;
      format: SupportedImageFormat;
    }
  | DimensionFailure;

export type DecodeErrorCode =
  | DimensionErrorCode
  | "DECODER_UNAVAILABLE"
  | "DECODE_FAILED"
  | "CANCELLED";

export type OrientationBehavior = "from-image" | "browser-default";

export interface DecodedBitmapSource {
  kind: "bitmap";
  bitmap: ImageBitmap;
  width: number;
  height: number;
  orientationApplied: OrientationBehavior;
  close: () => void;
}

export interface DecodedElementSource {
  kind: "element";
  element: HTMLImageElement;
  width: number;
  height: number;
  orientationApplied: "browser-default";
  close: () => void;
}

export type DecodedImageSource = DecodedBitmapSource | DecodedElementSource;

export type DecodeResult =
  | {
      ok: true;
      image: DecodedImageSource;
    }
  | {
      ok: false;
      code: DecodeErrorCode;
      message: string;
    };

export type CompressionStatus =
  | "compressed"
  | "no-savings"
  | "larger-than-original";

export type CompressionErrorCode =
  | DecodeErrorCode
  | "CANVAS_CONTEXT_UNAVAILABLE"
  | "ALPHA_CHECK_FAILED"
  | "TRANSPARENCY_REQUIRES_CONFIRMATION"
  | "ENCODE_FAILED"
  | "UNSUPPORTED_OUTPUT_FORMAT"
  | "INVALID_TARGET_SIZE";

export type AlphaCheckResult =
  | {
      ok: true;
      hasAlpha: boolean;
    }
  | {
      ok: false;
      code: "ALPHA_CHECK_FAILED";
      message: string;
    };

export interface SourceCropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface EncodeOptions {
  source: DecodedImageSource;
  sourceFormat: SupportedImageFormat;
  outputFormat: SupportedImageFormat;
  sourceRect?: SourceCropRect;
  targetWidth?: number;
  targetHeight?: number;
  quality?: number;
  allowAlphaFlatten?: boolean;
  flattenBackground?: string;
}

export interface EncodeSuccess {
  ok: true;
  blob: Blob;
  outputFormat: SupportedImageFormat;
  dimensions: ImageDimensions;
  requestedQuality?: number;
  alphaFlattened: boolean;
}

export interface EncodeFailure {
  ok: false;
  code: CompressionErrorCode;
  message: string;
}

export type EncodeResult = EncodeSuccess | EncodeFailure;

export type CompressionMode = "quality" | "target-size";

export type TargetSizeUnit = "KB" | "MB";

export type TargetSizePreset = "50kb" | "100kb" | "200kb" | "500kb" | "custom";

export type TargetSizeParseErrorCode =
  | "EMPTY_INPUT"
  | "INVALID_NUMBER"
  | "NON_POSITIVE"
  | "INVALID_UNIT"
  | "BELOW_MINIMUM"
  | "ABOVE_MAXIMUM";

export type TargetSizeParseResult =
  | {
      ok: true;
      bytes: number;
      unit: TargetSizeUnit;
      value: number;
    }
  | {
      ok: false;
      code: TargetSizeParseErrorCode;
      message: string;
    };

export interface CompressionRequest {
  file: File;
  detectedFormat: SupportedImageFormat;
  outputFormat?: SupportedImageFormat;
  mode?: CompressionMode;
  quality?: number;
  targetBytes?: number;
  allowAlphaFlatten?: boolean;
  flattenBackground?: string;
  limits?: DecodeLimits;
  signal?: AbortSignal;
}

export interface CompressionResult {
  blob: Blob;
  outputFormat: SupportedImageFormat;
  originalBytes: number;
  outputBytes: number;
  bytesSaved: number;
  bytesDelta: number;
  percentSaved: number;
  status: CompressionStatus;
  requestedQuality?: number;
  targetReached?: boolean;
  attemptsUsed?: number;
  targetBytes?: number;
  dimensions: ImageDimensions;
  warnings: string[];
}

export type CompressionResponse =
  | {
      ok: true;
      result: CompressionResult;
    }
  | {
      ok: false;
      code: CompressionErrorCode;
      message: string;
    };
