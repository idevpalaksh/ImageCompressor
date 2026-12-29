import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  CompressionSettings,
  type CompressionSettingsProps,
} from "../../src/components/compression/CompressionSettings";

function renderSettings(overrides: Partial<CompressionSettingsProps> = {}) {
  const props: CompressionSettingsProps = {
    mode: "quality",
    onModeChange: vi.fn(),
    outputFormat: "original",
    onOutputFormatChange: vi.fn(),
    quality: 80,
    onQualityChange: vi.fn(),
    targetPreset: "200kb",
    onTargetPresetChange: vi.fn(),
    customTargetValue: "",
    onCustomTargetValueChange: vi.fn(),
    customTargetUnit: "KB",
    onCustomTargetUnitChange: vi.fn(),
    allowAlphaFlatten: false,
    onAllowAlphaFlattenChange: vi.fn(),
    hasAlphaCapableFiles: false,
    hasOnlyPngFiles: false,
    hasFiles: true,
    isProcessing: false,
    onStart: vi.fn(),
    onStop: vi.fn(),
    ...overrides,
  };

  return { ...render(<CompressionSettings {...props} />), props };
}

describe("CompressionSettings", () => {
  it("renders all output format options and fires controlled format updates", async () => {
    const user = userEvent.setup();
    const { props } = renderSettings();

    const select = screen.getByLabelText("Output format");
    expect(select).toHaveValue("original");
    expect(screen.getByRole("option", { name: "Keep original format (default)" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "JPEG" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "PNG (lossless)" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "WebP" })).toBeInTheDocument();

    await user.selectOptions(select, "image/webp");
    expect(props.onOutputFormatChange).toHaveBeenCalledWith("image/webp");
  });

  it("shows quality slider with numeric value for original, JPEG, and WebP", () => {
    const { rerender, props } = renderSettings({ outputFormat: "original", quality: 80 });
    const slider = screen.getByLabelText("Quality");
    expect(slider).toHaveAttribute("min", "1");
    expect(slider).toHaveAttribute("max", "100");
    expect(slider).toHaveValue("80");
    expect(screen.getByText("80%")).toBeInTheDocument();
    expect(slider).toHaveAccessibleDescription(/Applies to JPEG and WebP files\. PNG files use lossless encoding\./i);

    fireEvent.change(slider, { target: { value: "65" } });
    expect(props.onQualityChange).toHaveBeenCalledWith(65);

    rerender(<CompressionSettings {...props} outputFormat="image/jpeg" />);
    expect(screen.getByLabelText("Quality")).toBeInTheDocument();

    rerender(<CompressionSettings {...props} outputFormat="image/webp" />);
    expect(screen.getByLabelText("Quality")).toBeInTheDocument();
  });

  it("hides quality control for explicit PNG and PNG-only original mode", () => {
    const { rerender, props } = renderSettings({ outputFormat: "image/png" });
    expect(screen.queryByLabelText("Quality")).not.toBeInTheDocument();
    expect(screen.getByText(/Quality slider is not applicable/i)).toBeInTheDocument();

    rerender(
      <CompressionSettings
        {...props}
        outputFormat="original"
        hasOnlyPngFiles={true}
      />,
    );
    expect(screen.queryByLabelText("Quality")).not.toBeInTheDocument();
    expect(screen.getByText(/Lossless PNG encoding/i)).toBeInTheDocument();
  });

  it("supports switching to target-size mode with all presets and PNG notice", async () => {
    const user = userEvent.setup();
    const { rerender, props } = renderSettings({ mode: "quality" });

    await user.click(screen.getByRole("button", { name: "Target size" }));
    expect(props.onModeChange).toHaveBeenCalledWith("target-size");

    rerender(<CompressionSettings {...props} mode="target-size" />);
    const presetSelect = screen.getByLabelText("Target size");
    expect(presetSelect).toHaveValue("200kb");
    expect(screen.getByRole("option", { name: "50 KB" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "100 KB" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "200 KB" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "500 KB" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Custom" })).toBeInTheDocument();

    await user.selectOptions(presetSelect, "100kb");
    expect(props.onTargetPresetChange).toHaveBeenCalledWith("100kb");

    rerender(
      <CompressionSettings
        {...props}
        mode="target-size"
        outputFormat="image/png"
      />,
    );
    expect(
      screen.getByText(/cannot adjust quality to hit a target size/i),
    ).toBeInTheDocument();
  });

  it("validates custom target input and disables Compress when invalid", async () => {
    const user = userEvent.setup();
    const { rerender, props } = renderSettings({
      mode: "target-size",
      targetPreset: "custom",
      customTargetValue: "",
      customTargetUnit: "KB",
    });

    // Empty custom target disables Compress
    expect(screen.getByRole("button", { name: "Compress" })).toBeDisabled();

    // Typing invalid value shows inline error and keeps Compress disabled
    rerender(
      <CompressionSettings
        {...props}
        mode="target-size"
        targetPreset="custom"
        customTargetValue="2"
        customTargetUnit="KB"
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(/at least 5 KB/i);
    expect(screen.getByRole("button", { name: "Compress" })).toBeDisabled();

    // Valid custom input enables Compress
    rerender(
      <CompressionSettings
        {...props}
        mode="target-size"
        targetPreset="custom"
        customTargetValue="150"
        customTargetUnit="KB"
      />,
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Compress" })).toBeEnabled();

    await user.selectOptions(screen.getByLabelText("Unit"), "MB");
    expect(props.onCustomTargetUnitChange).toHaveBeenCalledWith("MB");
  });

  it("shows transparency flattening toggle only when JPEG is selected with alpha-capable files", async () => {
    const user = userEvent.setup();
    const { rerender, props } = renderSettings({
      outputFormat: "original",
      hasAlphaCapableFiles: true,
    });
    expect(screen.queryByRole("switch", { name: "Flatten transparency to white" })).not.toBeInTheDocument();

    rerender(
      <CompressionSettings
        {...props}
        outputFormat="image/jpeg"
        hasAlphaCapableFiles={false}
      />,
    );
    expect(screen.queryByRole("switch", { name: "Flatten transparency to white" })).not.toBeInTheDocument();

    rerender(
      <CompressionSettings
        {...props}
        outputFormat="image/jpeg"
        hasAlphaCapableFiles={true}
        allowAlphaFlatten={false}
      />,
    );
    const toggle = screen.getByRole("switch", { name: "Flatten transparency to white" });
    expect(toggle).toHaveAttribute("aria-checked", "false");
    expect(toggle).toHaveAccessibleDescription(/filled with white/i);

    await user.click(toggle);
    expect(props.onAllowAlphaFlattenChange).toHaveBeenCalledWith(true);
  });

  it("handles Compress/Stop actions and disables settings during processing", async () => {
    const user = userEvent.setup();
    const { rerender, props } = renderSettings({ hasFiles: false, isProcessing: false });

    const compressBtn = screen.getByRole("button", { name: "Compress" });
    expect(compressBtn).toBeDisabled();

    rerender(<CompressionSettings {...props} hasFiles={true} isProcessing={false} />);
    await user.click(screen.getByRole("button", { name: "Compress" }));
    expect(props.onStart).toHaveBeenCalledTimes(1);

    rerender(
      <CompressionSettings
        {...props}
        mode="target-size"
        targetPreset="custom"
        customTargetValue="150"
        outputFormat="image/jpeg"
        hasAlphaCapableFiles={true}
        hasFiles={true}
        isProcessing={true}
      />,
    );

    expect(screen.getByRole("button", { name: "Quality" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Target size" })).toBeDisabled();
    expect(screen.getByLabelText("Output format")).toBeDisabled();
    expect(screen.getByLabelText("Target size")).toBeDisabled();
    expect(screen.getByLabelText("Custom target size")).toBeDisabled();
    expect(screen.getByLabelText("Unit")).toBeDisabled();
    expect(screen.getByRole("switch", { name: "Flatten transparency to white" })).toBeDisabled();

    const stopBtn = screen.getByRole("button", { name: "Stop" });
    expect(stopBtn).toBeEnabled();
    await user.click(stopBtn);
    expect(props.onStop).toHaveBeenCalledTimes(1);
  });
});
