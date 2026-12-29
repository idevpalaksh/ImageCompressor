import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  ResizeSettings,
  type ResizeSettingsProps,
} from "../../src/components/resize/ResizeSettings";

function renderResizeSettings(overrides: Partial<ResizeSettingsProps> = {}) {
  const props: ResizeSettingsProps = {
    resizeMode: "dimensions",
    onResizeModeChange: vi.fn(),
    widthInput: "1280",
    onWidthInputChange: vi.fn(),
    heightInput: "",
    onHeightInputChange: vi.fn(),
    maintainAspectRatio: true,
    onMaintainAspectRatioChange: vi.fn(),
    percentageInput: "50",
    onPercentageInputChange: vi.fn(),
    maxWidthInput: "1920",
    onMaxWidthInputChange: vi.fn(),
    maxHeightInput: "1080",
    onMaxHeightInputChange: vi.fn(),
    preset: "full-hd",
    onPresetChange: vi.fn(),
    allowUpscale: false,
    onAllowUpscaleChange: vi.fn(),
    outputFormat: "original",
    onOutputFormatChange: vi.fn(),
    allowAlphaFlatten: false,
    onAllowAlphaFlattenChange: vi.fn(),
    hasAlphaCapableFiles: false,
    hasFiles: true,
    isProcessing: false,
    onStart: vi.fn(),
    onStop: vi.fn(),
    ...overrides,
  };

  return { ...render(<ResizeSettings {...props} />), props };
}

describe("ResizeSettings", () => {
  it("renders dimensions mode with aspect lock and validates required inputs", async () => {
    const user = userEvent.setup();
    const { rerender, props } = renderResizeSettings({
      widthInput: "",
      heightInput: "",
      maintainAspectRatio: true,
    });

    expect(screen.getByRole("button", { name: "Resize" })).toBeDisabled();
    const lock = screen.getByRole("switch", { name: "Maintain aspect ratio" });
    expect(lock).toHaveAttribute("aria-checked", "true");

    await user.click(lock);
    expect(props.onMaintainAspectRatioChange).toHaveBeenCalledWith(false);

    rerender(
      <ResizeSettings
        {...props}
        widthInput="1280"
        heightInput=""
        maintainAspectRatio={false}
      />,
    );
    expect(screen.getByRole("button", { name: "Resize" })).toBeDisabled();

    rerender(
      <ResizeSettings
        {...props}
        widthInput="1280"
        heightInput="720"
        maintainAspectRatio={false}
      />,
    );
    expect(screen.getByRole("button", { name: "Resize" })).toBeEnabled();
  });

  it("supports percentage, fit, and preset modes with explicit upscale toggle", async () => {
    const user = userEvent.setup();
    const { rerender, props } = renderResizeSettings();

    await user.click(screen.getByRole("button", { name: "Percentage" }));
    expect(props.onResizeModeChange).toHaveBeenCalledWith("percentage");

    rerender(
      <ResizeSettings {...props} resizeMode="percentage" percentageInput="0" />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(/between 1 and 1000/i);
    expect(screen.getByRole("button", { name: "Resize" })).toBeDisabled();

    rerender(<ResizeSettings {...props} resizeMode="preset" preset="full-hd" />);
    const upscale = screen.getByRole("switch", { name: "Allow upscaling" });
    expect(upscale).toHaveAttribute("aria-checked", "false");
    await user.click(upscale);
    expect(props.onAllowUpscaleChange).toHaveBeenCalledWith(true);

    await user.selectOptions(screen.getByLabelText("Dimension preset"), "hd");
    expect(props.onPresetChange).toHaveBeenCalledWith("hd");
  });

  it("disables controls during processing and exposes Stop action", async () => {
    const user = userEvent.setup();
    const { props } = renderResizeSettings({ isProcessing: true });

    expect(screen.getByRole("button", { name: "Dimensions" })).toBeDisabled();
    expect(screen.getByLabelText("Width (px)")).toBeDisabled();
    expect(screen.getByLabelText("Output format")).toBeDisabled();

    const stopBtn = screen.getByRole("button", { name: "Stop" });
    expect(stopBtn).toBeEnabled();
    await user.click(stopBtn);
    expect(props.onStop).toHaveBeenCalledTimes(1);
  });
});
