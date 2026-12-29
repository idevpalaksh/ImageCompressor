import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildOutputFilename,
  triggerBlobDownload,
} from "../../src/engine/utils/download";

describe("download utilities", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("maps JPEG, PNG, and WebP formats while preserving filename stems", () => {
    expect(buildOutputFilename("photo.jpeg", "image/jpeg")).toBe("photo.jpg");
    expect(buildOutputFilename("photo.png", "image/webp")).toBe("photo.webp");
    expect(buildOutputFilename("banner.webp", "image/png")).toBe("banner.png");
    expect(buildOutputFilename("my.holiday.pic.png", "image/jpeg")).toBe(
      "my.holiday.pic.jpg",
    );
    expect(buildOutputFilename("no-extension", "image/webp")).toBe(
      "no-extension.webp",
    );
    expect(buildOutputFilename(".hidden", "image/png")).toBe(".hidden.png");
  });

  it("creates and revokes an object URL when triggering a download", () => {
    const createSpy = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:mock-url");
    const revokeSpy = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    const blob = new Blob(["abc"], { type: "image/webp" });
    triggerBlobDownload(blob, "photo.webp");

    expect(createSpy).toHaveBeenCalledWith(blob);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeSpy).toHaveBeenCalledWith("blob:mock-url");
  });

  it("revokes the object URL even if anchor click throws", () => {
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:err-url");
    const revokeSpy = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {
      throw new Error("Download blocked");
    });

    const blob = new Blob(["abc"], { type: "image/jpeg" });
    expect(() => triggerBlobDownload(blob, "photo.jpg")).toThrow(
      "Download blocked",
    );
    expect(revokeSpy).toHaveBeenCalledWith("blob:err-url");
  });
});
