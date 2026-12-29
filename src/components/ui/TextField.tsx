import { useId, type InputHTMLAttributes } from "react";
import { cn } from "./cn";

export interface TextFieldProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "size"> {
  label: string;
  description?: string;
  error?: string;
}

export function TextField({
  id,
  label,
  description,
  error,
  disabled = false,
  className,
  "aria-describedby": ariaDescribedBy,
  ...rest
}: TextFieldProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const descriptionId = `${inputId}-description`;
  const errorId = `${inputId}-error`;

  const describedBy =
    [
      ariaDescribedBy,
      description ? descriptionId : undefined,
      error ? errorId : undefined,
    ]
      .filter(Boolean)
      .join(" ") || undefined;

  return (
    <div className="flex flex-col gap-1.5">
      <label
        htmlFor={inputId}
        className="text-sm font-medium text-fg-primary"
      >
        {label}
      </label>

      {description ? (
        <p id={descriptionId} className="text-xs text-fg-muted">
          {description}
        </p>
      ) : null}

      <input
        id={inputId}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={cn(
          "min-h-11 sm:min-h-0 sm:h-9 w-full rounded-md border bg-surface px-3 text-sm text-fg-primary tabular-nums",
          "placeholder:text-fg-muted",
          "transition-colors duration-150 motion-reduce:transition-none",
          "focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
          error
            ? "border-status-error focus:border-status-error"
            : "border-border-subtle hover:border-border-strong focus:border-accent",
          "disabled:cursor-not-allowed disabled:bg-elevated disabled:opacity-60",
          className,
        )}
        {...rest}
      />

      {error ? (
        <p id={errorId} role="alert" className="text-xs font-medium text-status-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}
