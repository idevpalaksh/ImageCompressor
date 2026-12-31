import { useEffect, useId, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import {
  clampCropRect,
  DEFAULT_MIN_CROP_SIZE,
  isValidSourceDimensions,
  resolveAspectRatio,
  validateCropRect,
} from "../../engine/cropping/cropCalculator";
import type { ImageDimensions } from "../../types/compression";
import type { CropAspectPreset, CropRect } from "../../types/crop";
import type { OutputFormatOption } from "../compression/CompressionSettings";
import { Button } from "../ui/Button";
import { Select, type SelectOption } from "../ui/Select";
import { TextField } from "../ui/TextField";
import { Toggle } from "../ui/Toggle";

export interface CropSettingsProps {
  crop: CropRect;
  sourceDimensions: ImageDimensions;
  aspectPreset: CropAspectPreset;
  onAspectPresetChange: (preset: CropAspectPreset) => void;
  onCropChange: (nextCrop: CropRect) => void;
  outputFormat: OutputFormatOption;
  onOutputFormatChange: (format: OutputFormatOption) => void;
  quality: number;
  onQualityChange: (quality: number) => void;
  allowAlphaFlatten: boolean;
  onAllowAlphaFlattenChange: (allow: boolean) => void;
  hasAlphaCapableFiles: boolean;
  hasOnlyPngFiles?: boolean;
  hasFiles?: boolean;
  isProcessing?: boolean;
  disabled?: boolean;
  onReset: () => void;
  onCancel: () => void;
  onStart?: () => void;
  onStop?: () => void;
}

const ASPECT_OPTIONS: SelectOption[] = [
  { value: "free", label: "Free" },
  { value: "original", label: "Original" },
  { value: "1:1", label: "1:1 (Square)" },
  { value: "4:3", label: "4:3" },
  { value: "3:2", label: "3:2" },
  { value: "16:9", label: "16:9" },
  { value: "9:16", label: "9:16" },
];

const OUTPUT_FORMAT_OPTIONS: SelectOption[] = [
  { value: "original", label: "Keep original format (default)" },
  { value: "image/jpeg", label: "JPEG" },
  { value: "image/png", label: "PNG (lossless)" },
  { value: "image/webp", label: "WebP" },
];

function parseStrictInteger(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^-?\d+$/.test(trimmed)) return null;
  const num = Number(trimmed);
  if (!Number.isSafeInteger(num)) return null;
  return num;
}

type CropDrafts = Record<keyof CropRect, string>;

function toDrafts(crop: CropRect): CropDrafts {
  return {
    x: String(crop.x),
    y: String(crop.y),
    width: String(crop.width),
    height: String(crop.height),
  };
}

export function CropSettings({
  crop,
  sourceDimensions,
  aspectPreset,
  onAspectPresetChange,
  onCropChange,
  outputFormat,
  onOutputFormatChange,
  quality,
  onQualityChange,
  allowAlphaFlatten,
  onAllowAlphaFlattenChange,
  hasAlphaCapableFiles,
  hasOnlyPngFiles = false,
  hasFiles = true,
  isProcessing = false,
  disabled = false,
  onReset,
  onCancel,
  onStart,
  onStop,
}: CropSettingsProps) {
  const qualityId = useId();
  const qualityDescriptionId = useId();
  const [drafts, setDrafts] = useState<CropDrafts>(() => toDrafts(crop));

  useEffect(() => {
    setDrafts(toDrafts(crop));
  }, [crop.x, crop.y, crop.width, crop.height]);

  const validSource = isValidSourceDimensions(sourceDimensions);
  const validCrop = validSource && validateCropRect(crop, sourceDimensions).ok;
  const controlsDisabled = disabled || isProcessing;
  const aspectRatio = validSource
    ? resolveAspectRatio(aspectPreset, sourceDimensions)
    : null;

  const isExplicitPng =
    outputFormat === "image/png" ||
    (outputFormat === "original" && hasOnlyPngFiles);
  const showQualitySlider = !isExplicitPng;
  const showTransparencyToggle =
    outputFormat === "image/jpeg" && hasAlphaCapableFiles;

  const commitField = (field: keyof CropRect) => {
    if (!validSource) {
      setDrafts(toDrafts(crop));
      return;
    }

    const parsed = parseStrictInteger(drafts[field]);
    if (parsed === null) {
      setDrafts((prev) => ({ ...prev, [field]: String(crop[field]) }));
      return;
    }

    if (field === "x" || field === "y") {
      if (parsed < 0) {
        setDrafts((prev) => ({ ...prev, [field]: String(crop[field]) }));
        return;
      }
      const next = clampCropRect(
        { ...crop, [field]: parsed },
        sourceDimensions,
        DEFAULT_MIN_CROP_SIZE,
      );
      setDrafts(toDrafts(next));
      onCropChange(next);
      return;
    }

    if (parsed <= 0) {
      setDrafts((prev) => ({ ...prev, [field]: String(crop[field]) }));
      return;
    }

    const minW = Math.min(sourceDimensions.width, DEFAULT_MIN_CROP_SIZE);
    const minH = Math.min(sourceDimensions.height, DEFAULT_MIN_CROP_SIZE);

    if (field === "width") {
      if (aspectRatio !== null && aspectRatio > 0) {
        const maxWidthForAspect = Math.floor(sourceDimensions.height * aspectRatio);
        const effectiveMaxW = Math.min(sourceDimensions.width, maxWidthForAspect);
        const effectiveMinW = Math.min(
          effectiveMaxW,
          Math.max(minW, Math.round(minH * aspectRatio)),
        );
        const nextWidth = Math.max(effectiveMinW, Math.min(effectiveMaxW, parsed));
        const nextHeight = Math.max(
          1,
          Math.min(sourceDimensions.height, Math.round(nextWidth / aspectRatio)),
        );
        const nextX = Math.max(0, Math.min(sourceDimensions.width - nextWidth, crop.x));
        const nextY = Math.max(0, Math.min(sourceDimensions.height - nextHeight, crop.y));
        const next: CropRect = {
          x: nextX,
          y: nextY,
          width: nextWidth,
          height: nextHeight,
        };
        setDrafts(toDrafts(next));
        onCropChange(next);
        return;
      }

      const next = clampCropRect(
        { ...crop, width: parsed },
        sourceDimensions,
        DEFAULT_MIN_CROP_SIZE,
      );
      setDrafts(toDrafts(next));
      onCropChange(next);
      return;
    }

    // field === "height"
    if (aspectRatio !== null && aspectRatio > 0) {
      const maxHeightForAspect = Math.floor(sourceDimensions.width / aspectRatio);
      const effectiveMaxH = Math.min(sourceDimensions.height, maxHeightForAspect);
      const effectiveMinH = Math.min(
        effectiveMaxH,
        Math.max(minH, Math.round(minW / aspectRatio)),
      );
      const nextHeight = Math.max(effectiveMinH, Math.min(effectiveMaxH, parsed));
      const nextWidth = Math.max(
        1,
        Math.min(sourceDimensions.width, Math.round(nextHeight * aspectRatio)),
      );
      const nextX = Math.max(0, Math.min(sourceDimensions.width - nextWidth, crop.x));
      const nextY = Math.max(0, Math.min(sourceDimensions.height - nextHeight, crop.y));
      const next: CropRect = {
        x: nextX,
        y: nextY,
        width: nextWidth,
        height: nextHeight,
      };
      setDrafts(toDrafts(next));
      onCropChange(next);
      return;
    }

    const next = clampCropRect(
      { ...crop, height: parsed },
      sourceDimensions,
      DEFAULT_MIN_CROP_SIZE,
    );
    setDrafts(toDrafts(next));
    onCropChange(next);
  };

  const handleFieldKeyDown = (
    event: ReactKeyboardEvent<HTMLInputElement>,
    field: keyof CropRect,
  ) => {
    if (event.key === "Enter") {
      event.preventDefault();
      commitField(field);
    }
  };

  return (
    <section
      aria-label="Crop settings"
      className="border-t border-border-subtle bg-surface"
    >
      <div className="flex flex-wrap items-stretch divide-y divide-border-subtle lg:flex-nowrap lg:divide-x lg:divide-y-0">
        <div className="flex min-w-[160px] flex-col justify-center px-4 py-2.5">
          <Select
            label="Aspect ratio"
            value={aspectPreset}
            disabled={controlsDisabled || !validSource}
            options={ASPECT_OPTIONS}
            onChange={(e) =>
              onAspectPresetChange(e.target.value as CropAspectPreset)
            }
          />
        </div>

        <div className="flex flex-wrap items-end gap-2.5 px-4 py-2.5">
          <div className="w-20">
            <TextField
              label="X (px)"
              type="number"
              min={0}
              max={validSource ? Math.max(0, sourceDimensions.width - 1) : 0}
              value={drafts.x}
              disabled={controlsDisabled || !validSource}
              onChange={(e) =>
                setDrafts((prev) => ({ ...prev, x: e.target.value }))
              }
              onBlur={() => commitField("x")}
              onKeyDown={(e) => handleFieldKeyDown(e, "x")}
            />
          </div>
          <div className="w-20">
            <TextField
              label="Y (px)"
              type="number"
              min={0}
              max={validSource ? Math.max(0, sourceDimensions.height - 1) : 0}
              value={drafts.y}
              disabled={controlsDisabled || !validSource}
              onChange={(e) =>
                setDrafts((prev) => ({ ...prev, y: e.target.value }))
              }
              onBlur={() => commitField("y")}
              onKeyDown={(e) => handleFieldKeyDown(e, "y")}
            />
          </div>
          <div className="w-24">
            <TextField
              label="Width (px)"
              type="number"
              min={1}
              max={validSource ? sourceDimensions.width : 1}
              value={drafts.width}
              disabled={controlsDisabled || !validSource}
              onChange={(e) =>
                setDrafts((prev) => ({ ...prev, width: e.target.value }))
              }
              onBlur={() => commitField("width")}
              onKeyDown={(e) => handleFieldKeyDown(e, "width")}
            />
          </div>
          <div className="w-24">
            <TextField
              label="Height (px)"
              type="number"
              min={1}
              max={validSource ? sourceDimensions.height : 1}
              value={drafts.height}
              disabled={controlsDisabled || !validSource}
              onChange={(e) =>
                setDrafts((prev) => ({ ...prev, height: e.target.value }))
              }
              onBlur={() => commitField("height")}
              onKeyDown={(e) => handleFieldKeyDown(e, "height")}
            />
          </div>
        </div>

        <div className="flex min-w-[200px] flex-col justify-center px-4 py-2.5">
          <Select
            label="Output format"
            value={outputFormat}
            disabled={controlsDisabled}
            options={OUTPUT_FORMAT_OPTIONS}
            onChange={(e) =>
              onOutputFormatChange(e.target.value as OutputFormatOption)
            }
          />
        </div>

        <div className="flex min-w-[200px] flex-1 flex-col justify-center px-4 py-2.5">
          {showQualitySlider ? (
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor={qualityId}
                  className="font-mono text-[10px] font-medium tracking-wider text-fg-muted uppercase"
                >
                  Quality
                </label>
                <span className="font-mono text-xs font-medium text-fg-primary tabular-nums">
                  {quality}%
                </span>
              </div>

              <input
                id={qualityId}
                type="range"
                min={1}
                max={100}
                step={1}
                value={quality}
                disabled={controlsDisabled}
                aria-describedby={qualityDescriptionId}
                onChange={(e) => onQualityChange(Number(e.target.value))}
                className="range-slider"
              />

              <p id={qualityDescriptionId} className="text-[11px] text-fg-muted">
                Applies to JPEG and WebP outputs.
              </p>
            </div>
          ) : (
            <p className="text-xs text-fg-secondary">
              Lossless PNG encoding (no quality slider).
            </p>
          )}
        </div>

        {showTransparencyToggle ? (
          <div className="flex max-w-[260px] flex-col justify-center px-4 py-2.5">
            <Toggle
              label="Flatten transparency to white"
              description="Transparent areas in PNG or WebP images will be filled with white before saving as JPEG."
              checked={allowAlphaFlatten}
              disabled={controlsDisabled}
              onChange={onAllowAlphaFlattenChange}
            />
          </div>
        ) : null}

        <div className="flex w-full items-center justify-end gap-2 px-4 py-3 lg:w-auto">
          <Button
            variant="secondary"
            size="sm"
            disabled={controlsDisabled || !validSource}
            onClick={onReset}
          >
            Reset crop
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={controlsDisabled}
            onClick={onCancel}
          >
            Cancel
          </Button>
          {isProcessing ? (
            <Button
              variant="danger"
              size="md"
              onClick={onStop}
            >
              Stop
            </Button>
          ) : (
            <Button
              variant="primary"
              size="md"
              disabled={controlsDisabled || !hasFiles || !validCrop || !onStart}
              onClick={onStart}
            >
              Apply Crop
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}
