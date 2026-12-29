import { describe, expect, it } from "vitest";
import {
  BYTES_PER_KB,
  BYTES_PER_MB,
  getPresetTargetBytes,
  MAX_TARGET_BYTES,
  MIN_TARGET_BYTES,
  parseTargetSizeInput,
} from "../../src/engine/compression/targetSizeParser";
import type { TargetSizeUnit } from "../../src/types/compression";

describe("targetSizeParser", () => {
  it("returns exact binary byte values for all presets", () => {
    expect(BYTES_PER_KB).toBe(1024);
    expect(BYTES_PER_MB).toBe(1_048_576);
    expect(MIN_TARGET_BYTES).toBe(5 * 1024);
    expect(MAX_TARGET_BYTES).toBe(50 * 1024 * 1024);

    expect(getPresetTargetBytes("50kb")).toBe(51_200);
    expect(getPresetTargetBytes("100kb")).toBe(102_400);
    expect(getPresetTargetBytes("200kb")).toBe(204_800);
    expect(getPresetTargetBytes("500kb")).toBe(512_000);
  });

  it("parses valid KB, MB, decimal, and boundary values accurately", () => {
    expect(parseTargetSizeInput("5", "KB")).toEqual({
      ok: true,
      bytes: MIN_TARGET_BYTES,
      unit: "KB",
      value: 5,
    });

    expect(parseTargetSizeInput("50", "MB")).toEqual({
      ok: true,
      bytes: MAX_TARGET_BYTES,
      unit: "MB",
      value: 50,
    });

    expect(parseTargetSizeInput(" 1.5 ", "MB")).toEqual({
      ok: true,
      bytes: Math.round(1.5 * BYTES_PER_MB),
      unit: "MB",
      value: 1.5,
    });

    expect(parseTargetSizeInput(250, "KB")).toEqual({
      ok: true,
      bytes: 250 * BYTES_PER_KB,
      unit: "KB",
      value: 250,
    });
  });

  it("rejects empty, whitespace, non-numeric, NaN, and Infinity inputs", () => {
    expect(parseTargetSizeInput("", "KB")).toMatchObject({ ok: false, code: "EMPTY_INPUT" });
    expect(parseTargetSizeInput("   ", "KB")).toMatchObject({ ok: false, code: "EMPTY_INPUT" });
    expect(parseTargetSizeInput("abc", "KB")).toMatchObject({ ok: false, code: "INVALID_NUMBER" });
    expect(parseTargetSizeInput("100kb", "KB")).toMatchObject({ ok: false, code: "INVALID_NUMBER" });
    expect(parseTargetSizeInput("1e3", "KB")).toMatchObject({ ok: false, code: "INVALID_NUMBER" });
    expect(parseTargetSizeInput(Number.NaN, "KB")).toMatchObject({ ok: false, code: "INVALID_NUMBER" });
    expect(parseTargetSizeInput(Number.POSITIVE_INFINITY, "MB")).toMatchObject({
      ok: false,
      code: "INVALID_NUMBER",
    });
  });

  it("rejects zero, negative, out-of-range, and invalid unit values", () => {
    expect(parseTargetSizeInput("0", "KB")).toMatchObject({ ok: false, code: "NON_POSITIVE" });
    expect(parseTargetSizeInput("-10", "KB")).toMatchObject({ ok: false, code: "NON_POSITIVE" });
    expect(parseTargetSizeInput("4.9", "KB")).toMatchObject({ ok: false, code: "BELOW_MINIMUM" });
    expect(parseTargetSizeInput("50.1", "MB")).toMatchObject({ ok: false, code: "ABOVE_MAXIMUM" });
    expect(
      parseTargetSizeInput("100", "GB" as unknown as TargetSizeUnit),
    ).toMatchObject({ ok: false, code: "INVALID_UNIT" });
  });
});
