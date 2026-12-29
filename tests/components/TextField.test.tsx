import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { TextField } from "../../src/components/ui/TextField";

describe("TextField", () => {
  it("associates label and description via accessible name and description", () => {
    render(
      <TextField
        label="Target size"
        description="Enter desired size in KB"
        placeholder="200"
      />,
    );

    const input = screen.getByLabelText("Target size");
    expect(input).toHaveAccessibleDescription("Enter desired size in KB");
    expect(input).not.toHaveAttribute("aria-invalid");
  });

  it("supports uncontrolled input", async () => {
    const user = userEvent.setup();
    render(<TextField label="Width" defaultValue="800" />);

    const input = screen.getByLabelText("Width");
    expect(input).toHaveValue("800");
    await user.clear(input);
    await user.type(input, "1200");
    expect(input).toHaveValue("1200");
  });

  it("supports controlled input", async () => {
    const user = userEvent.setup();
    function Controlled() {
      const [value, setValue] = useState("100");
      return (
        <TextField
          label="Max KB"
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
      );
    }

    render(<Controlled />);
    const input = screen.getByLabelText("Max KB");
    await user.clear(input);
    await user.type(input, "250");
    expect(input).toHaveValue("250");
  });

  it("sets aria-invalid, renders role='alert', and preserves user aria-describedby", () => {
    render(
      <>
        <span id="ext-hint">External hint</span>
        <TextField
          label="Quality"
          description="1 to 100"
          error="Value must be positive"
          aria-describedby="ext-hint"
        />
      </>,
    );

    const input = screen.getByLabelText("Quality");
    expect(input).toHaveAttribute("aria-invalid", "true");
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Value must be positive");

    const describedByIds = (input.getAttribute("aria-describedby") ?? "").split(" ");
    expect(describedByIds).toContain("ext-hint");
    expect(describedByIds).toContain(alert.id);
    expect(describedByIds).toContain(screen.getByText("1 to 100").id);
  });

  it("supports disabled state", () => {
    render(<TextField label="Height" disabled />);
    expect(screen.getByLabelText("Height")).toBeDisabled();
  });
});
