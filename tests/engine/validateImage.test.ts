import { describe, expect, it } from "vitest";
import {
  DEFAULT_MAX_FILE_BYTES,
  validateImageBatch,
  validateImageFile,
} from "../../src/engine/validation/validateImage";

const JPEG_HEADER = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const PNG_HEADER = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
const WEBP_HEADER = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
]);

describe("validateImageFile", () => {
  it("accepts valid JPEG, PNG, and WebP files", async () => {
    const jpg = new File([JPEG_HEADER], "a.jpg", { type: "image/jpeg" });
    const png = new File([PNG_HEADER], "b.png", { type: "image/png" });
    const webp = new File([WEBP_HEADER], "c.webp", { type: "image/webp" });

    const r1 = await validateImageFile(jpg);
    const r2 = await validateImageFile(png);
    const r3 = await validateImageFile(webp);

    expect(r1).toMatchObject({ valid: true, detectedFormat: "image/jpeg", mimeMismatch: false });
    expect(r2).toMatchObject({ valid: true, detectedFormat: "image/png", mimeMismatch: false });
    expect(r3).toMatchObject({ valid: true, detectedFormat: "image/webp", mimeMismatch: false });
  });

  it("uses magic bytes as authoritative and flags MIME mismatches", async () => {
    const spoofed = new File([JPEG_HEADER], "fake.png", { type: "image/png" });
    const result = await validateImageFile(spoofed);

    expect(result).toMatchObject({
      valid: true,
      detectedFormat: "image/jpeg",
      declaredType: "image/png",
      mimeMismatch: true,
    });
  });

  it("treats image/jpg alias as matching image/jpeg", async () => {
    const file = new File([JPEG_HEADER], "photo.jpg", { type: "image/jpg" });
    const result = await validateImageFile(file);
    expect(result).toMatchObject({ valid: true, detectedFormat: "image/jpeg", mimeMismatch: false });
  });

  it("rejects empty files", async () => {
    const empty = new File([], "empty.jpg", { type: "image/jpeg" });
    const result = await validateImageFile(empty);
    expect(result).toMatchObject({ valid: false, code: "EMPTY_FILE" });
  });

  it("rejects files exceeding the size limit", async () => {
    const file = new File([JPEG_HEADER], "big.jpg", { type: "image/jpeg" });
    const result = await validateImageFile(file, { maxBytes: 4 });
    expect(result).toMatchObject({ valid: false, code: "FILE_TOO_LARGE" });
    expect(DEFAULT_MAX_FILE_BYTES).toBe(50 * 1024 * 1024);
  });

  it("rejects unsupported formats even with an image MIME/extension", async () => {
    const gifAsPng = new File(
      [new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61])],
      "anim.png",
      { type: "image/png" },
    );
    const result = await validateImageFile(gifAsPng);
    expect(result).toMatchObject({ valid: false, code: "UNSUPPORTED_FORMAT" });
  });

  it("handles unreadable file headers gracefully", async () => {
    const brokenFile = new File([JPEG_HEADER], "broken.jpg", { type: "image/jpeg" });
    brokenFile.slice = () => {
      throw new Error("Permission denied");
    };

    const result = await validateImageFile(brokenFile);
    expect(result).toMatchObject({ valid: false, code: "READ_ERROR" });
  });
});

describe("validateImageBatch", () => {
  it("keeps valid files when other files fail", async () => {
    const valid = new File([PNG_HEADER], "ok.png", { type: "image/png" });
    const empty = new File([], "empty.png", { type: "image/png" });
    const invalid = new File([new Uint8Array([1, 2, 3, 4])], "bad.jpg", {
      type: "image/jpeg",
    });

    const batch = await validateImageBatch([empty, valid, invalid]);
    expect(batch.accepted).toHaveLength(1);
    expect(batch.accepted[0]?.file).toBe(valid);
    expect(batch.rejected).toHaveLength(2);
    expect(batch.rejected.map((r) => r.code)).toEqual([
      "EMPTY_FILE",
      "UNSUPPORTED_FORMAT",
    ]);
  });

  it("rejects duplicate files based on metadata fingerprint heuristic", async () => {
    const file1 = new File([JPEG_HEADER], "dup.jpg", {
      type: "image/jpeg",
      lastModified: 1000,
    });
    const file2 = new File([JPEG_HEADER], "dup.jpg", {
      type: "image/jpeg",
      lastModified: 1000,
    });

    const batch = await validateImageBatch([file1, file2]);
    expect(batch.accepted).toHaveLength(1);
    expect(batch.rejected).toHaveLength(1);
    expect(batch.rejected[0]?.code).toBe("DUPLICATE_FILE");
  });

  it("enforces configurable queue limit", async () => {
    const f1 = new File([JPEG_HEADER], "1.jpg", { type: "image/jpeg", lastModified: 1 });
    const f2 = new File([JPEG_HEADER], "2.jpg", { type: "image/jpeg", lastModified: 2 });

    const batch = await validateImageBatch([f1, f2], {
      maxFiles: 3,
      existingCount: 2,
    });
    expect(batch.accepted).toHaveLength(1);
    expect(batch.rejected).toHaveLength(1);
    expect(batch.rejected[0]?.code).toBe("QUEUE_LIMIT_REACHED");
  });
});
