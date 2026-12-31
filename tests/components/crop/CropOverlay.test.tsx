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

    fireEvent.pointerMove(box, { pointerId: 1, clientX: 250, clientY: 125 });
    expect(props.onChange).toHaveBeenLastCalledWith({
      x: 300,
      y: 50,
      width: 800,
      height: 400,
    });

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

  it("resizes from handles with locked aspect ratio and supports keyboard nudging on all 8 handles", () => {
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

  it("supports keyboard resizing on all 8 handles", () => {
    const onChange = vi.fn();
    renderOverlay({
      crop: { x: 200, y: 100, width: 400, height: 300 },
      aspectPreset: "free",
      onChange,
    });

    const handleCases: Array<[string, string, { x: number; y: number; width: number; height: number }]> = [
      ["Resize crop top-left", "ArrowLeft", { x: 190, y: 100, width: 410, height: 300 }],
      ["Resize crop top", "ArrowUp", { x: 200, y: 90, width: 400, height: 310 }],
      ["Resize crop top-right", "ArrowRight", { x: 200, y: 100, width: 410, height: 300 }],
      ["Resize crop right", "ArrowRight", { x: 200, y: 100, width: 410, height: 300 }],
      ["Resize crop bottom-right", "ArrowDown", { x: 200, y: 100, width: 400, height: 310 }],
      ["Resize crop bottom", "ArrowDown", { x: 200, y: 100, width: 400, height: 310 }],
      ["Resize crop bottom-left", "ArrowLeft", { x: 190, y: 100, width: 410, height: 300 }],
      ["Resize crop left", "ArrowLeft", { x: 190, y: 100, width: 410, height: 300 }],
    ];

    for (const [label, key, expected] of handleCases) {
      onChange.mockClear();
      const handle = screen.getByRole("button", { name: label });
      fireEvent.keyDown(handle, { key, shiftKey: true });
      expect(onChange).toHaveBeenCalledWith(expected);
    }
  });

  it("clears drag state on pointercancel and lostpointercapture without affecting a different active pointer", () => {
    const onChange = vi.fn();
    renderOverlay({ onChange });

    const box = screen.getByTestId("crop-selection-box");
    box.setPointerCapture = vi.fn();
    box.hasPointerCapture = vi.fn().mockReturnValue(true);
    const releaseCapture = vi.fn();
    box.releasePointerCapture = releaseCapture;

    // Start drag with pointer 10
    fireEvent.pointerDown(box, { pointerId: 10, clientX: 200, clientY: 150 });
    // Mismatched pointerId lostpointercapture should NOT cancel pointer 10
    fireEvent.lostPointerCapture(box, { pointerId: 99 });
    fireEvent.pointerMove(box, { pointerId: 10, clientX: 210, clientY: 150 });
    expect(onChange).toHaveBeenCalledTimes(1);

    // Matching lostpointercapture clears drag
    fireEvent.lostPointerCapture(box, { pointerId: 10 });
    onChange.mockClear();
    fireEvent.pointerMove(box, { pointerId: 10, clientX: 230, clientY: 150 });
    expect(onChange).not.toHaveBeenCalled();

    // Pointer cancel on handle also clears drag
    const eHandle = screen.getByRole("button", { name: "Resize crop right" });
    eHandle.setPointerCapture = vi.fn();
    eHandle.hasPointerCapture = vi.fn().mockReturnValue(true);
    eHandle.releasePointerCapture = releaseCapture;

    fireEvent.pointerDown(eHandle, { pointerId: 11, clientX: 300, clientY: 150 });
    fireEvent.pointerCancel(eHandle, { pointerId: 11 });
    onChange.mockClear();
    fireEvent.pointerMove(eHandle, { pointerId: 11, clientX: 320, clientY: 150 });
    expect(onChange).not.toHaveBeenCalled();
  });

  it("handles unmount during active drag and blocks interactions when disabled", () => {
    const onChange = vi.fn();
    const { unmount, rerender } = renderOverlay({ onChange });

    const box = screen.getByTestId("crop-selection-box");
    box.setPointerCapture = vi.fn();
    fireEvent.pointerDown(box, { pointerId: 5, clientX: 200, clientY: 150 });
    expect(() => unmount()).not.toThrow();

    // Re-render disabled and confirm pointer/keyboard events are ignored
    const onChangeDisabled = vi.fn();
    renderOverlay({ disabled: true, onChange: onChangeDisabled });
    const disabledBoxes = screen.getAllByTestId("crop-selection-box");
    const disabledBox = disabledBoxes[disabledBoxes.length - 1];
    fireEvent.pointerDown(disabledBox, { pointerId: 6, clientX: 200, clientY: 150 });
    fireEvent.pointerMove(disabledBox, { pointerId: 6, clientX: 250, clientY: 150 });
    fireEvent.keyDown(disabledBox, { key: "ArrowRight" });
    expect(onChangeDisabled).not.toHaveBeenCalled();
    void rerender;
  });
});
