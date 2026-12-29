import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { Select, type SelectOption } from "../../src/components/ui/Select";

const FORMAT_OPTIONS: SelectOption[] = [
  { value: "original", label: "Keep original" },
  { value: "image/webp", label: "WebP" },
  { value: "image/jpeg", label: "JPEG" },
  { value: "image/avif", label: "AVIF (coming soon)", disabled: true },
];

describe("Select", () => {
  it("renders options including disabled options and associates label/description", () => {
    render(
      <Select
        label="Output format"
        description="Choose format"
        options={FORMAT_OPTIONS}
      />,
    );

    const select = screen.getByLabelText("Output format");
    expect(select).toHaveAccessibleDescription("Choose format");
    expect(screen.getByRole("option", { name: "AVIF (coming soon)" })).toBeDisabled();
  });

  it("supports uncontrolled selection", async () => {
    const user = userEvent.setup();
    render(
      <Select
        label="Format"
        defaultValue="original"
        options={FORMAT_OPTIONS}
      />,
    );

    const select = screen.getByLabelText("Format");
    expect(select).toHaveValue("original");
    await user.selectOptions(select, "image/webp");
    expect(select).toHaveValue("image/webp");
  });

  it("supports controlled selection", async () => {
    const user = userEvent.setup();
    function Controlled() {
      const [format, setFormat] = useState("original");
      return (
        <Select
          label="Format"
          value={format}
          onChange={(e) => setFormat(e.target.value)}
          options={FORMAT_OPTIONS}
        />
      );
    }

    render(<Controlled />);
    const select = screen.getByLabelText("Format");
    await user.selectOptions(select, "image/jpeg");
    expect(select).toHaveValue("image/jpeg");
  });

  it("sets aria-invalid on error and preserves user aria-describedby", () => {
    render(
      <>
        <span id="custom-note">Note</span>
        <Select
          label="Unit"
          options={[{ value: "kb", label: "KB" }]}
          error="Required"
          aria-describedby="custom-note"
        />
      </>,
    );

    const select = screen.getByLabelText("Unit");
    expect(select).toHaveAttribute("aria-invalid", "true");
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Required");
    const ids = (select.getAttribute("aria-describedby") ?? "").split(" ");
    expect(ids).toContain("custom-note");
    expect(ids).toContain(alert.id);
  });
});
