import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { computeRgbHistogramFromBlob } from "../../engine/utils/histogram";
import { Button } from "../ui/Button";
import { cn } from "../ui/cn";
import type { QueuedFileItem } from "../upload/FileQueue";

export type InspectMode = "split" | "loupe";

export interface LightTablePreviewProps {
  entry: QueuedFileItem & { file: File };
  activeIndex: number;
  totalCount: number;
  inspectMode: InspectMode;
  onInspectModeChange: (mode: InspectMode) => void;
  holdOriginal: boolean;
  onHoldOriginalChange: (hold: boolean) => void;
  showHistogram: boolean;
  onToggleHistogram: () => void;
  onClearAll: () => void;
  onRetry?: (id: string) => void;
  isProcessing?: boolean;
}

const LOUPE_SIZE = 156;
const LOUPE_ZOOM = 3;

export function LightTablePreview({
  entry,
  activeIndex,
  totalCount,
  inspectMode,
  onInspectModeChange,
  holdOriginal,
  onHoldOriginalChange,
  showHistogram,
  onToggleHistogram,
  onClearAll,
  onRetry,
  isProcessing = false,
}: LightTablePreviewProps) {
  const [originalUrl, setOriginalUrl] = useState<string | null>(null);
  const [outputUrl, setOutputUrl] = useState<string | null>(null);
  const [splitPct, setSplitPct] = useState(50);
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);
  const [loupePos, setLoupePos] = useState<{ x: number; y: number } | null>(null);

  const frameRef = useRef<HTMLDivElement>(null);
  const beforeImgRef = useRef<HTMLImageElement>(null);
  const afterImgRef = useRef<HTMLImageElement>(null);
  const loupeCanvasRef = useRef<HTMLCanvasElement>(null);
  const histCanvasRef = useRef<HTMLCanvasElement>(null);

  // Manage original File object URL safely.
  useEffect(() => {
    let url: string | null = null;
    try {
      url = URL.createObjectURL(entry.file);
    } catch {
      url = null;
    }
    setOriginalUrl(url);
    return () => {
      if (url) {
        URL.revokeObjectURL(url);
      }
    };
  }, [entry.file]);

  // Manage compressed Blob object URL safely.
  const resultBlob = entry.result?.blob ?? null;
  useEffect(() => {
    if (!resultBlob) {
      setOutputUrl(null);
      return;
    }
    let url: string | null = null;
    try {
      url = URL.createObjectURL(resultBlob);
    } catch {
      url = null;
    }
    setOutputUrl(url);
    return () => {
      if (url) {
        URL.revokeObjectURL(url);
      }
    };
  }, [resultBlob]);

  const hasCompressedPreview = Boolean(outputUrl);
  const showingOriginalOnly = !hasCompressedPreview || holdOriginal;
  const activeHistBlob =
    hasCompressedPreview && !holdOriginal && resultBlob ? resultBlob : entry.file;

  // Bounded-memory RGB histogram computation.
  useEffect(() => {
    if (!showHistogram) return;
    const controller = new AbortController();

    void computeRgbHistogramFromBlob(activeHistBlob, controller.signal).then(
      (hist) => {
        if (controller.signal.aborted || !hist) return;
        const canvas = histCanvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        const w = canvas.width;
        const h = canvas.height;
        ctx.clearRect(0, 0, w, h);

        const drawChannel = (bins: Uint32Array, stroke: string, fill: string) => {
          ctx.beginPath();
          ctx.moveTo(0, h);
          for (let x = 0; x < w; x += 1) {
            const bin = Math.min(255, Math.floor((x / (w - 1)) * 255));
            const ratio = Math.min(1, bins[bin] / hist.maxCount);
            const y = h - ratio * (h - 4);
            ctx.lineTo(x, y);
          }
          ctx.lineTo(w, h);
          ctx.closePath();
          ctx.fillStyle = fill;
          ctx.fill();

          ctx.beginPath();
          for (let x = 0; x < w; x += 1) {
            const bin = Math.min(255, Math.floor((x / (w - 1)) * 255));
            const ratio = Math.min(1, bins[bin] / hist.maxCount);
            const y = h - ratio * (h - 4);
            if (x === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.strokeStyle = stroke;
          ctx.lineWidth = 1;
          ctx.stroke();
        };

        ctx.globalCompositeOperation = "lighter";
        drawChannel(hist.r, "rgba(220,70,70,0.85)", "rgba(220,70,70,0.22)");
        drawChannel(hist.g, "rgba(70,190,110,0.85)", "rgba(70,190,110,0.22)");
        drawChannel(hist.b, "rgba(80,145,235,0.85)", "rgba(80,145,235,0.22)");
        ctx.globalCompositeOperation = "source-over";
      },
    );

    return () => {
      controller.abort();
    };
  }, [activeHistBlob, showHistogram]);

  const updateSplitFromClientX = (clientX: number) => {
    const rect = frameRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const pct = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
    setSplitPct(pct);
  };

  const updateLoupePos = (clientX: number, clientY: number) => {
    const rect = frameRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;

    const x = Math.max(0, Math.min(rect.width, clientX - rect.left));
    const y = Math.max(0, Math.min(rect.height, clientY - rect.top));
    setLoupePos({ x, y });
  };

  useEffect(() => {
    if (inspectMode !== "loupe") {
      setLoupePos(null);
    }
  }, [inspectMode, entry.id]);

  useEffect(() => {
    if (inspectMode !== "loupe" || !loupePos) return;
    const rect = frameRef.current?.getBoundingClientRect();
    const canvas = loupeCanvasRef.current;
    if (!rect || !canvas || rect.width <= 0 || rect.height <= 0) return;

    const useBefore =
      showingOriginalOnly ||
      (hasCompressedPreview && (loupePos.x / rect.width) * 100 < splitPct);
    const sourceImg = useBefore ? beforeImgRef.current : afterImgRef.current;
    if (!sourceImg || !sourceImg.complete || sourceImg.naturalWidth <= 0) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const natW = sourceImg.naturalWidth;
    const natH = sourceImg.naturalHeight;
    const sampleSize = LOUPE_SIZE / LOUPE_ZOOM;
    const cx = (loupePos.x / rect.width) * natW;
    const cy = (loupePos.y / rect.height) * natH;
    const sx = Math.max(0, Math.min(natW - sampleSize, cx - sampleSize / 2));
    const sy = Math.max(0, Math.min(natH - sampleSize, cy - sampleSize / 2));

    ctx.clearRect(0, 0, LOUPE_SIZE, LOUPE_SIZE);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      sourceImg,
      sx,
      sy,
      Math.min(sampleSize, natW),
      Math.min(sampleSize, natH),
      0,
      0,
      LOUPE_SIZE,
      LOUPE_SIZE,
    );
  }, [
    inspectMode,
    loupePos,
    splitPct,
    showingOriginalOnly,
    hasCompressedPreview,
    originalUrl,
    outputUrl,
  ]);

  const handleFramePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (inspectMode !== "split" || showingOriginalOnly) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setIsDraggingSplit(true);
    updateSplitFromClientX(event.clientX);
  };

  const handleFramePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (inspectMode === "loupe") {
      updateLoupePos(event.clientX, event.clientY);
      return;
    }
    if (isDraggingSplit) {
      updateSplitFromClientX(event.clientX);
    }
  };

  const handleFramePointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (isDraggingSplit) {
      setIsDraggingSplit(false);
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    }
  };

  const handleSliderKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      setSplitPct((prev) => Math.max(0, prev - 5));
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      setSplitPct((prev) => Math.min(100, prev + 5));
    }
  };

  const padFrame = (n: number) => String(n).padStart(2, "0");

  return (
    <section
      aria-label="Image inspection loupe"
      className="light-table-grid relative flex min-h-[380px] flex-1 flex-col items-center justify-center overflow-hidden px-4 py-14 sm:min-h-[440px] sm:px-8"
    >
      {/* Top-left inspection tools */}
      <div className="absolute top-3 left-3 z-10 flex flex-wrap items-center gap-2">
        <div
          role="group"
          aria-label="Inspection mode"
          className="inline-flex rounded-md border border-border-subtle bg-elevated p-0.5"
        >
          <button
            type="button"
            aria-pressed={inspectMode === "split"}
            onClick={() => onInspectModeChange("split")}
            className={cn(
              "rounded-sm px-2.5 py-1 text-[11.5px] font-medium transition-colors duration-150 motion-reduce:transition-none",
              inspectMode === "split"
                ? "bg-surface text-fg-primary shadow-sm"
                : "text-fg-secondary hover:text-fg-primary",
            )}
          >
            Split
          </button>
          <button
            type="button"
            aria-pressed={inspectMode === "loupe"}
            onClick={() => onInspectModeChange("loupe")}
            className={cn(
              "rounded-sm px-2.5 py-1 text-[11.5px] font-medium transition-colors duration-150 motion-reduce:transition-none",
              inspectMode === "loupe"
                ? "bg-surface text-fg-primary shadow-sm"
                : "text-fg-secondary hover:text-fg-primary",
            )}
          >
            Loupe 3×
          </button>
        </div>

        <button
          type="button"
          title="Hold to view original (Spacebar)"
          aria-pressed={holdOriginal}
          disabled={!hasCompressedPreview}
          onPointerDown={() => onHoldOriginalChange(true)}
          onPointerUp={() => onHoldOriginalChange(false)}
          onPointerLeave={() => onHoldOriginalChange(false)}
          onPointerCancel={() => onHoldOriginalChange(false)}
          className={cn(
            "h-7 rounded-md border border-border-subtle bg-surface/90 px-2.5 text-[11.5px] font-medium text-fg-secondary transition-colors hover:text-fg-primary disabled:opacity-45",
            holdOriginal && "border-accent text-accent",
          )}
        >
          Hold: Original
        </button>

        <button
          type="button"
          aria-pressed={showHistogram}
          onClick={onToggleHistogram}
          className={cn(
            "hidden h-7 rounded-md border border-border-subtle bg-surface/90 px-2.5 text-[11.5px] font-medium transition-colors sm:inline-flex sm:items-center",
            showHistogram
              ? "border-border-strong text-fg-primary"
              : "text-fg-secondary hover:text-fg-primary",
          )}
        >
          Histogram
        </button>
      </div>

      {/* Top-right frame readout */}
      <div className="absolute top-3 right-3 z-10 flex items-center gap-2">
        <span className="rounded-sm border border-border-subtle bg-surface/90 px-2 py-0.5 font-mono text-[11px] text-fg-secondary tabular-nums">
          {padFrame(activeIndex + 1)} / {padFrame(totalCount)}
        </span>
        <button
          type="button"
          onClick={onClearAll}
          className="h-6 rounded-sm border border-border-subtle bg-surface/90 px-2 text-[11px] font-medium text-fg-secondary transition-colors hover:border-border-strong hover:text-fg-primary"
        >
          Clear
        </button>
      </div>

      {/* Main Photo Stage */}
      {entry.status === "failed" ? (
        <div className="max-w-md rounded-md border border-status-error/30 bg-surface p-6 text-center shadow-sm">
          <p className="text-sm font-semibold text-status-error">
            Compression failed for {entry.name}
          </p>
          {entry.errorMessage ? (
            <p className="mt-1.5 text-xs text-fg-secondary">{entry.errorMessage}</p>
          ) : null}
          {onRetry ? (
            <div className="mt-4 flex justify-center">
              <Button
                variant="secondary"
                size="sm"
                disabled={isProcessing}
                onClick={() => onRetry(entry.id)}
              >
                Retry
              </Button>
            </div>
          ) : null}
        </div>
      ) : (
        <div
          ref={frameRef}
          onPointerDown={handleFramePointerDown}
          onPointerMove={handleFramePointerMove}
          onPointerUp={handleFramePointerUp}
          onPointerLeave={() => setLoupePos(null)}
          className={cn(
            "checkerboard relative inline-flex max-h-[calc(100vh-310px)] max-w-full select-none items-center justify-center overflow-hidden border border-border-strong shadow-md",
            inspectMode === "loupe"
              ? "cursor-crosshair"
              : !showingOriginalOnly && "cursor-ew-resize",
          )}
        >
          {outputUrl && !holdOriginal ? (
            <img
              ref={afterImgRef}
              src={outputUrl}
              alt={`Compressed preview of ${entry.name}`}
              draggable={false}
              className="block max-h-[calc(100vh-310px)] max-w-[calc(100vw-32px)] object-contain sm:max-w-[calc(100vw-96px)]"
            />
          ) : originalUrl ? (
            <img
              ref={afterImgRef}
              src={originalUrl}
              alt={`Original preview of ${entry.name}`}
              draggable={false}
              className="block max-h-[calc(100vh-310px)] max-w-[calc(100vw-32px)] object-contain sm:max-w-[calc(100vw-96px)]"
            />
          ) : null}

          {originalUrl && hasCompressedPreview && !holdOriginal ? (
            <div
              aria-hidden="true"
              style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
              className="pointer-events-none absolute inset-0"
            >
              <img
                ref={beforeImgRef}
                src={originalUrl}
                alt=""
                draggable={false}
                className="h-full w-full object-contain"
              />
            </div>
          ) : originalUrl ? (
            <img
              ref={beforeImgRef}
              src={originalUrl}
              alt=""
              className="sr-only"
            />
          ) : null}

          {hasCompressedPreview && !holdOriginal && inspectMode === "split" ? (
            <div
              role="slider"
              tabIndex={0}
              aria-label="Before and after split comparison"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(splitPct)}
              onKeyDown={handleSliderKeyDown}
              style={{ left: `${splitPct}%` }}
              className="absolute top-0 bottom-0 z-10 w-0.5 -translate-x-1/2 bg-white shadow-[0_0_0_1px_rgba(20,20,20,0.45)]"
            >
              <span
                aria-hidden="true"
                className="absolute top-1/2 left-1/2 flex h-7 w-5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-sm border border-border-strong bg-surface text-fg-primary shadow-sm"
              >
                <svg
                  width="10"
                  height="14"
                  viewBox="0 0 10 14"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.4"
                >
                  <path d="M3 3v8M7 3v8" />
                </svg>
              </span>
            </div>
          ) : null}

          <span className="pointer-events-none absolute bottom-2 left-2 rounded-sm bg-black/65 px-1.5 py-0.5 font-mono text-[10px] tracking-wider text-white uppercase">
            {showingOriginalOnly ? "ORIG" : "ORIG"}
          </span>
          {hasCompressedPreview && !holdOriginal ? (
            <span className="pointer-events-none absolute right-2 bottom-2 rounded-sm bg-black/65 px-1.5 py-0.5 font-mono text-[10px] tracking-wider text-white uppercase">
              OUT
            </span>
          ) : null}

          {inspectMode === "loupe" && loupePos ? (
            <div
              aria-hidden="true"
              style={{
                left: Math.max(
                  8,
                  Math.min(
                    (frameRef.current?.clientWidth ?? 300) - LOUPE_SIZE - 8,
                    loupePos.x - LOUPE_SIZE / 2,
                  ),
                ),
                top: Math.max(
                  8,
                  Math.min(
                    (frameRef.current?.clientHeight ?? 300) - LOUPE_SIZE - 8,
                    loupePos.y - LOUPE_SIZE / 2,
                  ),
                ),
              }}
              className="pointer-events-none absolute z-20 size-[156px] overflow-hidden rounded-full border-2 border-white bg-surface shadow-md ring-1 ring-black/40"
            >
              <canvas
                ref={loupeCanvasRef}
                width={LOUPE_SIZE}
                height={LOUPE_SIZE}
                className="block size-full"
              />
              <div className="absolute inset-0 flex items-center justify-center">
                <span className="size-2.5 rounded-full border border-accent" />
              </div>
            </div>
          ) : null}
        </div>
      )}

      {holdOriginal && hasCompressedPreview ? (
        <div className="pointer-events-none absolute bottom-4 left-1/2 z-20 -translate-x-1/2 rounded-sm bg-fg-primary px-2.5 py-1 font-mono text-[11px] font-medium tracking-wider text-surface uppercase">
          Showing Original
        </div>
      ) : null}

      {showHistogram && entry.status !== "failed" ? (
        <div className="absolute right-3 bottom-3 z-10 hidden w-[172px] rounded-md border border-border-subtle bg-surface/95 p-2 shadow-sm sm:block">
          <div className="mb-1 flex items-center justify-between font-mono text-[10px] text-fg-muted uppercase">
            <span>RGB Histogram</span>
            <span>{hasCompressedPreview && !holdOriginal ? "OUT" : "ORIG"}</span>
          </div>
          <canvas
            ref={histCanvasRef}
            width={156}
            height={44}
            className="block h-[44px] w-[156px] rounded-sm bg-elevated"
          />
        </div>
      ) : null}
    </section>
  );
}
