import { describe, expect, it } from "vitest";
import { cn } from "../../src/components/ui/cn";

describe("cn", () => {
  it("joins multiple class strings with spaces", () => {
    expect(cn("px-4", "py-2", "rounded-md")).toBe("px-4 py-2 rounded-md");
  });

  it("filters out false, null, undefined, and empty strings", () => {
    expect(cn("base", false, null, undefined, "", "   ", "active")).toBe("base active");
  });

  it("returns an empty string when all inputs are falsy", () => {
    expect(cn(false, null, undefined, "")).toBe("");
  });
});
