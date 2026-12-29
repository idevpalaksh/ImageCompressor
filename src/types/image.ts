export type SupportedImageFormat = "image/jpeg" | "image/png" | "image/webp";

export type ValidationErrorCode =
  | "EMPTY_FILE"
  | "FILE_TOO_LARGE"
  | "UNSUPPORTED_FORMAT"
  | "READ_ERROR"
  | "DUPLICATE_FILE"
  | "QUEUE_LIMIT_REACHED";

export interface ValidationSuccess {
  valid: true;
  file: File;
  detectedFormat: SupportedImageFormat;
  declaredType: string;
  mimeMismatch: boolean;
  fingerprint: string;
}

export interface ValidationFailure {
  valid: false;
  file: File;
  code: ValidationErrorCode;
  message: string;
}

export type ValidationResult = ValidationSuccess | ValidationFailure;

export interface ValidateImageOptions {
  maxBytes?: number;
}

export interface ValidateBatchOptions extends ValidateImageOptions {
  maxFiles?: number;
  existingCount?: number;
  existingFingerprints?: ReadonlySet<string>;
}

export interface BatchValidationResult {
  accepted: ValidationSuccess[];
  rejected: ValidationFailure[];
}
