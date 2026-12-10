"use client";

/**
 * Resize photos on the phone before upload, so a 4 MB camera photo becomes
 * ~150-300 KB on a 3G connection. WebP where the browser can encode it,
 * JPEG otherwise (older iOS Safari).
 */

export const MAIN = { maxSide: 1280, maxBytes: 300 * 1024 };
export const THUMB = { maxSide: 400, maxBytes: 30 * 1024 };

export type Resized = { blob: Blob; width: number; height: number; type: "image/webp" | "image/jpeg" };

async function decode(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if ("createImageBitmap" in window) {
    try {
      // Respects EXIF orientation so phone photos are not sideways.
      return await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch {
      /* fall through: some browsers reject the options object or HEIC */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
}

async function encode(source: CanvasImageSource, w: number, h: number, maxBytes: number): Promise<Resized> {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas not supported");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, w, h);

  // Probe WebP support once per canvas: unsupported types fall back to PNG.
  const probe = await toBlob(canvas, "image/webp", 0.8);
  const type: Resized["type"] = probe?.type === "image/webp" ? "image/webp" : "image/jpeg";

  let best: Blob | null = type === "image/webp" ? probe : null;
  for (const q of [0.8, 0.7, 0.6, 0.5, 0.4, 0.3]) {
    const blob = q === 0.8 && best ? best : await toBlob(canvas, type, q);
    if (!blob) break;
    best = blob;
    if (blob.size <= maxBytes) break;
  }
  if (!best) throw new Error("Could not encode image");
  return { blob: best, width: w, height: h, type };
}

function fit(w: number, h: number, maxSide: number) {
  const scale = Math.min(1, maxSide / Math.max(w, h));
  return { w: Math.round(w * scale), h: Math.round(h * scale) };
}

/** Returns the full-size photo and its thumbnail. */
export async function resizePhoto(file: Blob): Promise<{ main: Resized; thumb: Resized }> {
  const img = await decode(file);
  const srcW = "naturalWidth" in img ? img.naturalWidth : img.width;
  const srcH = "naturalHeight" in img ? img.naturalHeight : img.height;

  const m = fit(srcW, srcH, MAIN.maxSide);
  const main = await encode(img, m.w, m.h, MAIN.maxBytes);
  const t = fit(srcW, srcH, THUMB.maxSide);
  const thumb = await encode(img, t.w, t.h, THUMB.maxBytes);

  if ("close" in img) img.close();
  return { main, thumb };
}

export const extFor = (type: Resized["type"]) => (type === "image/webp" ? "webp" : "jpg");
