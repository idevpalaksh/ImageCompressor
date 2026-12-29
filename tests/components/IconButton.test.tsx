import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { IconButton } from "../../src/components/ui/IconButton";

describe("IconButton", () => {
  it("exposes ariaLabel as the accessible button name and defaults to type='button'", () => {
    render(
      <IconButton
        ariaLabel="Remove image"
        icon={<svg data-testid="trash-icon" />}
      />,
    );

    const button = screen.getByRole("button", { name: "Remove image" });
    expect(button).toHaveAttribute("type", "button");
    expect(screen.getByTestId("trash-icon").parentElement).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });

  it("supports secondary, ghost, and danger variants", () => {
    const { rerender } = render(
      <IconButton ariaLabel="Close" variant="secondary" icon={<span />} />,
    );
    expect(screen.getByRole("button", { name: "Close" }).className).toContain("bg-surface");

    rerender(<IconButton ariaLabel="Close" variant="ghost" icon={<span />} />);
    expect(screen.getByRole("button", { name: "Close" }).className).toContain("bg-transparent");

    rerender(<IconButton ariaLabel="Close" variant="danger" icon={<span />} />);
    expect(screen.getByRole("button", { name: "Close" }).className).toContain("text-status-error");
  });

  it("invokes onClick when enabled and blocks when disabled", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();

    const { rerender } = render(
      <IconButton ariaLabel="Delete" icon={<span />} onClick={onClick} />,
    );

    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(onClick).toHaveBeenCalledTimes(1);

    rerender(
      <IconButton ariaLabel="Delete" disabled icon={<span />} onClick={onClick} />,
    );
    const disabledBtn = screen.getByRole("button", { name: "Delete" });
    expect(disabledBtn).toBeDisabled();
    await user.click(disabledBtn);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
