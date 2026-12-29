import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { PresetBar } from "../../src/components/presets/PresetBar";
import { BUILT_IN_PRESETS } from "../../src/engine/presets/builtInPresets";

describe("PresetBar", () => {
  it("renders all six presets with aria-pressed state and triggers selection and reset", async () => {
    const user = userEvent.setup();
    const onSelectPreset = vi.fn();
    const onReset = vi.fn();

    render(
      <PresetBar
        presets={BUILT_IN_PRESETS}
        activePresetId="web-optimized"
        onSelectPreset={onSelectPreset}
        onReset={onReset}
      />,
    );

    const webBtn = screen.getByRole("button", { name: "Web Optimized" });
    const fullHdBtn = screen.getByRole("button", { name: "Full HD Resize" });
    expect(webBtn).toHaveAttribute("aria-pressed", "true");
    expect(fullHdBtn).toHaveAttribute("aria-pressed", "false");

    await user.click(fullHdBtn);
    expect(onSelectPreset).toHaveBeenCalledWith(
      expect.objectContaining({ id: "full-hd-resize" }),
    );

    await user.click(screen.getByRole("button", { name: "Reset" }));
    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it("disables all preset buttons and Reset during active processing", () => {
    render(
      <PresetBar
        presets={BUILT_IN_PRESETS}
        activePresetId={null}
        disabled={true}
        onSelectPreset={vi.fn()}
        onReset={vi.fn()}
      />,
    );

    for (const preset of BUILT_IN_PRESETS) {
      expect(screen.getByRole("button", { name: preset.name })).toBeDisabled();
    }
    expect(screen.getByRole("button", { name: "Reset" })).toBeDisabled();
  });
});
