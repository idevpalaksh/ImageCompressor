import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Toast } from "../../src/components/ui/Toast";

describe("Toast", () => {
  it("uses polite status live-region for success and info variants", () => {
    const { rerender } = render(
      <Toast
        id="t1"
        variant="success"
        title="Compression complete"
        description="Saved 48%"
        onDismiss={vi.fn()}
      />,
    );

    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(status).toHaveTextContent("Compression complete");
    expect(status).toHaveTextContent("Saved 48%");

    rerender(
      <Toast
        id="t2"
        variant="info"
        title="Processing locally"
        onDismiss={vi.fn()}
      />,
    );
    expect(screen.getByRole("status")).toHaveAttribute("aria-live", "polite");
  });

  it("uses assertive alert live-region for error and warning variants", () => {
    const { rerender } = render(
      <Toast
        id="t3"
        variant="error"
        title="Invalid file"
        onDismiss={vi.fn()}
      />,
    );
    expect(screen.getByRole("alert")).toHaveAttribute("aria-live", "assertive");

    rerender(
      <Toast
        id="t4"
        variant="warning"
        title="Target not reached"
        onDismiss={vi.fn()}
      />,
    );
    expect(screen.getByRole("alert")).toHaveAttribute("aria-live", "assertive");
  });

  it("calls onDismiss with toast id when dismiss button is clicked", async () => {
    const user = userEvent.setup();
    const onDismiss = vi.fn();

    render(
      <Toast
        id="toast-42"
        variant="success"
        title="ZIP ready"
        onDismiss={onDismiss}
      />,
    );

    await user.click(
      screen.getByRole("button", { name: "Dismiss notification: ZIP ready" }),
    );
    expect(onDismiss).toHaveBeenCalledWith("toast-42");
  });
});
