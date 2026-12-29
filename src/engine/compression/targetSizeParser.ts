import type {
  TargetSizeParseResult,
  TargetSizePreset,
  TargetSizeUnit,
} from "../../types/compression";

export const BYTES_PER_KB = 1024;
export const BYTES_PER_MB = 1024 * 1024;

export const MIN_TARGET_BYTES = 5 * BYTES_PER_KB; // 5,120 bytes
export const MAX_TARGET_BYTES = 50 * BYTES_PER_MB; // 52,428,800 bytes

export const TARGET_SIZE_PRESETS: Record<
  Exclude<TargetSizePreset, "custom">,
  number
> = {
  "50kb": 50 * BYTES_PER_KB,
  "100kb": 100 * BYTES_PER_KB,
  "200kb": 200 * BYTES_PER_KB,
  "500kb": 500 * BYTES_PER_KB,
};

export function getPresetTargetBytes(
  preset: Exclude<TargetSizePreset, "custom">,
): number {
  return TARGET_SIZE_PRESETS[preset];
}

const STRICT_DECIMAL_PATTERN = /^[+-]?(\d+(\.\d*)?|\.\d+)$/;

export function parseTargetSizeInput(
  rawInput: string | number,
  unit: TargetSizeUnit,
): TargetSizeParseResult {
  if (unit !== "KB" && unit !== "MB") {
    return {
      ok: false,
      code: "INVALID_UNIT",
      message: "Target size unit must be KB or MB.",
    };
  }

  let value: number;
  if (typeof rawInput === "string") {
    const trimmed = rawInput.trim();
    if (trimmed.length === 0) {
      return {
        ok: false,
        code: "EMPTY_INPUT",
        message: "Enter a target file size.",
      };
    }

    if (!STRICT_DECIMAL_PATTERN.test(trimmed)) {
      return {
        ok: false,
        code: "INVALID_NUMBER",
        message: "Enter a valid numeric target size.",
      };
    }

    value = Number(trimmed);
  } else {
    value = rawInput;
  }

  if (!Number.isFinite(value)) {
    return {
      ok: false,
      code: "INVALID_NUMBER",
      message: "Enter a valid finite target size.",
    };
  }

  if (value <= 0) {
    return {
      ok: false,
      code: "NON_POSITIVE",
      message: "Target size must be greater than zero.",
    };
  }

  const multiplier = unit === "KB" ? BYTES_PER_KB : BYTES_PER_MB;
  const bytes = Math.round(value * multiplier);

  if (bytes < MIN_TARGET_BYTES) {
    return {
      ok: false,
      code: "BELOW_MINIMUM",
      message: "Target size must be at least 5 KB (5,120 bytes).",
    };
  }

  if (bytes > MAX_TARGET_BYTES) {
    return {
      ok: false,
      code: "ABOVE_MAXIMUM",
      message: "Target size must not exceed 50 MB.",
    };
  }

  return {
    ok: true,
    bytes,
    unit,
    value,
  };
}
