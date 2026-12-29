import JSZip from "jszip";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildZipArchive,
  downloadZipArchive,
  getEligibleZipCount,
  sanitizeZipFilename,
  type ZipCandidateEntry,
} from "../../src/engine/utils/zipDownload";
import type { CompressionResult } from "../../src/types/compression";

function makeFile(content: string, name: string, type: string): File {
  return new File([content], name, { type });
}

function makeResult(
  content: string,
  outputFormat: "image/jpeg" | "image/png" | "image/webp",
): CompressionResult {
  const blob = new Blob([content], { type: outputFormat });
  return {
    blob,
    outputFormat,
    originalBytes: 1000,
    outputBytes: blob.size,
    bytesSaved: 500,
    bytesDelta: -500,
    percentSaved: 50,
    status: "compressed",
    dimensions: { width: 10, height: 10 },
    warnings: [],
  };
}

describe("zipDownload utilities", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("packs original File bytes and preserves original filename when selectedOutput is original", async () => {
    const origFile = makeFile("original-png-bytes", "diagram.png", "image/png");
    const entries: ZipCandidateEntry[] = [
      {
        file: origFile,
        status: "larger-than-original",
        selectedOutput: "original",
        result: makeResult("larger-compressed-bytes", "image/jpeg"),
      },
    ];

    const archive = await buildZipArchive(entries);
    expect(archive).not.toBeNull();
    expect(archive!.count).toBe(1);

    const parsed = await JSZip.loadAsync(await archive!.blob.arrayBuffer());
    expect(Object.keys(parsed.files)).toEqual(["diagram.png"]);
    expect(await parsed.file("diagram.png")!.async("string")).toBe("original-png-bytes");
  });

  it("packs compressed blob with format-accurate filename when selectedOutput is compressed", async () => {
    const entries: ZipCandidateEntry[] = [
      {
        file: makeFile("orig", "holiday.png", "image/png"),
        status: "compressed",
        selectedOutput: "compressed",
        result: makeResult("webp-compressed-bytes", "image/webp"),
      },
    ];

    const archive = await buildZipArchive(entries);
    expect(archive).not.toBeNull();
    const parsed = await JSZip.loadAsync(await archive!.blob.arrayBuffer());
    expect(Object.keys(parsed.files)).toEqual(["holiday.webp"]);
    expect(await parsed.file("holiday.webp")!.async("string")).toBe("webp-compressed-bytes");
  });

  it("deduplicates colliding output filenames using numbered suffixes", async () => {
    const entries: ZipCandidateEntry[] = [
      {
        file: makeFile("1", "photo.png", "image/png"),
        status: "compressed",
        selectedOutput: "compressed",
        result: makeResult("first", "image/webp"),
      },
      {
        file: makeFile("2", "photo.jpg", "image/jpeg"),
        status: "compressed",
        selectedOutput: "compressed",
        result: makeResult("second", "image/webp"),
      },
      {
        file: makeFile("3", "photo.webp", "image/webp"),
        status: "compressed",
        selectedOutput: "compressed",
        result: makeResult("third", "image/webp"),
      },
    ];

    const archive = await buildZipArchive(entries);
    expect(archive).not.toBeNull();
    const parsed = await JSZip.loadAsync(await archive!.blob.arrayBuffer());
    expect(Object.keys(parsed.files).sort()).toEqual([
      "photo (1).webp",
      "photo (2).webp",
      "photo.webp",
    ]);
    expect(await parsed.file("photo.webp")!.async("string")).toBe("first");
    expect(await parsed.file("photo (1).webp")!.async("string")).toBe("second");
    expect(await parsed.file("photo (2).webp")!.async("string")).toBe("third");
  });

  it("supports mixed original and compressed selections in the same archive", async () => {
    const entries: ZipCandidateEntry[] = [
      {
        file: makeFile("orig-a", "a.png", "image/png"),
        status: "larger-than-original",
        selectedOutput: "original",
        result: makeResult("comp-a", "image/png"),
      },
      {
        file: makeFile("orig-b", "b.jpg", "image/jpeg"),
        status: "compressed",
        selectedOutput: "compressed",
        result: makeResult("comp-b", "image/webp"),
      },
    ];

    const archive = await buildZipArchive(entries);
    expect(archive).not.toBeNull();
    const parsed = await JSZip.loadAsync(await archive!.blob.arrayBuffer());
    expect(Object.keys(parsed.files).sort()).toEqual(["a.png", "b.webp"]);
    expect(await parsed.file("a.png")!.async("string")).toBe("orig-a");
    expect(await parsed.file("b.webp")!.async("string")).toBe("comp-b");
  });

  it("excludes queued, compressing, failed, and cancelled entries", async () => {
    const entries: ZipCandidateEntry[] = [
      { file: makeFile("q", "queued.jpg", "image/jpeg"), status: "queued" },
      { file: makeFile("c", "active.jpg", "image/jpeg"), status: "compressing" },
      { file: makeFile("f", "failed.jpg", "image/jpeg"), status: "failed" },
      { file: makeFile("x", "cancelled.jpg", "image/jpeg"), status: "cancelled" },
      {
        file: makeFile("ok", "ok.jpg", "image/jpeg"),
        status: "compressed",
        selectedOutput: "compressed",
        result: makeResult("ok-compressed", "image/jpeg"),
      },
    ];

    expect(getEligibleZipCount(entries)).toBe(1);
    const archive = await buildZipArchive(entries);
    expect(archive).not.toBeNull();
    const parsed = await JSZip.loadAsync(await archive!.blob.arrayBuffer());
    expect(Object.keys(parsed.files)).toEqual(["ok.jpg"]);
  });

  it("excludes completed entries missing a compressed result when compressed output is selected", async () => {
    const entries: ZipCandidateEntry[] = [
      {
        file: makeFile("missing", "missing.jpg", "image/jpeg"),
        status: "compressed",
        selectedOutput: "compressed",
        result: undefined,
      },
    ];

    expect(getEligibleZipCount(entries)).toBe(0);
    expect(await buildZipArchive(entries)).toBeNull();
  });

  it("handles empty eligible queues gracefully without triggering a download", async () => {
    const createSpy = vi.spyOn(URL, "createObjectURL");
    const result = await downloadZipArchive([]);
    expect(result).toBe(false);
    expect(createSpy).not.toHaveBeenCalled();
  });

  it("sanitizes path separators, traversal segments, and control characters", async () => {
    expect(sanitizeZipFilename("../../nested/dir\\evil\u0000name\u001F.png")).toBe(
      "evilname.png",
    );
    expect(sanitizeZipFilename("../..")).toBe("image");

    const entries: ZipCandidateEntry[] = [
      {
        file: makeFile("safe", "../folder/sub\\photo\u0007.png", "image/png"),
        status: "compressed",
        selectedOutput: "compressed",
        result: makeResult("clean-bytes", "image/webp"),
      },
    ];

    const archive = await buildZipArchive(entries);
    expect(archive).not.toBeNull();
    const parsed = await JSZip.loadAsync(await archive!.blob.arrayBuffer());
    expect(Object.keys(parsed.files)).toEqual(["photo.webp"]);
  });

  it("propagates ZIP generation failures without triggering download", async () => {
    vi.spyOn(JSZip.prototype, "generateAsync").mockRejectedValueOnce(
      new Error("ZIP memory limit exceeded"),
    );
    const createSpy = vi.spyOn(URL, "createObjectURL");

    const entries: ZipCandidateEntry[] = [
      {
        file: makeFile("ok", "ok.jpg", "image/jpeg"),
        status: "compressed",
        selectedOutput: "compressed",
        result: makeResult("ok-bytes", "image/jpeg"),
      },
    ];

    await expect(downloadZipArchive(entries)).rejects.toThrow(
      "ZIP memory limit exceeded",
    );
    expect(createSpy).not.toHaveBeenCalled();
  });
});
