import type { SupportedImageFormat } from "../../types/image";

interface SampleSpec {
  name: string;
  mimeType: SupportedImageFormat;
  quality?: number;
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
}

const SAMPLE_SPECS: SampleSpec[] = [
  {
    name: "landscape-study.jpg",
    mimeType: "image/jpeg",
    quality: 0.94,
    draw: (ctx, w, h) => {
      const sky = ctx.createLinearGradient(0, 0, 0, h * 0.65);
      sky.addColorStop(0, "#243b55");
      sky.addColorStop(0.6, "#8e6c62");
      sky.addColorStop(1, "#e7b183");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = "rgba(255, 240, 210, 0.9)";
      ctx.beginPath();
      ctx.arc(w * 0.72, h * 0.34, 42, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#2b2a29";
      ctx.beginPath();
      ctx.moveTo(0, h * 0.68);
      ctx.lineTo(w * 0.28, h * 0.52);
      ctx.lineTo(w * 0.56, h * 0.64);
      ctx.lineTo(w * 0.84, h * 0.48);
      ctx.lineTo(w, h * 0.62);
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fill();
    },
  },
  {
    name: "transparent-badge.png",
    mimeType: "image/png",
    draw: (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "#c84b31";
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, Math.min(w, h) * 0.34, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, Math.min(w, h) * 0.24, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = "#141414";
      ctx.fillRect(w * 0.42, h * 0.42, w * 0.16, h * 0.16);
    },
  },
  {
    name: "editorial-card.webp",
    mimeType: "image/webp",
    quality: 0.92,
    draw: (ctx, w, h) => {
      ctx.fillStyle = "#f6f6f4";
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = "#c6c6be";
      ctx.lineWidth = 2;
      ctx.strokeRect(28, 28, w - 56, h - 56);

      ctx.fillStyle = "#141414";
      ctx.fillRect(56, 64, w * 0.42, h - 128);

      ctx.fillStyle = "#c84b31";
      ctx.beginPath();
      ctx.arc(w * 0.74, h * 0.46, 54, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#54544e";
      ctx.fillRect(w * 0.62, h * 0.68, w * 0.24, 10);
      ctx.fillRect(w * 0.62, h * 0.74, w * 0.18, 10);
    },
  },
];

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: SupportedImageFormat,
  quality?: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error(`Unable to generate ${mimeType} sample image.`));
        }
      },
      mimeType,
      quality,
    );
  });
}

/**
 * Generates three local in-browser sample images (JPEG, transparent PNG, WebP)
 * without external network requests.
 */
export async function createSampleRollFiles(): Promise<File[]> {
  if (typeof document === "undefined") {
    return [];
  }

  const width = 640;
  const height = 420;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");

  if (!ctx) {
    throw new Error("Canvas 2D context is unavailable.");
  }

  const files: File[] = [];
  for (const spec of SAMPLE_SPECS) {
    ctx.clearRect(0, 0, width, height);
    spec.draw(ctx, width, height);
    const blob = await canvasToBlob(canvas, spec.mimeType, spec.quality);
    files.push(
      new File([blob], spec.name, {
        type: blob.type || spec.mimeType,
        lastModified: 1700000000000,
      }),
    );
  }

  return files;
}
