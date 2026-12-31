import { useId, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { Button } from "../ui/Button";
import { cn } from "../ui/cn";

export interface UploadZoneProps {
  onFilesSelected: (files: File[]) => void;
  onOpenSamples?: () => void;
  onBrowseClick?: () => void;
  disabled?: boolean;
  hasFiles?: boolean;
}

export function UploadZone({
  onFilesSelected,
  onOpenSamples,
  onBrowseClick,
  disabled = false,
  hasFiles = false,
}: UploadZoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const dragDepthRef = useRef(0);
  const [isDragging, setIsDragging] = useState(false);
  const inputId = useId();
  const helpId = useId();

  const handleBrowseClick = () => {
    if (disabled) return;
    if (onBrowseClick) {
      onBrowseClick();
    } else {
      inputRef.current?.click();
    }
  };

  const handleInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const fileList = event.target.files;
    if (fileList && fileList.length > 0) {
      onFilesSelected(Array.from(fileList));
    }
    // Reset input so selecting the exact same file again triggers onChange.
    event.target.value = "";
  };

  const handleDragEnter = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (disabled) return;
    dragDepthRef.current += 1;
    setIsDragging(true);
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (disabled) return;
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragging(false);
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current = 0;
    setIsDragging(false);
    if (disabled) return;

    const droppedFiles = event.dataTransfer?.files;
    if (droppedFiles && droppedFiles.length > 0) {
      onFilesSelected(Array.from(droppedFiles));
    }
  };

  return (
    <div
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      aria-describedby={helpId}
      className={cn(
        "light-table-grid relative flex min-h-[380px] flex-1 items-center justify-center p-6 sm:min-h-[440px] sm:p-10",
        disabled && "opacity-60",
      )}
    >
      {!onBrowseClick ? (
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
          onChange={handleInputChange}
          disabled={disabled}
          aria-label="Select image files"
          className="sr-only"
        />
      ) : null}

      <div
        className={cn(
          "relative w-full max-w-xl rounded-md border bg-surface/95 px-6 py-10 text-center transition-colors duration-150 sm:px-10 sm:py-12",
          isDragging
            ? "border-accent bg-accent-subtle"
            : "border-border-subtle hover:border-border-strong",
        )}
      >
        {/* Crop marks */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-px -left-px size-3.5 border-t-2 border-l-2 border-accent"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-px -right-px size-3.5 border-t-2 border-r-2 border-accent"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-px -left-px size-3.5 border-b-2 border-l-2 border-accent"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-px -right-px size-3.5 border-b-2 border-r-2 border-accent"
        />

        <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle pb-3 font-mono text-[11px] tracking-wider text-fg-muted uppercase">
          <span>00 / Light Table</span>
          <span>JPEG · PNG · WebP · 50 MB max</span>
        </div>

        <h2 className="font-serif text-2xl font-normal tracking-tight text-fg-primary sm:text-[32px] sm:leading-tight">
          {isDragging
            ? "Release to load onto light table."
            : "Drop images anywhere on the light table."}
        </h2>
        <p id={helpId} className="mx-auto mt-3 max-w-md text-sm text-fg-secondary">
          Drop JPEG, PNG, or WebP images here to shrink file sizes locally while inspecting edges and transparency pixel by pixel.
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
          <Button
            variant={hasFiles ? "secondary" : "primary"}
            size="md"
            disabled={disabled}
            onClick={handleBrowseClick}
          >
            {hasFiles ? "Add more images" : "Select images"}
          </Button>
          {onOpenSamples ? (
            <Button
              variant="secondary"
              size="md"
              disabled={disabled}
              onClick={onOpenSamples}
            >
              Open sample roll (3)
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
