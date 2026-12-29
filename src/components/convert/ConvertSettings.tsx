import { useId } from "react";
import type { SupportedImageFormat } from "../../types/image";
import { Button } from "../ui/Button";
import { Select, type SelectOption } from "../ui/Select";
import { Toggle } from "../ui/Toggle";

export interface ConvertSettingsProps {
  targetFormat: SupportedImageFormat;
  onTargetFormatChange: (format: SupportedImageFormat) => void;
  quality: number;
  onQualityChange: (quality: number) => void;
  allowAlphaFlatten: boolean;
  onAllowAlphaFlattenChange: (allow: boolean) => void;
  hasAlphaCapableFiles: boolean;
  hasSameFormatFiles?: boolean;
  allSameFormat?: boolean;
  hasFiles: boolean;
  isProcessing: boolean;
  onStart: () => void;
  onStop: () => void;
}

const TARGET_FORMAT_OPTIONS: SelectOption[] = [
  { value: "image/webp", label: "WebP" },
  { value: "image/jpeg", label: "JPEG" },
  { value: "image/png", label: "PNG (lossless)" },
];

export function ConvertSettings({
  targetFormat,
  onTargetFormatChange,
  quality,
  onQualityChange,
  allowAlphaFlatten,
  onAllowAlphaFlattenChange,
  hasAlphaCapableFiles,
  hasSameFormatFiles = false,
  allSameFormat = false,
  hasFiles,
  isProcessing,
  onStart,
  onStop,
}: ConvertSettingsProps) {
  const qualityId = useId();
  const qualityDescriptionId = useId();

  const isLosslessPng = targetFormat === "image/png";
  const showTransparencyToggle =
    targetFormat === "image/jpeg" && hasAlphaCapableFiles;

  return (
    <section
      aria-label="Convert settings"
      className="border-t border-border-subtle bg-surface"
    >
      <div className="flex flex-wrap items-stretch divide-y divide-border-subtle lg:flex-nowrap lg:divide-x lg:divide-y-0">
        <div className="flex min-w-[200px] flex-col justify-center px-4 py-2.5">
          <Select
            label="Target format"
            value={targetFormat}
            disabled={isProcessing}
            options={TARGET_FORMAT_OPTIONS}
            description="Converts original files to the selected format."
            onChange={(event) =>
              onTargetFormatChange(event.target.value as SupportedImageFormat)
            }
          />
        </div>

        <div className="flex min-w-[240px] flex-1 flex-col justify-center gap-1.5 px-4 py-2.5">
          {!isLosslessPng ? (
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
                Used for JPEG and WebP conversion (default 92%).
              </p>
            </div>
          ) : (
            <div className="rounded-md border border-border-subtle bg-elevated px-3 py-2">
              <p className="text-xs font-medium text-fg-primary">
                Lossless PNG conversion
              </p>
              <p className="mt-0.5 text-[11px] text-fg-secondary">
                PNG uses lossless encoding, so no quality slider is needed.
              </p>
            </div>
          )}

          <p className="text-[11px] text-fg-muted">
            Conversion can increase file size (for example JPEG → PNG). EXIF, ICC profiles, and other metadata may not be preserved.
          </p>

          {hasSameFormatFiles ? (
            <p className="text-[11px] font-medium text-status-warning">
              {allSameFormat
                ? "All queued files are already in the selected format (no-op)."
                : "Files already in the selected format will be skipped as no-ops."}
            </p>
          ) : null}
        </div>

        {showTransparencyToggle ? (
          <div className="flex max-w-[290px] flex-col justify-center px-4 py-2.5">
            <Toggle
              label="Flatten transparency to white"
              description="JPEG does not support transparency. Flattening fills transparent areas with a solid white background."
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
              disabled={!hasFiles || allSameFormat}
              onClick={onStart}
            >
              Convert
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}
