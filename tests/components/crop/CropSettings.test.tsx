import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  CropSettings,
  type CropSettingsProps,
} from "../../../src/components/crop/CropSettings";

function renderCropSettings(overrides: Partial<CropSettingsProps> = {}) {
  const props: CropSettingsProps = {
    crop: { x: 100, y: 50, width: 800, height: 600 },
    sourceDimensions: { width: 1600, height: 900 },
    aspectPreset: "free",
    onAspectPresetChange: vi.fn(),
    onCropChange: vi.fn(),
    outputFormat: "original",
    onOutputFormatChange: vi.fn(),
    quality: 80,
    onQualityChange: vi.fn(),
    allowAlphaFlatten: false,
    onAllowAlphaFlattenChange: vi.fn(),
    hasAlphaCapableFiles: false,
    hasOnlyPngFiles: false,
    disabled: false,
    onReset: vi.fn(),
    onCancel: vi.fn(),
    ...overrides,
  };

  return { ...render(<CropSettings {...props} />), props };
}

describe("CropSettings", () => {
  it("renders all aspect ratio presets and fires aspect changes", async () => {
    const user = userEvent.setup();
    const { props } = renderCropSettings();

    const aspectSelect = screen.getByLabelText("Aspect ratio");
    for (const label of [
      "Free",
      "Original",
      "1:1 (Square)",
      "4:3",
      "3:2",
      "16:9",
      "9:16",
    ]) {
      expect(screen.getByRole("option", { name: label })).toBeInTheDocument();
    }

    await user.selectOptions(aspectSelect, "1:1");
    expect(props.onAspectPresetChange).toHaveBeenCalledWith("1:1");

    await user.selectOptions(aspectSelect, "original");
    expect(props.onAspectPresetChange).toHaveBeenCalledWith("original");
  });

  it("allows clearing draft inputs while typing and commits valid values on blur or Enter", () => {
    const { props } = renderCropSettings({ aspectPreset: "free" });
    const xInput = screen.getByLabelText("X (px)") as HTMLInputElement;

    // Clearing temporarily does not snap back or emit
    fireEvent.change(xInput, { target: { value: "" } });
    expect(xInput.value).toBe("");
    expect(props.onCropChange).not.toHaveBeenCalled();

    // Entering valid out-of-bounds X clamps on blur (max x for 800 in 1600 = 800)
    fireEvent.change(xInput, { target: { value: "1200" } });
    fireEvent.blur(xInput);
    expect(props.onCropChange).toHaveBeenLastCalledWith({
      x: 800,
      y: 50,
      width: 800,
      height: 600,
    });

    // Y boundary commit on Enter (max y for 600 in 900 = 300)
    const yInput = screen.getByLabelText("Y (px)") as HTMLInputElement;
    fireEvent.change(yInput, { target: { value: "500" } });
    fireEvent.keyDown(yInput, { key: "Enter" });
    expect(props.onCropChange).toHaveBeenLastCalledWith({
      x: 100,
      y: 300,
      width: 800,
      height: 600,
    });
  });

  it("rejects zero, negative, decimal, and empty inputs safely on blur", () => {
    const { props } = renderCropSettings({ aspectPreset: "free" });
    const widthInput = screen.getByLabelText("Width (px)") as HTMLInputElement;
    const xInput = screen.getByLabelText("X (px)") as HTMLInputElement;

    for (const badVal of ["0", "-10", "12.5", ""]) {
      fireEvent.change(widthInput, { target: { value: badVal } });
      fireEvent.blur(widthInput);
      expect(props.onCropChange).not.toHaveBeenCalled();
      expect(widthInput.value).toBe("800");
    }

    fireEvent.change(xInput, { target: { value: "-5" } });
    fireEvent.blur(xInput);
    expect(props.onCropChange).not.toHaveBeenCalled();
    expect(xInput.value).toBe("100");
  });

  it("preserves locked aspect ratio when editing width or height at source boundaries", () => {
    const onCropChange = vi.fn();
    const { rerender, props } = renderCropSettings({
      aspectPreset: "1:1",
      crop: { x: 100, y: 50, width: 400, height: 400 },
      sourceDimensions: { width: 1600, height: 900 },
      onCropChange,
    });

    // Requesting width 1600 on 1600x900 with 1:1 must clamp to 900x900, not 1600x900
    const widthInput = screen.getByLabelText("Width (px)");
    fireEvent.change(widthInput, { target: { value: "1600" } });
    fireEvent.blur(widthInput);
    expect(onCropChange).toHaveBeenLastCalledWith({
      x: 100,
      y: 0,
      width: 900,
      height: 900,
    });

    // Requesting height 1200 on 1600x900 with 16:9 must fit inside 1600x900
    onCropChange.mockClear();
    rerender(
      <CropSettings
        {...props}
        aspectPreset="16:9"
        crop={{ x: 0, y: 0, width: 800, height: 450 }}
        onCropChange={onCropChange}
      />,
    );
    const heightInput = screen.getByLabelText("Height (px)");
    fireEvent.change(heightInput, { target: { value: "1200" } });
    fireEvent.blur(heightInput);
    expect(onCropChange).toHaveBeenLastCalledWith({
      x: 0,
      y: 0,
      width: 1600,
      height: 900,
    });

    // External crop prop change synchronizes input drafts
    rerender(
      <CropSettings
        {...props}
        crop={{ x: 25, y: 40, width: 320, height: 180 }}
      />,
    );
    expect((screen.getByLabelText("X (px)") as HTMLInputElement).value).toBe("25");
    expect((screen.getByLabelText("Height (px)") as HTMLInputElement).value).toBe("180");
  });

  it("handles output format, PNG-only quality hiding, JPEG transparency, Reset, and Cancel", async () => {
    const user = userEvent.setup();
    const { rerender, props } = renderCropSettings({
      outputFormat: "original",
      hasOnlyPngFiles: true,
      hasAlphaCapableFiles: true,
    });

    // Original + PNG-only hides quality slider and JPEG transparency toggle
    expect(screen.queryByLabelText("Quality")).not.toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: "Flatten transparency to white" })).not.toBeInTheDocument();
    expect(screen.getByText(/Lossless PNG encoding/i)).toBeInTheDocument();

    rerender(
      <CropSettings
        {...props}
        outputFormat="image/jpeg"
        hasOnlyPngFiles={false}
        hasAlphaCapableFiles={true}
      />,
    );
    expect(screen.getByLabelText("Quality")).toHaveValue("80");
    const toggle = screen.getByRole("switch", {
      name: "Flatten transparency to white",
    });
    await user.click(toggle);
    expect(props.onAllowAlphaFlattenChange).toHaveBeenCalledWith(true);

    await user.click(screen.getByRole("button", { name: "Reset crop" }));
    expect(props.onReset).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(props.onCancel).toHaveBeenCalledTimes(1);
  });

  it("renders Apply Crop when idle, Stop when processing, and disables controls appropriately", async () => {
    const user = userEvent.setup();
    const onStart = vi.fn();
    const onStop = vi.fn();

    const { rerender, props } = renderCropSettings({
      hasFiles: false,
      isProcessing: false,
      onStart,
      onStop,
    });

    const applyBtn = screen.getByRole("button", { name: "Apply Crop" });
    expect(applyBtn).toBeDisabled();

    rerender(
      <CropSettings
        {...props}
        hasFiles={true}
        isProcessing={false}
        onStart={onStart}
        onStop={onStop}
      />,
    );
    expect(screen.getByRole("button", { name: "Apply Crop" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Apply Crop" }));
    expect(onStart).toHaveBeenCalledTimes(1);

    rerender(
      <CropSettings
        {...props}
        hasFiles={true}
        isProcessing={true}
        onStart={onStart}
        onStop={onStop}
      />,
    );
    expect(screen.queryByRole("button", { name: "Apply Crop" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Aspect ratio")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Reset crop" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();

    const stopBtn = screen.getByRole("button", { name: "Stop" });
    expect(stopBtn).toBeEnabled();
    await user.click(stopBtn);
    expect(onStop).toHaveBeenCalledTimes(1);
  });
});
