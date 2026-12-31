import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CompressorApp } from "../../src/components/app/CompressorApp";
import * as compressionEngine from "../../src/engine/compression/compressionEngine";
import * as convertEngine from "../../src/engine/converting/convertEngine";
import * as cropEngine from "../../src/engine/cropping/cropEngine";
import * as resizeEngine from "../../src/engine/resizing/resizeEngine";
import * as sampleRoll from "../../src/engine/utils/sampleRoll";
import * as zipDownload from "../../src/engine/utils/zipDownload";
import type { CompressionResponse } from "../../src/types/compression";
import type { ConvertResponse } from "../../src/types/convert";
import type { CropResponse } from "../../src/types/crop";
import type { ResizeResponse } from "../../src/types/resize";

const JPEG_HEADER = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const PNG_HEADER = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
const WEBP_HEADER = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
]);

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeFile(header: Uint8Array, name: string, type: string, sizePad = 1000, lastModified = 100): File {
  const bytes = new Uint8Array(Math.max(header.length, sizePad));
  bytes.set(header, 0);
  return new File([bytes], name, { type, lastModified });
}

describe("CompressorApp (Upload, Validation & Sequential Compression)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders empty queue, upload controls, and default settings", () => {
    render(<CompressorApp />);

    expect(screen.getByLabelText("Select image files")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Select images" })).toBeInTheDocument();
    expect(screen.getByText(/No images queued yet/i)).toBeInTheDocument();

    expect(screen.getByLabelText("Output format")).toHaveValue("original");
    expect(screen.getByLabelText("Quality")).toHaveValue("80");
    expect(screen.getByRole("button", { name: "Compress" })).toBeDisabled();
  });

  it("uploads valid images via file picker without creating object URLs", async () => {
    const createObjectUrlSpy = vi.spyOn(URL, "createObjectURL");
    const user = userEvent.setup();
    render(<CompressorApp />);

    const input = screen.getByLabelText("Select image files") as HTMLInputElement;
    const jpg = makeFile(JPEG_HEADER, "photo.jpg", "image/jpeg", 1000, 100);
    const png = makeFile(PNG_HEADER, "graphic.png", "image/png", 1000, 200);

    await user.upload(input, [jpg, png]);

    await waitFor(() => {
      expect(screen.getByText("2 images queued")).toBeInTheDocument();
    });
    expect(screen.getByText("photo.jpg")).toBeInTheDocument();
    expect(screen.getByText("graphic.png")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Compress" })).toBeEnabled();
    expect(createObjectUrlSpy).not.toHaveBeenCalled();
  });

  it("accepts files via drag-and-drop", async () => {
    render(<CompressorApp />);
    const dropzone = screen
      .getByText(/Drop JPEG, PNG, or WebP images here/i)
      .closest("div[aria-describedby]");
    expect(dropzone).not.toBeNull();

    const webp = makeFile(WEBP_HEADER, "banner.webp", "image/webp", 1000, 300);
    fireEvent.dragEnter(dropzone!, { dataTransfer: { files: [webp] } });
    fireEvent.drop(dropzone!, { dataTransfer: { files: [webp] } });

    await waitFor(() => {
      expect(screen.getByText("1 image queued")).toBeInTheDocument();
    });
    expect(screen.getByText("banner.webp")).toBeInTheDocument();
  });

  it("keeps valid files when mixed with invalid files and warns on duplicates/queue limit", async () => {
    const user = userEvent.setup();
    render(<CompressorApp />);

    const input = screen.getByLabelText("Select image files") as HTMLInputElement;
    const valid = makeFile(PNG_HEADER, "valid.png", "image/png", 1000, 400);
    const fake = new File([new Uint8Array([1, 2, 3, 4])], "fake.jpg", {
      type: "image/jpeg",
      lastModified: 500,
    });

    await user.upload(input, [valid, fake]);
    await waitFor(() => {
      expect(screen.getByText("1 image queued")).toBeInTheDocument();
    });
    expect(screen.getByRole("alert")).toHaveTextContent("Unsupported format: fake.jpg");

    await user.upload(input, valid);
    await waitFor(() => {
      expect(screen.getAllByRole("alert").some((el) => el.textContent?.includes("Duplicate skipped: valid.png"))).toBe(true);
    });
  });

  it("processes queued files sequentially and prevents overlapping runs", async () => {
    const user = userEvent.setup();
    const d1 = createDeferred<CompressionResponse>();
    const d2 = createDeferred<CompressionResponse>();
    const compressSpy = vi
      .spyOn(compressionEngine, "compressImageFile")
      .mockReturnValueOnce(d1.promise)
      .mockReturnValueOnce(d2.promise);

    render(<CompressorApp />);
    const input = screen.getByLabelText("Select image files") as HTMLInputElement;
    const f1 = makeFile(JPEG_HEADER, "first.jpg", "image/jpeg", 1000, 1);
    const f2 = makeFile(JPEG_HEADER, "second.jpg", "image/jpeg", 1000, 2);

    await user.upload(input, [f1, f2]);
    await waitFor(() => expect(screen.getByText("2 images queued")).toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "Compress" }));

    // Only first.jpg starts; second.jpg waits until first.jpg finishes
    expect(compressSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status")).toHaveTextContent("Compressing first.jpg");
    expect(screen.getByRole("button", { name: "Stop" })).toBeInTheDocument();

    d1.resolve({
      ok: true,
      result: {
        blob: new Blob([new Uint8Array(400)], { type: "image/jpeg" }),
        outputFormat: "image/jpeg",
        originalBytes: 1000,
        outputBytes: 400,
        bytesSaved: 600,
        bytesDelta: -600,
        percentSaved: 60,
        status: "compressed",
        requestedQuality: 80,
        dimensions: { width: 100, height: 100 },
        warnings: [],
      },
    });

    await waitFor(() => {
      expect(compressSpy).toHaveBeenCalledTimes(2);
    });
    expect(screen.getByRole("status")).toHaveTextContent("Compressing second.jpg");

    d2.resolve({
      ok: false,
      code: "DECODE_FAILED",
      message: "Corrupt stream in second.jpg",
    });

    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Stop" })).not.toBeInTheDocument();
    });
    expect(screen.getByText("Compressed")).toBeInTheDocument();
    expect(screen.getByText("Failed")).toBeInTheDocument();
    expect(screen.getByText("Corrupt stream in second.jpg")).toBeInTheDocument();
  });

  it("stops active compression, marks active cancelled, and leaves remaining files queued", async () => {
    const user = userEvent.setup();
    const d1 = createDeferred<CompressionResponse>();
    let capturedSignal: AbortSignal | undefined;

    vi.spyOn(compressionEngine, "compressImageFile").mockImplementation(async (req) => {
      capturedSignal = req.signal;
      return d1.promise;
    });

    render(<CompressorApp />);
    const input = screen.getByLabelText("Select image files") as HTMLInputElement;
    await user.upload(input, [
      makeFile(JPEG_HEADER, "a.jpg", "image/jpeg", 1000, 1),
      makeFile(JPEG_HEADER, "b.jpg", "image/jpeg", 1000, 2),
    ]);
    await waitFor(() => expect(screen.getByText("2 images queued")).toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "Compress" }));
    expect(capturedSignal?.aborted).toBe(false);

    await user.click(screen.getByRole("button", { name: "Stop" }));
    expect(capturedSignal?.aborted).toBe(true);

    d1.resolve({
      ok: false,
      code: "CANCELLED",
      message: "Cancelled",
    });

    await waitFor(() => {
      expect(screen.getByText("Cancelled")).toBeInTheDocument();
    });
    expect(screen.getByText("Queued")).toBeInTheDocument();
  });

  it("retries failed and cancelled entries without reprocessing completed entries", async () => {
    const user = userEvent.setup();
    const compressSpy = vi
      .spyOn(compressionEngine, "compressImageFile")
      .mockResolvedValueOnce({
        ok: true,
        result: {
          blob: new Blob([new Uint8Array(500)], { type: "image/jpeg" }),
          outputFormat: "image/jpeg",
          originalBytes: 1000,
          outputBytes: 500,
          bytesSaved: 500,
          bytesDelta: -500,
          percentSaved: 50,
          status: "compressed",
          requestedQuality: 80,
          dimensions: { width: 100, height: 100 },
          warnings: [],
        },
      })
      .mockResolvedValueOnce({
        ok: false,
        code: "ENCODE_FAILED",
        message: "Encode failed",
      })
      .mockResolvedValueOnce({
        ok: true,
        result: {
          blob: new Blob([new Uint8Array(600)], { type: "image/jpeg" }),
          outputFormat: "image/jpeg",
          originalBytes: 1000,
          outputBytes: 600,
          bytesSaved: 400,
          bytesDelta: -400,
          percentSaved: 40,
          status: "compressed",
          requestedQuality: 80,
          dimensions: { width: 100, height: 100 },
          warnings: [],
        },
      });

    render(<CompressorApp />);
    const input = screen.getByLabelText("Select image files") as HTMLInputElement;
    await user.upload(input, [
      makeFile(JPEG_HEADER, "ok.jpg", "image/jpeg", 1000, 1),
      makeFile(JPEG_HEADER, "retry.jpg", "image/jpeg", 1000, 2),
    ]);
    await waitFor(() => expect(screen.getByText("2 images queued")).toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "Compress" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(screen.getAllByText("Compressed")).toHaveLength(2));
    expect(compressSpy).toHaveBeenCalledTimes(3);
  });

  it("displays larger-than-original and no-savings results with Keep Original / Use Compressed", async () => {
    const user = userEvent.setup();
    vi.spyOn(compressionEngine, "compressImageFile")
      .mockResolvedValueOnce({
        ok: true,
        result: {
          blob: new Blob([new Uint8Array(1200)], { type: "image/jpeg" }),
          outputFormat: "image/jpeg",
          originalBytes: 1000,
          outputBytes: 1200,
          bytesSaved: 0,
          bytesDelta: 200,
          percentSaved: 0,
          status: "larger-than-original",
          requestedQuality: 80,
          dimensions: { width: 100, height: 100 },
          warnings: ["Larger"],
        },
      })
      .mockResolvedValueOnce({
        ok: true,
        result: {
          blob: new Blob([new Uint8Array(1000)], { type: "image/png" }),
          outputFormat: "image/png",
          originalBytes: 1000,
          outputBytes: 1000,
          bytesSaved: 0,
          bytesDelta: 0,
          percentSaved: 0,
          status: "no-savings",
          dimensions: { width: 100, height: 100 },
          warnings: [],
        },
      });

    render(<CompressorApp />);
    const input = screen.getByLabelText("Select image files") as HTMLInputElement;
    await user.upload(input, [
      makeFile(JPEG_HEADER, "big.jpg", "image/jpeg", 1000, 1),
      makeFile(PNG_HEADER, "same.png", "image/png", 1000, 2),
    ]);
    await waitFor(() => expect(screen.getByText("2 images queued")).toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "Compress" }));
    await waitFor(() => expect(screen.getByText("Larger than original")).toBeInTheDocument());
    expect(screen.getByText("No savings")).toBeInTheDocument();
    expect(screen.getByText("(0% saved)")).toBeInTheDocument();

    const keepOriginalBtn = screen.getByRole("button", { name: "Keep Original" });
    const useCompressedBtn = screen.getByRole("button", { name: "Use Compressed" });
    expect(keepOriginalBtn).toHaveAttribute("aria-pressed", "true");
    expect(useCompressedBtn).toHaveAttribute("aria-pressed", "false");

    await user.click(useCompressedBtn);
    expect(useCompressedBtn).toHaveAttribute("aria-pressed", "true");
    expect(keepOriginalBtn).toHaveAttribute("aria-pressed", "false");
  });

  it("aborts active file on Remove, Clear all, and Unmount without stale updates", async () => {
    const user = userEvent.setup();
    const d1 = createDeferred<CompressionResponse>();
    let signal1: AbortSignal | undefined;

    vi.spyOn(compressionEngine, "compressImageFile").mockImplementation(async (req) => {
      signal1 = req.signal;
      return d1.promise;
    });

    const { unmount } = render(<CompressorApp />);
    const input = screen.getByLabelText("Select image files") as HTMLInputElement;
    await user.upload(input, [
      makeFile(JPEG_HEADER, "active.jpg", "image/jpeg", 1000, 1),
    ]);
    await waitFor(() => expect(screen.getByText("1 image queued")).toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "Compress" }));
    expect(signal1?.aborted).toBe(false);

    // Removing the active file aborts it and removes it immediately
    await user.click(screen.getByRole("button", { name: "Remove active.jpg" }));
    expect(signal1?.aborted).toBe(true);
    expect(screen.getByText(/No images queued yet/i)).toBeInTheDocument();

    // Late resolution must not restore the removed item
    d1.resolve({
      ok: true,
      result: {
        blob: new Blob([new Uint8Array(400)], { type: "image/jpeg" }),
        outputFormat: "image/jpeg",
        originalBytes: 1000,
        outputBytes: 400,
        bytesSaved: 600,
        bytesDelta: -600,
        percentSaved: 60,
        status: "compressed",
        dimensions: { width: 100, height: 100 },
        warnings: [],
      },
    });
    await Promise.resolve();
    expect(screen.getByText(/No images queued yet/i)).toBeInTheDocument();

    // Clear all & unmount test
    const d2 = createDeferred<CompressionResponse>();
    let signal2: AbortSignal | undefined;
    vi.spyOn(compressionEngine, "compressImageFile").mockImplementation(async (req) => {
      signal2 = req.signal;
      return d2.promise;
    });

    await user.upload(input, [makeFile(JPEG_HEADER, "next.jpg", "image/jpeg", 1000, 2)]);
    await waitFor(() => expect(screen.getByText("1 image queued")).toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: "Compress" }));
    await user.click(screen.getByRole("button", { name: "Clear all" }));
    expect(signal2?.aborted).toBe(true);
    expect(screen.getByText(/No images queued yet/i)).toBeInTheDocument();

    unmount();
  });

  it("supports target-size mode with preset targets and renders target-reached feedback", async () => {
    const user = userEvent.setup();
    const compressSpy = vi.spyOn(compressionEngine, "compressImageFile").mockResolvedValue({
      ok: true,
      result: {
        blob: new Blob([new Uint8Array(80 * 1024)], { type: "image/jpeg" }),
        outputFormat: "image/jpeg",
        originalBytes: 300 * 1024,
        outputBytes: 80 * 1024,
        bytesSaved: 220 * 1024,
        bytesDelta: -220 * 1024,
        percentSaved: 73.3,
        status: "compressed",
        targetBytes: 100 * 1024,
        targetReached: true,
        attemptsUsed: 3,
        dimensions: { width: 100, height: 100 },
        warnings: [],
      },
    });

    render(<CompressorApp />);
    const input = screen.getByLabelText("Select image files") as HTMLInputElement;
    const jpg = makeFile(JPEG_HEADER, "target-preset.jpg", "image/jpeg", 300 * 1024, 10);
    await user.upload(input, [jpg]);
    await waitFor(() => expect(screen.getByText("1 image queued")).toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "Target size" }));
    await user.selectOptions(screen.getByLabelText("Target size"), "100kb");
    await user.click(screen.getByRole("button", { name: "Compress" }));

    await waitFor(() => expect(screen.getByText("Target reached")).toBeInTheDocument());
    expect(compressSpy).toHaveBeenCalledTimes(1);
    expect(compressSpy.mock.calls[0][0]).toMatchObject({
      mode: "target-size",
      targetBytes: 100 * 1024,
      file: jpg,
    });
    expect(screen.getByText("Target 100 KB")).toBeInTheDocument();
    expect(screen.getByText("3 attempts")).toBeInTheDocument();
  });

  it("resolves custom KB and MB target sizes and blocks invalid custom targets", async () => {
    const user = userEvent.setup();
    const compressSpy = vi.spyOn(compressionEngine, "compressImageFile").mockResolvedValue({
      ok: true,
      result: {
        blob: new Blob([new Uint8Array(120 * 1024)], { type: "image/webp" }),
        outputFormat: "image/webp",
        originalBytes: 500 * 1024,
        outputBytes: 120 * 1024,
        bytesSaved: 380 * 1024,
        bytesDelta: -380 * 1024,
        percentSaved: 76,
        status: "compressed",
        targetBytes: 150 * 1024,
        targetReached: true,
        attemptsUsed: 4,
        dimensions: { width: 100, height: 100 },
        warnings: [],
      },
    });

    render(<CompressorApp />);
    const input = screen.getByLabelText("Select image files") as HTMLInputElement;
    await user.upload(input, [makeFile(WEBP_HEADER, "custom.webp", "image/webp", 500 * 1024, 20)]);
    await waitFor(() => expect(screen.getByText("1 image queued")).toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "Target size" }));
    await user.selectOptions(screen.getByLabelText("Target size"), "custom");

    // Empty custom target disables Compress
    const compressBtn = screen.getByRole("button", { name: "Compress" });
    expect(compressBtn).toBeDisabled();

    // Below-minimum custom target (< 5 KB) disables Compress
    const customInput = screen.getByLabelText("Custom target size");
    await user.type(customInput, "2");
    expect(compressBtn).toBeDisabled();
    expect(compressSpy).not.toHaveBeenCalled();

    // Valid custom KB (150 KB = 153,600 B)
    await user.clear(customInput);
    await user.type(customInput, "150");
    expect(compressBtn).toBeEnabled();
    await user.click(compressBtn);

    await waitFor(() => expect(compressSpy).toHaveBeenCalledTimes(1));
    expect(compressSpy.mock.calls[0][0].targetBytes).toBe(150 * 1024);

    // Valid custom MB (1.5 MB = 1,572,864 B)
    await user.clear(customInput);
    await user.type(customInput, "1.5");
    await user.selectOptions(screen.getByLabelText("Unit"), "MB");
    await user.click(compressBtn);

    await waitFor(() => expect(compressSpy).toHaveBeenCalledTimes(2));
    expect(compressSpy.mock.calls[1][0].targetBytes).toBe(Math.round(1.5 * 1024 * 1024));
  });

  it("communicates PNG target misses honestly without misleading claims", async () => {
    const user = userEvent.setup();
    vi.spyOn(compressionEngine, "compressImageFile").mockResolvedValue({
      ok: true,
      result: {
        blob: new Blob([new Uint8Array(180 * 1024)], { type: "image/png" }),
        outputFormat: "image/png",
        originalBytes: 200 * 1024,
        outputBytes: 180 * 1024,
        bytesSaved: 20 * 1024,
        bytesDelta: -20 * 1024,
        percentSaved: 10,
        status: "compressed",
        targetBytes: 50 * 1024,
        targetReached: false,
        attemptsUsed: 1,
        dimensions: { width: 100, height: 100 },
        warnings: [],
      },
    });

    render(<CompressorApp />);
    const input = screen.getByLabelText("Select image files") as HTMLInputElement;
    await user.upload(input, [makeFile(PNG_HEADER, "lossless.png", "image/png", 200 * 1024, 30)]);
    await waitFor(() => expect(screen.getByText("1 image queued")).toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "Target size" }));
    await user.selectOptions(screen.getByLabelText("Target size"), "50kb");
    await user.click(screen.getByRole("button", { name: "Compress" }));

    await waitFor(() => expect(screen.getByText("Target missed")).toBeInTheDocument());
    expect(screen.getByText("1 attempt")).toBeInTheDocument();
    expect(
      screen.getByText(/PNG uses lossless Canvas encoding and cannot reduce quality to meet a target size/i),
    ).toBeInTheDocument();
  });

  it("prevents overlapping runs on rapid double-click and recompresses from the original File after settings change", async () => {
    const user = userEvent.setup();
    const d1 = createDeferred<CompressionResponse>();
    const originalFile = makeFile(JPEG_HEADER, "recompress.jpg", "image/jpeg", 400 * 1024, 40);

    const compressSpy = vi
      .spyOn(compressionEngine, "compressImageFile")
      .mockReturnValueOnce(d1.promise)
      .mockResolvedValueOnce({
        ok: true,
        result: {
          blob: new Blob([new Uint8Array(90 * 1024)], { type: "image/jpeg" }),
          outputFormat: "image/jpeg",
          originalBytes: 400 * 1024,
          outputBytes: 90 * 1024,
          bytesSaved: 310 * 1024,
          bytesDelta: -310 * 1024,
          percentSaved: 77.5,
          status: "compressed",
          targetBytes: 100 * 1024,
          targetReached: true,
          attemptsUsed: 3,
          dimensions: { width: 100, height: 100 },
          warnings: [],
        },
      });

    render(<CompressorApp />);
    const input = screen.getByLabelText("Select image files") as HTMLInputElement;
    await user.upload(input, [originalFile]);
    await waitFor(() => expect(screen.getByText("1 image queued")).toBeInTheDocument());

    // Rapid double-click on Compress starts only one Quality-mode run
    const compressBtn = screen.getByRole("button", { name: "Compress" });
    fireEvent.click(compressBtn);
    fireEvent.click(compressBtn);
    expect(compressSpy).toHaveBeenCalledTimes(1);
    expect(compressSpy.mock.calls[0][0]).toMatchObject({
      mode: "quality",
      quality: 80,
      file: originalFile,
    });
    expect(compressSpy.mock.calls[0][0].targetBytes).toBeUndefined();

    d1.resolve({
      ok: true,
      result: {
        blob: new Blob([new Uint8Array(220 * 1024)], { type: "image/jpeg" }),
        outputFormat: "image/jpeg",
        originalBytes: 400 * 1024,
        outputBytes: 220 * 1024,
        bytesSaved: 180 * 1024,
        bytesDelta: -180 * 1024,
        percentSaved: 45,
        status: "compressed",
        dimensions: { width: 100, height: 100 },
        warnings: [],
      },
    });
    await waitFor(() => expect(screen.getByText("Compressed")).toBeInTheDocument());

    // Changing settings alone must not start compression
    await user.click(screen.getByRole("button", { name: "Target size" }));
    await user.selectOptions(screen.getByLabelText("Target size"), "100kb");
    expect(compressSpy).toHaveBeenCalledTimes(1);

    // Clicking Compress recompresses the completed item from the original File
    await user.click(screen.getByRole("button", { name: "Compress" }));
    await waitFor(() => expect(screen.getByText("Target reached")).toBeInTheDocument());
    expect(compressSpy).toHaveBeenCalledTimes(2);
    expect(compressSpy.mock.calls[1][0]).toMatchObject({
      mode: "target-size",
      targetBytes: 100 * 1024,
      file: originalFile,
    });
  });

  it("downloads selected output with format-accurate filenames and updates queue summary", async () => {
    const user = userEvent.setup();
    const createUrlSpy = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:download-test");
    const revokeSpy = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    const pngOriginal = makeFile(PNG_HEADER, "diagram.png", "image/png", 1024, 10);
    const jpgOriginal = makeFile(JPEG_HEADER, "photo.jpg", "image/jpeg", 1024, 20);
    const compressedBlob = new Blob([new Uint8Array(512)], { type: "image/webp" });
    const largerBlob = new Blob([new Uint8Array(1536)], { type: "image/jpeg" });

    vi.spyOn(compressionEngine, "compressImageFile")
      .mockResolvedValueOnce({
        ok: true,
        result: {
          blob: compressedBlob,
          outputFormat: "image/webp",
          originalBytes: 1024,
          outputBytes: 512,
          bytesSaved: 512,
          bytesDelta: -512,
          percentSaved: 50,
          status: "compressed",
          dimensions: { width: 100, height: 100 },
          warnings: [],
        },
      })
      .mockResolvedValueOnce({
        ok: true,
        result: {
          blob: largerBlob,
          outputFormat: "image/jpeg",
          originalBytes: 1024,
          outputBytes: 1536,
          bytesSaved: 0,
          bytesDelta: 512,
          percentSaved: 0,
          status: "larger-than-original",
          dimensions: { width: 100, height: 100 },
          warnings: [],
        },
      });

    render(<CompressorApp />);
    const input = screen.getByLabelText("Select image files") as HTMLInputElement;
    await user.upload(input, [pngOriginal, jpgOriginal]);
    await waitFor(() => expect(screen.getByText("2 images queued")).toBeInTheDocument());

    // Incomplete items must not have Download buttons or a completed summary
    expect(screen.queryByRole("button", { name: "Download" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Queue savings summary")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Compress" }));
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Download" })).toHaveLength(2));

    // Summary: diagram.png (1 KB -> 512 B) + photo.jpg (larger -> defaults to Keep Original: 1 KB -> 1 KB)
    // Total: 2 KB -> 1.5 KB (-512 B, -25%)
    const summary = screen.getByLabelText("Queue savings summary");
    expect(summary).toHaveTextContent("Completed (2):2 KB→1.5 KB(-512 B, -25%)");

    // Switching photo.jpg to Use Compressed changes summary to 2 KB -> 2 KB (no net change)
    await user.click(screen.getByRole("button", { name: "Use Compressed" }));
    expect(summary).toHaveTextContent("Completed (2):2 KB→2 KB(no net change)");

    // Download diagram.png (Use Compressed, PNG -> WebP => diagram.webp)
    const downloadBtns = screen.getAllByRole("button", { name: "Download" });
    const appendedAnchors: HTMLAnchorElement[] = [];
    const origAppend = document.body.appendChild.bind(document.body);
    vi.spyOn(document.body, "appendChild").mockImplementation((node) => {
      if (node instanceof HTMLAnchorElement) {
        appendedAnchors.push(node);
      }
      return origAppend(node);
    });

    await user.click(downloadBtns[0]);
    expect(createUrlSpy).toHaveBeenLastCalledWith(compressedBlob);
    expect(appendedAnchors[0].download).toBe("diagram.webp");
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeSpy).toHaveBeenCalledWith("blob:download-test");

    // Switch photo.jpg back to Keep Original and download -> original File & photo.jpg
    await user.click(screen.getByRole("button", { name: "Keep Original" }));
    await user.click(screen.getAllByRole("button", { name: "Download" })[1]);
    expect(createUrlSpy).toHaveBeenLastCalledWith(jpgOriginal);
    expect(appendedAnchors[1].download).toBe("photo.jpg");

    // Removing diagram.png leaves photo.jpg (Keep Original: 1 KB -> 1 KB)
    await user.click(screen.getByRole("button", { name: "Remove diagram.png" }));
    expect(screen.getByLabelText("Queue savings summary")).toHaveTextContent("Completed (1):1 KB→1 KB(no net change)");

    // Clear all removes summary cleanly
    await user.click(screen.getByRole("button", { name: "Clear all" }));
    expect(screen.queryByLabelText("Queue savings summary")).not.toBeInTheDocument();
  });

  it("supports multi-file ZIP download, prevents overlapping runs, and resets on completion", async () => {
    const user = userEvent.setup();
    const zipDeferred = createDeferred<boolean>();
    const zipSpy = vi
      .spyOn(zipDownload, "downloadZipArchive")
      .mockReturnValueOnce(zipDeferred.promise);

    const pngFile = makeFile(PNG_HEADER, "diagram.png", "image/png", 1024, 10);
    const jpgFile = makeFile(JPEG_HEADER, "photo.jpg", "image/jpeg", 1024, 20);
    const failFile = makeFile(WEBP_HEADER, "broken.webp", "image/webp", 1024, 30);

    vi.spyOn(compressionEngine, "compressImageFile")
      .mockResolvedValueOnce({
        ok: true,
        result: {
          blob: new Blob([new Uint8Array(512)], { type: "image/webp" }),
          outputFormat: "image/webp",
          originalBytes: 1024,
          outputBytes: 512,
          bytesSaved: 512,
          bytesDelta: -512,
          percentSaved: 50,
          status: "compressed",
          dimensions: { width: 100, height: 100 },
          warnings: [],
        },
      })
      .mockResolvedValueOnce({
        ok: true,
        result: {
          blob: new Blob([new Uint8Array(1536)], { type: "image/jpeg" }),
          outputFormat: "image/jpeg",
          originalBytes: 1024,
          outputBytes: 1536,
          bytesSaved: 0,
          bytesDelta: 512,
          percentSaved: 0,
          status: "larger-than-original",
          dimensions: { width: 100, height: 100 },
          warnings: [],
        },
      })
      .mockResolvedValueOnce({
        ok: false,
        code: "DECODE_FAILED",
        message: "Corrupt image.",
      });

    render(<CompressorApp />);
    const input = screen.getByLabelText("Select image files") as HTMLInputElement;
    await user.upload(input, [pngFile, jpgFile, failFile]);
    await waitFor(() => expect(screen.getByText("3 images queued")).toBeInTheDocument());

    expect(
      screen.queryByRole("button", { name: "Download all (ZIP)" }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Compress" }));
    const zipBtn = await screen.findByRole("button", { name: "Download all (ZIP)" });

    // Rapid double-click starts only one ZIP build and shows disabled loading state
    fireEvent.click(zipBtn);
    fireEvent.click(zipBtn);
    expect(zipSpy).toHaveBeenCalledTimes(1);
    const preparingBtn = screen.getByRole("button", { name: "Preparing ZIP…" });
    expect(preparingBtn).toBeDisabled();

    // Passed entries preserve per-item selection (diagram.png -> compressed, photo.jpg -> original)
    const passedEntries = zipSpy.mock.calls[0][0];
    expect(passedEntries).toHaveLength(3);
    expect(passedEntries[0].selectedOutput).toBe("compressed");
    expect(passedEntries[1].selectedOutput).toBe("original");
    expect(passedEntries[2].status).toBe("failed");

    zipDeferred.resolve(true);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Download all (ZIP)" })).toBeEnabled(),
    );
  });

  it("shows an error toast and recovers loading state when ZIP generation fails", async () => {
    const user = userEvent.setup();
    vi.spyOn(zipDownload, "downloadZipArchive").mockRejectedValueOnce(
      new Error("ZIP failure"),
    );

    const pngFile = makeFile(PNG_HEADER, "diagram.png", "image/png", 1024, 10);
    vi.spyOn(compressionEngine, "compressImageFile").mockResolvedValueOnce({
      ok: true,
      result: {
        blob: new Blob([new Uint8Array(512)], { type: "image/webp" }),
        outputFormat: "image/webp",
        originalBytes: 1024,
        outputBytes: 512,
        bytesSaved: 512,
        bytesDelta: -512,
        percentSaved: 50,
        status: "compressed",
        dimensions: { width: 100, height: 100 },
        warnings: [],
      },
    });

    render(<CompressorApp />);
    const input = screen.getByLabelText("Select image files") as HTMLInputElement;
    await user.upload(input, [pngFile]);
    await waitFor(() => expect(screen.getByText("1 image queued")).toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "Compress" }));
    const zipBtn = await screen.findByRole("button", { name: "Download all (ZIP)" });
    await user.click(zipBtn);

    await waitFor(() =>
      expect(screen.getByText("ZIP download failed")).toBeInTheDocument(),
    );
    expect(
      screen.getByText(/Unable to create the ZIP archive/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Download all (ZIP)" }),
    ).toBeEnabled();
  });

  it("supports Light Table view switching, keyboard shortcuts, Specs drawer, and sample roll", async () => {
    const user = userEvent.setup();
    const revokeSpy = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:preview-url");

    const s1 = makeFile(JPEG_HEADER, "sample-1.jpg", "image/jpeg", 1024, 1);
    const s2 = makeFile(PNG_HEADER, "sample-2.png", "image/png", 1024, 2);
    const s3 = makeFile(WEBP_HEADER, "sample-3.webp", "image/webp", 1024, 3);
    vi.spyOn(sampleRoll, "createSampleRollFiles").mockResolvedValueOnce([s1, s2, s3]);

    vi.spyOn(compressionEngine, "compressImageFile").mockResolvedValue({
      ok: true,
      result: {
        blob: new Blob([new Uint8Array(400)], { type: "image/webp" }),
        outputFormat: "image/webp",
        originalBytes: 1024,
        outputBytes: 400,
        bytesSaved: 624,
        bytesDelta: -624,
        percentSaved: 60.9,
        status: "compressed",
        dimensions: { width: 100, height: 100 },
        warnings: [],
      },
    });

    render(<CompressorApp />);

    // Open sample roll loads 3 files into the Light Table
    await user.click(screen.getByRole("button", { name: "Open sample roll (3)" }));
    await waitFor(() => expect(screen.getByText("3 images queued")).toBeInTheDocument());

    // Compress all 3 so before/after inspection is active
    await user.click(screen.getByRole("button", { name: "Compress" }));
    await waitFor(() => expect(screen.getAllByText("Compressed")).toHaveLength(3));

    // Switch to Loupe view
    await user.click(screen.getByRole("button", { name: "Loupe" }));
    expect(screen.getByText("01 / 03")).toBeInTheDocument();

    // ArrowRight navigates frames
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(screen.getByText("02 / 03")).toBeInTheDocument();

    // Z toggles 3x optical loupe
    fireEvent.keyDown(window, { key: "z" });
    expect(screen.getByRole("button", { name: "Loupe 3×" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    // Space holds original preview
    fireEvent.keyDown(window, { code: "Space" });
    expect(screen.getByText("Showing Original")).toBeInTheDocument();
    fireEvent.keyUp(window, { code: "Space" });
    expect(screen.queryByText("Showing Original")).not.toBeInTheDocument();

    // G toggles Contact Sheet view
    fireEvent.keyDown(window, { key: "g" });
    expect(screen.getByRole("button", { name: "Contact Sheet" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    // Shortcuts do not fire when typing in an input
    await user.click(screen.getByRole("button", { name: "Target size" }));
    await user.selectOptions(screen.getByLabelText("Target size"), "custom");
    const customInput = screen.getByLabelText("Custom target size");
    fireEvent.keyDown(customInput, { key: "g" });
    expect(screen.getByRole("button", { name: "Contact Sheet" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    // Specs drawer opens and closes
    await user.click(screen.getByRole("button", { name: "Specs" }));
    expect(screen.getByText("Specifications & Shortcuts")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Close dialog" }));

    // Clear all revokes preview object URLs
    await user.click(screen.getByRole("button", { name: "Clear all" }));
    expect(revokeSpy).toHaveBeenCalledWith("blob:preview-url");
  });

  it("supports batch resizing, prevents mode switching during processing, retries, re-resizes from original File, and exports ZIP", async () => {
    const user = userEvent.setup();
    const d1 = createDeferred<ResizeResponse>();
    const d2 = createDeferred<ResizeResponse>();

    const f1 = makeFile(JPEG_HEADER, "wide.jpg", "image/jpeg", 2048, 1);
    const f2 = makeFile(PNG_HEADER, "tall.png", "image/png", 2048, 2);

    const resizeSpy = vi
      .spyOn(resizeEngine, "resizeImageFile")
      .mockReturnValueOnce(d1.promise)
      .mockReturnValueOnce(d2.promise)
      .mockResolvedValueOnce({
        ok: true,
        result: {
          blob: new Blob([new Uint8Array(600)], { type: "image/png" }),
          outputFormat: "image/png",
          originalBytes: 2048,
          outputBytes: 600,
          bytesSaved: 1448,
          bytesDelta: -1448,
          percentSaved: 70.7,
          status: "compressed",
          originalDimensions: { width: 1000, height: 2000 },
          outputDimensions: { width: 500, height: 1000 },
          upscaled: false,
          appliedConfig: { mode: "percentage", percentage: 50 },
          warnings: [],
        },
      });

    render(<CompressorApp />);
    const input = screen.getByLabelText("Select image files") as HTMLInputElement;
    await user.upload(input, [f1, f2]);
    await waitFor(() => expect(screen.getByText("2 images queued")).toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "Resize tool" }));
    await user.click(screen.getByRole("button", { name: "Percentage" }));
    await user.click(screen.getByRole("button", { name: "Resize" }));

    // Mode switching is prevented while processing
    expect(screen.getByRole("button", { name: "Compress tool" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Stop" })).toBeEnabled();

    d1.resolve({
      ok: true,
      result: {
        blob: new Blob([new Uint8Array(800)], { type: "image/jpeg" }),
        outputFormat: "image/jpeg",
        originalBytes: 2048,
        outputBytes: 800,
        bytesSaved: 1248,
        bytesDelta: -1248,
        percentSaved: 60.9,
        status: "compressed",
        originalDimensions: { width: 2000, height: 1000 },
        outputDimensions: { width: 1000, height: 500 },
        upscaled: false,
        appliedConfig: { mode: "percentage", percentage: 50 },
        warnings: [],
      },
    });
    d2.resolve({
      ok: false,
      code: "DECODE_FAILED",
      message: "Corrupt PNG.",
    });

    await waitFor(() => expect(screen.getByText("2000×1000 → 1000×500")).toBeInTheDocument());
    expect(screen.getByText("Corrupt PNG.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Compress tool" })).toBeEnabled();

    // Retry failed second file using original File
    await user.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(screen.getByText("1000×2000 → 500×1000")).toBeInTheDocument());
    expect(resizeSpy).toHaveBeenCalledTimes(3);
    expect(resizeSpy.mock.calls[2][0].file).toBe(f2);
    expect(screen.getByRole("button", { name: "Download all (ZIP)" })).toBeEnabled();
  });

  it("supports standalone Convert mode with same-format no-op, Use Output, retry, original-file reuse, and ZIP download", async () => {
    const user = userEvent.setup();
    const d1 = createDeferred<ConvertResponse>();
    const d2 = createDeferred<ConvertResponse>();
    const d3 = createDeferred<ConvertResponse>();

    const pngFile = makeFile(PNG_HEADER, "badge.png", "image/png", 1000, 1);
    const webpFile = makeFile(WEBP_HEADER, "already.webp", "image/webp", 1000, 2);
    const jpgFile = makeFile(JPEG_HEADER, "photo.jpg", "image/jpeg", 1000, 3);

    const convertSpy = vi
      .spyOn(convertEngine, "convertImageFile")
      .mockReturnValueOnce(d1.promise)
      .mockReturnValueOnce(d2.promise)
      .mockReturnValueOnce(d3.promise)
      .mockResolvedValueOnce({
        ok: true,
        noop: false,
        result: {
          blob: new Blob([new Uint8Array(1200)], { type: "image/webp" }),
          sourceFormat: "image/jpeg",
          outputFormat: "image/webp",
          originalBytes: 1000,
          outputBytes: 1200,
          bytesSaved: 0,
          bytesDelta: 200,
          percentSaved: 0,
          status: "larger-than-original",
          dimensions: { width: 800, height: 600 },
          requestedQuality: 92,
          alphaFlattened: false,
          warnings: [],
        },
      });

    render(<CompressorApp />);
    const input = screen.getByLabelText("Select image files") as HTMLInputElement;
    await user.upload(input, [pngFile, webpFile, jpgFile]);
    await waitFor(() => expect(screen.getByText("3 images queued")).toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "Convert tool" }));
    await user.click(screen.getByRole("button", { name: "Convert" }));

    // Mode switching prevented while converting
    expect(screen.getByRole("button", { name: "Compress tool" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Resize tool" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Stop" })).toBeEnabled();

    d1.resolve({
      ok: true,
      noop: false,
      result: {
        blob: new Blob([new Uint8Array(400)], { type: "image/webp" }),
        sourceFormat: "image/png",
        outputFormat: "image/webp",
        originalBytes: 1000,
        outputBytes: 400,
        bytesSaved: 600,
        bytesDelta: -600,
        percentSaved: 60,
        status: "compressed",
        dimensions: { width: 500, height: 500 },
        requestedQuality: 92,
        alphaFlattened: false,
        warnings: [],
      },
    });
    d2.resolve({
      ok: true,
      noop: true,
      format: "image/webp",
      message: "Already in the selected format (no conversion needed).",
    });
    d3.resolve({
      ok: false,
      code: "DECODE_FAILED",
      message: "Transient decode error.",
    });

    await waitFor(() => expect(screen.getByText("Same format")).toBeInTheDocument());
    expect(screen.getByText("Transient decode error.")).toBeInTheDocument();

    // Retry failed file using original jpgFile; larger-than-original shows Use Output
    await user.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Use Output" })).toBeInTheDocument());
    expect(convertSpy).toHaveBeenCalledTimes(4);
    expect(convertSpy.mock.calls[3][0].file).toBe(jpgFile);
    expect(screen.getByRole("button", { name: "Download all (ZIP)" })).toBeEnabled();
  });

  it("applies Smart Presets across modes without auto-running, clears active highlight on manual edit, resets active mode, and disables during processing", async () => {
    const user = userEvent.setup();
    const d1 = createDeferred<CompressionResponse>();
    const compressSpy = vi
      .spyOn(compressionEngine, "compressImageFile")
      .mockReturnValueOnce(d1.promise);

    render(<CompressorApp />);
    const input = screen.getByLabelText("Select image files") as HTMLInputElement;
    const jpg = makeFile(JPEG_HEADER, "sample.jpg", "image/jpeg", 1024, 1);
    await user.upload(input, [jpg]);
    await waitFor(() => expect(screen.getByText("1 image queued")).toBeInTheDocument());

    // Apply Web Optimized preset -> stays in Compress mode, sets WebP + 80%, does NOT auto-run
    const webOptBtn = screen.getByRole("button", { name: "Web Optimized" });
    await user.click(webOptBtn);
    expect(webOptBtn).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("Output format")).toHaveValue("image/webp");
    expect(compressSpy).not.toHaveBeenCalled();

    // Manual edit clears active preset highlight
    await user.selectOptions(screen.getByLabelText("Output format"), "image/jpeg");
    expect(webOptBtn).toHaveAttribute("aria-pressed", "false");

    // Apply Full HD Resize -> switches to Resize mode without touching queue
    const fullHdBtn = screen.getByRole("button", { name: "Full HD Resize" });
    await user.click(fullHdBtn);
    expect(fullHdBtn).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Resize tool" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByLabelText("Dimension preset")).toHaveValue("full-hd");
    expect(screen.getByText("1 image queued")).toBeInTheDocument();

    // Reset restores only active Resize mode defaults (dimensions mode)
    await user.click(screen.getByRole("button", { name: "Reset" }));
    expect(fullHdBtn).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByLabelText("Width (px)")).toHaveValue(1280);

    // Presets and Reset are disabled while processing
    await user.click(screen.getByRole("button", { name: "Web Optimized" }));
    await user.click(screen.getByRole("button", { name: "Compress" }));
    expect(screen.getByRole("button", { name: "Web Optimized" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Reset" })).toBeDisabled();

    d1.resolve({
      ok: true,
      result: {
        blob: new Blob([new Uint8Array(500)], { type: "image/webp" }),
        outputFormat: "image/webp",
        originalBytes: 1024,
        outputBytes: 500,
        bytesSaved: 524,
        bytesDelta: -524,
        percentSaved: 51.2,
        status: "compressed",
        dimensions: { width: 100, height: 100 },
        warnings: [],
      },
    });
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Web Optimized" })).toBeEnabled(),
    );
  });

  it("supports Crop mode with automatic Loupe view, letterboxed preview bounds, per-file crop state, aspect preset reset, and Cancel mode restoration", async () => {
    const user = userEvent.setup();
    vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
      const name = blob instanceof File ? blob.name : "blob";
      return `blob:mock-${name}`;
    });
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});

    render(<CompressorApp />);
    const input = screen.getByLabelText("Select image files") as HTMLInputElement;
    const jpg = makeFile(JPEG_HEADER, "wide.jpg", "image/jpeg", 2000, 1);
    const png = makeFile(PNG_HEADER, "tall.png", "image/png", 1500, 2);
    await user.upload(input, [jpg, png]);
    await waitFor(() => expect(screen.getByText("2 images queued")).toBeInTheDocument());

    // Enter Resize first so we can verify Cancel restores previous non-crop mode
    await user.click(screen.getByRole("button", { name: "Resize tool" }));
    expect(screen.getByRole("button", { name: "Contact Sheet" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    // Switch to Crop tool -> automatically switches to Loupe view
    await user.click(screen.getByRole("button", { name: "Crop tool" }));
    expect(screen.getByRole("button", { name: "Crop tool" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "Loupe" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByText("Crop · Original")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Split" })).not.toBeInTheDocument();

    // Simulate image load with letterboxed object-contain box for wide.jpg (1600x900)
    const img1 = screen.getByAltText("Original preview of wide.jpg") as HTMLImageElement;
    Object.defineProperty(img1, "naturalWidth", { configurable: true, value: 1600 });
    Object.defineProperty(img1, "naturalHeight", { configurable: true, value: 900 });
    const frame1 = img1.parentElement!;
    vi.spyOn(frame1, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      width: 400,
      height: 300,
      right: 400,
      bottom: 300,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect);
    vi.spyOn(img1, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      width: 400,
      height: 300,
      right: 400,
      bottom: 300,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect);
    fireEvent.load(img1);

    await waitFor(() => expect(screen.getByLabelText("Width (px)")).toHaveValue(1600));
    expect(screen.getByLabelText("Height (px)")).toHaveValue(900);
    expect(screen.getByRole("region", { name: "Crop selection" })).toBeInTheDocument();

    // Spacebar and Z must not trigger Hold Original or Loupe/Split while cropping
    fireEvent.keyDown(window, { code: "Space" });
    expect(screen.queryByText("Showing Original")).not.toBeInTheDocument();

    // Change aspect preset to 1:1 on wide.jpg -> 900x900 square
    await user.selectOptions(screen.getByLabelText("Aspect ratio"), "1:1");
    expect(screen.getByLabelText("Width (px)")).toHaveValue(900);
    expect(screen.getByLabelText("Height (px)")).toHaveValue(900);

    // Switch to second file (tall.png 600x800) -> independent per-file crop state
    await user.click(screen.getByText("tall.png"));
    const img2 = screen.getByAltText("Original preview of tall.png") as HTMLImageElement;
    Object.defineProperty(img2, "naturalWidth", { configurable: true, value: 600 });
    Object.defineProperty(img2, "naturalHeight", { configurable: true, value: 800 });
    const frame2 = img2.parentElement!;
    vi.spyOn(frame2, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      width: 300,
      height: 400,
      right: 300,
      bottom: 400,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect);
    vi.spyOn(img2, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      width: 300,
      height: 400,
      right: 300,
      bottom: 400,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect);
    fireEvent.load(img2);

    await waitFor(() => expect(screen.getByLabelText("Width (px)")).toHaveValue(600));
    expect(screen.getByLabelText("Height (px)")).toHaveValue(800);
    // PNG-only active file hides Quality slider when output format is original
    expect(screen.queryByLabelText("Quality")).not.toBeInTheDocument();

    // Switch back to wide.jpg -> 1:1 900x900 crop is preserved
    await user.click(screen.getByText("wide.jpg"));
    expect(screen.getByLabelText("Width (px)")).toHaveValue(900);
    expect(screen.getByLabelText("Height (px)")).toHaveValue(900);

    // Reset crop resets active file's crop rect (900x900 for 1:1 preset)
    await user.click(screen.getByRole("button", { name: "Reset crop" }));
    expect(screen.getByLabelText("Width (px)")).toHaveValue(900);

    // Cancel restores previous non-crop mode (Resize)
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("button", { name: "Resize tool" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("crops original file, preserves previous result on cancel/failure, updates on success, supports JPEG alpha flatten, Retry, and downloads", async () => {
    const user = userEvent.setup();
    vi.spyOn(URL, "createObjectURL").mockImplementation(() => "blob:mock-url");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const zipSpy = vi
      .spyOn(zipDownload, "downloadZipArchive")
      .mockResolvedValue(undefined as never);

    // 1. Produce an existing compression result on photo.png (1000 B -> 400 B)
    vi.spyOn(compressionEngine, "compressImageFile").mockResolvedValueOnce({
      ok: true,
      result: {
        blob: new Blob([new Uint8Array(400)], { type: "image/png" }),
        outputFormat: "image/png",
        originalBytes: 1000,
        outputBytes: 400,
        bytesSaved: 600,
        bytesDelta: -600,
        percentSaved: 60,
        status: "compressed",
        dimensions: { width: 1000, height: 800 },
        warnings: [],
      },
    });

    const dCancel = createDeferred<CropResponse>();
    const dFail = createDeferred<CropResponse>();
    const dSuccess = createDeferred<CropResponse>();
    const cropSpy = vi
      .spyOn(cropEngine, "cropImageFile")
      .mockReturnValueOnce(dCancel.promise)
      .mockReturnValueOnce(dFail.promise)
      .mockReturnValueOnce(dSuccess.promise);

    render(<CompressorApp />);
    const input = screen.getByLabelText("Select image files") as HTMLInputElement;
    const pngFile = makeFile(PNG_HEADER, "photo.png", "image/png", 1000, 1);
    await user.upload(input, [pngFile]);
    await waitFor(() => expect(screen.getByText("1 image queued")).toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "Compress" }));
    await waitFor(() => expect(screen.getAllByText("400 B").length).toBeGreaterThan(0));

    // 2. Switch to Crop mode -> shows original image, Smart Presets unhighlighted
    await user.click(screen.getByRole("button", { name: "Crop tool" }));
    expect(screen.getByRole("button", { name: "Web Optimized" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );

    const img = screen.getByAltText("Original preview of photo.png") as HTMLImageElement;
    Object.defineProperty(img, "naturalWidth", { configurable: true, value: 1000 });
    Object.defineProperty(img, "naturalHeight", { configurable: true, value: 800 });
    vi.spyOn(img.parentElement!, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      width: 500,
      height: 400,
      right: 500,
      bottom: 400,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect);
    vi.spyOn(img, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      width: 500,
      height: 400,
      right: 500,
      bottom: 400,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect);
    fireEvent.load(img);
    await waitFor(() => expect(screen.getByRole("button", { name: "Apply Crop" })).toBeEnabled());

    // 3. Start crop and Stop (cancel) -> previous 400 B result must be preserved
    await user.click(screen.getByRole("button", { name: "Apply Crop" }));
    expect(cropSpy).toHaveBeenCalledTimes(1);
    expect(cropSpy.mock.calls[0][0].file).toBe(pngFile);

    await user.click(screen.getByRole("button", { name: "Stop" }));
    dCancel.resolve({
      ok: false,
      code: "CANCELLED",
      message: "Crop was cancelled.",
    });
    await waitFor(() => expect(screen.getByText("Cancelled")).toBeInTheDocument());
    expect(screen.getAllByText("400 B").length).toBeGreaterThan(0);

    // 4. Select JPEG output without alpha flatten -> failure preserves 400 B result
    await user.selectOptions(screen.getByLabelText("Output format"), "image/jpeg");
    await user.click(screen.getByRole("button", { name: "Apply Crop" }));
    dFail.resolve({
      ok: false,
      code: "TRANSPARENCY_REQUIRES_CONFIRMATION",
      message: "Enable transparency flattening to export PNG as JPEG.",
    });
    await waitFor(() =>
      expect(
        screen.getByText("Enable transparency flattening to export PNG as JPEG."),
      ).toBeInTheDocument(),
    );
    expect(screen.getAllByText("400 B").length).toBeGreaterThan(0);

    // 5. Enable JPEG alpha flatten and Retry -> updates result to 320 B
    await user.click(
      screen.getByRole("switch", { name: "Flatten transparency to white" }),
    );
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(cropSpy).toHaveBeenCalledTimes(3);
    expect(cropSpy.mock.calls[2][0].file).toBe(pngFile);
    expect(cropSpy.mock.calls[2][0].allowAlphaFlatten).toBe(true);
    expect(cropSpy.mock.calls[2][0].outputFormat).toBe("image/jpeg");

    dSuccess.resolve({
      ok: true,
      result: {
        blob: new Blob([new Uint8Array(320)], { type: "image/jpeg" }),
        outputFormat: "image/jpeg",
        originalBytes: 1000,
        outputBytes: 320,
        bytesSaved: 680,
        bytesDelta: -680,
        percentSaved: 68,
        status: "compressed",
        originalDimensions: { width: 1000, height: 800 },
        outputDimensions: { width: 500, height: 400 },
        appliedCrop: { x: 0, y: 0, width: 500, height: 400 },
        requestedQuality: 90,
        alphaFlattened: true,
        warnings: [],
      },
    });

    await waitFor(() => expect(screen.getAllByText("320 B").length).toBeGreaterThan(0));
    expect(screen.getByText("1000×800 → 500×400")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Download all (ZIP)" }));
    expect(zipSpy).toHaveBeenCalledTimes(1);
  });

  it("aborts active crop on Remove and Unmount without stale updates", async () => {
    const user = userEvent.setup();
    vi.spyOn(URL, "createObjectURL").mockImplementation(() => "blob:mock-url");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});

    const signals: AbortSignal[] = [];
    const d1 = createDeferred<CropResponse>();
    const d2 = createDeferred<CropResponse>();

    vi.spyOn(cropEngine, "cropImageFile")
      .mockImplementationOnce(async (req) => {
        if (req.signal) signals.push(req.signal);
        return d1.promise;
      })
      .mockImplementationOnce(async (req) => {
        if (req.signal) signals.push(req.signal);
        return d2.promise;
      });

    const { unmount } = render(<CompressorApp />);
    const input = screen.getByLabelText("Select image files") as HTMLInputElement;
    const f1 = makeFile(JPEG_HEADER, "one.jpg", "image/jpeg", 1000, 1);
    const f2 = makeFile(JPEG_HEADER, "two.jpg", "image/jpeg", 1000, 2);
    await user.upload(input, [f1, f2]);
    await waitFor(() => expect(screen.getByText("2 images queued")).toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "Crop tool" }));
    const img1 = screen.getByAltText("Original preview of one.jpg") as HTMLImageElement;
    Object.defineProperty(img1, "naturalWidth", { configurable: true, value: 800 });
    Object.defineProperty(img1, "naturalHeight", { configurable: true, value: 600 });
    vi.spyOn(img1.parentElement!, "getBoundingClientRect").mockReturnValue({
      left: 0, top: 0, width: 400, height: 300, right: 400, bottom: 300, x: 0, y: 0, toJSON: () => ({}),
    } as DOMRect);
    vi.spyOn(img1, "getBoundingClientRect").mockReturnValue({
      left: 0, top: 0, width: 400, height: 300, right: 400, bottom: 300, x: 0, y: 0, toJSON: () => ({}),
    } as DOMRect);
    fireEvent.load(img1);

    await waitFor(() => expect(screen.getByRole("button", { name: "Apply Crop" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Apply Crop" }));
    expect(signals[0]?.aborted).toBe(false);

    // Removing active file aborts its crop signal
    await user.click(screen.getByRole("button", { name: "Remove one.jpg" }));
    expect(signals[0]?.aborted).toBe(true);
    d1.resolve({ ok: false, code: "CANCELLED", message: "Cancelled" });

    // Start crop on second file and unmount -> aborts cleanly
    const img2 = screen.getByAltText("Original preview of two.jpg") as HTMLImageElement;
    Object.defineProperty(img2, "naturalWidth", { configurable: true, value: 800 });
    Object.defineProperty(img2, "naturalHeight", { configurable: true, value: 600 });
    vi.spyOn(img2.parentElement!, "getBoundingClientRect").mockReturnValue({
      left: 0, top: 0, width: 400, height: 300, right: 400, bottom: 300, x: 0, y: 0, toJSON: () => ({}),
    } as DOMRect);
    vi.spyOn(img2, "getBoundingClientRect").mockReturnValue({
      left: 0, top: 0, width: 400, height: 300, right: 400, bottom: 300, x: 0, y: 0, toJSON: () => ({}),
    } as DOMRect);
    fireEvent.load(img2);

    await waitFor(() => expect(screen.getByRole("button", { name: "Apply Crop" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Apply Crop" }));
    expect(signals[1]?.aborted).toBe(false);

    unmount();
    expect(signals[1]?.aborted).toBe(true);
    d2.resolve({ ok: false, code: "CANCELLED", message: "Cancelled" });
  });

  it("prevents stale source dimensions when switching entries or removing an actively cropping entry (5000x4000 -> 1200x800 -> EXIF 800x1200)", async () => {
    const user = userEvent.setup();
    vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
      const name = blob instanceof File ? blob.name : "blob";
      return `blob:mock-${name}`;
    });
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});

    const dPending = createDeferred<CropResponse>();
    vi.spyOn(cropEngine, "cropImageFile").mockReturnValueOnce(dPending.promise);

    render(<CompressorApp />);
    const input = screen.getByLabelText("Select image files") as HTMLInputElement;
    const large = makeFile(PNG_HEADER, "large-5000x4000.png", "image/png", 2000, 1);
    const landscape = makeFile(JPEG_HEADER, "landscape-1200x800.jpg", "image/jpeg", 1500, 2);
    const exif = makeFile(JPEG_HEADER, "exif-rot6-1200x800.jpg", "image/jpeg", 1500, 3);
    await user.upload(input, [large, landscape, exif]);
    await waitFor(() => expect(screen.getByText("3 images queued")).toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "Crop tool" }));

    const mockImgBounds = (img: HTMLImageElement, natW: number, natH: number) => {
      Object.defineProperty(img, "naturalWidth", { configurable: true, value: natW });
      Object.defineProperty(img, "naturalHeight", { configurable: true, value: natH });
      vi.spyOn(img.parentElement!, "getBoundingClientRect").mockReturnValue({
        left: 0, top: 0, width: 400, height: 300, right: 400, bottom: 300, x: 0, y: 0, toJSON: () => ({}),
      } as DOMRect);
      vi.spyOn(img, "getBoundingClientRect").mockReturnValue({
        left: 0, top: 0, width: 400, height: 300, right: 400, bottom: 300, x: 0, y: 0, toJSON: () => ({}),
      } as DOMRect);
      fireEvent.load(img);
    };

    // 1. Load large-5000x4000.png and set 1:1 (4000x4000)
    const imgLarge = screen.getByAltText("Original preview of large-5000x4000.png") as HTMLImageElement;
    mockImgBounds(imgLarge, 5000, 4000);
    await waitFor(() => expect(screen.getByLabelText("Width (px)")).toHaveValue(5000));
    await user.selectOptions(screen.getByLabelText("Aspect ratio"), "1:1");
    expect(screen.getByLabelText("Width (px)")).toHaveValue(4000);

    // 2. Switch to exif-rot6-1200x800.jpg (EXIF oriented 800x1200) and back to large
    await user.click(screen.getByText("exif-rot6-1200x800.jpg"));
    const imgExif = screen.getByAltText("Original preview of exif-rot6-1200x800.jpg") as HTMLImageElement;
    mockImgBounds(imgExif, 800, 1200);
    await waitFor(() => expect(screen.getByLabelText("Width (px)")).toHaveValue(800));
    expect(screen.getByLabelText("Height (px)")).toHaveValue(1200);

    // Return to large-5000x4000.png -> restores 1:1 4000x4000 crop state
    await user.click(screen.getByText("large-5000x4000.png"));
    await waitFor(() => expect(screen.getByLabelText("Width (px)")).toHaveValue(4000));

    // 3. Start crop on large-5000x4000.png and remove it while processing -> next entry landscape-1200x800.jpg must NOT inherit 5000 or 4000
    await user.click(screen.getByRole("button", { name: "Apply Crop" }));
    await user.click(screen.getByRole("button", { name: "Remove large-5000x4000.png" }));
    dPending.resolve({ ok: false, code: "CANCELLED", message: "Cancelled" });

    // Before landscape image loads, Width must not be 5000/4000; after load it must be 1200x800
    const imgLandscape = await screen.findByAltText("Original preview of landscape-1200x800.jpg");
    expect(screen.getByLabelText("Width (px)")).not.toHaveValue(5000);
    expect(screen.getByLabelText("Width (px)")).not.toHaveValue(4000);
    mockImgBounds(imgLandscape as HTMLImageElement, 1200, 800);
    await waitFor(() => expect(screen.getByLabelText("Width (px)")).toHaveValue(1200));
    expect(screen.getByLabelText("Height (px)")).toHaveValue(800);
  });
});
