import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  CropOverlay,
  type CropOverlayProps,
} from "../../../src/components/crop/CropOverlay";

function renderOverlay(overrides: Partial<CropOverlayProps> = {}) {
  const props: CropOverlayProps = {
    crop: { x: 200, y: 100, width: 800, height: 400 },
    sourceDimensions: { width: 1600, height: 800 },
    previewBox: { left: 40, top: 20, width: 800, height: 400 },
    aspectPreset: "free",
    onChange: vi.fn(),
    ...overrides,
  };

  return { ...render(<CropOverlay {...props} />), props };
}

describe("CropOverlay", () => {
  it("renders safely and returns null when previewBox or sourceDimensions are invalid", () => {
    const { container: c1 } = renderOverlay({
      previewBox: { left: 0, top: 0, width: 0, height: 0 },
    });
    expect(c1.firstChild).toBeNull();

    const { container: c2 } = renderOverlay({
      sourceDimensions: { width: 0, height: 800 },
    });
    expect(c2.firstChild).toBeNull();
  });

  it("maps crop coordinates into letterboxed preview CSS coordinates and supports all 8 handles", () => {
    renderOverlay();

    const box = screen.getByTestId("crop-selection-box");
    // previewBox is 800x400 for 1600x800 source (0.5x scale) with offset (40, 20)
    expect(box).toHaveStyle({
      left: "140px",
      top: "70px",
      width: "400px",
      height: "200px",
    });

    const handles = [
      "Resize crop top-left",
      "Resize crop top",
      "Resize crop top-right",
      "Resize crop right",
      "Resize crop bottom-right",
      "Resize crop bottom",
      "Resize crop bottom-left",
      "Resize crop left",
    ];
    for (const label of handles) {
      expect(screen.getByRole("button", { name: label })).toBeInTheDocument();
    }
  });

  it("moves crop selection via pointer drag with pointer capture and clamps to image bounds", () => {
    const setCapture = vi.fn();
    const releaseCapture = vi.fn();
    const { props } = renderOverlay();

    const box = screen.getByTestId("crop-selection-box");
    box.setPointerCapture = setCapture;
    box.hasPointerCapture = vi.fn().mockReturnValue(true);
    box.releasePointerCapture = releaseCapture;

    fireEvent.pointerDown(box, { pointerId: 1, clientX: 200, clientY: 150 });
    expect(setCapture).toHaveBeenCalledWith(1);

    // Move +50 CSS px right, -25 CSS px up => +100 natural px right, -50 natural px up
    fireEvent.pointerMove(box, { pointerId: 1, clientX: 250, clientY: 125 });
    expect(props.onChange).toHaveBeenLastCalledWith({
      x: 300,
      y: 50,
      width: 800,
      height: 400,
    });

    // Move far right => clamped to max x = 1600 - 800 = 800
    fireEvent.pointerMove(box, { pointerId: 1, clientX: 1200, clientY: 125 });
    expect(props.onChange).toHaveBeenLastCalledWith({
      x: 800,
      y: 50,
      width: 800,
      height: 400,
    });

    fireEvent.pointerUp(box, { pointerId: 1 });
    expect(releaseCapture).toHaveBeenCalledWith(1);
  });

  it("resizes from handles with locked aspect ratio and supports keyboard nudging", () => {
    const { props } = renderOverlay({
      crop: { x: 200, y: 100, width: 400, height: 400 },
      aspectPreset: "1:1",
    });

    const seHandle = screen.getByRole("button", { name: "Resize crop bottom-right" });
    seHandle.setPointerCapture = vi.fn();
    seHandle.hasPointerCapture = vi.fn().mockReturnValue(true);
    seHandle.releasePointerCapture = vi.fn();

    fireEvent.pointerDown(seHandle, { pointerId: 2, clientX: 300, clientY: 250 });
    fireEvent.pointerMove(seHandle, { pointerId: 2, clientX: 350, clientY: 250 });
    expect(props.onChange).toHaveBeenLastCalledWith({
      x: 200,
      y: 100,
      width: 500,
      height: 500,
    });
    fireEvent.pointerUp(seHandle, { pointerId: 2 });

    // Keyboard nudge on selection box (Shift+ArrowRight => +10px)
    const box = screen.getByTestId("crop-selection-box");
    fireEvent.keyDown(box, { key: "ArrowRight", shiftKey: true });
    expect(props.onChange).toHaveBeenLastCalledWith({
      x: 210,
      y: 100,
      width: 400,
      height: 400,
    });
  });
});
