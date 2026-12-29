import { formatBytes } from "../../engine/utils/fileSize";
import type { CompressionResult, ImageDimensions } from "../../types/compression";
import type { SupportedImageFormat } from "../../types/image";
import { Button } from "../ui/Button";
import { cn } from "../ui/cn";
import { IconButton } from "../ui/IconButton";

export type QueueItemStatus =
  | "queued"
  | "compressing"
  | "compressed"
  | "no-savings"
  | "larger-than-original"
  | "skipped"
  | "failed"
  | "cancelled";

export type SelectedOutputChoice = "compressed" | "original";

export interface QueuedFileItem {
  id: string;
  name: string;
  sizeBytes: number;
  detectedFormat: SupportedImageFormat;
  mimeMismatch: boolean;
  status: QueueItemStatus;
  errorMessage?: string;
  originalDimensions?: ImageDimensions;
  result?: CompressionResult;
  selectedOutput?: SelectedOutputChoice;
}

export interface FileQueueProps {
  items: readonly QueuedFileItem[];
  activeId?: string | null;
  viewMode?: "sheet" | "filmstrip";
  outputChoiceLabel?: string;
  isProcessing?: boolean;
  isZipping?: boolean;
  onSelectActive?: (id: string) => void;
  onRemove: (id: string) => void;
  onClearAll: () => void;
  onRetry?: (id: string) => void;
  onSelectOutput?: (id: string, choice: SelectedOutputChoice) => void;
  onDownload?: (id: string) => void;
  onDownloadAll?: () => void;
}

function isCompletedStatus(status: QueueItemStatus): boolean {
  return (
    status === "compressed" ||
    status === "no-savings" ||
    status === "larger-than-original"
  );
}

const FORMAT_LABELS: Record<SupportedImageFormat, string> = {
  "image/jpeg": "JPEG",
  "image/png": "PNG",
  "image/webp": "WebP",
};

function StatusBadge({ item }: { item: QueuedFileItem }) {
  switch (item.status) {
    case "queued":
      return (
        <span className="rounded-sm bg-elevated px-1.5 py-0.5 font-medium text-fg-secondary">
          Queued
        </span>
      );
    case "compressing":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-sm bg-accent-subtle px-1.5 py-0.5 font-medium text-accent">
          <span
            aria-hidden="true"
            className="inline-block size-3 animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-none"
          />
          Compressing…
        </span>
      );
    case "compressed":
      return (
        <span className="rounded-sm bg-status-success-bg px-1.5 py-0.5 font-medium text-status-success">
          Compressed
        </span>
      );
    case "no-savings":
      return (
        <span className="rounded-sm bg-elevated px-1.5 py-0.5 font-medium text-fg-secondary">
          No savings
        </span>
      );
    case "larger-than-original":
      return (
        <span className="rounded-sm bg-status-warning-bg px-1.5 py-0.5 font-medium text-status-warning">
          Larger than original
        </span>
      );
    case "skipped":
      return (
        <span className="rounded-sm bg-elevated px-1.5 py-0.5 font-medium text-fg-secondary">
          Same format
        </span>
      );
    case "failed":
      return (
        <span className="rounded-sm bg-status-error-bg px-1.5 py-0.5 font-medium text-status-error">
          Failed
        </span>
      );
    case "cancelled":
      return (
        <span className="rounded-sm bg-elevated px-1.5 py-0.5 font-medium text-fg-muted">
          Cancelled
        </span>
      );
  }
}

export function FileQueue({
  items,
  activeId = null,
  viewMode = "sheet",
  outputChoiceLabel = "Use Compressed",
  isProcessing = false,
  isZipping = false,
  onSelectActive,
  onRemove,
  onClearAll,
  onRetry,
  onSelectOutput,
  onDownload,
  onDownloadAll,
}: FileQueueProps) {
  if (items.length === 0) {
    return (
      <div className="border-t border-border-subtle bg-elevated/60 px-4 py-3 text-center">
        <p className="text-xs text-fg-muted">
          No images queued yet. Select or drop JPEG, PNG, or WebP files above.
        </p>
      </div>
    );
  }

  let completedCount = 0;
  let totalOriginalBytes = 0;
  let totalSelectedOutputBytes = 0;

  for (const item of items) {
    if (!item.result || !isCompletedStatus(item.status)) {
      continue;
    }
    completedCount += 1;
    totalOriginalBytes += item.sizeBytes;
    totalSelectedOutputBytes +=
      item.selectedOutput === "original"
        ? item.sizeBytes
        : item.result.outputBytes;
  }

  const summaryDelta = totalSelectedOutputBytes - totalOriginalBytes;
  const summarySavedBytes = Math.max(0, totalOriginalBytes - totalSelectedOutputBytes);
  const summaryPercentSaved =
    summarySavedBytes > 0 && totalOriginalBytes > 0
      ? Number(((summarySavedBytes / totalOriginalBytes) * 100).toFixed(1))
      : 0;

  const isFilmstrip = viewMode === "filmstrip";

  return (
    <div className="border-t border-border-subtle bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle bg-elevated/60 px-4 py-2 sm:px-5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <p className="font-mono text-xs font-medium text-fg-primary">
            {items.length === 1 ? "1 image queued" : `${items.length} images queued`}
          </p>
          {completedCount > 0 ? (
            <p
              aria-label="Queue savings summary"
              className="flex flex-wrap items-center gap-1.5 text-xs text-fg-secondary"
            >
              <span>Completed ({completedCount}):</span>
              <span className="font-mono tabular-nums">
                {formatBytes(totalOriginalBytes)}
              </span>
              <span aria-hidden="true">→</span>
              <span className="font-mono font-medium text-fg-primary tabular-nums">
                {formatBytes(totalSelectedOutputBytes)}
              </span>
              {summaryDelta < 0 ? (
                <span className="font-mono font-medium text-status-success tabular-nums">
                  (-{formatBytes(summarySavedBytes)}, -{summaryPercentSaved}%)
                </span>
              ) : summaryDelta === 0 ? (
                <span className="font-mono text-fg-muted tabular-nums">
                  (no net change)
                </span>
              ) : (
                <span className="font-mono text-status-warning tabular-nums">
                  (+{formatBytes(summaryDelta)} larger)
                </span>
              )}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {completedCount > 0 && onDownloadAll ? (
            <Button
              variant="secondary"
              size="sm"
              disabled={isZipping}
              onClick={onDownloadAll}
            >
              {isZipping ? "Preparing ZIP…" : "Download all (ZIP)"}
            </Button>
          ) : null}
          <Button variant="ghost" size="sm" onClick={onClearAll}>
            Clear all
          </Button>
        </div>
      </div>

      <ul
        aria-label="Queued images"
        className={cn(
          isFilmstrip
            ? "flex items-stretch gap-2 overflow-x-auto bg-elevated/30 px-4 py-2 sm:px-5"
            : "grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-3",
        )}
      >
        {items.map((item, idx) => {
          const { result } = item;
          const isActive = item.id === activeId;
          const canRetry =
            (item.status === "failed" || item.status === "cancelled") &&
            Boolean(onRetry);

          return (
            <li
              key={item.id}
              className={cn(
                "flex flex-col justify-between rounded-md border bg-surface transition-colors",
                isFilmstrip
                  ? "w-[250px] shrink-0 gap-1.5 p-2 sm:w-[270px]"
                  : "gap-2.5 p-3",
                isActive
                  ? "border-accent ring-1 ring-accent/25"
                  : "border-border-subtle hover:border-border-strong",
              )}
            >
              <div className={cn("min-w-0", isFilmstrip ? "space-y-1" : "space-y-1.5")}>
                <div className="flex items-center justify-between gap-1.5">
                  <button
                    type="button"
                    onClick={() => onSelectActive?.(item.id)}
                    className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                  >
                    <span className="font-mono text-[10px] text-fg-muted tabular-nums">
                      {String(idx + 1).padStart(2, "0")}
                    </span>
                    <span className="truncate text-xs font-medium text-fg-primary">
                      {item.name}
                    </span>
                  </button>

                  <div className="flex shrink-0 items-center gap-1">
                    {isFilmstrip && canRetry ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={isProcessing}
                        onClick={() => onRetry?.(item.id)}
                      >
                        Retry
                      </Button>
                    ) : null}
                    {isFilmstrip && isCompletedStatus(item.status) && result && onDownload ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => onDownload(item.id)}
                      >
                        Download
                      </Button>
                    ) : null}
                    <IconButton
                      ariaLabel={`Remove ${item.name}`}
                      variant="ghost"
                      size="sm"
                      onClick={() => onRemove(item.id)}
                      icon={
                        <svg viewBox="0 0 20 20" fill="currentColor" className="size-3.5">
                          <path d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z" />
                        </svg>
                      }
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-fg-secondary">
                  <span className="rounded-sm bg-elevated px-1.5 py-0.5 font-mono font-medium text-fg-primary">
                    {result && result.outputFormat !== item.detectedFormat
                      ? `${FORMAT_LABELS[item.detectedFormat]} → ${FORMAT_LABELS[result.outputFormat]}`
                      : FORMAT_LABELS[result ? result.outputFormat : item.detectedFormat]}
                  </span>

                  <span className="font-mono tabular-nums">
                    {formatBytes(item.sizeBytes)}
                  </span>

                  {item.originalDimensions && result ? (
                    <span className="font-mono text-fg-secondary tabular-nums">
                      {item.originalDimensions.width}×{item.originalDimensions.height} →{" "}
                      {result.dimensions.width}×{result.dimensions.height}
                    </span>
                  ) : null}

                  {result ? (
                    <>
                      <span aria-hidden="true">→</span>
                      <span className="font-mono font-medium text-fg-primary tabular-nums">
                        {formatBytes(result.outputBytes)}
                      </span>
                      {result.status === "compressed" ? (
                        <span className="font-mono font-medium text-status-success tabular-nums">
                          (-{formatBytes(result.bytesSaved)}, -{result.percentSaved}%)
                        </span>
                      ) : result.status === "no-savings" ? (
                        <span className="font-mono text-fg-muted tabular-nums">
                          (0% saved)
                        </span>
                      ) : (
                        <span className="font-mono text-status-warning tabular-nums">
                          (+{formatBytes(result.bytesDelta)})
                        </span>
                      )}
                    </>
                  ) : null}

                  <StatusBadge item={item} />

                  {result && typeof result.targetBytes === "number" ? (
                    <>
                      <span className="rounded-sm bg-elevated px-1.5 py-0.5 font-mono text-fg-secondary tabular-nums">
                        Target {formatBytes(result.targetBytes)}
                      </span>
                      {result.targetReached ? (
                        <span className="rounded-sm bg-status-success-bg px-1.5 py-0.5 font-medium text-status-success">
                          Target reached
                        </span>
                      ) : (
                        <span className="rounded-sm bg-status-warning-bg px-1.5 py-0.5 font-medium text-status-warning">
                          Target missed
                        </span>
                      )}
                      {typeof result.attemptsUsed === "number" ? (
                        <span className="font-mono text-fg-muted tabular-nums">
                          {result.attemptsUsed === 1
                            ? "1 attempt"
                            : `${result.attemptsUsed} attempts`}
                        </span>
                      ) : null}
                    </>
                  ) : null}

                  {item.mimeMismatch ? (
                    <span className="rounded-sm bg-status-info-bg px-1.5 py-0.5 font-medium text-status-info">
                      Header differs from extension/MIME
                    </span>
                  ) : null}
                </div>

                {result &&
                typeof result.targetBytes === "number" &&
                !result.targetReached &&
                result.outputFormat === "image/png" ? (
                  <p className="text-[11px] text-fg-secondary">
                    PNG uses lossless Canvas encoding and cannot reduce quality to meet a target size. Try WebP or JPEG if you need a smaller file.
                  </p>
                ) : null}

                {item.status === "failed" && item.errorMessage ? (
                  <p className="text-[11px] font-medium text-status-error">
                    {item.errorMessage}
                  </p>
                ) : null}

                {item.status === "skipped" && item.errorMessage ? (
                  <p className="text-[11px] text-fg-secondary">
                    {item.errorMessage}
                  </p>
                ) : null}

                {item.status === "larger-than-original" && onSelectOutput ? (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="text-[11px] text-fg-secondary">
                      Output is larger than original:
                    </span>
                    <button
                      type="button"
                      aria-pressed={item.selectedOutput !== "compressed"}
                      onClick={() => onSelectOutput(item.id, "original")}
                      className={cn(
                        "inline-flex min-h-8 sm:min-h-0 sm:h-6 items-center rounded-sm border px-2 text-[11px] font-medium transition-colors",
                        item.selectedOutput !== "compressed"
                          ? "border-accent bg-accent-subtle text-accent"
                          : "border-border-strong bg-surface text-fg-secondary hover:bg-elevated",
                      )}
                    >
                      Keep Original
                    </button>
                    <button
                      type="button"
                      aria-pressed={item.selectedOutput === "compressed"}
                      onClick={() => onSelectOutput(item.id, "compressed")}
                      className={cn(
                        "inline-flex min-h-8 sm:min-h-0 sm:h-6 items-center rounded-sm border px-2 text-[11px] font-medium transition-colors",
                        item.selectedOutput === "compressed"
                          ? "border-accent bg-accent-subtle text-accent"
                          : "border-border-strong bg-surface text-fg-secondary hover:bg-elevated",
                      )}
                    >
                      {outputChoiceLabel}
                    </button>
                  </div>
                ) : null}
              </div>

              {!isFilmstrip && ((isCompletedStatus(item.status) && result && onDownload) || canRetry) ? (
                <div className="flex items-center justify-end gap-2 border-t border-border-subtle pt-2">
                  {canRetry ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={isProcessing}
                      onClick={() => onRetry?.(item.id)}
                    >
                      Retry
                    </Button>
                  ) : null}
                  {isCompletedStatus(item.status) && result && onDownload ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => onDownload(item.id)}
                    >
                      Download
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
