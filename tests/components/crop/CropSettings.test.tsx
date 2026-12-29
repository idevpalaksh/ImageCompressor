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
  });

  it("clamps numeric X/Y/Width/Height edits and preserves aspect ratio when locked", () => {
    const { rerender, props } = renderCropSettings({ aspectPreset: "free" });

    fireEvent.change(screen.getByLabelText("X (px)"), { target: { value: "1200" } });
    // Max x for width 800 in 1600 source is 800
    expect(props.onCropChange).toHaveBeenLastCalledWith({
      x: 800,
      y: 50,
      width: 800,
      height: 600,
    });

    // Zero or negative width is ignored (does not emit invalid crop)
    props.onCropChange = vi.fn();
    rerender(<CropSettings {...props} aspectPreset="1:1" crop={{ x: 100, y: 50, width: 400, height: 400 }} />);
    fireEvent.change(screen.getByLabelText("Width (px)"), { target: { value: "0" } });
    expect(props.onCropChange).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Width (px)"), { target: { value: "500" } });
    expect(props.onCropChange).toHaveBeenLastCalledWith({
      x: 100,
      y: 50,
      width: 500,
      height: 500,
    });
  });

  it("handles output format, quality visibility, JPEG transparency flattening, Reset, and Cancel", async () => {
    const user = userEvent.setup();
    const { rerender, props } = renderCropSettings({
      outputFormat: "image/png",
      hasAlphaCapableFiles: true,
    });

    expect(screen.queryByLabelText("Quality")).not.toBeInTheDocument();
    expect(screen.getByText(/Lossless PNG encoding/i)).toBeInTheDocument();

    rerender(
      <CropSettings
        {...props}
        outputFormat="image/jpeg"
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
});
