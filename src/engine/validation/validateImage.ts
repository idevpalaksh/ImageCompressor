import type {
  BatchValidationResult,
  SupportedImageFormat,
  ValidateBatchOptions,
  ValidateImageOptions,
  ValidationFailure,
  ValidationResult,
  ValidationSuccess,
} from "../../types/image";
import { formatBytes } from "../utils/fileSize";
import { detectImageFormatFromBytes, HEADER_BYTE_LENGTH, readFileHeader } from "./magicBytes";

export const DEFAULT_MAX_FILE_BYTES = 50 * 1024 * 1024;
export const DEFAULT_MAX_QUEUE_FILES = 50;

/**
 * Heuristic duplicate identifier based on file metadata (name, size, lastModified).
 * Does not hash or read full file contents.
 */
export function createFileFingerprint(
  file: Pick<File, "name" | "size" | "lastModified">,
): string {
  return `${file.name}::${file.size}::${file.lastModified}`;
}

function normalizeDeclaredMime(mime: string): string {
  const normalized = mime.trim().toLowerCase();
  if (normalized === "image/jpg") {
    return "image/jpeg";
  }
  return normalized;
}

function hasMimeMismatch(
  declaredType: string,
  detectedFormat: SupportedImageFormat,
): boolean {
  const normalized = normalizeDeclaredMime(declaredType);
  if (!normalized) {
    return false;
  }
  return normalized !== detectedFormat;
}

export async function validateImageFile(
  file: File,
  options: ValidateImageOptions = {},
): Promise<ValidationResult> {
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_FILE_BYTES;

  if (file.size <= 0) {
    return {
      valid: false,
      file,
      code: "EMPTY_FILE",
      message: `"${file.name}" is empty (0 B).`,
    };
  }

  if (file.size > maxBytes) {
    return {
      valid: false,
      file,
      code: "FILE_TOO_LARGE",
      message: `"${file.name}" (${formatBytes(file.size)}) exceeds the ${formatBytes(maxBytes)} limit.`,
    };
  }

  let header: Uint8Array;
  try {
    header = await readFileHeader(file, HEADER_BYTE_LENGTH);
  } catch {
    return {
      valid: false,
      file,
      code: "READ_ERROR",
      message: `Could not read "${file.name}". The file may be inaccessible.`,
    };
  }

  const detectedFormat = detectImageFormatFromBytes(header);
  if (!detectedFormat) {
    return {
      valid: false,
      file,
      code: "UNSUPPORTED_FORMAT",
      message: `"${file.name}" is not a supported JPEG, PNG, or WebP image.`,
    };
  }

  return {
    valid: true,
    file,
    detectedFormat,
    declaredType: file.type,
    mimeMismatch: hasMimeMismatch(file.type, detectedFormat),
    fingerprint: createFileFingerprint(file),
  };
}

export async function validateImageBatch(
  files: readonly File[],
  options: ValidateBatchOptions = {},
): Promise<BatchValidationResult> {
  const maxFiles = options.maxFiles ?? DEFAULT_MAX_QUEUE_FILES;
  const existingCount = options.existingCount ?? 0;
  const seenFingerprints = new Set<string>(options.existingFingerprints);

  const accepted: ValidationSuccess[] = [];
  const rejected: ValidationFailure[] = [];

  for (const file of files) {
    const result = await validateImageFile(file, options);
    if (!result.valid) {
      rejected.push(result);
      continue;
    }

    if (seenFingerprints.has(result.fingerprint)) {
      rejected.push({
        valid: false,
        file,
        code: "DUPLICATE_FILE",
        message: `"${file.name}" is already in the queue.`,
      });
      continue;
    }

    if (existingCount + accepted.length >= maxFiles) {
      rejected.push({
        valid: false,
        file,
        code: "QUEUE_LIMIT_REACHED",
        message: `Queue limit of ${maxFiles} images reached. "${file.name}" was skipped.`,
      });
      continue;
    }

    seenFingerprints.add(result.fingerprint);
    accepted.push(result);
  }

  return { accepted, rejected };
}
