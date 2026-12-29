import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Button } from "../../src/components/ui/Button";

describe("Button", () => {
  it("defaults to type='button' and renders children", () => {
    render(<Button>Compress</Button>);
    const button = screen.getByRole("button", { name: "Compress" });
    expect(button).toHaveAttribute("type", "button");
    expect(button).toBeEnabled();
  });

  it("supports all variants and sizes", () => {
    const { rerender } = render(<Button variant="primary" size="sm">Save</Button>);
    expect(screen.getByRole("button", { name: "Save" }).className).toContain("bg-accent");

    rerender(<Button variant="secondary" size="md">Save</Button>);
    expect(screen.getByRole("button", { name: "Save" }).className).toContain("bg-surface");

    rerender(<Button variant="ghost" size="lg">Save</Button>);
    expect(screen.getByRole("button", { name: "Save" }).className).toContain("bg-transparent");

    rerender(<Button variant="danger">Save</Button>);
    expect(screen.getByRole("button", { name: "Save" }).className).toContain("text-status-error");
  });

  it("renders leading and trailing icons hidden from assistive technology", () => {
    render(
      <Button
        leadingIcon={<span data-testid="lead-icon">L</span>}
        trailingIcon={<span data-testid="trail-icon">T</span>}
      >
        Download
      </Button>,
    );

    const leadWrapper = screen.getByTestId("lead-icon").parentElement;
    const trailWrapper = screen.getByTestId("trail-icon").parentElement;
    expect(leadWrapper).toHaveAttribute("aria-hidden", "true");
    expect(trailWrapper).toHaveAttribute("aria-hidden", "true");
  });

  it("disables interaction, sets aria-busy, and replaces leadingIcon when loading", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();

    render(
      <Button
        loading
        onClick={onClick}
        leadingIcon={<span data-testid="lead-icon">L</span>}
      >
        Compressing
      </Button>,
    );

    const button = screen.getByRole("button", { name: "Compressing" });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(screen.queryByTestId("lead-icon")).not.toBeInTheDocument();

    await user.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("blocks clicks when disabled", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();

    render(
      <Button disabled onClick={onClick}>
        Upload
      </Button>,
    );

    const button = screen.getByRole("button", { name: "Upload" });
    expect(button).toBeDisabled();
    await user.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });
});
