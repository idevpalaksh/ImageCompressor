import type { SmartPreset, SmartPresetId } from "../../types/presets";
import { Button } from "../ui/Button";
import { cn } from "../ui/cn";

export interface PresetBarProps {
  presets: readonly SmartPreset[];
  activePresetId: SmartPresetId | null;
  disabled?: boolean;
  onSelectPreset: (preset: SmartPreset) => void;
  onReset: () => void;
}

export function PresetBar({
  presets,
  activePresetId,
  disabled = false,
  onSelectPreset,
  onReset,
}: PresetBarProps) {
  return (
    <div className="flex items-center justify-between gap-3 border-t border-border-subtle bg-elevated/50 px-4 py-1.5 sm:px-5">
      <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto py-0.5">
        <span className="shrink-0 font-mono text-[10px] font-medium tracking-wider text-fg-muted uppercase">
          Presets
        </span>
        <div
          role="group"
          aria-label="Smart presets"
          className="flex items-center gap-1.5"
        >
          {presets.map((preset) => {
            const isActive = preset.id === activePresetId;
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={isActive}
                disabled={disabled}
                title={preset.description}
                onClick={() => onSelectPreset(preset)}
                className={cn(
                  "inline-flex min-h-8 sm:min-h-0 sm:h-7 shrink-0 items-center rounded-sm border px-2.5 text-xs font-medium whitespace-nowrap",
                  "transition-colors duration-150 motion-reduce:transition-none",
                  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                  "disabled:cursor-not-allowed disabled:opacity-50",
                  isActive
                    ? "border-accent bg-accent-subtle text-accent"
                    : "border-border-subtle bg-surface text-fg-secondary hover:border-border-strong hover:text-fg-primary",
                )}
              >
                {preset.name}
              </button>
            );
          })}
        </div>
      </div>

      <Button
        variant="ghost"
        size="sm"
        disabled={disabled}
        onClick={onReset}
        className="shrink-0"
      >
        Reset
      </Button>
    </div>
  );
}
