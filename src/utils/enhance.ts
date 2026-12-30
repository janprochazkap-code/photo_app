import type { EnhanceOptions, PhotoItem } from '../types';

export const DEFAULT_ENHANCE_OPTIONS: EnhanceOptions = {
  autoLevels: true,
  autoWhiteBalance: true,
  shadowLift: true,
  unsharpMask: true,
  vibrance: false,
  scope: 'kept_best',
};

export function hasAnyEnhancement(opts?: EnhanceOptions): boolean {
  if (!opts) return false;
  return Boolean(
    opts.autoLevels ||
      opts.autoWhiteBalance ||
      opts.shadowLift ||
      opts.unsharpMask ||
      opts.vibrance
  );
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

function findPercentile(hist: Uint32Array, total: number, pct: number): number {
  const target = total * pct;
  let acc = 0;
  for (let i = 0; i < 256; i += 1) {
    acc += hist[i];
    if (acc >= target) return i;
  }
  return 255;
}

/**
 * Applies fast, conservative, 100% local image enhancements directly on a 2D canvas.
 * Originals on disk are never touched; this operates only on preview/export copies.
 */
export function applyEnhancementsToCanvas(canvas: HTMLCanvasElement, opts: EnhanceOptions): void {
  if (!hasAnyEnhancement(opts)) return;
  const w = canvas.width;
  const h = canvas.height;
  if (w < 3 || h < 3) return;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;

  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;
  const pixelCount = w * h;

  // Compute histogram and mean RGB in a single pass
  const histR = new Uint32Array(256);
  const histG = new Uint32Array(256);
  const histB = new Uint32Array(256);
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let sumLum = 0;

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    histR[r] += 1;
    histG[g] += 1;
    histB[b] += 1;
    sumR += r;
    sumG += g;
    sumB += b;
    sumLum += 0.299 * r + 0.587 * g + 0.114 * b;
  }

  const meanR = sumR / pixelCount;
  const meanG = sumG / pixelCount;
  const meanB = sumB / pixelCount;
  const meanLum = sumLum / pixelCount;

  // 1. Gray-World White Balance gains (clamped gently ±12% to preserve warm sunsets)
  let wbR = 1;
  let wbG = 1;
  let wbB = 1;
  if (opts.autoWhiteBalance && meanR > 8 && meanG > 8 && meanB > 8) {
    const avg = (meanR + meanG + meanB) / 3;
    // Blend 50% toward neutral gray-world and clamp tightly
    wbR = Math.max(0.88, Math.min(1.12, 1 + (avg / meanR - 1) * 0.5));
    wbG = Math.max(0.92, Math.min(1.08, 1 + (avg / meanG - 1) * 0.5));
    wbB = Math.max(0.88, Math.min(1.12, 1 + (avg / meanB - 1) * 0.5));
  }

  // 2. Mild Auto Levels LUT (1%–99% per channel blended 55% so highlights stay soft)
  const lutR = new Uint8Array(256);
  const lutG = new Uint8Array(256);
  const lutB = new Uint8Array(256);

  const buildChannelLut = (hist: Uint32Array, wbGain: number, out: Uint8Array) => {
    const lo = opts.autoLevels ? findPercentile(hist, pixelCount, 0.01) : 0;
    const hi = opts.autoLevels ? findPercentile(hist, pixelCount, 0.99) : 255;
    const span = hi - lo;
    const applyStretch = opts.autoLevels && span > 40 && span < 245;

    for (let v = 0; v < 256; v += 1) {
      let val = v;
      if (applyStretch) {
        const stretched = Math.max(0, Math.min(255, ((v - lo) / span) * 255));
        val = v * 0.45 + stretched * 0.55;
      }
      val = val * wbGain;
      out[v] = clampByte(val);
    }
  };

  buildChannelLut(histR, wbR, lutR);
  buildChannelLut(histG, wbG, lutG);
  buildChannelLut(histB, wbB, lutB);

  // 3. Adaptive Shadow Lift LUT strength (stronger only when photo is actually dark)
  const shadowStrength =
    opts.shadowLift && meanLum < 120
      ? Math.min(0.42, ((120 - meanLum) / 120) * 0.48)
      : opts.shadowLift
        ? 0.08
        : 0;

  // Apply color LUT + adaptive shadow lift + subtle vibrance in one pass
  for (let i = 0; i < data.length; i += 4) {
    let r = lutR[data[i]];
    let g = lutG[data[i + 1]];
    let b = lutB[data[i + 2]];

    if (shadowStrength > 0) {
      const lumNorm = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      if (lumNorm < 0.65 && lumNorm > 0.004) {
        // Smooth lift peaking in dark-mids, fading to 0 at 0.65
        const mask = Math.pow(1 - lumNorm / 0.65, 1.8);
        const factor = 1 + shadowStrength * mask * 1.15;
        r = clampByte(r * factor);
        g = clampByte(g * factor);
        b = clampByte(b * factor);
      }
    }

    if (opts.vibrance) {
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const sat = maxC > 0 ? (maxC - minC) / maxC : 0;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      // Gentle boost peaking for muted colors, minimal change on already vivid/skin tones
      const boost = 0.22 * (1 - sat);
      r = clampByte(lum + (r - lum) * (1 + boost));
      g = clampByte(lum + (g - lum) * (1 + boost));
      b = clampByte(lum + (b - lum) * (1 + boost));
    }

    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
  }

  // 4. Conservative 3×3 Unsharp Mask (no harsh ringing)
  if (opts.unsharpMask) {
    const src = new Uint8ClampedArray(data);
    const amount = 0.36;
    const threshold = 4; // ignore flat noise
    const stride = w * 4;

    for (let y = 1; y < h - 1; y += 1) {
      const row = y * stride;
      for (let x = 1; x < w - 1; x += 1) {
        const idx = row + x * 4;
        for (let c = 0; c < 3; c += 1) {
          const center = src[idx + c];
          const avg =
            (src[idx - stride - 4 + c] +
              src[idx - stride + c] +
              src[idx - stride + 4 + c] +
              src[idx - 4 + c] +
              src[idx + 4 + c] +
              src[idx + stride - 4 + c] +
              src[idx + stride + c] +
              src[idx + stride + 4 + c]) *
            0.125;
          const diff = center - avg;
          if (Math.abs(diff) > threshold) {
            data[idx + c] = clampByte(center + diff * amount);
          }
        }
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
}

async function decodePhotoForCanvas(photo: PhotoItem): Promise<{
  drawable: ImageBitmap | HTMLImageElement;
  width: number;
  height: number;
  close: () => void;
}> {
  if (typeof createImageBitmap === 'function' && photo.file.type !== 'image/svg+xml') {
    const bitmap = await createImageBitmap(photo.file, { imageOrientation: 'from-image' });
    return {
      drawable: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      close: () => bitmap.close(),
    };
  }
  const url = URL.createObjectURL(photo.file);
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Failed to decode ${photo.name}`));
    };
    el.src = url;
  });
  return {
    drawable: img,
    width: img.naturalWidth || img.width,
    height: img.naturalHeight || img.height,
    close: () => URL.revokeObjectURL(url),
  };
}

/**
 * Generates an enhanced output Blob for saving to disk / ZIP without touching the original file.
 */
export async function enhancePhotoBlob(
  photo: PhotoItem,
  opts: EnhanceOptions,
  jpegQuality = 0.92
): Promise<Blob> {
  if (!photo.supported || photo.file.type === 'image/svg+xml' || !hasAnyEnhancement(opts)) {
    return photo.file;
  }

  const decoded = await decodePhotoForCanvas(photo);
  try {
    const rot = ((photo.rotation % 360) + 360) % 360;
    const swapped = rot === 90 || rot === 270;
    const canvasW = swapped ? decoded.height : decoded.width;
    const canvasH = swapped ? decoded.width : decoded.height;

    const canvas = document.createElement('canvas');
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return photo.file;

    const mime =
      photo.file.type === 'image/png' || photo.file.type === 'image/webp'
        ? photo.file.type
        : 'image/jpeg';

    if (mime === 'image/jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvasW, canvasH);
    }

    ctx.save();
    ctx.translate(canvasW / 2, canvasH / 2);
    ctx.rotate((rot * Math.PI) / 180);
    ctx.drawImage(decoded.drawable, -decoded.width / 2, -decoded.height / 2);
    ctx.restore();

    applyEnhancementsToCanvas(canvas, opts);

    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => {
          if (result) resolve(result);
          else reject(new Error(`Failed to encode enhanced ${photo.name}`));
        },
        mime,
        mime === 'image/png' ? undefined : jpegQuality
      );
    });
  } finally {
    decoded.close();
  }
}

/**
 * Generates a fast downscaled enhanced preview Object URL for Before/After comparison in Loupe.
 * Caller is responsible for revoking the returned URL when no longer needed.
 */
export async function renderEnhancedPreviewUrl(
  photo: PhotoItem,
  opts: EnhanceOptions,
  maxEdge = 1100
): Promise<string | null> {
  if (!photo.supported || photo.file.type === 'image/svg+xml' || !hasAnyEnhancement(opts)) {
    return null;
  }

  const decoded = await decodePhotoForCanvas(photo);
  try {
    const longest = Math.max(decoded.width, decoded.height, 1);
    const scale = Math.min(1, maxEdge / longest);
    const w = Math.max(1, Math.round(decoded.width * scale));
    const h = Math.max(1, Math.round(decoded.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;

    ctx.drawImage(decoded.drawable, 0, 0, w, h);
    applyEnhancementsToCanvas(canvas, opts);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((res) => resolve(res), 'image/jpeg', 0.9)
    );
    return blob ? URL.createObjectURL(blob) : null;
  } finally {
    decoded.close();
  }
}
