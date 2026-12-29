import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Toggle } from "../../src/components/ui/Toggle";

describe("Toggle", () => {
  it("renders switch role with aria-checked, accessible name, and description", () => {
    render(
      <Toggle
        label="Maintain aspect ratio"
        description="Lock proportions when resizing"
        checked={true}
        onChange={vi.fn()}
      />,
    );

    const toggle = screen.getByRole("switch", { name: "Maintain aspect ratio" });
    expect(toggle).toHaveAttribute("aria-checked", "true");
    expect(toggle).toHaveAccessibleDescription("Lock proportions when resizing");
  });

  it("toggles on click and keyboard Space/Enter", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(
      <Toggle
        label="Enable resize"
        checked={false}
        onChange={onChange}
      />,
    );

    const toggle = screen.getByRole("switch", { name: "Enable resize" });
    await user.click(toggle);
    expect(onChange).toHaveBeenLastCalledWith(true);

    toggle.focus();
    await user.keyboard(" ");
    expect(onChange).toHaveBeenLastCalledWith(true);

    await user.keyboard("{Enter}");
    expect(onChange).toHaveBeenCalledTimes(3);
  });

  it("prevents interaction when disabled", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(
      <Toggle
        label="Strip metadata"
        checked={true}
        disabled
        onChange={onChange}
      />,
    );

    const toggle = screen.getByRole("switch", { name: "Strip metadata" });
    expect(toggle).toBeDisabled();
    await user.click(toggle);
    expect(onChange).not.toHaveBeenCalled();
  });
});
