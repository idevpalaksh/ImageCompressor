import { useId } from "react";
import { cn } from "./cn";

export interface ToggleProps {
  id?: string;
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  description?: string;
  disabled?: boolean;
}

export function Toggle({
  id,
  label,
  checked,
  onChange,
  description,
  disabled = false,
}: ToggleProps) {
  const generatedId = useId();
  const switchId = id ?? generatedId;
  const labelId = `${switchId}-label`;
  const descriptionId = `${switchId}-description`;

  const handleClick = () => {
    if (!disabled) {
      onChange(!checked);
    }
  };

  return (
    <div className="flex items-start justify-between gap-4">
      <div className="flex flex-col gap-0.5">
        <label
          id={labelId}
          htmlFor={switchId}
          className={cn(
            "text-sm font-medium text-fg-primary select-none",
            disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer",
          )}
        >
          {label}
        </label>
        {description ? (
          <p
            id={descriptionId}
            className={cn(
              "text-xs text-fg-muted",
              disabled && "opacity-60",
            )}
          >
            {description}
          </p>
        ) : null}
      </div>

      <button
        id={switchId}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={labelId}
        aria-describedby={description ? descriptionId : undefined}
        disabled={disabled}
        onClick={handleClick}
        className={cn(
          "inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md",
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
          "disabled:cursor-not-allowed disabled:opacity-50",
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            "relative inline-flex h-5 w-9 items-center rounded-full border",
            "transition-colors duration-150 motion-reduce:transition-none",
            checked
              ? "border-transparent bg-accent"
              : "border-border-strong bg-subtle",
          )}
        >
          <span
            className={cn(
              "inline-block size-3.5 rounded-full",
              "transition-transform duration-150 motion-reduce:transition-none",
              checked
                ? "translate-x-4.5 bg-accent-fg"
                : "translate-x-0.5 bg-surface",
            )}
          />
        </span>
      </button>
    </div>
  );
}
