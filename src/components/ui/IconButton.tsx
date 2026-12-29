import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "./cn";

export type IconButtonVariant = "secondary" | "ghost" | "danger";
export type IconButtonSize = "sm" | "md";

export interface IconButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "aria-label"> {
  ariaLabel: string;
  icon: ReactNode;
  variant?: IconButtonVariant;
  size?: IconButtonSize;
}

const VARIANT_CLASSES: Record<IconButtonVariant, string> = {
  secondary:
    "bg-surface text-fg-primary border border-border-strong hover:bg-elevated",
  ghost:
    "bg-transparent text-fg-secondary border border-transparent hover:bg-elevated hover:text-fg-primary",
  danger:
    "bg-status-error-bg text-status-error border border-status-error/30 hover:bg-status-error/20",
};

const SIZE_CLASSES: Record<IconButtonSize, string> = {
  sm: "min-h-11 min-w-11 sm:min-h-0 sm:min-w-0 sm:h-8 sm:w-8",
  md: "min-h-11 min-w-11 sm:min-h-0 sm:min-w-0 sm:h-9 sm:w-9",
};

export function IconButton({
  type = "button",
  ariaLabel,
  icon,
  variant = "ghost",
  size = "md",
  disabled = false,
  className,
  ...rest
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={ariaLabel}
      disabled={disabled}
      className={cn(
        "inline-flex items-center justify-center rounded-md select-none",
        "transition-colors duration-150 motion-reduce:transition-none",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
        "disabled:cursor-not-allowed disabled:opacity-50",
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className,
      )}
      {...rest}
    >
      <span aria-hidden="true" className="inline-flex shrink-0 items-center justify-center">
        {icon}
      </span>
    </button>
  );
}
