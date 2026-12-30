import exifr from 'exifr';
import type { DuplicateGroup, HistogramData, PhotoExif, PhotoItem } from '../types';
import { computeQualityScore } from './quality';

async function computeSha256(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

async function parseExif(file: File): Promise<PhotoExif | undefined> {
  try {
    const data = await exifr.parse(file, {
      pick: [
        'Make',
        'Model',
        'LensModel',
        'DateTimeOriginal',
        'CreateDate',
        'FocalLength',
        'FNumber',
        'ExposureTime',
        'ISO',
        'latitude',
        'longitude',
        'Orientation',
        'ColorSpace',
      ],
      translateValues: false,
      reviveValues: true,
    });

    if (!data || typeof data !== 'object') return undefined;

    const rawDate = data.DateTimeOriginal ?? data.CreateDate;
    let dateTaken: number | undefined;
    if (rawDate instanceof Date && !Number.isNaN(rawDate.getTime())) {
      dateTaken = rawDate.getTime();
    } else if (typeof rawDate === 'string') {
      const normalized = rawDate.replace(/^(\d{4}):(\d{2}):(\d{2})/, '$1-$2-$3');
      const parsed = Date.parse(normalized);
      if (!Number.isNaN(parsed)) dateTaken = parsed;
    }

    const exif: PhotoExif = {
      make: typeof data.Make === 'string' ? data.Make.trim() : undefined,
      model: typeof data.Model === 'string' ? data.Model.trim() : undefined,
      lens: typeof data.LensModel === 'string' ? data.LensModel.trim() : undefined,
      dateTaken,
      focalLength: typeof data.FocalLength === 'number' ? data.FocalLength : undefined,
      aperture: typeof data.FNumber === 'number' ? data.FNumber : undefined,
      exposureTime: typeof data.ExposureTime === 'number' ? data.ExposureTime : undefined,
      iso: typeof data.ISO === 'number' ? data.ISO : undefined,
      latitude: typeof data.latitude === 'number' ? data.latitude : undefined,
      longitude: typeof data.longitude === 'number' ? data.longitude : undefined,
      orientation: typeof data.Orientation === 'number' ? data.Orientation : undefined,
      colorSpace:
        data.ColorSpace === 1
          ? 'sRGB'
          : data.ColorSpace === 65535
            ? 'Uncalibrated'
            : typeof data.ColorSpace === 'string'
              ? data.ColorSpace
              : undefined,
    };

    const hasAnyValue = Object.values(exif).some((v) => v !== undefined);
    return hasAnyValue ? exif : undefined;
  } catch {
    return undefined;
  }
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return `#${clamp(r).toString(16).padStart(2, '0')}${clamp(g)
    .toString(16)
    .padStart(2, '0')}${clamp(b).toString(16).padStart(2, '0')}`;
}

function computeDHash(canvas: HTMLCanvasElement, sourceWidth: number, sourceHeight: number): string {
  const dCanvas = document.createElement('canvas');
  dCanvas.width = 9;
  dCanvas.height = 8;
  const ctx = dCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return '';
  ctx.drawImage(canvas, 0, 0, sourceWidth, sourceHeight, 0, 0, 9, 8);
  const { data } = ctx.getImageData(0, 0, 9, 8);

  let hex = '';
  let byte = 0;
  let bitCount = 0;

  for (let y = 0; y < 8; y += 1) {
    for (let x = 0; x < 8; x += 1) {
      const i1 = (y * 9 + x) * 4;
      const i2 = (y * 9 + x + 1) * 4;
      const g1 = data[i1] * 0.299 + data[i1 + 1] * 0.587 + data[i1 + 2] * 0.114;
      const g2 = data[i2] * 0.299 + data[i2 + 1] * 0.587 + data[i2 + 2] * 0.114;
      byte = (byte << 1) | (g1 > g2 ? 1 : 0);
      bitCount += 1;
      if (bitCount === 8) {
        hex += byte.toString(16).padStart(2, '0');
        byte = 0;
        bitCount = 0;
      }
    }
  }
  return hex;
}

function computeMetricsAndPalette(canvas: HTMLCanvasElement): {
  sharpness: number;
  brightness: number;
  shadowClip: number;
  highlightClip: number;
  meanSaturation: number;
  nearWhiteRatio: number;
  edgeDensity: number;
  contrastSpread: number;
  centerSharpnessRatio: number;
  histogram: HistogramData;
  palette: string[];
} {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const emptyHist: HistogramData = {
    r: new Array(32).fill(0),
    g: new Array(32).fill(0),
    b: new Array(32).fill(0),
    l: new Array(32).fill(0),
  };

  if (!ctx || w < 3 || h < 3) {
    return {
      sharpness: 50,
      brightness: 128,
      shadowClip: 0,
      highlightClip: 0,
      meanSaturation: 0,
      nearWhiteRatio: 0,
      edgeDensity: 0,
      contrastSpread: 200,
      centerSharpnessRatio: 1,
      histogram: emptyHist,
      palette: [],
    };
  }

  const { data } = ctx.getImageData(0, 0, w, h);
  const pixelCount = w * h;
  const gray = new Float32Array(pixelCount);

  const histR = new Array<number>(32).fill(0);
  const histG = new Array<number>(32).fill(0);
  const histB = new Array<number>(32).fill(0);
  const histL = new Array<number>(32).fill(0);

  let sumLum = 0;
  let sumSat = 0;
  let shadows = 0;
  let highlights = 0;
  let nearWhite = 0;

  // Coarse 3D color buckets for fast dominant swatch extraction
  const buckets = new Map<string, { r: number; g: number; b: number; count: number }>();

  for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    gray[p] = lum;
    sumLum += lum;

    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const sat = maxC > 0 ? (maxC - minC) / maxC : 0;
    sumSat += sat;

    if (lum < 8) shadows += 1;
    if (lum > 247) highlights += 1;
    if (lum > 222 && sat < 0.18) nearWhite += 1;

    histR[Math.min(31, r >> 3)] += 1;
    histG[Math.min(31, g >> 3)] += 1;
    histB[Math.min(31, b >> 3)] += 1;
    histL[Math.min(31, Math.floor(lum) >> 3)] += 1;

    if (p % 6 === 0) {
      const key = `${r >> 5}-${g >> 5}-${b >> 5}`;
      const existing = buckets.get(key);
      if (existing) {
        existing.r += r;
        existing.g += g;
        existing.b += b;
        existing.count += 1;
      } else {
        buckets.set(key, { r, g, b, count: 1 });
      }
    }
  }

  // Laplacian variance for focus/blur estimation + strong edge density for documents/UI
  // + center/rule-of-thirds sharpness ratio (detects sharp subject with blurred bokeh background)
  let lapSum = 0;
  let lapSqSum = 0;
  let lapCount = 0;
  let strongEdges = 0;
  let centerEnergy = 0;
  let centerCount = 0;
  let borderEnergy = 0;
  let borderCount = 0;
  const cx0 = Math.floor(w * 0.22);
  const cx1 = Math.ceil(w * 0.78);
  const cy0 = Math.floor(h * 0.2);
  const cy1 = Math.ceil(h * 0.8);

  for (let y = 1; y < h - 1; y += 1) {
    const row = y * w;
    const inCenterY = y >= cy0 && y <= cy1;
    for (let x = 1; x < w - 1; x += 1) {
      const idx = row + x;
      const lap =
        gray[idx - w] + gray[idx + w] + gray[idx - 1] + gray[idx + 1] - 4 * gray[idx];
      const absLap = Math.abs(lap);
      lapSum += lap;
      lapSqSum += lap * lap;
      lapCount += 1;
      if (absLap > 55) strongEdges += 1;
      if (inCenterY && x >= cx0 && x <= cx1) {
        centerEnergy += absLap;
        centerCount += 1;
      } else {
        borderEnergy += absLap;
        borderCount += 1;
      }
    }
  }

  const meanLap = lapCount > 0 ? lapSum / lapCount : 0;
  const variance = lapCount > 0 ? lapSqSum / lapCount - meanLap * meanLap : 0;
  const meanCenter = centerCount > 0 ? centerEnergy / centerCount : 1;
  const meanBorder = borderCount > 0 ? borderEnergy / borderCount : 1;
  const centerSharpnessRatio = Number(
    Math.max(0.2, Math.min(3.5, meanCenter / Math.max(1, meanBorder))).toFixed(2)
  );
  // Compress typical JPEG Laplacian variance range (~20–1400) smoothly into 0–100
  const normalizedSharpness = Math.max(
    0,
    Math.min(100, Math.round(((Math.log10(Math.max(1, variance)) - 1.2) / 2.0) * 100))
  );

  // Estimate contrast spread (p95 - p5 luminance using 32-bin histogram)
  const p5Target = pixelCount * 0.05;
  const p95Target = pixelCount * 0.95;
  let cum = 0;
  let p5Bin = 0;
  let p95Bin = 31;
  let foundP5 = false;
  for (let bin = 0; bin < 32; bin += 1) {
    cum += histL[bin];
    if (!foundP5 && cum >= p5Target) {
      p5Bin = bin;
      foundP5 = true;
    }
    if (cum >= p95Target) {
      p95Bin = bin;
      break;
    }
  }
  const contrastSpread = Math.round(((p95Bin - p5Bin) / 31) * 255);

  // Normalize histograms to 0–1
  const maxHist = Math.max(1, ...histR, ...histG, ...histB, ...histL);
  const histogram: HistogramData = {
    r: histR.map((v) => v / maxHist),
    g: histG.map((v) => v / maxHist),
    b: histB.map((v) => v / maxHist),
    l: histL.map((v) => v / maxHist),
  };

  // Pick up to 4 well-separated dominant color swatches
  const sortedBuckets = Array.from(buckets.values()).sort((a, b) => b.count - a.count);
  const palette: string[] = [];
  const pickedRgb: Array<[number, number, number]> = [];
  for (const bucket of sortedBuckets) {
    const r = bucket.r / bucket.count;
    const g = bucket.g / bucket.count;
    const b = bucket.b / bucket.count;
    const isDistinct = pickedRgb.every(
      ([pr, pg, pb]) => Math.hypot(r - pr, g - pg, b - pb) > 38
    );
    if (isDistinct) {
      pickedRgb.push([r, g, b]);
      palette.push(rgbToHex(r, g, b));
    }
    if (palette.length >= 4) break;
  }

  return {
    sharpness: normalizedSharpness,
    brightness: Math.round(sumLum / pixelCount),
    shadowClip: Number(((shadows / pixelCount) * 100).toFixed(1)),
    highlightClip: Number(((highlights / pixelCount) * 100).toFixed(1)),
    meanSaturation: Math.round((sumSat / pixelCount) * 100),
    nearWhiteRatio: Number(((nearWhite / pixelCount) * 100).toFixed(1)),
    edgeDensity: Number(((strongEdges / Math.max(1, lapCount)) * 100).toFixed(1)),
    contrastSpread,
    centerSharpnessRatio,
    histogram,
    palette,
  };
}

function loadImageBitmapOrElement(
  file: File,
  previewUrl: string
): Promise<{
  width: number;
  height: number;
  drawTo: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  close: () => void;
}> {
  if (typeof createImageBitmap === 'function' && file.type !== 'image/svg+xml') {
    return createImageBitmap(file, { imageOrientation: 'from-image' })
      .then((bitmap) => ({
        width: bitmap.width,
        height: bitmap.height,
        drawTo: (ctx: CanvasRenderingContext2D, w: number, h: number) => {
          ctx.drawImage(bitmap, 0, 0, w, h);
        },
        close: () => bitmap.close(),
      }))
      .catch(() => loadViaImageElement(previewUrl));
  }
  return loadViaImageElement(previewUrl);
}

function loadViaImageElement(previewUrl: string) {
  return new Promise<{
    width: number;
    height: number;
    drawTo: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
    close: () => void;
  }>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      resolve({
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        drawTo: (ctx, w, h) => {
          ctx.drawImage(img, 0, 0, w, h);
        },
        close: () => {
          img.src = '';
        },
      });
    };
    img.onerror = () => reject(new Error('Could not decode image'));
    img.src = previewUrl;
  });
}

export async function analyzePhoto(item: PhotoItem): Promise<Partial<PhotoItem>> {
  const [sha256, exif] = await Promise.all([
    computeSha256(item.file).catch(() => undefined),
    item.supported ? parseExif(item.file) : Promise.resolve(undefined),
  ]);

  if (!item.supported) {
    return {
      sha256,
      exif,
      analyzed: true,
    };
  }

  const previewUrl = URL.createObjectURL(item.file);

  try {
    const decoded = await loadImageBitmapOrElement(item.file, previewUrl);
    const width = decoded.width;
    const height = decoded.height;
    const maxThumb = 480;
    const scale = Math.min(1, maxThumb / Math.max(1, width, height));
    const tw = Math.max(1, Math.round(width * scale));
    const th = Math.max(1, Math.round(height * scale));

    const thumbCanvas = document.createElement('canvas');
    thumbCanvas.width = tw;
    thumbCanvas.height = th;
    const tCtx = thumbCanvas.getContext('2d', { willReadFrequently: true });

    let thumbnailUrl: string | undefined;
    let dhash: string | undefined;
    let metrics = {
      sharpness: undefined as number | undefined,
      brightness: undefined as number | undefined,
      shadowClip: undefined as number | undefined,
      highlightClip: undefined as number | undefined,
      meanSaturation: undefined as number | undefined,
      nearWhiteRatio: undefined as number | undefined,
      edgeDensity: undefined as number | undefined,
      contrastSpread: undefined as number | undefined,
      centerSharpnessRatio: undefined as number | undefined,
      histogram: undefined as HistogramData | undefined,
      palette: [] as string[],
    };

    if (tCtx) {
      decoded.drawTo(tCtx, tw, th);
      thumbnailUrl = thumbCanvas.toDataURL('image/jpeg', 0.8);
      dhash = computeDHash(thumbCanvas, tw, th);

      // Compute sharpness & histogram on a consistent 224px max-edge canvas
      const mScale = Math.min(1, 224 / Math.max(1, tw, th));
      const mw = Math.max(16, Math.round(tw * mScale));
      const mh = Math.max(16, Math.round(th * mScale));
      const mCanvas = document.createElement('canvas');
      mCanvas.width = mw;
      mCanvas.height = mh;
      const mCtx = mCanvas.getContext('2d', { willReadFrequently: true });
      if (mCtx) {
        mCtx.drawImage(thumbCanvas, 0, 0, mw, mh);
        metrics = computeMetricsAndPalette(mCanvas);
      }
    }

    decoded.close();

    const megapixels = (width * height) / 1_000_000;
    const quality = computeQualityScore({
      supported: item.supported,
      decodeError: undefined,
      sharpness: metrics.sharpness,
      brightness: metrics.brightness,
      shadowClip: metrics.shadowClip,
      highlightClip: metrics.highlightClip,
      contrastSpread: metrics.contrastSpread,
      megapixels,
      meanSaturation: metrics.meanSaturation,
      centerSharpnessRatio: metrics.centerSharpnessRatio,
    });

    return {
      previewUrl,
      thumbnailUrl,
      width,
      height,
      aspectRatio: height > 0 ? width / height : 1,
      megapixels,
      sha256,
      dhash,
      exif,
      sharpness: metrics.sharpness,
      brightness: metrics.brightness,
      shadowClip: metrics.shadowClip,
      highlightClip: metrics.highlightClip,
      meanSaturation: metrics.meanSaturation,
      nearWhiteRatio: metrics.nearWhiteRatio,
      edgeDensity: metrics.edgeDensity,
      contrastSpread: metrics.contrastSpread,
      centerSharpnessRatio: metrics.centerSharpnessRatio,
      qualityScore: quality?.score,
      qualityBreakdown: quality?.breakdown,
      histogram: metrics.histogram,
      palette: metrics.palette,
      analyzed: true,
    };
  } catch (err) {
    return {
      previewUrl,
      sha256,
      exif,
      decodeError: err instanceof Error ? err.message : 'Unable to decode image',
      analyzed: true,
    };
  }
}

export function hammingDistanceHex(a: string, b: string): number {
  if (!a || !b || a.length !== b.length) return 64;
  let dist = 0;
  for (let i = 0; i < a.length; i += 1) {
    const xor = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    // Population count of 4-bit nibble
    dist += ((xor & 1) ? 1 : 0) + ((xor & 2) ? 1 : 0) + ((xor & 4) ? 1 : 0) + ((xor & 8) ? 1 : 0);
  }
  return dist;
}

export function computeDuplicateGroups(
  photos: PhotoItem[],
  similarityThreshold = 8
): {
  exactGroups: DuplicateGroup[];
  similarGroups: DuplicateGroup[];
  exactIds: Set<string>;
  similarIds: Set<string>;
} {
  // 1. Exact byte duplicates via SHA-256
  const byHash = new Map<string, PhotoItem[]>();
  for (const photo of photos) {
    if (!photo.sha256) continue;
    const list = byHash.get(photo.sha256);
    if (list) list.push(photo);
    else byHash.set(photo.sha256, [photo]);
  }

  const exactGroups: DuplicateGroup[] = [];
  const exactIds = new Set<string>();
  let exactIdx = 1;
  for (const list of byHash.values()) {
    if (list.length < 2) continue;
    const totalSize = list.reduce((acc, p) => acc + p.size, 0);
    const keepSize = Math.max(...list.map((p) => p.size));
    list.forEach((p) => exactIds.add(p.id));
    exactGroups.push({
      id: `exact-${exactIdx++}`,
      type: 'exact',
      photoIds: list.map((p) => p.id),
      totalSize,
      reclaimableSize: totalSize - keepSize,
      minSimilarityPercent: 100,
      maxSimilarityPercent: 100,
    });
  }

  // 2. Visually similar / near-duplicate clustering via Union-Find on dHash
  // Deduplicate exact matches down to one representative per hash so exact pairs don't clutter similar groups
  const representatives: PhotoItem[] = [];
  const seenHashes = new Set<string>();
  for (const p of photos) {
    if (!p.dhash || !p.supported) continue;
    if (p.sha256) {
      if (seenHashes.has(p.sha256)) continue;
      seenHashes.add(p.sha256);
    }
    representatives.push(p);
  }

  const parent = representatives.map((_, i) => i);
  const find = (x: number): number => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  };
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  for (let i = 0; i < representatives.length; i += 1) {
    const ha = representatives[i].dhash!;
    for (let j = i + 1; j < representatives.length; j += 1) {
      if (hammingDistanceHex(ha, representatives[j].dhash!) <= similarityThreshold) {
        union(i, j);
      }
    }
  }

  const clusters = new Map<number, PhotoItem[]>();
  for (let i = 0; i < representatives.length; i += 1) {
    const root = find(i);
    const list = clusters.get(root);
    if (list) list.push(representatives[i]);
    else clusters.set(root, [representatives[i]]);
  }

  const similarGroups: DuplicateGroup[] = [];
  const similarIds = new Set<string>();
  let simIdx = 1;
  for (const list of clusters.values()) {
    if (list.length < 2) continue;
    const totalSize = list.reduce((acc, p) => acc + p.size, 0);
    const largest = Math.max(...list.map((p) => p.size));
    let minDist = 64;
    let maxDist = 0;
    for (let i = 0; i < list.length; i += 1) {
      for (let j = i + 1; j < list.length; j += 1) {
        if (!list[i].dhash || !list[j].dhash) continue;
        const d = hammingDistanceHex(list[i].dhash!, list[j].dhash!);
        if (d < minDist) minDist = d;
        if (d > maxDist) maxDist = d;
      }
    }
    const maxSimilarityPercent = Math.round(((64 - minDist) / 64) * 100);
    const minSimilarityPercent = Math.round(((64 - maxDist) / 64) * 100);
    list.forEach((p) => similarIds.add(p.id));
    similarGroups.push({
      id: `sim-${simIdx++}`,
      type: 'similar',
      photoIds: list.map((p) => p.id),
      totalSize,
      reclaimableSize: totalSize - largest,
      minSimilarityPercent,
      maxSimilarityPercent,
    });
  }

  exactGroups.sort((a, b) => b.reclaimableSize - a.reclaimableSize);
  similarGroups.sort(
    (a, b) =>
      (b.maxSimilarityPercent ?? 0) - (a.maxSimilarityPercent ?? 0) ||
      b.photoIds.length - a.photoIds.length
  );

  return { exactGroups, similarGroups, exactIds, similarIds };
}
