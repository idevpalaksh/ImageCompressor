import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  clampCropRect,
  DEFAULT_MIN_CROP_SIZE,
  isValidSourceDimensions,
  moveCropRect,
  naturalToPreviewRect,
  previewDeltaToNaturalDelta,
  resizeCropRectFromHandle,
  resolveAspectRatio,
} from "../../engine/cropping/cropCalculator";
import type { ImageDimensions } from "../../types/compression";
import type {
  CropAspectPreset,
  CropHandle,
  CropPreviewBox,
  CropRect,
} from "../../types/crop";
import { cn } from "../ui/cn";

export interface CropOverlayProps {
  crop: CropRect;
  sourceDimensions: ImageDimensions;
  previewBox: CropPreviewBox;
  aspectPreset: CropAspectPreset;
  disabled?: boolean;
  minSize?: number;
  onChange: (nextCrop: CropRect) => void;
}

interface ActiveDrag {
  mode: "move" | CropHandle;
  pointerId: number;
  startClientX: number;
  startClientY: number;
  startCrop: CropRect;
}

const HANDLE_SPECS: Array<{
  handle: CropHandle;
  label: string;
  className: string;
}> = [
  {
    handle: "nw",
    label: "Resize crop top-left",
    className: "-top-3 -left-3 cursor-nwse-resize",
  },
  {
    handle: "n",
    label: "Resize crop top",
    className: "-top-3 left-1/2 -translate-x-1/2 cursor-ns-resize",
  },
  {
    handle: "ne",
    label: "Resize crop top-right",
    className: "-top-3 -right-3 cursor-nesw-resize",
  },
  {
    handle: "e",
    label: "Resize crop right",
    className: "top-1/2 -right-3 -translate-y-1/2 cursor-ew-resize",
  },
  {
    handle: "se",
    label: "Resize crop bottom-right",
    className: "-right-3 -bottom-3 cursor-nwse-resize",
  },
  {
    handle: "s",
    label: "Resize crop bottom",
    className: "-bottom-3 left-1/2 -translate-x-1/2 cursor-ns-resize",
  },
  {
    handle: "sw",
    label: "Resize crop bottom-left",
    className: "-bottom-3 -left-3 cursor-nesw-resize",
  },
  {
    handle: "w",
    label: "Resize crop left",
    className: "top-1/2 -left-3 -translate-y-1/2 cursor-ew-resize",
  },
];

export function CropOverlay({
  crop,
  sourceDimensions,
  previewBox,
  aspectPreset,
  disabled = false,
  minSize = DEFAULT_MIN_CROP_SIZE,
  onChange,
}: CropOverlayProps) {
  const dragRef = useRef<ActiveDrag | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    if (disabled && dragRef.current !== null) {
      dragRef.current = null;
      setIsDragging(false);
    }
  }, [disabled]);

  useEffect(() => {
    return () => {
      dragRef.current = null;
    };
  }, []);

  if (
    !isValidSourceDimensions(sourceDimensions) ||
    !Number.isFinite(previewBox.width) ||
    !Number.isFinite(previewBox.height) ||
    previewBox.width <= 0 ||
    previewBox.height <= 0
  ) {
    return null;
  }

  const safeCrop = clampCropRect(crop, sourceDimensions, minSize);
  const box = naturalToPreviewRect(safeCrop, sourceDimensions, previewBox);
  const aspectRatio = resolveAspectRatio(aspectPreset, sourceDimensions);

  const startDrag = (
    event: ReactPointerEvent<HTMLElement>,
    mode: "move" | CropHandle,
  ) => {
    if (disabled) return;
    event.preventDefault();
    event.stopPropagation();

    if (typeof event.currentTarget.setPointerCapture === "function") {
      event.currentTarget.setPointerCapture(event.pointerId);
    }

    dragRef.current = {
      mode,
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startCrop: safeCrop,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const active = dragRef.current;
    if (!active || active.pointerId !== event.pointerId || disabled) return;

    event.preventDefault();
    const cssDx = event.clientX - active.startClientX;
    const cssDy = event.clientY - active.startClientY;
    const naturalDelta = previewDeltaToNaturalDelta(
      cssDx,
      cssDy,
      sourceDimensions,
      previewBox,
    );

    if (active.mode === "move") {
      onChange(
        moveCropRect(
          active.startCrop,
          naturalDelta.dx,
          naturalDelta.dy,
          sourceDimensions,
        ),
      );
      return;
    }

    onChange(
      resizeCropRectFromHandle(
        active.startCrop,
        active.mode,
        naturalDelta.dx,
        naturalDelta.dy,
        sourceDimensions,
        aspectRatio,
        minSize,
      ),
    );
  };

  const endDrag = (event: ReactPointerEvent<HTMLElement>) => {
    const active = dragRef.current;
    if (!active || active.pointerId !== event.pointerId) return;

    dragRef.current = null;
    setIsDragging(false);

    if (
      typeof event.currentTarget.hasPointerCapture === "function" &&
      event.currentTarget.hasPointerCapture(event.pointerId)
    ) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const handleBoxKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    const step = event.shiftKey ? 10 : 1;
    let dx = 0;
    let dy = 0;

    if (event.key === "ArrowLeft") dx = -step;
    else if (event.key === "ArrowRight") dx = step;
    else if (event.key === "ArrowUp") dy = -step;
    else if (event.key === "ArrowDown") dy = step;
    else return;

    event.preventDefault();
    event.stopPropagation();
    onChange(moveCropRect(safeCrop, dx, dy, sourceDimensions));
  };

  const handleCornerKeyDown = (
    event: ReactKeyboardEvent<HTMLButtonElement>,
    handle: CropHandle,
  ) => {
    if (disabled) return;
    const step = event.shiftKey ? 10 : 1;
    let dx = 0;
    let dy = 0;

    if (event.key === "ArrowLeft") dx = -step;
    else if (event.key === "ArrowRight") dx = step;
    else if (event.key === "ArrowUp") dy = -step;
    else if (event.key === "ArrowDown") dy = step;
    else return;

    event.preventDefault();
    event.stopPropagation();
    onChange(
      resizeCropRectFromHandle(
        safeCrop,
        handle,
        dx,
        dy,
        sourceDimensions,
        aspectRatio,
        minSize,
      ),
    );
  };

  return (
    <div
      data-testid="crop-overlay-root"
      className="pointer-events-none absolute inset-0 z-20 overflow-hidden"
    >
      <div
        role="region"
        tabIndex={disabled ? -1 : 0}
        aria-label="Crop selection"
        data-testid="crop-selection-box"
        onPointerDown={(e) => startDrag(e, "move")}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
        onKeyDown={handleBoxKeyDown}
        style={{
          left: `${box.left}px`,
          top: `${box.top}px`,
          width: `${box.width}px`,
          height: `${box.height}px`,
          boxShadow: "0 0 0 9999px rgba(20, 20, 20, 0.52)",
          touchAction: "none",
        }}
        className={cn(
          "pointer-events-auto absolute border border-white select-none",
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
          disabled ? "cursor-not-allowed opacity-70" : "cursor-move",
        )}
      >
        {/* Rule-of-thirds guides */}
        <span
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute inset-y-0 left-1/3 w-px bg-white/35 transition-opacity",
            isDragging ? "opacity-100" : "opacity-40",
          )}
        />
        <span
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute inset-y-0 left-2/3 w-px bg-white/35 transition-opacity",
            isDragging ? "opacity-100" : "opacity-40",
          )}
        />
        <span
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute inset-x-0 top-1/3 h-px bg-white/35 transition-opacity",
            isDragging ? "opacity-100" : "opacity-40",
          )}
        />
        <span
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute inset-x-0 top-2/3 h-px bg-white/35 transition-opacity",
            isDragging ? "opacity-100" : "opacity-40",
          )}
        />

        {/* 8 interactive resize handles */}
        {HANDLE_SPECS.map((spec) => (
          <button
            key={spec.handle}
            type="button"
            tabIndex={disabled ? -1 : 0}
            aria-label={spec.label}
            disabled={disabled}
            data-handle={spec.handle}
            onPointerDown={(e) => startDrag(e, spec.handle)}
            onPointerMove={handlePointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onLostPointerCapture={endDrag}
            onKeyDown={(e) => handleCornerKeyDown(e, spec.handle)}
            style={{ touchAction: "none" }}
            className={cn(
              "absolute flex size-6 items-center justify-center bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-accent",
              spec.className,
            )}
          >
            <span
              aria-hidden="true"
              className="size-2.5 rounded-[1px] border border-fg-primary bg-white shadow-sm"
            />
          </button>
        ))}
      </div>
    </div>
  );
}
