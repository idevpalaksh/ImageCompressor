import { useId } from "react";
import { parseTargetSizeInput } from "../../engine/compression/targetSizeParser";
import type {
  CompressionMode,
  TargetSizePreset,
  TargetSizeUnit,
} from "../../types/compression";
import type { SupportedImageFormat } from "../../types/image";
import { Button } from "../ui/Button";
import { cn } from "../ui/cn";
import { Select, type SelectOption } from "../ui/Select";
import { TextField } from "../ui/TextField";
import { Toggle } from "../ui/Toggle";

export type OutputFormatOption = "original" | SupportedImageFormat;

export interface CompressionSettingsProps {
  mode?: CompressionMode;
  onModeChange?: (mode: CompressionMode) => void;
  outputFormat: OutputFormatOption;
  onOutputFormatChange: (format: OutputFormatOption) => void;
  quality: number;
  onQualityChange: (quality: number) => void;
  targetPreset?: TargetSizePreset;
  onTargetPresetChange?: (preset: TargetSizePreset) => void;
  customTargetValue?: string;
  onCustomTargetValueChange?: (value: string) => void;
  customTargetUnit?: TargetSizeUnit;
  onCustomTargetUnitChange?: (unit: TargetSizeUnit) => void;
  allowAlphaFlatten: boolean;
  onAllowAlphaFlattenChange: (allow: boolean) => void;
  hasAlphaCapableFiles: boolean;
  hasOnlyPngFiles?: boolean;
  hasFiles: boolean;
  isProcessing: boolean;
  onStart: () => void;
  onStop: () => void;
}

const OUTPUT_FORMAT_OPTIONS: SelectOption[] = [
  { value: "original", label: "Keep original format (default)" },
  { value: "image/jpeg", label: "JPEG" },
  { value: "image/png", label: "PNG (lossless)" },
  { value: "image/webp", label: "WebP" },
];

const TARGET_PRESET_OPTIONS: SelectOption[] = [
  { value: "50kb", label: "50 KB" },
  { value: "100kb", label: "100 KB" },
  { value: "200kb", label: "200 KB" },
  { value: "500kb", label: "500 KB" },
  { value: "custom", label: "Custom" },
];

const TARGET_UNIT_OPTIONS: SelectOption[] = [
  { value: "KB", label: "KB" },
  { value: "MB", label: "MB" },
];

export function CompressionSettings({
  mode = "quality",
  onModeChange,
  outputFormat,
  onOutputFormatChange,
  quality,
  onQualityChange,
  targetPreset = "200kb",
  onTargetPresetChange,
  customTargetValue = "",
  onCustomTargetValueChange,
  customTargetUnit = "KB",
  onCustomTargetUnitChange,
  allowAlphaFlatten,
  onAllowAlphaFlattenChange,
  hasAlphaCapableFiles,
  hasOnlyPngFiles = false,
  hasFiles,
  isProcessing,
  onStart,
  onStop,
}: CompressionSettingsProps) {
  const qualityId = useId();
  const qualityDescriptionId = useId();

  const isExplicitPng =
    outputFormat === "image/png" ||
    (outputFormat === "original" && hasOnlyPngFiles);

  const showQualitySlider = mode === "quality" && !isExplicitPng;

  const showTransparencyToggle =
    outputFormat === "image/jpeg" && hasAlphaCapableFiles;

  const customParseResult =
    mode === "target-size" && targetPreset === "custom"
      ? parseTargetSizeInput(customTargetValue, customTargetUnit)
      : null;

  const customError =
    customParseResult && !customParseResult.ok && customTargetValue.length > 0
      ? customParseResult.message
      : undefined;

  const isTargetInvalid =
    mode === "target-size" &&
    targetPreset === "custom" &&
    (!customParseResult || !customParseResult.ok);

  return (
    <section
      aria-label="Compression settings"
      className="border-t border-border-subtle bg-surface"
    >
      <div className="flex flex-wrap items-stretch divide-y divide-border-subtle lg:flex-nowrap lg:divide-x lg:divide-y-0">
        {onModeChange ? (
          <div className="flex flex-col justify-center gap-1.5 px-4 py-2.5">
            <span className="font-mono text-[10px] font-medium tracking-wider text-fg-muted uppercase">
              Compression mode
            </span>
            <div
              role="group"
              aria-label="Compression mode"
              className="inline-flex items-center rounded-md border border-border-subtle bg-elevated p-0.5"
            >
              {(
                [
                  { value: "quality", label: "Quality" },
                  { value: "target-size", label: "Target size" },
                ] as const
              ).map((option) => {
                const isActive = mode === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={isActive}
                    disabled={isProcessing}
                    onClick={() => onModeChange(option.value)}
                    className={cn(
                      "inline-flex min-h-9 sm:min-h-0 sm:h-7 items-center rounded-sm px-2.5 text-xs font-medium whitespace-nowrap",
                      "transition-colors duration-150 motion-reduce:transition-none",
                      "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                      "disabled:cursor-not-allowed disabled:opacity-50",
                      isActive
                        ? "bg-surface text-fg-primary shadow-sm"
                        : "text-fg-secondary hover:text-fg-primary",
                    )}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        <div className="flex min-w-[200px] flex-col justify-center px-4 py-2.5">
          <Select
            label="Output format"
            value={outputFormat}
            disabled={isProcessing}
            options={OUTPUT_FORMAT_OPTIONS}
            description="Original formats are preserved by default."
            onChange={(event) =>
              onOutputFormatChange(event.target.value as OutputFormatOption)
            }
          />
        </div>

        <div className="flex min-w-[240px] flex-1 flex-col justify-center px-4 py-2.5">
          {mode === "quality" ? (
            showQualitySlider ? (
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
                  disabled={isProcessing}
                  aria-describedby={qualityDescriptionId}
                  onChange={(event) =>
                    onQualityChange(Number(event.target.value))
                  }
                  className="range-slider"
                />

                <p id={qualityDescriptionId} className="text-[11px] text-fg-muted">
                  Applies to JPEG and WebP files. PNG files use lossless encoding.
                </p>
              </div>
            ) : (
              <div className="rounded-md border border-border-subtle bg-elevated px-3 py-2">
                <p className="text-xs font-medium text-fg-primary">
                  Lossless PNG encoding
                </p>
                <p className="mt-0.5 text-[11px] text-fg-secondary">
                  Quality slider is not applicable because PNG uses lossless Canvas encoding.
                </p>
              </div>
            )
          ) : (
            <div className="flex flex-wrap items-end gap-2.5">
              <div className="min-w-[140px] flex-1">
                <Select
                  label="Target size"
                  value={targetPreset}
                  disabled={isProcessing}
                  options={TARGET_PRESET_OPTIONS}
                  description={
                    outputFormat === "image/png"
                      ? "PNG is lossless and cannot adjust quality to hit a target size."
                      : "Searches quality (5%–95%) to fit under this limit."
                  }
                  onChange={(event) =>
                    onTargetPresetChange?.(event.target.value as TargetSizePreset)
                  }
                />
              </div>

              {targetPreset === "custom" ? (
                <>
                  <div className="w-32">
                    <TextField
                      label="Custom target size"
                      type="number"
                      inputMode="decimal"
                      min={customTargetUnit === "KB" ? 5 : 0.01}
                      max={customTargetUnit === "KB" ? 51200 : 50}
                      step="any"
                      placeholder={customTargetUnit === "KB" ? "e.g. 150" : "e.g. 1.5"}
                      value={customTargetValue}
                      disabled={isProcessing}
                      error={customError}
                      onChange={(event) =>
                        onCustomTargetValueChange?.(event.target.value)
                      }
                    />
                  </div>
                  <div className="w-20">
                    <Select
                      label="Unit"
                      value={customTargetUnit}
                      disabled={isProcessing}
                      options={TARGET_UNIT_OPTIONS}
                      onChange={(event) =>
                        onCustomTargetUnitChange?.(
                          event.target.value as TargetSizeUnit,
                        )
                      }
                    />
                  </div>
                </>
              ) : null}
            </div>
          )}
        </div>

        {showTransparencyToggle ? (
          <div className="flex max-w-[280px] flex-col justify-center px-4 py-2.5">
            <Toggle
              label="Flatten transparency to white"
              description="Transparent areas in PNG or WebP images will be filled with white before saving as JPEG."
              checked={allowAlphaFlatten}
              disabled={isProcessing}
              onChange={onAllowAlphaFlattenChange}
            />
          </div>
        ) : null}

        <div className="flex w-full items-center justify-end gap-2 px-4 py-3 lg:w-auto lg:min-w-[170px]">
          {isProcessing ? (
            <Button
              variant="danger"
              size="md"
              className="w-full lg:w-auto"
              onClick={onStop}
            >
              Stop
            </Button>
          ) : (
            <Button
              variant="primary"
              size="md"
              className="w-full lg:w-auto"
              disabled={!hasFiles || isTargetInvalid}
              onClick={onStart}
            >
              Compress
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}
