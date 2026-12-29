import type {
  ResizeMode,
  ResizePreset,
} from "../../types/resize";
import type { OutputFormatOption } from "../compression/CompressionSettings";
import { Button } from "../ui/Button";
import { cn } from "../ui/cn";
import { Select, type SelectOption } from "../ui/Select";
import { TextField } from "../ui/TextField";
import { Toggle } from "../ui/Toggle";

export interface ResizeSettingsProps {
  resizeMode: ResizeMode;
  onResizeModeChange: (mode: ResizeMode) => void;
  widthInput: string;
  onWidthInputChange: (value: string) => void;
  heightInput: string;
  onHeightInputChange: (value: string) => void;
  maintainAspectRatio: boolean;
  onMaintainAspectRatioChange: (maintain: boolean) => void;
  percentageInput: string;
  onPercentageInputChange: (value: string) => void;
  maxWidthInput: string;
  onMaxWidthInputChange: (value: string) => void;
  maxHeightInput: string;
  onMaxHeightInputChange: (value: string) => void;
  preset: ResizePreset;
  onPresetChange: (preset: ResizePreset) => void;
  allowUpscale: boolean;
  onAllowUpscaleChange: (allow: boolean) => void;
  outputFormat: OutputFormatOption;
  onOutputFormatChange: (format: OutputFormatOption) => void;
  allowAlphaFlatten: boolean;
  onAllowAlphaFlattenChange: (allow: boolean) => void;
  hasAlphaCapableFiles: boolean;
  hasFiles: boolean;
  isProcessing: boolean;
  onStart: () => void;
  onStop: () => void;
}

const RESIZE_MODE_OPTIONS: Array<{ value: ResizeMode; label: string }> = [
  { value: "dimensions", label: "Dimensions" },
  { value: "percentage", label: "Percentage" },
  { value: "fit", label: "Fit" },
  { value: "preset", label: "Preset" },
];

const RESIZE_PRESET_OPTIONS: SelectOption[] = [
  { value: "hd", label: "HD (1280×720)" },
  { value: "full-hd", label: "Full HD (1920×1080)" },
  { value: "square", label: "Square (1080×1080)" },
  { value: "800x600", label: "800×600" },
  { value: "custom", label: "Custom" },
];

const OUTPUT_FORMAT_OPTIONS: SelectOption[] = [
  { value: "original", label: "Keep original format (default)" },
  { value: "image/jpeg", label: "JPEG" },
  { value: "image/png", label: "PNG (lossless)" },
  { value: "image/webp", label: "WebP" },
];

function parsePositiveNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num <= 0) return null;
  return num;
}

export function isResizeConfigValid(props: {
  resizeMode: ResizeMode;
  widthInput: string;
  heightInput: string;
  maintainAspectRatio: boolean;
  percentageInput: string;
  maxWidthInput: string;
  maxHeightInput: string;
  preset: ResizePreset;
}): boolean {
  if (props.resizeMode === "percentage") {
    const pct = parsePositiveNumber(props.percentageInput);
    return pct !== null && pct <= 1000;
  }

  if (props.resizeMode === "dimensions") {
    const wTrim = props.widthInput.trim();
    const hTrim = props.heightInput.trim();
    const w = parsePositiveNumber(props.widthInput);
    const h = parsePositiveNumber(props.heightInput);
    if ((wTrim && w === null) || (hTrim && h === null)) return false;
    if (props.maintainAspectRatio) {
      return w !== null || h !== null;
    }
    return w !== null && h !== null;
  }

  if (props.resizeMode === "preset" && props.preset !== "custom") {
    return true;
  }

  return (
    parsePositiveNumber(props.maxWidthInput) !== null &&
    parsePositiveNumber(props.maxHeightInput) !== null
  );
}

export function ResizeSettings({
  resizeMode,
  onResizeModeChange,
  widthInput,
  onWidthInputChange,
  heightInput,
  onHeightInputChange,
  maintainAspectRatio,
  onMaintainAspectRatioChange,
  percentageInput,
  onPercentageInputChange,
  maxWidthInput,
  onMaxWidthInputChange,
  maxHeightInput,
  onMaxHeightInputChange,
  preset,
  onPresetChange,
  allowUpscale,
  onAllowUpscaleChange,
  outputFormat,
  onOutputFormatChange,
  allowAlphaFlatten,
  onAllowAlphaFlattenChange,
  hasAlphaCapableFiles,
  hasFiles,
  isProcessing,
  onStart,
  onStop,
}: ResizeSettingsProps) {
  const isValid = isResizeConfigValid({
    resizeMode,
    widthInput,
    heightInput,
    maintainAspectRatio,
    percentageInput,
    maxWidthInput,
    maxHeightInput,
    preset,
  });

  const showTransparencyToggle =
    outputFormat === "image/jpeg" && hasAlphaCapableFiles;

  const pctTrim = percentageInput.trim();
  const pctNum = parsePositiveNumber(percentageInput);
  const percentageError =
    resizeMode === "percentage" &&
    pctTrim.length > 0 &&
    (pctNum === null || pctNum > 1000)
      ? "Enter a percentage between 1 and 1000."
      : undefined;

  const widthError =
    resizeMode === "dimensions" &&
    widthInput.trim().length > 0 &&
    parsePositiveNumber(widthInput) === null
      ? "Enter a positive width."
      : undefined;

  const heightError =
    resizeMode === "dimensions" &&
    heightInput.trim().length > 0 &&
    parsePositiveNumber(heightInput) === null
      ? "Enter a positive height."
      : undefined;

  return (
    <section
      aria-label="Resize settings"
      className="border-t border-border-subtle bg-surface"
    >
      <div className="flex flex-wrap items-stretch divide-y divide-border-subtle lg:flex-nowrap lg:divide-x lg:divide-y-0">
        <div className="flex flex-col justify-center gap-1.5 px-4 py-2.5">
          <span className="font-mono text-[10px] font-medium tracking-wider text-fg-muted uppercase">
            Resize mode
          </span>
          <div
            role="group"
            aria-label="Resize mode"
            className="inline-flex items-center rounded-md border border-border-subtle bg-elevated p-0.5"
          >
            {RESIZE_MODE_OPTIONS.map((option) => {
              const isActive = resizeMode === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={isActive}
                  disabled={isProcessing}
                  onClick={() => onResizeModeChange(option.value)}
                  className={cn(
                    "inline-flex min-h-9 sm:min-h-0 sm:h-7 items-center rounded-sm px-2.5 text-xs font-medium whitespace-nowrap",
                    "transition-colors duration-150 motion-reduce:transition-none",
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

        <div className="flex min-w-[260px] flex-1 flex-wrap items-end gap-3 px-4 py-2.5">
          {resizeMode === "dimensions" ? (
            <>
              <div className="w-28">
                <TextField
                  label="Width (px)"
                  type="number"
                  min={1}
                  max={12000}
                  placeholder="e.g. 1280"
                  value={widthInput}
                  disabled={isProcessing}
                  error={widthError}
                  onChange={(e) => onWidthInputChange(e.target.value)}
                />
              </div>
              <div className="w-28">
                <TextField
                  label="Height (px)"
                  type="number"
                  min={1}
                  max={12000}
                  placeholder={maintainAspectRatio ? "Auto" : "e.g. 720"}
                  value={heightInput}
                  disabled={isProcessing}
                  error={heightError}
                  onChange={(e) => onHeightInputChange(e.target.value)}
                />
              </div>
              <div className="pb-1">
                <Toggle
                  label="Maintain aspect ratio"
                  checked={maintainAspectRatio}
                  disabled={isProcessing}
                  onChange={onMaintainAspectRatioChange}
                />
              </div>
            </>
          ) : null}

          {resizeMode === "percentage" ? (
            <div className="w-36">
              <TextField
                label="Scale (%)"
                type="number"
                min={1}
                max={1000}
                placeholder="50"
                value={percentageInput}
                disabled={isProcessing}
                error={percentageError}
                onChange={(e) => onPercentageInputChange(e.target.value)}
              />
            </div>
          ) : null}

          {resizeMode === "preset" ? (
            <div className="min-w-[180px]">
              <Select
                label="Dimension preset"
                value={preset}
                disabled={isProcessing}
                options={RESIZE_PRESET_OPTIONS}
                onChange={(e) => onPresetChange(e.target.value as ResizePreset)}
              />
            </div>
          ) : null}

          {resizeMode === "fit" || (resizeMode === "preset" && preset === "custom") ? (
            <>
              <div className="w-32">
                <TextField
                  label="Max width (px)"
                  type="number"
                  min={1}
                  max={12000}
                  placeholder="1920"
                  value={maxWidthInput}
                  disabled={isProcessing}
                  onChange={(e) => onMaxWidthInputChange(e.target.value)}
                />
              </div>
              <div className="w-32">
                <TextField
                  label="Max height (px)"
                  type="number"
                  min={1}
                  max={12000}
                  placeholder="1080"
                  value={maxHeightInput}
                  disabled={isProcessing}
                  onChange={(e) => onMaxHeightInputChange(e.target.value)}
                />
              </div>
            </>
          ) : null}

          {resizeMode === "fit" || resizeMode === "preset" ? (
            <div className="pb-1">
              <Toggle
                label="Allow upscaling"
                checked={allowUpscale}
                disabled={isProcessing}
                onChange={onAllowUpscaleChange}
              />
            </div>
          ) : null}
        </div>

        <div className="flex min-w-[200px] flex-col justify-center px-4 py-2.5">
          <Select
            label="Output format"
            value={outputFormat}
            disabled={isProcessing}
            options={OUTPUT_FORMAT_OPTIONS}
            onChange={(e) =>
              onOutputFormatChange(e.target.value as OutputFormatOption)
            }
          />
        </div>

        {showTransparencyToggle ? (
          <div className="flex max-w-[260px] flex-col justify-center px-4 py-2.5">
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
              disabled={!hasFiles || !isValid}
              onClick={onStart}
            >
              Resize
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}
