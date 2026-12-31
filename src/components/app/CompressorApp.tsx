import { useCallback, useEffect, useRef, useState, type DragEvent } from "react";
import { compressImageFile } from "../../engine/compression/compressionEngine";
import {
  getPresetTargetBytes,
  parseTargetSizeInput,
} from "../../engine/compression/targetSizeParser";
import {
  convertImageFile,
  DEFAULT_CONVERT_QUALITY,
} from "../../engine/converting/convertEngine";
import {
  createInitialCropRect,
  isValidSourceDimensions,
  validateCropRect,
} from "../../engine/cropping/cropCalculator";
import { cropImageFile } from "../../engine/cropping/cropEngine";
import {
  BUILT_IN_PRESETS,
  getActivePresetId,
  getDefaultCompressSettings,
  getDefaultConvertSettings,
  getDefaultResizeSettings,
} from "../../engine/presets/builtInPresets";
import { resizeImageFile } from "../../engine/resizing/resizeEngine";
import {
  buildOutputFilename,
  triggerBlobDownload,
} from "../../engine/utils/download";
import { formatBytes } from "../../engine/utils/fileSize";
import { createSampleRollFiles } from "../../engine/utils/sampleRoll";
import {
  downloadZipArchive,
  getEligibleZipCount,
  type ZipCandidateStatus,
} from "../../engine/utils/zipDownload";
import { validateImageBatch } from "../../engine/validation/validateImage";
import type {
  CompressionMode,
  ImageDimensions,
  TargetSizePreset,
  TargetSizeUnit,
} from "../../types/compression";
import type { CropAspectPreset, CropRect } from "../../types/crop";
import type { SupportedImageFormat, ValidationFailure } from "../../types/image";
import type { SmartPreset, ToolMode } from "../../types/presets";
import type { ResizeConfig, ResizeMode, ResizePreset } from "../../types/resize";
import {
  CompressionSettings,
  type OutputFormatOption,
} from "../compression/CompressionSettings";
import { ConvertSettings } from "../convert/ConvertSettings";
import { CropOverlay } from "../crop/CropOverlay";
import { CropSettings } from "../crop/CropSettings";
import { PresetBar } from "../presets/PresetBar";
import {
  LightTablePreview,
  type InspectMode,
} from "../preview/LightTablePreview";
import { SpecsDrawer } from "../preview/SpecsDrawer";
import {
  isResizeConfigValid,
  ResizeSettings,
} from "../resize/ResizeSettings";
import { Button } from "../ui/Button";
import { cn } from "../ui/cn";
import { Toast, type ToastVariant } from "../ui/Toast";
import {
  FileQueue,
  type QueuedFileItem,
  type SelectedOutputChoice,
} from "../upload/FileQueue";
import { UploadZone } from "../upload/UploadZone";

interface QueueEntry extends QueuedFileItem {
  fingerprint: string;
  file: File;
}

type AppToolMode = ToolMode | "crop";

interface FileCropState {
  aspectPreset: CropAspectPreset;
  crop: CropRect;
}

interface RunSettingsSnapshot {
  toolMode: AppToolMode;
  mode: CompressionMode;
  outputFormat: OutputFormatOption;
  quality: number;
  targetBytes?: number;
  allowAlphaFlatten: boolean;
  resize?: ResizeConfig;
  crop?: CropRect;
}

interface NoticeItem {
  id: string;
  variant: ToastVariant;
  title: string;
  description: string;
}

type WorkspaceViewMode = "loupe" | "sheet";

function getNoticeTitle(failure: ValidationFailure): string {
  switch (failure.code) {
    case "EMPTY_FILE":
      return `Empty file skipped: ${failure.file.name}`;
    case "FILE_TOO_LARGE":
      return `File too large: ${failure.file.name}`;
    case "UNSUPPORTED_FORMAT":
      return `Unsupported format: ${failure.file.name}`;
    case "READ_ERROR":
      return `Unreadable file: ${failure.file.name}`;
    case "DUPLICATE_FILE":
      return `Duplicate skipped: ${failure.file.name}`;
    case "QUEUE_LIMIT_REACHED":
      return `Queue limit reached: ${failure.file.name}`;
  }
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || tag === "BUTTON") {
    return true;
  }
  return target.isContentEditable;
}

export function CompressorApp() {
  const [entries, setEntries] = useState<QueueEntry[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<WorkspaceViewMode>("sheet");
  const [inspectMode, setInspectMode] = useState<InspectMode>("split");
  const [holdOriginal, setHoldOriginal] = useState(false);
  const [showHistogram, setShowHistogram] = useState(true);
  const [specsOpen, setSpecsOpen] = useState(false);

  const [notices, setNotices] = useState<NoticeItem[]>([]);
  const [isValidating, setIsValidating] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isZipping, setIsZipping] = useState(false);
  const [isStageDragging, setIsStageDragging] = useState(false);
  const [activeFileName, setActiveFileName] = useState<string | null>(null);

  const [toolMode, setToolMode] = useState<AppToolMode>("compress");
  const previousToolModeRef = useRef<ToolMode>("compress");
  const toolModeRef = useRef<AppToolMode>("compress");
  const [mode, setMode] = useState<CompressionMode>("quality");
  const [outputFormat, setOutputFormat] = useState<OutputFormatOption>("original");
  const [quality, setQuality] = useState(80);
  const [targetPreset, setTargetPreset] = useState<TargetSizePreset>("200kb");
  const [customTargetValue, setCustomTargetValue] = useState("");
  const [customTargetUnit, setCustomTargetUnit] = useState<TargetSizeUnit>("KB");
  const [allowAlphaFlatten, setAllowAlphaFlatten] = useState(false);

  const [resizeMode, setResizeMode] = useState<ResizeMode>("dimensions");
  const [widthInput, setWidthInput] = useState("1280");
  const [heightInput, setHeightInput] = useState("");
  const [maintainAspectRatio, setMaintainAspectRatio] = useState(true);
  const [percentageInput, setPercentageInput] = useState("50");
  const [maxWidthInput, setMaxWidthInput] = useState("1920");
  const [maxHeightInput, setMaxHeightInput] = useState("1080");
  const [preset, setPreset] = useState<ResizePreset>("full-hd");
  const [allowUpscale, setAllowUpscale] = useState(false);
  const [resizeOutputFormat, setResizeOutputFormat] =
    useState<OutputFormatOption>("original");
  const [resizeAllowAlphaFlatten, setResizeAllowAlphaFlatten] = useState(false);

  const [convertTargetFormat, setConvertTargetFormat] =
    useState<SupportedImageFormat>("image/webp");
  const [convertQuality, setConvertQuality] = useState(DEFAULT_CONVERT_QUALITY);
  const [convertAllowAlphaFlatten, setConvertAllowAlphaFlatten] =
    useState(false);

  const [cropOutputFormat, setCropOutputFormat] =
    useState<OutputFormatOption>("original");
  const [cropQuality, setCropQuality] = useState(90);
  const [cropAllowAlphaFlatten, setCropAllowAlphaFlatten] = useState(false);
  const [sourceDimensionsById, setSourceDimensionsById] = useState<
    Record<string, ImageDimensions>
  >({});
  const [cropStatesById, setCropStatesById] = useState<
    Record<string, FileCropState>
  >({});

  const idCounterRef = useRef(0);
  const entriesRef = useRef<QueueEntry[]>([]);
  const isProcessingRef = useRef(false);
  const isZippingRef = useRef(false);
  const stopRequestedRef = useRef(false);
  const runIdRef = useRef(0);
  const stageDragDepthRef = useRef(0);
  const addInputRef = useRef<HTMLInputElement>(null);
  const controllersRef = useRef<Map<string, AbortController>>(new Map());
  const mountedRef = useRef(true);

  const syncEntries = (updater: (prev: QueueEntry[]) => QueueEntry[]) => {
    setEntries((prev) => {
      const next = updater(prev);
      entriesRef.current = next;
      return next;
    });
  };

  useEffect(() => {
    toolModeRef.current = toolMode;
  }, [toolMode]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      runIdRef.current += 1;
      stopRequestedRef.current = true;
      for (const controller of controllersRef.current.values()) {
        controller.abort();
      }
      controllersRef.current.clear();
    };
  }, []);

  // Keep activeId synchronized with entries.
  useEffect(() => {
    if (entries.length === 0) {
      if (activeId !== null) setActiveId(null);
      return;
    }
    if (!activeId || !entries.some((entry) => entry.id === activeId)) {
      setActiveId(entries[0].id);
    }
  }, [entries, activeId]);

  // Scoped keyboard shortcuts for the Light Table.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (specsOpen || entriesRef.current.length === 0) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (isEditableElement(event.target)) return;

      const inCropMode = toolModeRef.current === "crop";

      if (event.code === "Space") {
        if (inCropMode) return;
        event.preventDefault();
        setHoldOriginal(true);
        return;
      }

      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        setActiveId((prev) => {
          const list = entriesRef.current;
          if (list.length === 0) return null;
          const idx = list.findIndex((item) => item.id === prev);
          const current = idx >= 0 ? idx : 0;
          const delta = event.key === "ArrowRight" ? 1 : -1;
          const nextIdx = (current + delta + list.length) % list.length;
          return list[nextIdx].id;
        });
        return;
      }

      if (event.key === "g" || event.key === "G") {
        if (inCropMode) return;
        event.preventDefault();
        setViewMode((prev) => (prev === "loupe" ? "sheet" : "loupe"));
        return;
      }

      if (event.key === "z" || event.key === "Z") {
        if (inCropMode) return;
        event.preventDefault();
        setInspectMode((prev) => (prev === "split" ? "loupe" : "split"));
      }
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.code === "Space") {
        setHoldOriginal(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
    };
  }, [specsOpen]);

  const nextId = (prefix: string): string => {
    idCounterRef.current += 1;
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return `${prefix}-${crypto.randomUUID()}`;
    }
    return `${prefix}-${idCounterRef.current}`;
  };

  const handleFilesSelected = async (files: File[]) => {
    if (files.length === 0) return;

    setIsValidating(true);
    try {
      const existingFingerprints = new Set(
        entriesRef.current.map((entry) => entry.fingerprint),
      );
      const result = await validateImageBatch(files, {
        existingCount: entriesRef.current.length,
        existingFingerprints,
      });

      if (!mountedRef.current) return;

      if (result.accepted.length > 0) {
        const added: QueueEntry[] = result.accepted.map((item) => ({
          id: nextId("img"),
          fingerprint: item.fingerprint,
          file: item.file,
          name: item.file.name,
          sizeBytes: item.file.size,
          detectedFormat: item.detectedFormat,
          mimeMismatch: item.mimeMismatch,
          status: "queued",
        }));
        syncEntries((prev) => [...prev, ...added]);
        setActiveId((prev) => prev ?? added[0].id);
      }

      if (result.rejected.length > 0) {
        const newNotices: NoticeItem[] = result.rejected.map((failure) => ({
          id: nextId("notice"),
          variant:
            failure.code === "DUPLICATE_FILE" || failure.code === "QUEUE_LIMIT_REACHED"
              ? "warning"
              : "error",
          title: getNoticeTitle(failure),
          description: failure.message,
        }));
        setNotices((prev) => [...prev, ...newNotices]);
      }
    } finally {
      if (mountedRef.current) {
        setIsValidating(false);
      }
    }
  };

  const handleOpenSamples = async () => {
    if (isValidating || isProcessing) return;
    try {
      const sampleFiles = await createSampleRollFiles();
      if (sampleFiles.length > 0) {
        await handleFilesSelected(sampleFiles);
      }
    } catch {
      if (mountedRef.current) {
        setNotices((prev) => [
          ...prev,
          {
            id: nextId("notice"),
            variant: "error",
            title: "Sample roll unavailable",
            description: "Unable to generate local sample images in this browser.",
          },
        ]);
      }
    }
  };

  const selectToolMode = (nextMode: AppToolMode) => {
    if (isProcessingRef.current) return;
    if (nextMode !== "crop") {
      previousToolModeRef.current = nextMode;
    } else if (entriesRef.current.length > 0) {
      setViewMode("loupe");
    }
    setToolMode(nextMode);
  };

  const handleSourceDimensionsChange = useCallback(
    (id: string, dimensions: ImageDimensions) => {
      if (!isValidSourceDimensions(dimensions)) return;
      setSourceDimensionsById((prev) => {
        const existing = prev[id];
        if (
          existing &&
          existing.width === dimensions.width &&
          existing.height === dimensions.height
        ) {
          return prev;
        }
        return { ...prev, [id]: dimensions };
      });
      setCropStatesById((prev) => {
        if (prev[id]) return prev;
        return {
          ...prev,
          [id]: {
            aspectPreset: "free",
            crop: createInitialCropRect(dimensions, "free"),
          },
        };
      });
    },
    [],
  );

  const handleCropAspectPresetChange = (nextPreset: CropAspectPreset) => {
    if (!activeEntry) return;
    const dims = sourceDimensionsById[activeEntry.id];
    if (!dims || !isValidSourceDimensions(dims)) return;
    const nextCrop = createInitialCropRect(dims, nextPreset);
    setCropStatesById((prev) => ({
      ...prev,
      [activeEntry.id]: {
        aspectPreset: nextPreset,
        crop: nextCrop,
      },
    }));
  };

  const handleCropRectChange = (nextCrop: CropRect) => {
    if (!activeEntry) return;
    setCropStatesById((prev) => {
      const current = prev[activeEntry.id];
      if (!current) return prev;
      return {
        ...prev,
        [activeEntry.id]: {
          ...current,
          crop: nextCrop,
        },
      };
    });
  };

  const handleCropReset = () => {
    if (!activeEntry || isProcessingRef.current) return;
    const dims = sourceDimensionsById[activeEntry.id];
    if (!dims || !isValidSourceDimensions(dims)) return;
    setCropStatesById((prev) => {
      const currentPreset = prev[activeEntry.id]?.aspectPreset ?? "free";
      return {
        ...prev,
        [activeEntry.id]: {
          aspectPreset: currentPreset,
          crop: createInitialCropRect(dims, currentPreset),
        },
      };
    });
  };

  const handleCropCancel = () => {
    if (isProcessingRef.current) return;
    setToolMode(previousToolModeRef.current);
  };

  const resolveRunSettings = (): RunSettingsSnapshot | null => {
    if (toolMode === "crop") {
      if (!activeEntry) return null;
      const dims = sourceDimensionsById[activeEntry.id];
      const cropState = cropStatesById[activeEntry.id];
      if (!dims || !cropState) return null;
      const validation = validateCropRect(cropState.crop, dims);
      if (!validation.ok) return null;
      return {
        toolMode: "crop",
        mode: "quality",
        outputFormat: cropOutputFormat,
        quality: cropQuality,
        allowAlphaFlatten: cropAllowAlphaFlatten,
        crop: validation.crop,
      };
    }

    if (toolMode === "convert") {
      return {
        toolMode: "convert",
        mode: "quality",
        outputFormat: convertTargetFormat,
        quality: convertQuality,
        allowAlphaFlatten: convertAllowAlphaFlatten,
      };
    }

    if (toolMode === "resize") {
      if (
        !isResizeConfigValid({
          resizeMode,
          widthInput,
          heightInput,
          maintainAspectRatio,
          percentageInput,
          maxWidthInput,
          maxHeightInput,
          preset,
        })
      ) {
        return null;
      }

      const toNum = (raw: string): number | undefined => {
        const trimmed = raw.trim();
        return trimmed.length > 0 ? Number(trimmed) : undefined;
      };

      const resize: ResizeConfig = {
        mode: resizeMode,
        width: toNum(widthInput),
        height: toNum(heightInput),
        maintainAspectRatio,
        percentage: toNum(percentageInput),
        maxWidth: toNum(maxWidthInput),
        maxHeight: toNum(maxHeightInput),
        preset,
        allowUpscale,
      };

      return {
        toolMode: "resize",
        mode: "quality",
        outputFormat: resizeOutputFormat,
        quality: 90,
        allowAlphaFlatten: resizeAllowAlphaFlatten,
        resize,
      };
    }

    if (mode === "quality") {
      return {
        toolMode: "compress",
        mode: "quality",
        outputFormat,
        quality,
        allowAlphaFlatten,
      };
    }

    if (targetPreset !== "custom") {
      return {
        toolMode: "compress",
        mode: "target-size",
        outputFormat,
        quality,
        targetBytes: getPresetTargetBytes(targetPreset),
        allowAlphaFlatten,
      };
    }

    const parsed = parseTargetSizeInput(customTargetValue, customTargetUnit);
    if (!parsed.ok) {
      return null;
    }

    return {
      toolMode: "compress",
      mode: "target-size",
      outputFormat,
      quality,
      targetBytes: parsed.bytes,
      allowAlphaFlatten,
    };
  };

  const runSequentialCompression = async (
    targetIds: readonly string[],
    settings: RunSettingsSnapshot,
  ) => {
    if (isProcessingRef.current || targetIds.length === 0) {
      return;
    }

    isProcessingRef.current = true;
    stopRequestedRef.current = false;
    const runId = ++runIdRef.current;
    setIsProcessing(true);

    try {
      for (const id of targetIds) {
        if (!mountedRef.current || stopRequestedRef.current || runId !== runIdRef.current) {
          break;
        }

        const currentEntry = entriesRef.current.find((entry) => entry.id === id);
        if (!currentEntry) {
          continue;
        }

        const controller = new AbortController();
        controllersRef.current.set(id, controller);

        const preserveExistingResult = settings.toolMode === "crop";
        setActiveFileName(currentEntry.name);
        syncEntries((prev) =>
          prev.map((entry) =>
            entry.id === id
              ? {
                  ...entry,
                  status: "compressing",
                  errorMessage: undefined,
                  ...(preserveExistingResult
                    ? {}
                    : { result: undefined, selectedOutput: undefined }),
                }
              : entry,
          ),
        );

        const targetFormat =
          settings.outputFormat === "original"
            ? currentEntry.detectedFormat
            : settings.outputFormat;

        let response;
        let originalDimensions: ImageDimensions | undefined;
        let noopMessage: string | undefined;
        try {
          if (settings.toolMode === "crop" && settings.crop) {
            const cropRes = await cropImageFile({
              file: currentEntry.file,
              detectedFormat: currentEntry.detectedFormat,
              outputFormat: targetFormat,
              crop: settings.crop,
              quality: settings.quality,
              allowAlphaFlatten: settings.allowAlphaFlatten,
              signal: controller.signal,
            });
            if (cropRes.ok) {
              originalDimensions = cropRes.result.originalDimensions;
              response = {
                ok: true as const,
                result: {
                  blob: cropRes.result.blob,
                  outputFormat: cropRes.result.outputFormat,
                  originalBytes: cropRes.result.originalBytes,
                  outputBytes: cropRes.result.outputBytes,
                  bytesSaved: cropRes.result.bytesSaved,
                  bytesDelta: cropRes.result.bytesDelta,
                  percentSaved: cropRes.result.percentSaved,
                  status: cropRes.result.status,
                  requestedQuality: cropRes.result.requestedQuality,
                  dimensions: cropRes.result.outputDimensions,
                  warnings: cropRes.result.warnings,
                },
              };
            } else {
              response = {
                ok: false as const,
                code: cropRes.code,
                message: cropRes.message,
              };
            }
          } else if (settings.toolMode === "convert") {
            const convertRes = await convertImageFile({
              file: currentEntry.file,
              detectedFormat: currentEntry.detectedFormat,
              outputFormat: settings.outputFormat as SupportedImageFormat,
              quality: settings.quality,
              allowAlphaFlatten: settings.allowAlphaFlatten,
              signal: controller.signal,
            });
            if (convertRes.ok && convertRes.noop) {
              noopMessage = convertRes.message;
            } else if (convertRes.ok && !convertRes.noop) {
              response = {
                ok: true as const,
                result: {
                  blob: convertRes.result.blob,
                  outputFormat: convertRes.result.outputFormat,
                  originalBytes: convertRes.result.originalBytes,
                  outputBytes: convertRes.result.outputBytes,
                  bytesSaved: convertRes.result.bytesSaved,
                  bytesDelta: convertRes.result.bytesDelta,
                  percentSaved: convertRes.result.percentSaved,
                  status: convertRes.result.status,
                  requestedQuality: convertRes.result.requestedQuality,
                  dimensions: convertRes.result.dimensions,
                  warnings: convertRes.result.warnings,
                },
              };
            } else if (!convertRes.ok) {
              response = {
                ok: false as const,
                code: convertRes.code,
                message: convertRes.message,
              };
            }
          } else if (settings.toolMode === "resize" && settings.resize) {
            const resizeRes = await resizeImageFile({
              file: currentEntry.file,
              detectedFormat: currentEntry.detectedFormat,
              outputFormat: targetFormat,
              resize: settings.resize,
              quality: settings.quality,
              allowAlphaFlatten: settings.allowAlphaFlatten,
              signal: controller.signal,
            });
            if (resizeRes.ok) {
              originalDimensions = resizeRes.result.originalDimensions;
              response = {
                ok: true as const,
                result: {
                  blob: resizeRes.result.blob,
                  outputFormat: resizeRes.result.outputFormat,
                  originalBytes: resizeRes.result.originalBytes,
                  outputBytes: resizeRes.result.outputBytes,
                  bytesSaved: resizeRes.result.bytesSaved,
                  bytesDelta: resizeRes.result.bytesDelta,
                  percentSaved: resizeRes.result.percentSaved,
                  status: resizeRes.result.status,
                  requestedQuality: resizeRes.result.requestedQuality,
                  dimensions: resizeRes.result.outputDimensions,
                  warnings: resizeRes.result.warnings,
                },
              };
            } else {
              response = {
                ok: false as const,
                code: resizeRes.code,
                message: resizeRes.message,
              };
            }
          } else {
            response = await compressImageFile({
              file: currentEntry.file,
              detectedFormat: currentEntry.detectedFormat,
              outputFormat: targetFormat,
              mode: settings.mode,
              quality: settings.quality,
              targetBytes: settings.targetBytes,
              allowAlphaFlatten: settings.allowAlphaFlatten,
              signal: controller.signal,
            });
          }
        } catch {
          response = {
            ok: false as const,
            code: controller.signal.aborted ? ("CANCELLED" as const) : ("ENCODE_FAILED" as const),
            message: controller.signal.aborted
              ? "Compression was cancelled."
              : "An unexpected error occurred while processing the image.",
          };
        } finally {
          controllersRef.current.delete(id);
        }

        if (!mountedRef.current || runId !== runIdRef.current) {
          break;
        }

        const stillPresent = entriesRef.current.some((entry) => entry.id === id);
        if (!stillPresent) {
          continue;
        }

        if (noopMessage) {
          syncEntries((prev) =>
            prev.map((entry) =>
              entry.id === id
                ? {
                    ...entry,
                    status: "skipped",
                    errorMessage: noopMessage,
                    result: undefined,
                    selectedOutput: undefined,
                  }
                : entry,
            ),
          );
        } else if (response && response.ok) {
          const { result } = response;
          syncEntries((prev) =>
            prev.map((entry) =>
              entry.id === id
                ? {
                    ...entry,
                    status: result.status,
                    originalDimensions,
                    result,
                    selectedOutput:
                      result.status === "larger-than-original" ? "original" : "compressed",
                    errorMessage: undefined,
                  }
                : entry,
            ),
          );
        } else if (response && response.code === "CANCELLED") {
          syncEntries((prev) =>
            prev.map((entry) =>
              entry.id === id
                ? {
                    ...entry,
                    status: "cancelled",
                    errorMessage: undefined,
                  }
                : entry,
            ),
          );
        } else if (response) {
          syncEntries((prev) =>
            prev.map((entry) =>
              entry.id === id
                ? {
                    ...entry,
                    status: "failed",
                    errorMessage: response.message,
                  }
                : entry,
            ),
          );
        }
      }
    } finally {
      if (mountedRef.current && runId === runIdRef.current) {
        isProcessingRef.current = false;
        setIsProcessing(false);
        setActiveFileName(null);
      }
    }
  };

  const handleStartCompression = () => {
    if (isProcessingRef.current) {
      return;
    }

    const settings = resolveRunSettings();
    if (!settings) {
      return;
    }

    const eligibleIds =
      settings.toolMode === "crop"
        ? activeEntry && activeEntry.status !== "compressing"
          ? [activeEntry.id]
          : []
        : entriesRef.current
            .filter((entry) => entry.status !== "compressing")
            .map((entry) => entry.id);

    void runSequentialCompression(eligibleIds, settings);
  };

  const handleStopCompression = () => {
    stopRequestedRef.current = true;
    for (const controller of controllersRef.current.values()) {
      controller.abort();
    }
  };

  const handleRetry = (id: string) => {
    if (isProcessingRef.current) {
      return;
    }

    const settings = resolveRunSettings();
    if (!settings) {
      return;
    }

    const entry = entriesRef.current.find((item) => item.id === id);
    if (!entry || (entry.status !== "failed" && entry.status !== "cancelled")) {
      return;
    }
    void runSequentialCompression([id], settings);
  };

  const handleSelectOutput = (id: string, choice: SelectedOutputChoice) => {
    syncEntries((prev) =>
      prev.map((entry) =>
        entry.id === id ? { ...entry, selectedOutput: choice } : entry,
      ),
    );
  };

  const handleRemove = (id: string) => {
    const controller = controllersRef.current.get(id);
    if (controller) {
      controller.abort();
      controllersRef.current.delete(id);
    }
    const nextLength = entriesRef.current.filter((entry) => entry.id !== id).length;
    syncEntries((prev) => prev.filter((entry) => entry.id !== id));
    setSourceDimensionsById((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setCropStatesById((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
    if (nextLength === 0 && isProcessingRef.current) {
      stopRequestedRef.current = true;
      runIdRef.current += 1;
      isProcessingRef.current = false;
      setIsProcessing(false);
      setActiveFileName(null);
    }
  };

  const handleClearAll = () => {
    stopRequestedRef.current = true;
    runIdRef.current += 1;
    for (const controller of controllersRef.current.values()) {
      controller.abort();
    }
    controllersRef.current.clear();
    syncEntries(() => []);
    setActiveId(null);
    setSourceDimensionsById({});
    setCropStatesById({});
    isProcessingRef.current = false;
    setIsProcessing(false);
    setActiveFileName(null);
  };

  const handleDismissNotice = (id: string) => {
    setNotices((prev) => prev.filter((notice) => notice.id !== id));
  };

  const handleDownload = (id: string) => {
    const entry = entriesRef.current.find((item) => item.id === id);
    if (!entry || !entry.result) {
      return;
    }

    if (entry.selectedOutput === "original") {
      triggerBlobDownload(entry.file, entry.file.name);
      return;
    }

    const filename = buildOutputFilename(
      entry.file.name,
      entry.result.outputFormat,
    );
    triggerBlobDownload(entry.result.blob, filename);
  };

  const handleDownloadAll = async () => {
    if (isZippingRef.current) {
      return;
    }

    const snapshot = entriesRef.current.filter(
      (entry): entry is QueueEntry & { status: ZipCandidateStatus } =>
        entry.status !== "skipped",
    );
    if (getEligibleZipCount(snapshot) === 0) {
      return;
    }

    isZippingRef.current = true;
    setIsZipping(true);

    try {
      await downloadZipArchive(snapshot);
    } catch {
      if (mountedRef.current) {
        setNotices((prev) => [
          ...prev,
          {
            id: nextId("notice"),
            variant: "error",
            title: "ZIP download failed",
            description: "Unable to create the ZIP archive. Try downloading files individually.",
          },
        ]);
      }
    } finally {
      isZippingRef.current = false;
      if (mountedRef.current) {
        setIsZipping(false);
      }
    }
  };

  const handleStageDragEnter = (event: DragEvent<HTMLDivElement>) => {
    if (entries.length === 0 || isValidating || isProcessing) return;
    event.preventDefault();
    event.stopPropagation();
    stageDragDepthRef.current += 1;
    setIsStageDragging(true);
  };

  const handleStageDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (entries.length === 0 || isValidating || isProcessing) return;
    event.preventDefault();
    event.stopPropagation();
  };

  const handleStageDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (entries.length === 0 || isValidating || isProcessing) return;
    event.preventDefault();
    event.stopPropagation();
    stageDragDepthRef.current = Math.max(0, stageDragDepthRef.current - 1);
    if (stageDragDepthRef.current === 0) {
      setIsStageDragging(false);
    }
  };

  const handleStageDrop = (event: DragEvent<HTMLDivElement>) => {
    if (entries.length === 0 || isValidating || isProcessing) return;
    event.preventDefault();
    event.stopPropagation();
    stageDragDepthRef.current = 0;
    setIsStageDragging(false);
    const dropped = event.dataTransfer?.files;
    if (dropped && dropped.length > 0) {
      void handleFilesSelected(Array.from(dropped));
    }
  };

  const hasAlphaCapableFiles = entries.some(
    (entry) =>
      entry.detectedFormat === "image/png" || entry.detectedFormat === "image/webp",
  );
  const hasOnlyPngFiles =
    entries.length > 0 &&
    entries.every((entry) => entry.detectedFormat === "image/png");
  const hasSameConvertFormatFiles = entries.some(
    (entry) => entry.detectedFormat === convertTargetFormat,
  );
  const allSameConvertFormat =
    entries.length > 0 &&
    entries.every((entry) => entry.detectedFormat === convertTargetFormat);

  const activePresetId =
    toolMode === "crop"
      ? null
      : getActivePresetId({
          toolMode,
          compress: {
            mode,
            outputFormat,
            quality,
            targetPreset,
            customTargetValue,
            customTargetUnit,
            allowAlphaFlatten,
          },
          resize: {
            resizeMode,
            widthInput,
            heightInput,
            maintainAspectRatio,
            percentageInput,
            maxWidthInput,
            maxHeightInput,
            preset,
            allowUpscale,
            outputFormat: resizeOutputFormat,
            allowAlphaFlatten: resizeAllowAlphaFlatten,
          },
          convert: {
            targetFormat: convertTargetFormat,
            quality: convertQuality,
            allowAlphaFlatten: convertAllowAlphaFlatten,
          },
        });

  const handleSelectPreset = (selected: SmartPreset) => {
    if (isProcessingRef.current) {
      return;
    }

    previousToolModeRef.current = selected.toolMode;
    setToolMode(selected.toolMode);

    if (selected.toolMode === "compress") {
      setMode(selected.settings.mode);
      setOutputFormat(selected.settings.outputFormat);
      if (selected.settings.quality !== undefined) {
        setQuality(selected.settings.quality);
      }
      if (selected.settings.targetPreset !== undefined) {
        setTargetPreset(selected.settings.targetPreset);
      }
      setAllowAlphaFlatten(selected.settings.allowAlphaFlatten);
      return;
    }

    if (selected.toolMode === "resize") {
      setResizeMode(selected.settings.resizeMode);
      setPreset(selected.settings.preset);
      setAllowUpscale(selected.settings.allowUpscale);
      setResizeOutputFormat(selected.settings.outputFormat);
      setResizeAllowAlphaFlatten(selected.settings.allowAlphaFlatten);
      return;
    }

    setConvertTargetFormat(selected.settings.targetFormat);
    setConvertQuality(selected.settings.quality);
    setConvertAllowAlphaFlatten(selected.settings.allowAlphaFlatten);
  };

  const handleResetActiveMode = () => {
    if (isProcessingRef.current) {
      return;
    }

    if (toolMode === "compress") {
      const defaults = getDefaultCompressSettings();
      setMode(defaults.mode);
      setOutputFormat(defaults.outputFormat);
      setQuality(defaults.quality);
      setTargetPreset(defaults.targetPreset);
      setCustomTargetValue(defaults.customTargetValue);
      setCustomTargetUnit(defaults.customTargetUnit);
      setAllowAlphaFlatten(defaults.allowAlphaFlatten);
      return;
    }

    if (toolMode === "resize") {
      const defaults = getDefaultResizeSettings();
      setResizeMode(defaults.resizeMode);
      setWidthInput(defaults.widthInput);
      setHeightInput(defaults.heightInput);
      setMaintainAspectRatio(defaults.maintainAspectRatio);
      setPercentageInput(defaults.percentageInput);
      setMaxWidthInput(defaults.maxWidthInput);
      setMaxHeightInput(defaults.maxHeightInput);
      setPreset(defaults.preset);
      setAllowUpscale(defaults.allowUpscale);
      setResizeOutputFormat(defaults.outputFormat);
      setResizeAllowAlphaFlatten(defaults.allowAlphaFlatten);
      return;
    }

    if (toolMode === "crop") {
      setCropOutputFormat("original");
      setCropQuality(90);
      setCropAllowAlphaFlatten(false);
      handleCropReset();
      return;
    }

    const defaults = getDefaultConvertSettings();
    setConvertTargetFormat(defaults.targetFormat);
    setConvertQuality(defaults.quality);
    setConvertAllowAlphaFlatten(defaults.allowAlphaFlatten);
  };

  const activeIndex = Math.max(
    0,
    entries.findIndex((entry) => entry.id === activeId),
  );
  const activeEntry = entries.length > 0 ? entries[activeIndex] ?? entries[0] : null;
  const activeCropSourceDimensions = activeEntry
    ? (sourceDimensionsById[activeEntry.id] ?? { width: 0, height: 0 })
    : { width: 0, height: 0 };
  const activeCropState = activeEntry ? cropStatesById[activeEntry.id] : undefined;

  return (
    <div className="flex min-h-[calc(100vh-52px)] flex-col border-b border-border-subtle bg-canvas">
      {/* Compact Instrument Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle bg-surface px-4 py-2 sm:px-5">
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Tool mode"
            className="inline-flex rounded-md border border-border-subtle bg-elevated p-0.5"
          >
            <button
              type="button"
              aria-label="Compress tool"
              aria-pressed={toolMode === "compress"}
              disabled={isProcessing}
              onClick={() => selectToolMode("compress")}
              className={cn(
                "rounded-sm px-2.5 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                toolMode === "compress"
                  ? "bg-surface text-fg-primary shadow-sm"
                  : "text-fg-secondary hover:text-fg-primary",
              )}
            >
              Compress
            </button>
            <button
              type="button"
              aria-label="Resize tool"
              aria-pressed={toolMode === "resize"}
              disabled={isProcessing}
              onClick={() => selectToolMode("resize")}
              className={cn(
                "rounded-sm px-2.5 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                toolMode === "resize"
                  ? "bg-surface text-fg-primary shadow-sm"
                  : "text-fg-secondary hover:text-fg-primary",
              )}
            >
              Resize
            </button>
            <button
              type="button"
              aria-label="Convert tool"
              aria-pressed={toolMode === "convert"}
              disabled={isProcessing}
              onClick={() => selectToolMode("convert")}
              className={cn(
                "rounded-sm px-2.5 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                toolMode === "convert"
                  ? "bg-surface text-fg-primary shadow-sm"
                  : "text-fg-secondary hover:text-fg-primary",
              )}
            >
              Convert
            </button>
            <button
              type="button"
              aria-label="Crop tool"
              aria-pressed={toolMode === "crop"}
              disabled={isProcessing}
              onClick={() => selectToolMode("crop")}
              className={cn(
                "rounded-sm px-2.5 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                toolMode === "crop"
                  ? "bg-surface text-fg-primary shadow-sm"
                  : "text-fg-secondary hover:text-fg-primary",
              )}
            >
              Crop
            </button>
          </div>

          <div
            role="group"
            aria-label="Workspace view"
            className="inline-flex rounded-md border border-border-subtle bg-elevated p-0.5"
          >
            <button
              type="button"
              aria-pressed={viewMode === "loupe"}
              onClick={() => setViewMode("loupe")}
              className={cn(
                "rounded-sm px-2.5 py-1 text-xs font-medium transition-colors",
                viewMode === "loupe"
                  ? "bg-surface text-fg-primary shadow-sm"
                  : "text-fg-secondary hover:text-fg-primary",
              )}
            >
              Loupe
            </button>
            <button
              type="button"
              aria-pressed={viewMode === "sheet"}
              onClick={() => setViewMode("sheet")}
              className={cn(
                "rounded-sm px-2.5 py-1 text-xs font-medium transition-colors",
                viewMode === "sheet"
                  ? "bg-surface text-fg-primary shadow-sm"
                  : "text-fg-secondary hover:text-fg-primary",
              )}
            >
              Contact Sheet
            </button>
          </div>
        </div>

        {/* Live Telemetry */}
        <div className="hidden min-w-0 flex-1 items-center justify-center gap-2.5 truncate font-mono text-xs text-fg-secondary md:flex">
          {activeEntry && viewMode === "loupe" ? (
            <>
              <span className="max-w-[220px] truncate font-medium text-fg-primary">
                {activeEntry.name}
              </span>
              {activeEntry.result ? (
                <>
                  <span className="text-border-strong">·</span>
                  <span>
                    {activeEntry.result.dimensions.width}×{activeEntry.result.dimensions.height}
                  </span>
                  <span className="text-border-strong">·</span>
                  <span>
                    {formatBytes(activeEntry.sizeBytes)} → {formatBytes(activeEntry.result.outputBytes)}
                  </span>
                  {activeEntry.result.status === "compressed" ? (
                    <span className="font-medium text-status-success">
                      (-{activeEntry.result.percentSaved}%)
                    </span>
                  ) : null}
                </>
              ) : (
                <>
                  <span className="text-border-strong">·</span>
                  <span>{formatBytes(activeEntry.sizeBytes)}</span>
                </>
              )}
            </>
          ) : (
            <span className="text-fg-muted">
              {entries.length === 0
                ? "No image loaded"
                : `${entries.length} ${entries.length === 1 ? "frame" : "frames"} loaded`}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <input
            ref={addInputRef}
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
            className="sr-only"
            aria-label="Select image files"
            disabled={isValidating || isProcessing}
            onChange={(event) => {
              const files = event.target.files;
              if (files && files.length > 0) {
                void handleFilesSelected(Array.from(files));
              }
              event.target.value = "";
            }}
          />
          {entries.length > 0 ? (
            <Button
              variant="secondary"
              size="sm"
              disabled={isValidating || isProcessing}
              onClick={() => addInputRef.current?.click()}
            >
              Add images
            </Button>
          ) : null}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setSpecsOpen(true)}
          >
            Specs
          </Button>
        </div>
      </div>

      {/* Main Light Table Stage */}
      <div
        onDragEnter={handleStageDragEnter}
        onDragOver={handleStageDragOver}
        onDragLeave={handleStageDragLeave}
        onDrop={handleStageDrop}
        className="relative flex flex-1 flex-col"
      >
        {isStageDragging ? (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-canvas/85 backdrop-blur-xs">
            <div className="rounded-md border border-dashed border-accent bg-surface px-6 py-4 font-mono text-xs font-medium tracking-wider text-accent uppercase shadow-md">
              Release to load onto light table
            </div>
          </div>
        ) : null}

        {entries.length === 0 ? (
          <UploadZone
            onFilesSelected={handleFilesSelected}
            onOpenSamples={handleOpenSamples}
            onBrowseClick={() => addInputRef.current?.click()}
            disabled={isValidating || isProcessing}
            hasFiles={false}
          />
        ) : viewMode === "loupe" && activeEntry ? (
          <LightTablePreview
            entry={activeEntry}
            activeIndex={activeIndex}
            totalCount={entries.length}
            inspectMode={inspectMode}
            onInspectModeChange={setInspectMode}
            holdOriginal={holdOriginal}
            onHoldOriginalChange={setHoldOriginal}
            showHistogram={showHistogram}
            onToggleHistogram={() => setShowHistogram((prev) => !prev)}
            onClearAll={handleClearAll}
            onRetry={handleRetry}
            isProcessing={isProcessing}
            isCropMode={toolMode === "crop"}
            onSourceDimensionsChange={handleSourceDimensionsChange}
            renderCropOverlay={
              toolMode === "crop" && activeCropState
                ? (previewBox, sourceDimensions) => (
                    <CropOverlay
                      crop={activeCropState.crop}
                      sourceDimensions={sourceDimensions}
                      previewBox={previewBox}
                      aspectPreset={activeCropState.aspectPreset}
                      disabled={isProcessing}
                      onChange={handleCropRectChange}
                    />
                  )
                : undefined
            }
          />
        ) : null}

        {notices.length > 0 ? (
          <div className="mx-auto flex w-full max-w-3xl flex-col gap-2 px-4 py-2">
            {notices.map((notice) => (
              <Toast
                key={notice.id}
                id={notice.id}
                variant={notice.variant}
                title={notice.title}
                description={notice.description}
                onDismiss={handleDismissNotice}
              />
            ))}
          </div>
        ) : null}

        {isProcessing && activeFileName ? (
          <div
            role="status"
            aria-live="polite"
            className="border-t border-border-subtle bg-surface px-4 py-2.5 text-xs text-fg-primary sm:px-5"
          >
            <div className="flex items-center gap-2.5">
              <span
                aria-hidden="true"
                className="inline-block size-3.5 shrink-0 animate-spin rounded-full border-2 border-accent border-t-transparent motion-reduce:animate-none"
              />
              <span className="truncate">
                {toolMode === "resize"
                  ? "Resizing"
                  : toolMode === "convert"
                    ? "Converting"
                    : toolMode === "crop"
                      ? "Cropping"
                      : "Compressing"}{" "}
                <strong className="font-medium">{activeFileName}</strong>…
              </span>
            </div>
            <div
              aria-hidden="true"
              className="mt-2 h-1 w-full overflow-hidden rounded-full bg-subtle"
            >
              <div className="progress-indeterminate h-full w-1/3 rounded-full bg-accent" />
            </div>
          </div>
        ) : null}

        {/* Filmstrip (when Loupe active) or Contact Sheet (when Sheet active) */}
        <FileQueue
          items={entries}
          activeId={activeEntry?.id ?? null}
          viewMode={entries.length > 0 && viewMode === "loupe" ? "filmstrip" : "sheet"}
          outputChoiceLabel={toolMode === "compress" ? "Use Compressed" : "Use Output"}
          isProcessing={isProcessing}
          isZipping={isZipping}
          onSelectActive={(id) => {
            setActiveId(id);
            setViewMode("loupe");
          }}
          onRemove={handleRemove}
          onClearAll={handleClearAll}
          onRetry={handleRetry}
          onSelectOutput={handleSelectOutput}
          onDownload={handleDownload}
          onDownloadAll={() => {
            void handleDownloadAll();
          }}
        />
      </div>

      <PresetBar
        presets={BUILT_IN_PRESETS}
        activePresetId={activePresetId}
        disabled={isProcessing}
        onSelectPreset={handleSelectPreset}
        onReset={handleResetActiveMode}
      />

      {/* Bottom Instrument Console */}
      {toolMode === "compress" ? (
        <CompressionSettings
          mode={mode}
          onModeChange={setMode}
          outputFormat={outputFormat}
          onOutputFormatChange={setOutputFormat}
          quality={quality}
          onQualityChange={setQuality}
          targetPreset={targetPreset}
          onTargetPresetChange={setTargetPreset}
          customTargetValue={customTargetValue}
          onCustomTargetValueChange={setCustomTargetValue}
          customTargetUnit={customTargetUnit}
          onCustomTargetUnitChange={setCustomTargetUnit}
          allowAlphaFlatten={allowAlphaFlatten}
          onAllowAlphaFlattenChange={setAllowAlphaFlatten}
          hasAlphaCapableFiles={hasAlphaCapableFiles}
          hasOnlyPngFiles={hasOnlyPngFiles}
          hasFiles={entries.length > 0}
          isProcessing={isProcessing}
          onStart={handleStartCompression}
          onStop={handleStopCompression}
        />
      ) : toolMode === "resize" ? (
        <ResizeSettings
          resizeMode={resizeMode}
          onResizeModeChange={setResizeMode}
          widthInput={widthInput}
          onWidthInputChange={setWidthInput}
          heightInput={heightInput}
          onHeightInputChange={setHeightInput}
          maintainAspectRatio={maintainAspectRatio}
          onMaintainAspectRatioChange={setMaintainAspectRatio}
          percentageInput={percentageInput}
          onPercentageInputChange={setPercentageInput}
          maxWidthInput={maxWidthInput}
          onMaxWidthInputChange={setMaxWidthInput}
          maxHeightInput={maxHeightInput}
          onMaxHeightInputChange={setMaxHeightInput}
          preset={preset}
          onPresetChange={setPreset}
          allowUpscale={allowUpscale}
          onAllowUpscaleChange={setAllowUpscale}
          outputFormat={resizeOutputFormat}
          onOutputFormatChange={setResizeOutputFormat}
          allowAlphaFlatten={resizeAllowAlphaFlatten}
          onAllowAlphaFlattenChange={setResizeAllowAlphaFlatten}
          hasAlphaCapableFiles={hasAlphaCapableFiles}
          hasFiles={entries.length > 0}
          isProcessing={isProcessing}
          onStart={handleStartCompression}
          onStop={handleStopCompression}
        />
      ) : toolMode === "convert" ? (
        <ConvertSettings
          targetFormat={convertTargetFormat}
          onTargetFormatChange={setConvertTargetFormat}
          quality={convertQuality}
          onQualityChange={setConvertQuality}
          allowAlphaFlatten={convertAllowAlphaFlatten}
          onAllowAlphaFlattenChange={setConvertAllowAlphaFlatten}
          hasAlphaCapableFiles={hasAlphaCapableFiles}
          hasSameFormatFiles={hasSameConvertFormatFiles}
          allSameFormat={allSameConvertFormat}
          hasFiles={entries.length > 0}
          isProcessing={isProcessing}
          onStart={handleStartCompression}
          onStop={handleStopCompression}
        />
      ) : (
        <CropSettings
          crop={activeCropState?.crop ?? { x: 0, y: 0, width: 0, height: 0 }}
          sourceDimensions={activeCropSourceDimensions}
          aspectPreset={activeCropState?.aspectPreset ?? "free"}
          onAspectPresetChange={handleCropAspectPresetChange}
          onCropChange={handleCropRectChange}
          outputFormat={cropOutputFormat}
          onOutputFormatChange={setCropOutputFormat}
          quality={cropQuality}
          onQualityChange={setCropQuality}
          allowAlphaFlatten={cropAllowAlphaFlatten}
          onAllowAlphaFlattenChange={setCropAllowAlphaFlatten}
          hasAlphaCapableFiles={
            activeEntry
              ? activeEntry.detectedFormat === "image/png" ||
                activeEntry.detectedFormat === "image/webp"
              : hasAlphaCapableFiles
          }
          hasOnlyPngFiles={
            activeEntry
              ? activeEntry.detectedFormat === "image/png"
              : hasOnlyPngFiles
          }
          hasFiles={entries.length > 0}
          isProcessing={isProcessing}
          onReset={handleCropReset}
          onCancel={handleCropCancel}
          onStart={handleStartCompression}
          onStop={handleStopCompression}
        />
      )}

      <SpecsDrawer open={specsOpen} onClose={() => setSpecsOpen(false)} />
    </div>
  );
}
