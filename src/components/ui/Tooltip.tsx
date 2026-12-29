import {
  cloneElement,
  useId,
  useState,
  type FocusEvent,
  type HTMLAttributes,
  type KeyboardEvent,
  type MouseEvent,
  type ReactElement,
} from "react";

export interface TooltipProps {
  content: string;
  children: ReactElement<HTMLAttributes<HTMLElement>>;
}

export function Tooltip({ content, children }: TooltipProps) {
  const [open, setOpen] = useState(false);
  const tooltipId = useId();

  const existingDescribedBy = children.props["aria-describedby"];
  const mergedDescribedBy =
    [existingDescribedBy, open ? tooltipId : undefined]
      .filter(Boolean)
      .join(" ") || undefined;

  const trigger = cloneElement(children, {
    "aria-describedby": mergedDescribedBy,
    onMouseEnter: (event: MouseEvent<HTMLElement>) => {
      children.props.onMouseEnter?.(event);
      setOpen(true);
    },
    onMouseLeave: (event: MouseEvent<HTMLElement>) => {
      children.props.onMouseLeave?.(event);
      setOpen(false);
    },
    onFocus: (event: FocusEvent<HTMLElement>) => {
      children.props.onFocus?.(event);
      setOpen(true);
    },
    onBlur: (event: FocusEvent<HTMLElement>) => {
      children.props.onBlur?.(event);
      setOpen(false);
    },
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      children.props.onKeyDown?.(event);
      if (event.key === "Escape") {
        setOpen(false);
      }
    },
  });

  return (
    <span className="relative inline-flex">
      {trigger}
      {open ? (
        <span
          id={tooltipId}
          role="tooltip"
          className="pointer-events-none absolute bottom-full left-1/2 z-50 mb-2 -translate-x-1/2 rounded-md border border-border-subtle bg-elevated px-2.5 py-1.5 text-xs font-medium whitespace-nowrap text-fg-primary shadow-md motion-reduce:transition-none"
        >
          {content}
        </span>
      ) : null}
    </span>
  );
}
