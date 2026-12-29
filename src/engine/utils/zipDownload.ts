import JSZip from "jszip";
import type { CompressionResult } from "../../types/compression";
import { buildOutputFilename, triggerBlobDownload } from "./download";

export type ZipCandidateStatus =
  | "queued"
  | "compressing"
  | "compressed"
  | "no-savings"
  | "larger-than-original"
  | "failed"
  | "cancelled";

export interface ZipCandidateEntry {
  file: File;
  status: ZipCandidateStatus;
  result?: CompressionResult;
  selectedOutput?: "compressed" | "original";
}

export interface ZipArchiveResult {
  blob: Blob;
  filename: string;
  count: number;
}

const DEFAULT_ZIP_FILENAME = "compressed-images.zip";
const CONTROL_CHAR_REGEX = /[\u0000-\u001F\u007F]/g;

function isCompletedZipStatus(status: ZipCandidateStatus): boolean {
  return (
    status === "compressed" ||
    status === "no-savings" ||
    status === "larger-than-original"
  );
}

/**
 * Sanitizes a filename for flat ZIP storage by removing control characters,
 * path separators, and traversal segments.
 */
export function sanitizeZipFilename(rawName: string): string {
  const withoutControls = rawName.replace(CONTROL_CHAR_REGEX, "").trim();
  const segments = withoutControls
    .split(/[/\\]+/)
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0 && segment !== "." && segment !== "..");

  const leaf = segments.length > 0 ? segments[segments.length - 1] : "image";
  return leaf.length > 0 ? leaf : "image";
}

/**
 * Ensures unique flat ZIP filenames using `stem (1).ext`, `stem (2).ext` suffixes.
 */
export function deduplicateZipFilename(
  filename: string,
  usedLowercaseNames: Set<string>,
): string {
  const normalized = filename.toLowerCase();
  if (!usedLowercaseNames.has(normalized)) {
    usedLowercaseNames.add(normalized);
    return filename;
  }

  const lastDot = filename.lastIndexOf(".");
  const stem = lastDot > 0 ? filename.slice(0, lastDot) : filename;
  const ext = lastDot > 0 ? filename.slice(lastDot) : "";

  let index = 1;
  while (true) {
    const candidate = `${stem} (${index})${ext}`;
    const candidateKey = candidate.toLowerCase();
    if (!usedLowercaseNames.has(candidateKey)) {
      usedLowercaseNames.add(candidateKey);
      return candidate;
    }
    index += 1;
  }
}

export function getEligibleZipCount(
  entries: readonly ZipCandidateEntry[],
): number {
  let count = 0;
  for (const entry of entries) {
    if (!isCompletedZipStatus(entry.status)) {
      continue;
    }
    if (entry.selectedOutput === "original") {
      count += 1;
      continue;
    }
    if (entry.result?.blob) {
      count += 1;
    }
  }
  return count;
}

/**
 * Builds a flat STORE-compressed ZIP archive from eligible completed queue entries.
 * Returns null when no eligible entries exist.
 */
export async function buildZipArchive(
  entries: readonly ZipCandidateEntry[],
  archiveFilename = DEFAULT_ZIP_FILENAME,
): Promise<ZipArchiveResult | null> {
  const itemsToPack: Array<{ filename: string; blob: Blob }> = [];
  const usedNames = new Set<string>();

  for (const entry of entries) {
    if (!isCompletedZipStatus(entry.status)) {
      continue;
    }

    let rawName: string;
    let blob: Blob;

    if (entry.selectedOutput === "original") {
      rawName = entry.file.name;
      blob = entry.file;
    } else {
      if (!entry.result?.blob) {
        continue;
      }
      rawName = buildOutputFilename(entry.file.name, entry.result.outputFormat);
      blob = entry.result.blob;
    }

    const safeName = sanitizeZipFilename(rawName);
    const uniqueName = deduplicateZipFilename(safeName, usedNames);
    itemsToPack.push({ filename: uniqueName, blob });
  }

  if (itemsToPack.length === 0) {
    return null;
  }

  const zip = new JSZip();
  for (const item of itemsToPack) {
    zip.file(item.filename, item.blob, { compression: "STORE" });
  }

  const blob = await zip.generateAsync({
    type: "blob",
    compression: "STORE",
  });

  return {
    blob,
    filename: sanitizeZipFilename(archiveFilename),
    count: itemsToPack.length,
  };
}

/**
 * Builds and triggers a browser download for a multi-file ZIP archive.
 * Returns false if no eligible entries exist.
 */
export async function downloadZipArchive(
  entries: readonly ZipCandidateEntry[],
  archiveFilename = DEFAULT_ZIP_FILENAME,
): Promise<boolean> {
  const archive = await buildZipArchive(entries, archiveFilename);
  if (!archive) {
    return false;
  }

  triggerBlobDownload(archive.blob, archive.filename);
  return true;
}
