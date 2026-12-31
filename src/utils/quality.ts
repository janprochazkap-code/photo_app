import { hammingDistanceHex } from './analysis';
import type { ClassificationEntry, HistogramData, PhotoItem } from '../types';

export interface QualityAssessment {
  score: number;
  breakdown: {
    sharpness: number;
    exposure: number;
    resolution: number;
    color: number;
    composition: number;
  };
}

export interface BestPicksSelectionResult {
  picks: PhotoItem[];
  skippedSimilarCount: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function histogramOverlapChannel(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let sumA = 0;
  let sumB = 0;
  for (let i = 0; i < len; i += 1) {
    sumA += Math.max(0, a[i]);
    sumB += Math.max(0, b[i]);
  }
  if (sumA <= 0 || sumB <= 0) return 0;
  let overlap = 0;
  for (let i = 0; i < len; i += 1) {
    overlap += Math.min(Math.max(0, a[i]) / sumA, Math.max(0, b[i]) / sumB);
  }
  return clamp(overlap, 0, 1);
}

function computeColorHistogramSimilarity(a?: HistogramData, b?: HistogramData): number | null {
  if (!a || !b) return null;
  const r = histogramOverlapChannel(a.r, b.r);
  const g = histogramOverlapChannel(a.g, b.g);
  const bl = histogramOverlapChannel(a.b, b.b);
  const l = histogramOverlapChannel(a.l, b.l);
  return clamp(r * 0.25 + g * 0.25 + bl * 0.25 + l * 0.25, 0, 1);
}

function getCaptureTimestampMs(photo: PhotoItem): number | null {
  if (typeof photo.exif?.dateTaken === 'number' && Number.isFinite(photo.exif.dateTaken)) {
    return photo.exif.dateTaken;
  }
  return null;
}

function getOrientationBucket(photo: PhotoItem): 'landscape' | 'portrait' | 'square' {
  const ar =
    photo.aspectRatio ??
    (photo.width && photo.height ? photo.width / photo.height : 1.33);
  if (ar > 1.12) return 'landscape';
  if (ar < 0.89) return 'portrait';
  return 'square';
}

function getSceneCategoryKey(photo: PhotoItem): string {
  const hasFaces = (photo.face?.faceCount ?? 0) > 0;
  const orientation = getOrientationBucket(photo);
  const b = photo.brightness ?? 128;
  const lighting = b < 85 ? 'dark' : b > 175 ? 'bright' : 'mid';
  const sat = photo.meanSaturation ?? 30;
  const chroma = sat >= 42 ? 'vivid' : sat < 18 ? 'muted' : 'normal';
  return `${hasFaces ? 'people' : 'scene'}:${orientation}:${lighting}:${chroma}`;
}

/**
 * Determines locally (zero API cost) whether two photos belong to the same
 * visual scene or short capture burst (e.g. 3 shots of the same house).
 */
function areSameSceneLocal(a: PhotoItem, b: PhotoItem): boolean {
  const dhashDist =
    a.dhash && b.dhash ? hammingDistanceHex(a.dhash, b.dhash) : null;
  const colorSim = computeColorHistogramSimilarity(a.histogram, b.histogram);

  // 1. Strong perceptual structure match (~>=75% similar composition)
  if (dhashDist !== null && dhashDist <= 16) {
    return true;
  }

  // 2. Moderate perceptual match backed by matching color/lighting distribution
  if (dhashDist !== null && dhashDist <= 22 && colorSim !== null && colorSim >= 0.72) {
    return true;
  }

  // 3. Same EXIF capture burst/location within 3 minutes with strongly matching palette
  const tA = getCaptureTimestampMs(a);
  const tB = getCaptureTimestampMs(b);
  if (
    tA !== null &&
    tB !== null &&
    Math.abs(tA - tB) <= 180_000 &&
    colorSim !== null &&
    colorSim >= 0.8
  ) {
    return true;
  }

  return false;
}

/**
 * Computes normalized local visual similarity (0 = very different, 1 = nearly identical)
 * for diversity-aware MMR ordering across unique scene winners.
 */
function computeVisualSimilarity(a: PhotoItem, b: PhotoItem): number {
  let weighted = 0;
  let totalWeight = 0;

  if (a.dhash && b.dhash) {
    const dhashSim = 1 - hammingDistanceHex(a.dhash, b.dhash) / 64;
    weighted += dhashSim * 0.5;
    totalWeight += 0.5;
  }

  const colorSim = computeColorHistogramSimilarity(a.histogram, b.histogram);
  if (colorSim !== null) {
    weighted += colorSim * 0.35;
    totalWeight += 0.35;
  }

  const sameOrientation = getOrientationBucket(a) === getOrientationBucket(b) ? 1 : 0;
  weighted += sameOrientation * 0.08;
  totalWeight += 0.08;

  const samePeopleBucket =
    ((a.face?.faceCount ?? 0) > 0) === ((b.face?.faceCount ?? 0) > 0) ? 1 : 0;
  weighted += samePeopleBucket * 0.07;
  totalWeight += 0.07;

  let sim = totalWeight > 0 ? weighted / totalWeight : 0;

  const tA = getCaptureTimestampMs(a);
  const tB = getCaptureTimestampMs(b);
  if (tA !== null && tB !== null && Math.abs(tA - tB) <= 180_000) {
    sim = Math.min(1, sim + 0.12);
  }

  return clamp(sim, 0, 1);
}

/**
 * Computes a transparent, 100% local composite photo quality score (0–100)
 * combining sharpness, exposure balance/dynamic range, resolution, color
 * balance, and center/rule-of-thirds subject sharpness relative to edges.
 */
export function computeQualityScore(photo: Pick<
  PhotoItem,
  | 'supported'
  | 'decodeError'
  | 'sharpness'
  | 'brightness'
  | 'shadowClip'
  | 'highlightClip'
  | 'contrastSpread'
  | 'megapixels'
  | 'meanSaturation'
  | 'centerSharpnessRatio'
  | 'face'
>): QualityAssessment | undefined {
  if (!photo.supported || photo.decodeError) return undefined;
  if (photo.sharpness === undefined) return undefined;

  // 1. Sharpness (0–100) — if a face is detected, prioritize face sharpness so bokeh portraits shine
  const hasFaceSharpness =
    photo.face && photo.face.faceCount > 0 && photo.face.faceSharpness !== undefined;
  const baseSharpness = hasFaceSharpness
    ? Math.max(photo.sharpness, photo.face!.faceSharpness! * 0.72 + photo.sharpness * 0.28)
    : photo.sharpness;
  const centerBonus =
    photo.centerSharpnessRatio !== undefined && photo.centerSharpnessRatio > 1.25
      ? Math.min(12, (photo.centerSharpnessRatio - 1.25) * 14)
      : 0;
  const sharpnessScore = Math.round(clamp(baseSharpness + centerBonus, 0, 100));

  // 2. Exposure & dynamic range (0–100)
  const brightness = photo.brightness ?? 128;
  // Sweet spot ~110–150 luminance; gentle falloff outside
  const lumDelta = Math.abs(brightness - 128);
  const lumScore = clamp(100 - Math.max(0, lumDelta - 18) * 1.15, 0, 100);
  const clipPenalty = (photo.shadowClip ?? 0) * 1.1 + (photo.highlightClip ?? 0) * 1.3;
  const spread = photo.contrastSpread ?? 160;
  const rangeBonus = clamp((spread - 60) / 140, 0, 1) * 18;
  const exposureScore = Math.round(clamp(lumScore * 0.85 + rangeBonus - clipPenalty, 0, 100));

  // 3. Resolution / detail (0–100), fair plateau around 12 MP
  const mp = photo.megapixels ?? 2;
  const resolutionScore = Math.round(
    mp >= 12
      ? 100
      : mp >= 6
        ? 82 + ((mp - 6) / 6) * 18
        : mp >= 2
          ? 58 + ((mp - 2) / 4) * 24
          : clamp((mp / 2) * 58, 10, 58)
  );

  // 4. Color health (0–100): prefer natural saturation 18–58%, penalize gray/muddy or neon clipping
  const sat = photo.meanSaturation ?? 30;
  const colorScore = Math.round(
    sat >= 18 && sat <= 58
      ? 92 + (1 - Math.abs(sat - 36) / 22) * 8
      : sat < 18
        ? clamp(55 + (sat / 18) * 37, 30, 92)
        : clamp(92 - (sat - 58) * 1.1, 45, 92)
  );

  // 5. Composition / subject prominence (0–100) using center-vs-border sharpness ratio
  const ratio = photo.centerSharpnessRatio ?? 1.0;
  const compositionScore = Math.round(
    clamp(55 + (ratio - 0.85) * 42, 35, 100)
  );

  const weighted =
    sharpnessScore * 0.38 +
    exposureScore * 0.26 +
    resolutionScore * 0.16 +
    colorScore * 0.1 +
    compositionScore * 0.1;

  // Local AI face expression adjustment: reward genuine smiles, strongly penalize blinking
  let faceAdjustment = 0;
  if (photo.face && photo.face.faceCount > 0) {
    if (photo.face.eyesClosed) {
      faceAdjustment -= 30;
    } else if (photo.face.isSmiling) {
      faceAdjustment += Math.min(10, Math.round(4 + (photo.face.smileScore / 100) * 6));
    }
  }

  return {
    score: Math.round(clamp(weighted + faceAdjustment, 0, 100)),
    breakdown: {
      sharpness: sharpnessScore,
      exposure: exposureScore,
      resolution: resolutionScore,
      color: colorScore,
      composition: compositionScore,
    },
  };
}

/**
 * Selects the top N% highest-scoring usable photos (never duplicates, blurry,
 * screenshots/docs, small images, bad exposure, or unsupported files).
 * When `diversify` is enabled (default), groups visually similar scenes/bursts
 * locally (zero cost) so only the single best shot per scene is chosen, then
 * orders remaining unique scenes using visual diversity + category balance.
 */
export function selectBestPicksWithStats(
  photos: PhotoItem[],
  entries: Map<string, ClassificationEntry>,
  topPercent: number,
  options?: { diversify?: boolean; fixedCount?: number }
): BestPicksSelectionResult {
  const diversify = options?.diversify ?? true;
  const fixedCount = options?.fixedCount;
  const candidates = photos.filter((p) => {
    if (!p.supported || p.decodeError) return false;
    if (p.face?.eyesClosed) return false;
    const entry = entries.get(p.id);
    if (!entry) return p.qualityScore !== undefined;
    // Only rank clean photos (keep first, plus fair only if sharp enough >= 75)
    return entry.bucket === 'keep' || (entry.bucket === 'fair' && (p.qualityScore ?? 0) >= 75);
  });

  if (candidates.length === 0) return { picks: [], skippedSimilarCount: 0 };

  const sorted = [...candidates].sort(
    (a, b) =>
      (b.qualityScore ?? 0) - (a.qualityScore ?? 0) ||
      (b.sharpness ?? 0) - (a.sharpness ?? 0) ||
      ((b.width ?? 0) * (b.height ?? 0)) - ((a.width ?? 0) * (a.height ?? 0))
  );

  const fraction = clamp(topPercent, 5, 100) / 100;
  const limit =
    fixedCount && fixedCount > 0
      ? Math.max(1, Math.min(sorted.length, Math.round(fixedCount)))
      : Math.max(1, Math.min(sorted.length, Math.round(sorted.length * fraction)));

  if (!diversify) {
    return {
      picks: sorted.slice(0, limit),
      skippedSimilarCount: 0,
    };
  }

  // Stage 1: Keep only the highest-scoring photo from each similar scene / burst
  const uniqueSceneWinners: PhotoItem[] = [];
  let skippedSimilarCount = 0;

  for (const candidate of sorted) {
    const matchesExistingScene = uniqueSceneWinners.some((winner) =>
      areSameSceneLocal(winner, candidate)
    );
    if (matchesExistingScene) {
      skippedSimilarCount += 1;
    } else {
      uniqueSceneWinners.push(candidate);
    }
  }

  if (uniqueSceneWinners.length <= 1 || limit === 1) {
    return {
      picks: uniqueSceneWinners.slice(0, limit),
      skippedSimilarCount,
    };
  }

  // Stage 2: Maximal Marginal Relevance (MMR) ordering across unique scene winners
  // so top slots cover different visual content, lighting moods, orientations, and people vs. scenes.
  const targetCount = Math.min(limit, uniqueSceneWinners.length);
  const selected: PhotoItem[] = [uniqueSceneWinners[0]];
  const remaining = uniqueSceneWinners.slice(1);
  const categoryCounts = new Map<string, number>();
  const firstCat = getSceneCategoryKey(uniqueSceneWinners[0]);
  categoryCounts.set(firstCat, 1);

  while (selected.length < targetCount && remaining.length > 0) {
    let bestIdx = 0;
    let bestCombined = -Infinity;

    for (let i = 0; i < remaining.length; i += 1) {
      const candidate = remaining[i];
      const normQuality = clamp((candidate.qualityScore ?? 0) / 100, 0, 1);
      let maxSim = 0;
      for (const picked of selected) {
        const sim = computeVisualSimilarity(picked, candidate);
        if (sim > maxSim) maxSim = sim;
      }
      const cat = getSceneCategoryKey(candidate);
      const existingCatCount = categoryCounts.get(cat) ?? 0;
      const categoryPenalty = existingCatCount * 0.08;
      const combined = normQuality * 0.65 + (1 - maxSim) * 0.35 - categoryPenalty;

      if (combined > bestCombined) {
        bestCombined = combined;
        bestIdx = i;
      }
    }

    const [chosen] = remaining.splice(bestIdx, 1);
    selected.push(chosen);
    const chosenCat = getSceneCategoryKey(chosen);
    categoryCounts.set(chosenCat, (categoryCounts.get(chosenCat) ?? 0) + 1);
  }

  return {
    picks: selected,
    skippedSimilarCount,
  };
}

/**
 * Backwards-compatible helper returning the selected Best Picks array.
 */
export function selectBestPicks(
  photos: PhotoItem[],
  entries: Map<string, ClassificationEntry>,
  topPercent: number,
  options?: { diversify?: boolean; fixedCount?: number }
): PhotoItem[] {
  return selectBestPicksWithStats(photos, entries, topPercent, options).picks;
}
