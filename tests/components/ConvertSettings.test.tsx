import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  ConvertSettings,
  type ConvertSettingsProps,
} from "../../src/components/convert/ConvertSettings";

function renderConvertSettings(overrides: Partial<ConvertSettingsProps> = {}) {
  const props: ConvertSettingsProps = {
    targetFormat: "image/webp",
    onTargetFormatChange: vi.fn(),
    quality: 92,
    onQualityChange: vi.fn(),
    allowAlphaFlatten: false,
    onAllowAlphaFlattenChange: vi.fn(),
    hasAlphaCapableFiles: false,
    hasSameFormatFiles: false,
    allSameFormat: false,
    hasFiles: true,
    isProcessing: false,
    onStart: vi.fn(),
    onStop: vi.fn(),
    ...overrides,
  };

  return { ...render(<ConvertSettings {...props} />), props };
}

describe("ConvertSettings", () => {
  it("renders JPEG, PNG, and WebP target formats and quality slider for lossy formats", async () => {
    const user = userEvent.setup();
    const { props } = renderConvertSettings();

    const select = screen.getByLabelText("Target format");
    expect(select).toHaveValue("image/webp");
    expect(screen.getByRole("option", { name: "WebP" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "JPEG" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "PNG (lossless)" })).toBeInTheDocument();

    const slider = screen.getByLabelText("Quality");
    expect(slider).toHaveValue("92");
    expect(screen.getByText("92%")).toBeInTheDocument();

    fireEvent.change(slider, { target: { value: "85" } });
    expect(props.onQualityChange).toHaveBeenCalledWith(85);

    await user.selectOptions(select, "image/jpeg");
    expect(props.onTargetFormatChange).toHaveBeenCalledWith("image/jpeg");

    expect(
      screen.getByText(/EXIF, ICC profiles, and other metadata may not be preserved/i),
    ).toBeInTheDocument();
  });

  it("hides quality slider for PNG and shows JPEG white-background flattening warning", async () => {
    const user = userEvent.setup();
    const { rerender, props } = renderConvertSettings({
      targetFormat: "image/png",
    });

    expect(screen.queryByLabelText("Quality")).not.toBeInTheDocument();
    expect(screen.getByText(/Lossless PNG conversion/i)).toBeInTheDocument();

    rerender(
      <ConvertSettings
        {...props}
        targetFormat="image/jpeg"
        hasAlphaCapableFiles={true}
      />,
    );

    const toggle = screen.getByRole("switch", {
      name: "Flatten transparency to white",
    });
    expect(toggle).toHaveAccessibleDescription(/solid white background/i);
    await user.click(toggle);
    expect(props.onAllowAlphaFlattenChange).toHaveBeenCalledWith(true);
  });

  it("shows same-format no-op feedback and handles Convert/Stop controls", async () => {
    const user = userEvent.setup();
    const { rerender, props } = renderConvertSettings({
      hasSameFormatFiles: true,
      allSameFormat: true,
    });

    expect(
      screen.getByText(/All queued files are already in the selected format/i),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Convert" })).toBeDisabled();

    rerender(
      <ConvertSettings
        {...props}
        hasSameFormatFiles={false}
        allSameFormat={false}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Convert" }));
    expect(props.onStart).toHaveBeenCalledTimes(1);

    rerender(<ConvertSettings {...props} isProcessing={true} />);
    expect(screen.getByLabelText("Target format")).toBeDisabled();
    const stopBtn = screen.getByRole("button", { name: "Stop" });
    expect(stopBtn).toBeEnabled();
    await user.click(stopBtn);
    expect(props.onStop).toHaveBeenCalledTimes(1);
  });
});
