import { useId } from "react";
import {
  clampCropRect,
  DEFAULT_MIN_CROP_SIZE,
  isValidSourceDimensions,
  resolveAspectRatio,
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
  disabled?: boolean;
  onReset: () => void;
  onCancel: () => void;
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

function parseInteger(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!Number.isInteger(num)) return null;
  return num;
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
  disabled = false,
  onReset,
  onCancel,
}: CropSettingsProps) {
  const qualityId = useId();
  const qualityDescriptionId = useId();

  const validSource = isValidSourceDimensions(sourceDimensions);
  const aspectRatio = validSource
    ? resolveAspectRatio(aspectPreset, sourceDimensions)
    : null;

  const isExplicitPng =
    outputFormat === "image/png" ||
    (outputFormat === "original" && hasOnlyPngFiles);
  const showQualitySlider = !isExplicitPng;
  const showTransparencyToggle =
    outputFormat === "image/jpeg" && hasAlphaCapableFiles;

  const handleFieldChange = (
    field: keyof CropRect,
    rawValue: string,
  ) => {
    if (!validSource) return;
    const parsed = parseInteger(rawValue);
    if (parsed === null) return;

    if (field === "x" || field === "y") {
      onCropChange(
        clampCropRect(
          { ...crop, [field]: parsed },
          sourceDimensions,
          DEFAULT_MIN_CROP_SIZE,
        ),
      );
      return;
    }

    if (field === "width") {
      if (parsed <= 0) return;
      const nextWidth = Math.min(sourceDimensions.width, parsed);
      const nextHeight =
        aspectRatio !== null && aspectRatio > 0
          ? Math.max(1, Math.round(nextWidth / aspectRatio))
          : crop.height;
      onCropChange(
        clampCropRect(
          { ...crop, width: nextWidth, height: nextHeight },
          sourceDimensions,
          DEFAULT_MIN_CROP_SIZE,
        ),
      );
      return;
    }

    if (parsed <= 0) return;
    const nextHeight = Math.min(sourceDimensions.height, parsed);
    const nextWidth =
      aspectRatio !== null && aspectRatio > 0
        ? Math.max(1, Math.round(nextHeight * aspectRatio))
        : crop.width;
    onCropChange(
      clampCropRect(
        { ...crop, width: nextWidth, height: nextHeight },
        sourceDimensions,
        DEFAULT_MIN_CROP_SIZE,
      ),
    );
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
            disabled={disabled || !validSource}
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
              value={String(crop.x)}
              disabled={disabled || !validSource}
              onChange={(e) => handleFieldChange("x", e.target.value)}
            />
          </div>
          <div className="w-20">
            <TextField
              label="Y (px)"
              type="number"
              min={0}
              max={validSource ? Math.max(0, sourceDimensions.height - 1) : 0}
              value={String(crop.y)}
              disabled={disabled || !validSource}
              onChange={(e) => handleFieldChange("y", e.target.value)}
            />
          </div>
          <div className="w-24">
            <TextField
              label="Width (px)"
              type="number"
              min={1}
              max={validSource ? sourceDimensions.width : 1}
              value={String(crop.width)}
              disabled={disabled || !validSource}
              onChange={(e) => handleFieldChange("width", e.target.value)}
            />
          </div>
          <div className="w-24">
            <TextField
              label="Height (px)"
              type="number"
              min={1}
              max={validSource ? sourceDimensions.height : 1}
              value={String(crop.height)}
              disabled={disabled || !validSource}
              onChange={(e) => handleFieldChange("height", e.target.value)}
            />
          </div>
        </div>

        <div className="flex min-w-[200px] flex-col justify-center px-4 py-2.5">
          <Select
            label="Output format"
            value={outputFormat}
            disabled={disabled}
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
                disabled={disabled}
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
              disabled={disabled}
              onChange={onAllowAlphaFlattenChange}
            />
          </div>
        ) : null}

        <div className="flex w-full items-center justify-end gap-2 px-4 py-3 lg:w-auto">
          <Button
            variant="secondary"
            size="sm"
            disabled={disabled || !validSource}
            onClick={onReset}
          >
            Reset crop
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={disabled}
            onClick={onCancel}
          >
            Cancel
          </Button>
        </div>
      </div>
    </section>
  );
}
