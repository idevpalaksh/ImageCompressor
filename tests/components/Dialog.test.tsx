import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Dialog } from "../../src/components/ui/Dialog";

describe("Dialog (jsdom React lifecycle)", () => {
  it("calls showModal when opened, avoids duplicate calls, and calls close when closed", () => {
    const showModalSpy = vi.spyOn(HTMLDialogElement.prototype, "showModal");
    const closeSpy = vi.spyOn(HTMLDialogElement.prototype, "close");

    const { rerender } = render(
      <Dialog open={false} onClose={vi.fn()} title="Preview" description="Compare images">
        <p>Body content</p>
      </Dialog>,
    );

    expect(showModalSpy).not.toHaveBeenCalled();

    rerender(
      <Dialog open={true} onClose={vi.fn()} title="Preview" description="Compare images">
        <p>Body content</p>
      </Dialog>,
    );
    expect(showModalSpy).toHaveBeenCalledTimes(1);

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAccessibleName("Preview");
    expect(dialog).toHaveAccessibleDescription("Compare images");

    // Re-rendering while already open should not invoke showModal again
    rerender(
      <Dialog open={true} onClose={vi.fn()} title="Preview" description="Compare images">
        <p>Updated content</p>
      </Dialog>,
    );
    expect(showModalSpy).toHaveBeenCalledTimes(1);

    rerender(
      <Dialog open={false} onClose={vi.fn()} title="Preview" description="Compare images">
        <p>Updated content</p>
      </Dialog>,
    );
    expect(closeSpy).toHaveBeenCalled();
  });

  it("handles cancel event, close button, and backdrop vs content clicks", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    render(
      <Dialog open={true} onClose={onClose} title="Preview">
        <button type="button">Inner action</button>
      </Dialog>,
    );

    const dialog = screen.getByRole("dialog");

    // Clicking inner content must not close dialog
    await user.click(screen.getByRole("button", { name: "Inner action" }));
    expect(onClose).not.toHaveBeenCalled();

    // Backdrop click (target === dialog) closes dialog
    fireEvent.click(dialog);
    expect(onClose).toHaveBeenCalledTimes(1);

    // Native cancel event (Escape) calls onClose
    fireEvent(dialog, new Event("cancel", { cancelable: true }));
    expect(onClose).toHaveBeenCalledTimes(2);

    // Close IconButton calls onClose
    await user.click(screen.getByRole("button", { name: "Close dialog" }));
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it("closes an open dialog on unmount", () => {
    const closeSpy = vi.spyOn(HTMLDialogElement.prototype, "close");

    const { unmount } = render(
      <Dialog open={true} onClose={vi.fn()} title="Preview">
        <p>Content</p>
      </Dialog>,
    );

    unmount();
    expect(closeSpy).toHaveBeenCalled();
  });
});
