import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import type { FaceAnalysisResult, PhotoItem } from '../types';

const WASM_CDN_URLS = [
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm',
  'https://www.gstatic.com/mediapipe/tasks-vision/1.5.0',
];
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

let landmarkerPromise: Promise<FaceLandmarker> | null = null;
let quietDepth = 0;
let originalConsoleError: typeof console.error | null = null;

function isBenignTfLiteInfo(args: unknown[]): boolean {
  const first = args[0];
  if (typeof first !== 'string') return false;
  return (
    first.includes('Created TensorFlow Lite XNNPACK delegate') ||
    first.startsWith('INFO: Created TensorFlow Lite') ||
    first.startsWith('INFO: Initialized TensorFlow Lite')
  );
}

async function withQuietTfLiteInfoAsync<T>(fn: () => Promise<T>): Promise<T> {
  if (quietDepth === 0) {
    originalConsoleError = console.error;
    console.error = (...args: unknown[]) => {
      if (isBenignTfLiteInfo(args)) {
        console.info(...args);
        return;
      }
      originalConsoleError?.(...args);
    };
  }
  quietDepth += 1;
  try {
    return await fn();
  } finally {
    quietDepth -= 1;
    if (quietDepth === 0 && originalConsoleError) {
      console.error = originalConsoleError;
      originalConsoleError = null;
    }
  }
}

function withQuietTfLiteInfoSync<T>(fn: () => T): T {
  if (quietDepth === 0) {
    originalConsoleError = console.error;
    console.error = (...args: unknown[]) => {
      if (isBenignTfLiteInfo(args)) {
        console.info(...args);
        return;
      }
      originalConsoleError?.(...args);
    };
  }
  quietDepth += 1;
  try {
    return fn();
  } finally {
    quietDepth -= 1;
    if (quietDepth === 0 && originalConsoleError) {
      console.error = originalConsoleError;
      originalConsoleError = null;
    }
  }
}

async function resolveVisionTasks() {
  let lastError: unknown;
  for (const url of WASM_CDN_URLS) {
    try {
      return await FilesetResolver.forVisionTasks(url);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Failed to load vision runtime');
}

async function createFaceLandmarkerInstance(): Promise<FaceLandmarker> {
  const vision = await resolveVisionTasks();

  return withQuietTfLiteInfoAsync(async () => {
    try {
      return await FaceLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: MODEL_URL,
          delegate: 'GPU',
        },
        runningMode: 'IMAGE',
        numFaces: 6,
        outputFaceBlendshapes: true,
        minFaceDetectionConfidence: 0.5,
        minFacePresenceConfidence: 0.5,
      });
    } catch {
      // Graceful CPU fallback when WebGL/GPU delegate is unavailable in the browser/sandbox
      return FaceLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: MODEL_URL,
          delegate: 'CPU',
        },
        runningMode: 'IMAGE',
        numFaces: 6,
        outputFaceBlendshapes: true,
        minFaceDetectionConfidence: 0.5,
        minFacePresenceConfidence: 0.5,
      });
    }
  });
}

/**
 * Lazily loads the MediaPipe FaceLandmarker model once into browser memory.
 * Photos are NEVER uploaded anywhere; only the ~4 MB model weights load once into browser cache.
 */
export function getFaceLandmarker(): Promise<FaceLandmarker> {
  if (!landmarkerPromise) {
    landmarkerPromise = createFaceLandmarkerInstance().catch((err) => {
      landmarkerPromise = null;
      throw err;
    });
  }
  return landmarkerPromise;
}

function getBlendshapeScore(
  categories: Array<{ categoryName: string; score: number }>,
  name: string
): number {
  const found = categories.find((c) => c.categoryName === name);
  return found ? found.score : 0;
}

function computeRegionSharpness(
  ctx: CanvasRenderingContext2D,
  canvasW: number,
  canvasH: number,
  normX0: number,
  normY0: number,
  normX1: number,
  normY1: number
): number | undefined {
  const padX = (normX1 - normX0) * 0.1;
  const padY = (normY1 - normY0) * 0.1;
  const x0 = Math.max(0, Math.floor((normX0 - padX) * canvasW));
  const y0 = Math.max(0, Math.floor((normY0 - padY) * canvasH));
  const x1 = Math.min(canvasW, Math.ceil((normX1 + padX) * canvasW));
  const y1 = Math.min(canvasH, Math.ceil((normY1 + padY) * canvasH));
  const rw = x1 - x0;
  const rh = y1 - y0;
  if (rw < 12 || rh < 12) return undefined;

  const { data } = ctx.getImageData(x0, y0, rw, rh);
  const gray = new Float32Array(rw * rh);
  for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
    gray[p] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  }

  let lapSum = 0;
  let lapSqSum = 0;
  let count = 0;
  for (let y = 1; y < rh - 1; y += 1) {
    const row = y * rw;
    for (let x = 1; x < rw - 1; x += 1) {
      const idx = row + x;
      const lap =
        gray[idx - rw] + gray[idx + rw] + gray[idx - 1] + gray[idx + 1] - 4 * gray[idx];
      lapSum += lap;
      lapSqSum += lap * lap;
      count += 1;
    }
  }
  if (count === 0) return undefined;
  const mean = lapSum / count;
  const variance = lapSqSum / count - mean * mean;
  return Math.max(
    0,
    Math.min(100, Math.round(((Math.log10(Math.max(1, variance)) - 1.2) / 2.0) * 100))
  );
}

async function decodeToCanvas(photo: PhotoItem, maxEdge = 640): Promise<HTMLCanvasElement | null> {
  if (!photo.supported || photo.decodeError || photo.file.type === 'image/svg+xml') {
    return null;
  }

  let drawable: ImageBitmap | HTMLImageElement;
  let srcW = 0;
  let srcH = 0;
  let cleanup = () => {};

  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(photo.file, { imageOrientation: 'from-image' });
      drawable = bitmap;
      srcW = bitmap.width;
      srcH = bitmap.height;
      cleanup = () => bitmap.close();
    } catch {
      const url = photo.thumbnailUrl || photo.previewUrl;
      if (!url) return null;
      const img = await loadImage(url);
      if (!img) return null;
      drawable = img;
      srcW = img.naturalWidth || img.width;
      srcH = img.naturalHeight || img.height;
    }
  } else {
    const url = photo.thumbnailUrl || photo.previewUrl;
    if (!url) return null;
    const img = await loadImage(url);
    if (!img) return null;
    drawable = img;
    srcW = img.naturalWidth || img.width;
    srcH = img.naturalHeight || img.height;
  }

  try {
    if (srcW < 24 || srcH < 24) return null;
    const scale = Math.min(1, maxEdge / Math.max(srcW, srcH));
    const w = Math.max(16, Math.round(srcW * scale));
    const h = Math.max(16, Math.round(srcH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(drawable, 0, 0, w, h);
    return canvas;
  } finally {
    cleanup();
  }
}

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/**
 * Runs local MediaPipe face, blink (closed eyes), smile, and face-region sharpness
 * detection on a single photo entirely inside the browser.
 */
export async function analyzeFacesInPhoto(
  landmarker: FaceLandmarker,
  photo: PhotoItem
): Promise<FaceAnalysisResult | null> {
  const canvas = await decodeToCanvas(photo, 640);
  if (!canvas) return null;

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const result = withQuietTfLiteInfoSync(() => landmarker.detect(canvas));
  const landmarksList = result.faceLandmarks ?? [];
  const blendshapesList = result.faceBlendshapes ?? [];

  if (landmarksList.length === 0) {
    return {
      faceCount: 0,
      eyesClosed: false,
      maxBlinkScore: 0,
      smileScore: 0,
      isSmiling: false,
      analyzedAt: Date.now(),
    };
  }

  let anyEyesClosed = false;
  let maxBlink = 0;
  let bestSmile = 0;
  const faceSharpnessValues: number[] = [];

  for (let i = 0; i < landmarksList.length; i += 1) {
    const landmarks = landmarksList[i];
    let minX = 1;
    let minY = 1;
    let maxX = 0;
    let maxY = 0;
    for (const pt of landmarks) {
      if (pt.x < minX) minX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y > maxY) maxY = pt.y;
    }

    const faceAreaRatio = Math.max(0, maxX - minX) * Math.max(0, maxY - minY);
    if (ctx) {
      const fSharp = computeRegionSharpness(
        ctx,
        canvas.width,
        canvas.height,
        minX,
        minY,
        maxX,
        maxY
      );
      if (fSharp !== undefined) faceSharpnessValues.push(fSharp);
    }

    const categories = blendshapesList[i]?.categories ?? [];
    const blinkL = getBlendshapeScore(categories, 'eyeBlinkLeft');
    const blinkR = getBlendshapeScore(categories, 'eyeBlinkRight');
    const smileL = getBlendshapeScore(categories, 'mouthSmileLeft');
    const smileR = getBlendshapeScore(categories, 'mouthSmileRight');

    const avgSmile = (smileL + smileR) / 2;
    if (avgSmile > bestSmile) bestSmile = avgSmile;

    // Ignore tiny background passersby for closed-eyes flagging
    const isProminent = faceAreaRatio >= 0.008 || landmarksList.length === 1;
    if (!isProminent) continue;

    const avgBlink = (blinkL + blinkR) / 2;
    const minBlink = Math.min(blinkL, blinkR);
    const localBlinkPeak = Math.max(avgBlink, minBlink);
    if (localBlinkPeak > maxBlink) maxBlink = localBlinkPeak;

    // Smiling naturally squints eyes, so raise threshold slightly on big smiles to avoid false alarms
    const isBroadSmile = avgSmile >= 0.5;
    const bothClosedThreshold = isBroadSmile ? 0.58 : 0.45;
    const avgClosedThreshold = isBroadSmile ? 0.62 : 0.5;

    if (minBlink >= bothClosedThreshold || avgBlink >= avgClosedThreshold) {
      anyEyesClosed = true;
    }
  }

  const smileScore = Math.round(bestSmile * 100);
  const maxBlinkScore = Math.round(maxBlink * 100);
  const faceSharpness =
    faceSharpnessValues.length > 0
      ? Math.round(
          faceSharpnessValues.reduce((acc, v) => acc + v, 0) / faceSharpnessValues.length
        )
      : undefined;

  return {
    faceCount: landmarksList.length,
    eyesClosed: anyEyesClosed,
    maxBlinkScore,
    smileScore,
    isSmiling: smileScore >= 40,
    faceSharpness,
    analyzedAt: Date.now(),
  };
}
