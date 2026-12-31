import type {
  AutonomousBucket,
  AutonomousCheckConfig,
  AutonomousCheckParams,
  AutonomousCheckToggles,
  ClassificationReason,
  PhotoItem,
} from '../types';
import type { Language } from '../i18n';

export type CheckRuleKind = 'group' | 'quality' | 'ai' | 'metadata';

export interface CheckParamControl {
  key: keyof AutonomousCheckParams;
  label: Record<Language, string>;
  min: number;
  max: number;
  step: number;
  format: (value: number) => string;
}

export interface PhotoCheckRule {
  /** Unique toggle key inside AutonomousCheckToggles (or future extension) */
  id: keyof AutonomousCheckToggles;
  /** Execution priority: lower values run first */
  priority: number;
  kind: CheckRuleKind;
  targetBucket: AutonomousBucket;
  title: Record<Language, string>;
  description: Record<Language, string>;
  /** Declarative parameter sliders rendered automatically in the settings panel */
  params?: CheckParamControl[];
  /**
   * Single-photo evaluator used by the classifier pipeline.
   * Group-level rules (like non-100% duplicates) are evaluated in duplicate clustering.
   */
  evaluate?: (
    photo: PhotoItem,
    params: AutonomousCheckParams
  ) => { bucket: AutonomousBucket; reason: ClassificationReason } | null;
}

export const DEFAULT_CHECK_TOGGLES: AutonomousCheckToggles = {
  resizedDuplicates: true,
  blur: true,
  closedEyes: false,
  badExposure: true,
  screenshotsDocs: true,
  smallImages: true,
  lowContrast: false,
  highIso: false,
};

export const DEFAULT_CHECK_PARAMS: AutonomousCheckParams = {
  similarityPercent: 88,
  nearDuplicateMinPercent: 95,
  blurMaxSharpness: 50,
  sharpMinSharpness: 90,
  blinkThreshold: 45,
  minBrightness: 38,
  maxHighlightClip: 30,
  minMegapixels: 1.0,
  minEdgePx: 600,
  minContrastSpread: 45,
  maxIso: 3200,
};

export const DEFAULT_CHECK_CONFIG: AutonomousCheckConfig = {
  toggles: DEFAULT_CHECK_TOGGLES,
  params: DEFAULT_CHECK_PARAMS,
};

/** Converts 64-bit dHash Hamming distance (0..64) into human-friendly similarity % (0..100). */
export function hammingDistanceToSimilarityPercent(distance: number): number {
  const clamped = Math.max(0, Math.min(64, distance));
  return Math.round(((64 - clamped) / 64) * 100);
}

/** Converts desired similarity % (0..100) into maximum allowed 64-bit dHash Hamming distance. */
export function similarityPercentToHammingDistance(similarityPercent: number): number {
  const clamped = Math.max(0, Math.min(100, similarityPercent));
  return Math.max(0, Math.min(64, Math.floor(((100 - clamped) / 100) * 64 + 0.0001)));
}

/** Normalizes interdependent parameters so thresholds never invert each other. */
export function normalizeCheckParams(params: AutonomousCheckParams): AutonomousCheckParams {
  const similarityPercent = Math.max(50, Math.min(99, Math.round(params.similarityPercent)));
  const nearDuplicateMinPercent = Math.max(
    similarityPercent,
    Math.min(100, Math.round(params.nearDuplicateMinPercent))
  );
  const blurMaxSharpness = Math.max(10, Math.min(75, Math.round(params.blurMaxSharpness)));
  const sharpMinSharpness = Math.max(
    blurMaxSharpness + 5,
    Math.min(98, Math.round(params.sharpMinSharpness))
  );
  return {
    similarityPercent,
    nearDuplicateMinPercent,
    blurMaxSharpness,
    sharpMinSharpness,
    blinkThreshold: Math.max(30, Math.min(80, Math.round(params.blinkThreshold))),
    minBrightness: Math.max(15, Math.min(75, Math.round(params.minBrightness))),
    maxHighlightClip: Math.max(10, Math.min(60, Math.round(params.maxHighlightClip))),
    minMegapixels: Math.max(0.3, Math.min(4.0, Number(params.minMegapixels.toFixed(1)))),
    minEdgePx: Math.max(320, Math.min(1200, Math.round(params.minEdgePx))),
    minContrastSpread: Math.max(20, Math.min(90, Math.round(params.minContrastSpread))),
    maxIso: Math.max(800, Math.min(12800, Math.round(params.maxIso))),
  };
}

const COMMON_SCREEN_DIMS = new Set([
  1080, 1125, 1170, 1179, 1200, 1242, 1280, 1284, 1290, 1334, 1440, 1536, 1600, 1620, 1668, 1792,
  1920, 2048, 2160, 2220, 2280, 2340, 2360, 2400, 2436, 2532, 2556, 2560, 2688, 2732, 2778, 2796,
  2880, 3024, 3440, 3840,
]);

const SCREENSHOT_NAME_RE =
  /screenshot|screen[_\s-]?shot|sn[ií]mek[_\s-]?obrazovky|scrn|capture|výstřižek|vystrizek/i;

function isScreenshot(photo: PhotoItem): boolean {
  if (SCREENSHOT_NAME_RE.test(photo.name)) return true;
  const hasCamera = Boolean(photo.exif?.make || photo.exif?.model);
  if (hasCamera) return false;
  if (photo.extension === 'png' && photo.width && photo.height) {
    if (COMMON_SCREEN_DIMS.has(photo.width) && COMMON_SCREEN_DIMS.has(photo.height)) {
      return true;
    }
    const maxEdge = Math.max(photo.width, photo.height);
    const minEdge = Math.min(photo.width, photo.height);
    const ratio = maxEdge / Math.max(1, minEdge);
    if (maxEdge >= 1000 && minEdge >= 600 && (Math.abs(ratio - 16 / 9) < 0.04 || ratio >= 2.0)) {
      return true;
    }
  }
  return false;
}

function isDocumentOrReceipt(photo: PhotoItem): boolean {
  if (
    photo.nearWhiteRatio === undefined ||
    photo.meanSaturation === undefined ||
    photo.edgeDensity === undefined
  ) {
    return false;
  }
  return photo.nearWhiteRatio >= 58 && photo.meanSaturation <= 18 && photo.edgeDensity >= 4.0;
}

/**
 * Central extensible registry of automatic inspection filters.
 *
 * To add a new filter in the future:
 * 1. Add its toggle key to `AutonomousCheckToggles` (and any slider fields to `AutonomousCheckParams`).
 * 2. Append a `PhotoCheckRule` entry below (or call `registerPhotoCheckRule()` at runtime).
 *    The classifier, settings UI sliders, localStorage persistence, summary, and recommendations
 *    all pick it up automatically.
 */
const BUILTIN_RULES: PhotoCheckRule[] = [
  {
    id: 'resizedDuplicates',
    priority: 10,
    kind: 'group',
    targetBucket: 'duplicate',
    title: {
      cs: 'Duplicity i pod 100 % (podobné a zmenšené kopie)',
      en: 'Non-100% duplicates (similar & resized copies)',
    },
    description: {
      cs: 'Hledá nejen bytově shodné kopie (SHA-256), ale i vizuálně podobné, znovu uložené nebo zmenšené verze v nastavitelném rozsahu shody.',
      en: 'Finds not only byte-identical SHA-256 copies, but also recompressed, resized, or visually similar shots within your chosen range.',
    },
    params: [
      {
        key: 'similarityPercent',
        label: {
          cs: 'Min. shoda pro seskupení podobných',
          en: 'Min similarity to group similar shots',
        },
        min: 50,
        max: 99,
        step: 1,
        format: (v) => `${v} %`,
      },
      {
        key: 'nearDuplicateMinPercent',
        label: {
          cs: 'Automaticky jako duplicita od',
          en: 'Auto-flag as duplicate from',
        },
        min: 50,
        max: 100,
        step: 1,
        format: (v) => `${v} %`,
      },
    ],
  },
  {
    id: 'blur',
    priority: 50,
    kind: 'quality',
    targetBucket: 'blurry',
    title: {
      cs: 'Kontrola rozmazanosti a ostrosti',
      en: 'Blur & sharpness check',
    },
    description: {
      cs: 'Vyčlení rozmazané snímky pod zvoleným prahem (u portrétů respektuje ostrost obličeje, aby bokeh nebyl penalizován).',
      en: 'Flags blurry shots below your threshold (respects face sharpness on portraits so bokeh is not penalized).',
    },
    params: [
      {
        key: 'blurMaxSharpness',
        label: {
          cs: 'Rozmazané pod skóre',
          en: 'Blurry below score',
        },
        min: 10,
        max: 75,
        step: 1,
        format: (v) => `${v}/100`,
      },
      {
        key: 'sharpMinSharpness',
        label: {
          cs: 'Ostré (Ponechané) od skóre',
          en: 'Sharp (Kept) from score',
        },
        min: 65,
        max: 98,
        step: 1,
        format: (v) => `${v}/100`,
      },
    ],
  },
  {
    id: 'screenshotsDocs',
    priority: 20,
    kind: 'quality',
    targetBucket: 'screenshots',
    title: {
      cs: 'Screenshoty, dokumenty a účtenky',
      en: 'Screenshots, documents & receipts',
    },
    description: {
      cs: 'Oddělí snímky obrazovky a focené textové dokumenty od běžných fotografií.',
      en: 'Separates screen captures and photographed text pages from real photos.',
    },
    evaluate: (photo) => {
      if (isScreenshot(photo)) {
        return { bucket: 'screenshots', reason: { code: 'screenshot_detected' } };
      }
      if (isDocumentOrReceipt(photo)) {
        return { bucket: 'screenshots', reason: { code: 'document_detected' } };
      }
      return null;
    },
  },
  {
    id: 'smallImages',
    priority: 25,
    kind: 'metadata',
    targetBucket: 'small',
    title: {
      cs: 'Malé obrázky a miniatury',
      en: 'Small images & thumbnails',
    },
    description: {
      cs: 'Zachytí obrázky z messengerů, náhledy nebo staré miniatury s nízkým rozlišením.',
      en: 'Catches low-resolution thumbnails or heavily shrunk images.',
    },
    params: [
      {
        key: 'minMegapixels',
        label: { cs: 'Min. rozlišení (MP)', en: 'Min resolution (MP)' },
        min: 0.3,
        max: 4.0,
        step: 0.1,
        format: (v) => `${v.toFixed(1)} MP`,
      },
      {
        key: 'minEdgePx',
        label: { cs: 'Min. kratší strana', en: 'Min short edge' },
        min: 320,
        max: 1200,
        step: 40,
        format: (v) => `${v} px`,
      },
    ],
    evaluate: (photo, params) => {
      if (!photo.width || !photo.height) return null;
      const minEdge = Math.min(photo.width, photo.height);
      const mp = photo.megapixels ?? (photo.width * photo.height) / 1_000_000;
      if (mp < params.minMegapixels || minEdge < params.minEdgePx) {
        return {
          bucket: 'small',
          reason: { code: 'small_image', refDetail: `${photo.width}×${photo.height}` },
        };
      }
      return null;
    },
  },
  {
    id: 'closedEyes',
    priority: 30,
    kind: 'ai',
    targetBucket: 'closed_eyes',
    title: {
      cs: 'Zavřené oči a úsměv (AI obličeje v prohlížeči)',
      en: 'Closed eyes & smiles (in-browser face AI)',
    },
    description: {
      cs: 'Lokální model MediaPipe zkontroluje mrknutí a výraz přímo v prohlížeči bez odesílání fotek.',
      en: 'Local MediaPipe model checks blinks and smiles directly in your browser without uploading photos.',
    },
    params: [
      {
        key: 'blinkThreshold',
        label: { cs: 'Citlivost zavřených očí', en: 'Blink detection threshold' },
        min: 30,
        max: 80,
        step: 5,
        format: (v) => `${v} %`,
      },
    ],
    evaluate: (photo, params) => {
      if (!photo.face || photo.face.faceCount === 0) return null;
      if (photo.face.maxBlinkScore >= params.blinkThreshold || photo.face.eyesClosed) {
        return {
          bucket: 'closed_eyes',
          reason: { code: 'closed_eyes_detected', score: photo.face.maxBlinkScore },
        };
      }
      return null;
    },
  },
  {
    id: 'badExposure',
    priority: 35,
    kind: 'quality',
    targetBucket: 'exposure',
    title: {
      cs: 'Špatná expozice (tmavé, přepálené, prázdné)',
      en: 'Bad exposure (dark, blown, blank)',
    },
    description: {
      cs: 'Odhalí příliš tmavé fotky, rozsáhlé přepaly i jednobarevné prázdné snímky.',
      en: 'Detects severely underexposed, overexposed, or blank solid-color shots.',
    },
    params: [
      {
        key: 'minBrightness',
        label: { cs: 'Podexponované pod jasem', en: 'Underexposed below brightness' },
        min: 15,
        max: 75,
        step: 1,
        format: (v) => `${v}/255`,
      },
      {
        key: 'maxHighlightClip',
        label: { cs: 'Přepal od % bílých bodů', en: 'Overexposed from clipped %' },
        min: 10,
        max: 60,
        step: 1,
        format: (v) => `${v} %`,
      },
    ],
    evaluate: (photo, params) => {
      if (photo.brightness === undefined) return null;
      if (photo.contrastSpread !== undefined && photo.contrastSpread < 10) {
        return { bucket: 'exposure', reason: { code: 'flat_image' } };
      }
      if (
        photo.brightness < params.minBrightness ||
        (photo.shadowClip !== undefined && photo.shadowClip >= 35)
      ) {
        return { bucket: 'exposure', reason: { code: 'underexposed', score: photo.brightness } };
      }
      if (
        photo.brightness > 224 ||
        (photo.highlightClip !== undefined && photo.highlightClip >= params.maxHighlightClip)
      ) {
        return {
          bucket: 'exposure',
          reason: { code: 'overexposed', score: photo.highlightClip ?? 0 },
        };
      }
      return null;
    },
  },
  {
    id: 'lowContrast',
    priority: 40,
    kind: 'quality',
    targetBucket: 'exposure',
    title: {
      cs: 'Nízký kontrast / vybledlé snímky',
      en: 'Low contrast / hazy images',
    },
    description: {
      cs: 'Zachytí mdlé, zamlžené nebo ploché snímky s úzkým dynamickým rozsahem.',
      en: 'Flags washed-out, hazy, or flat images with a narrow tonal range.',
    },
    params: [
      {
        key: 'minContrastSpread',
        label: { cs: 'Min. rozpětí jasu', en: 'Min luminance spread' },
        min: 20,
        max: 90,
        step: 1,
        format: (v) => `${v}/255`,
      },
    ],
    evaluate: (photo, params) => {
      if (photo.contrastSpread === undefined) return null;
      if (photo.contrastSpread < params.minContrastSpread) {
        return {
          bucket: 'exposure',
          reason: { code: 'low_contrast', score: photo.contrastSpread },
        };
      }
      return null;
    },
  },
  {
    id: 'highIso',
    priority: 42,
    kind: 'metadata',
    targetBucket: 'fair',
    title: {
      cs: 'Vysoké ISO (riziko šumu)',
      en: 'High ISO (noise risk)',
    },
    description: {
      cs: 'Označuje snímky pořízené na vysoké ISO z EXIF dat a přesune je ke kontrole do Stredni_ostrost.',
      en: 'Flags photos shot at high ISO (from EXIF metadata) into Fair_sharpness for review.',
    },
    params: [
      {
        key: 'maxIso',
        label: { cs: 'Limit ISO', en: 'Max ISO limit' },
        min: 800,
        max: 12800,
        step: 400,
        format: (v) => `ISO ${v}`,
      },
    ],
    evaluate: (photo, params) => {
      const iso = photo.exif?.iso;
      if (iso === undefined || iso <= params.maxIso) return null;
      return {
        bucket: 'fair',
        reason: { code: 'high_iso', score: iso, refDetail: `ISO ${iso}` },
      };
    },
  },
];

const registeredRules: PhotoCheckRule[] = [...BUILTIN_RULES].sort(
  (a, b) => a.priority - b.priority
);

/** Returns all active inspection rule definitions sorted by evaluation priority. */
export function getPhotoCheckRules(): readonly PhotoCheckRule[] {
  return registeredRules;
}

/**
 * Runtime extension hook: allows registering additional custom check rules
 * without modifying the core classifier or UI components.
 */
export function registerPhotoCheckRule(rule: PhotoCheckRule): void {
  const existingIdx = registeredRules.findIndex((r) => r.id === rule.id);
  if (existingIdx !== -1) registeredRules[existingIdx] = rule;
  else registeredRules.push(rule);
  registeredRules.sort((a, b) => a.priority - b.priority);
}

/** Evaluates all enabled single-photo rules in priority order. */
export function evaluatePhotoRules(
  photo: PhotoItem,
  config: AutonomousCheckConfig
): { bucket: AutonomousBucket; reason: ClassificationReason } | null {
  for (const rule of registeredRules) {
    if (!rule.evaluate) continue;
    if (!config.toggles[rule.id]) continue;
    const hit = rule.evaluate(photo, config.params);
    if (hit) return hit;
  }
  return null;
}
