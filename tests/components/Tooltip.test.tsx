import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Tooltip } from "../../src/components/ui/Tooltip";

describe("Tooltip", () => {
  it("shows on hover and focus, hides on blur/unhover/Escape, and links via aria-describedby", async () => {
    const user = userEvent.setup();

    render(
      <Tooltip content="Reduces file size">
        <button type="button">Quality</button>
      </Tooltip>,
    );

    const trigger = screen.getByRole("button", { name: "Quality" });
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    expect(trigger).not.toHaveAttribute("aria-describedby");

    await user.hover(trigger);
    const tooltip = screen.getByRole("tooltip");
    expect(tooltip).toHaveTextContent("Reduces file size");
    expect(trigger).toHaveAttribute("aria-describedby", tooltip.id);

    await user.unhover(trigger);
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    expect(trigger).not.toHaveAttribute("aria-describedby");

    await user.tab();
    expect(trigger).toHaveFocus();
    expect(screen.getByRole("tooltip")).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("preserves existing aria-describedby and existing child event handlers", async () => {
    const user = userEvent.setup();
    const onMouseEnter = vi.fn();
    const onMouseLeave = vi.fn();
    const onFocus = vi.fn();
    const onBlur = vi.fn();
    const onKeyDown = vi.fn();

    render(
      <>
        <span id="existing-desc">Existing description</span>
        <Tooltip content="Extra tip">
          <button
            type="button"
            aria-describedby="existing-desc"
            onMouseEnter={onMouseEnter}
            onMouseLeave={onMouseLeave}
            onFocus={onFocus}
            onBlur={onBlur}
            onKeyDown={onKeyDown}
          >
            Info
          </button>
        </Tooltip>
      </>,
    );

    const trigger = screen.getByRole("button", { name: "Info" });
    expect(trigger).toHaveAttribute("aria-describedby", "existing-desc");

    await user.hover(trigger);
    expect(onMouseEnter).toHaveBeenCalledTimes(1);

    const tooltip = screen.getByRole("tooltip");
    const ids = (trigger.getAttribute("aria-describedby") ?? "").split(" ");
    expect(ids).toContain("existing-desc");
    expect(ids).toContain(tooltip.id);

    await user.unhover(trigger);
    expect(onMouseLeave).toHaveBeenCalledTimes(1);

    trigger.focus();
    expect(onFocus).toHaveBeenCalledTimes(1);

    await user.keyboard("{Escape}");
    expect(onKeyDown).toHaveBeenCalledTimes(1);

    trigger.blur();
    expect(onBlur).toHaveBeenCalledTimes(1);
  });
});
