import type { SupportedImageFormat } from "../../types/image";

const FORMAT_EXTENSIONS: Record<SupportedImageFormat, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

/**
 * Builds an output filename by preserving the stem and applying the extension
 * for the actual encoded output MIME type.
 */
export function buildOutputFilename(
  originalName: string,
  outputFormat: SupportedImageFormat,
): string {
  const trimmed = originalName.trim();
  const baseName = trimmed.length > 0 ? trimmed : "image";
  const lastDot = baseName.lastIndexOf(".");
  const stem = lastDot > 0 ? baseName.slice(0, lastDot) : baseName;
  return `${stem}.${FORMAT_EXTENSIONS[outputFormat]}`;
}

/**
 * Triggers a browser download for a Blob and always revokes the created object URL.
 */
export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  let anchor: HTMLAnchorElement | null = null;

  try {
    anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.rel = "noopener";
    anchor.style.display = "none";

    if (document.body) {
      document.body.appendChild(anchor);
    }
    anchor.click();
  } finally {
    if (anchor && anchor.parentNode) {
      anchor.parentNode.removeChild(anchor);
    }
    URL.revokeObjectURL(url);
  }
}
