const KB = 1024;
const MB = 1024 * 1024;

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return "0 B";
  }

  if (bytes < KB) {
    return `${Math.round(bytes)} B`;
  }

  if (bytes < MB) {
    const kb = Number((bytes / KB).toFixed(1));
    return `${kb} KB`;
  }

  const mb = Number((bytes / MB).toFixed(2));
  return `${mb} MB`;
}
