import type {
  AutonomousBucket,
  AutonomousCheckConfig,
  AutonomousCheckToggles,
  ClassificationEntry,
  ClassificationReason,
  DuplicateGroup,
  PhotoItem,
} from '../types';
import type { Language } from '../i18n';
import { hammingDistanceHex } from './analysis';
import {
  DEFAULT_CHECK_CONFIG,
  DEFAULT_CHECK_TOGGLES,
  evaluatePhotoRules,
  hammingDistanceToSimilarityPercent,
  normalizeCheckParams,
} from './checkRules';
import { getEffectiveTimestamp } from './format';

/** Default sharpness bands: 90-100 = Sharp (keep), 50-89 = Fair, <50 = Soft (blurry). */
export const SHARP_THRESHOLD = DEFAULT_CHECK_CONFIG.params.sharpMinSharpness;
export const FAIR_THRESHOLD = DEFAULT_CHECK_CONFIG.params.blurMaxSharpness;

export const DEFAULT_AUTO_CHECKS: AutonomousCheckToggles = DEFAULT_CHECK_TOGGLES;

export const BUCKET_ORDER: AutonomousBucket[] = [
  'keep',
  'fair',
  'duplicate',
  'similar',
  'closed_eyes',
  'exposure',
  'screenshots',
  'small',
  'blurry',
  'unsupported',
];

export function getBucketFolderName(bucket: AutonomousBucket, lang: Language): string {
  if (lang === 'cs') {
    switch (bucket) {
      case 'keep':
        return 'Ponechane';
      case 'fair':
        return 'Stredni_ostrost';
      case 'duplicate':
        return 'Duplicity';
      case 'similar':
        return 'Podobne_k_prohlidce';
      case 'closed_eyes':
        return 'Zavrene_oci';
      case 'exposure':
        return 'Spatna_expozice';
      case 'screenshots':
        return 'Screenshoty_a_dokumenty';
      case 'small':
        return 'Male_obrazky';
      case 'blurry':
        return 'Neostre';
      case 'unsupported':
        return 'RAW_bez_nahledu';
    }
  }
  switch (bucket) {
    case 'keep':
      return 'Kept';
    case 'fair':
      return 'Fair_sharpness';
    case 'duplicate':
      return 'Duplicates';
    case 'similar':
      return 'Similar_to_review';
    case 'closed_eyes':
      return 'Closed_eyes';
    case 'exposure':
      return 'Bad_exposure';
    case 'screenshots':
      return 'Screenshots_and_docs';
    case 'small':
      return 'Small_images';
    case 'blurry':
      return 'Blurry';
    case 'unsupported':
      return 'RAW_no_preview';
  }
}

export function formatReasonText(reason: ClassificationReason, lang: Language): string {
  if (lang === 'cs') {
    switch (reason.code) {
      case 'keep_unique':
        return reason.score !== undefined
          ? `Ostrý jedinečný snímek (${reason.score}/100)`
          : 'Ostrý jedinečný snímek';
      case 'keep_best_exact':
        return reason.score !== undefined
          ? `Zachovaný originál z přesných duplicit (${reason.score}/100)`
          : 'Zachovaný originál z přesných duplicit';
      case 'keep_best_similar':
        return reason.score !== undefined
          ? `Nejostřejší / nejlepší snímek ze série (${reason.score}/100)`
          : 'Nejostřejší / nejlepší snímek ze série';
      case 'fair_score':
        return `Střední ostrost (${reason.score ?? 0}/100)`;
      case 'duplicate_of':
        return reason.refName
          ? `Shodná kopie souboru ${reason.refName} (100 %, SHA-256)`
          : 'Shodná kopie jiného souboru (100 %, SHA-256)';
      case 'resized_duplicate_of': {
        const parts: string[] = [];
        if (reason.score !== undefined) parts.push(`${reason.score} % shoda`);
        if (reason.refDetail) parts.push(reason.refDetail);
        const meta = parts.length > 0 ? ` (${parts.join(', ')})` : '';
        return reason.refName
          ? `Zmenšená / horší kopie souboru ${reason.refName}${meta}`
          : `Zmenšená / horší kopie jiné fotky${meta}`;
      }
      case 'near_duplicate_of': {
        const parts: string[] = [];
        if (reason.score !== undefined) parts.push(`${reason.score} % shoda`);
        if (reason.refDetail) parts.push(reason.refDetail);
        const meta = parts.length > 0 ? ` (${parts.join(', ')})` : '';
        return reason.refName
          ? `Téměř shodná duplicita souboru ${reason.refName}${meta}`
          : `Téměř shodná duplicita jiné fotky${meta}`;
      }
      case 'similar_to': {
        const pct = reason.score !== undefined ? ` (${reason.score} % shoda)` : '';
        return reason.refName
          ? `Podobný snímek jako ${reason.refName}${pct}`
          : `Vizuálně podobný snímek ze série${pct}`;
      }
      case 'closed_eyes_detected':
        return reason.score !== undefined
          ? `Detekovány zavřené oči / mrknutí (${reason.score}%)`
          : 'Detekovány zavřené oči / mrknutí';
      case 'screenshot_detected':
        return 'Snímek obrazovky (screenshot)';
      case 'document_detected':
        return 'Dokument, účtenka nebo text na světlém pozadí';
      case 'small_image':
        return reason.refDetail
          ? `Malý obrázek / miniatura (${reason.refDetail})`
          : 'Malý obrázek / miniatura';
      case 'underexposed':
        return reason.score !== undefined
          ? `Příliš tmavý / podexponovaný snímek (jas ${reason.score}/255)`
          : 'Příliš tmavý / podexponovaný snímek';
      case 'overexposed':
        return reason.score !== undefined
          ? `Přepálený snímek (${reason.score}% přepal)`
          : 'Přepálený snímek';
      case 'flat_image':
        return 'Prázdný nebo téměř jednobarevný snímek';
      case 'low_contrast':
        return reason.score !== undefined
          ? `Nízký kontrast / vybledlý snímek (rozpětí ${reason.score}/255)`
          : 'Nízký kontrast / vybledlý snímek';
      case 'high_iso':
        return reason.score !== undefined
          ? `Vysoké ISO (${reason.score}) — riziko šumu`
          : 'Vysoké ISO — riziko šumu';
      case 'blurry_score':
        return `Rozmazaný / neostrý snímek (${reason.score ?? 0}/100)`;
      case 'unsupported_raw':
        return 'RAW / formát bez náhledu v prohlížeči';
      case 'decode_error':
        return 'Soubor se nepodařilo přečíst jako obrázek';
      case 'user_override':
        return 'Ručně přesunuto uživatelem';
    }
  }
  switch (reason.code) {
    case 'keep_unique':
      return reason.score !== undefined
        ? `Sharp unique photo (${reason.score}/100)`
        : 'Sharp unique photo';
    case 'keep_best_exact':
      return reason.score !== undefined
        ? `Primary copy kept from exact duplicates (${reason.score}/100)`
        : 'Primary copy kept from exact duplicates';
    case 'keep_best_similar':
      return reason.score !== undefined
        ? `Sharpest / best shot in the series (${reason.score}/100)`
        : 'Sharpest / best shot in the series';
    case 'fair_score':
      return `Fair sharpness (${reason.score ?? 0}/100)`;
    case 'duplicate_of':
      return reason.refName
        ? `Identical copy of ${reason.refName} (100%, SHA-256)`
        : 'Identical copy of another file (100%, SHA-256)';
    case 'resized_duplicate_of': {
      const parts: string[] = [];
      if (reason.score !== undefined) parts.push(`${reason.score}% match`);
      if (reason.refDetail) parts.push(reason.refDetail);
      const meta = parts.length > 0 ? ` (${parts.join(', ')})` : '';
      return reason.refName
        ? `Resized / lower-quality copy of ${reason.refName}${meta}`
        : `Resized / lower-quality copy of another photo${meta}`;
    }
    case 'near_duplicate_of': {
      const parts: string[] = [];
      if (reason.score !== undefined) parts.push(`${reason.score}% match`);
      if (reason.refDetail) parts.push(reason.refDetail);
      const meta = parts.length > 0 ? ` (${parts.join(', ')})` : '';
      return reason.refName
        ? `Near-duplicate copy of ${reason.refName}${meta}`
        : `Near-duplicate copy of another photo${meta}`;
    }
    case 'similar_to': {
      const pct = reason.score !== undefined ? ` (${reason.score}% match)` : '';
      return reason.refName
        ? `Visually similar to ${reason.refName}${pct}`
        : `Visually similar burst shot${pct}`;
    }
    case 'closed_eyes_detected':
      return reason.score !== undefined
        ? `Closed eyes / blink detected (${reason.score}%)`
        : 'Closed eyes / blink detected';
    case 'screenshot_detected':
      return 'Screenshot detected';
    case 'document_detected':
      return 'Document, receipt, or text page detected';
    case 'small_image':
      return reason.refDetail
        ? `Small image / thumbnail (${reason.refDetail})`
        : 'Small image / thumbnail';
    case 'underexposed':
      return reason.score !== undefined
        ? `Too dark / underexposed (brightness ${reason.score}/255)`
        : 'Too dark / underexposed';
    case 'overexposed':
      return reason.score !== undefined
        ? `Overexposed / blown highlights (${reason.score}% clipped)`
        : 'Overexposed / blown highlights';
    case 'flat_image':
      return 'Blank or nearly solid-color image';
    case 'low_contrast':
      return reason.score !== undefined
        ? `Low contrast / hazy frame (spread ${reason.score}/255)`
        : 'Low contrast / hazy frame';
    case 'high_iso':
      return reason.score !== undefined
        ? `High ISO (${reason.score}) — noise risk`
        : 'High ISO — noise risk';
    case 'blurry_score':
      return `Blurry / soft sharpness (${reason.score ?? 0}/100)`;
    case 'unsupported_raw':
      return 'RAW / unsupported browser preview format';
    case 'decode_error':
      return 'File could not be decoded as an image';
    case 'user_override':
      return 'Moved manually by user';
  }
}

function classifyByRulesAndSharpness(
  photo: PhotoItem,
  defaultReason: ClassificationReason,
  config: AutonomousCheckConfig
): { bucket: AutonomousBucket; reason: ClassificationReason } {
  // 1. Run all registered single-photo filter rules in priority order
  const ruleHit = evaluatePhotoRules(photo, config);
  if (ruleHit) return ruleHit;

  // 2. Blur / sharpness banding (respects sharp face on bokeh portraits)
  const effectiveSharpness =
    photo.face && photo.face.faceCount > 0 && photo.face.faceSharpness !== undefined
      ? Math.max(photo.sharpness ?? 0, photo.face.faceSharpness)
      : photo.sharpness;

  if (effectiveSharpness === undefined) {
    return { bucket: 'keep', reason: defaultReason };
  }

  if (!config.toggles.blur) {
    return {
      bucket: 'keep',
      reason: { ...defaultReason, score: effectiveSharpness },
    };
  }

  const { blurMaxSharpness, sharpMinSharpness } = config.params;
  if (effectiveSharpness >= sharpMinSharpness) {
    return {
      bucket: 'keep',
      reason: { ...defaultReason, score: effectiveSharpness },
    };
  }
  if (effectiveSharpness >= blurMaxSharpness) {
    return {
      bucket: 'fair',
      reason: { code: 'fair_score', score: effectiveSharpness },
    };
  }
  return {
    bucket: 'blurry',
    reason: { code: 'blurry_score', score: effectiveSharpness },
  };
}

export function classifyLibrary(
  photos: PhotoItem[],
  exactGroups: DuplicateGroup[],
  similarGroups: DuplicateGroup[],
  overrides: Record<string, AutonomousBucket>,
  checkConfig: AutonomousCheckConfig = DEFAULT_CHECK_CONFIG
): {
  entries: Map<string, ClassificationEntry>;
  byBucket: Record<AutonomousBucket, PhotoItem[]>;
  counts: Record<AutonomousBucket, number>;
  sizes: Record<AutonomousBucket, number>;
} {
  const normalizedConfig: AutonomousCheckConfig = {
    toggles: { ...DEFAULT_CHECK_TOGGLES, ...checkConfig.toggles },
    params: normalizeCheckParams({ ...DEFAULT_CHECK_CONFIG.params, ...checkConfig.params }),
  };

  const photosById = new Map(photos.map((p) => [p.id, p]));
  const suggested = new Map<string, { bucket: AutonomousBucket; reason: ClassificationReason }>();

  // 1. Exact duplicates (100% SHA-256)
  const exactLoserIds = new Set<string>();
  const exactWinnerIds = new Set<string>();

  for (const group of exactGroups) {
    const members = group.photoIds
      .map((id) => photosById.get(id))
      .filter((p): p is PhotoItem => Boolean(p))
      .sort(
        (a, b) =>
          a.relativePath.length - b.relativePath.length ||
          getEffectiveTimestamp(a) - getEffectiveTimestamp(b) ||
          a.name.localeCompare(b.name)
      );
    if (members.length < 2) continue;
    const winner = members[0];
    exactWinnerIds.add(winner.id);
    if (winner.supported && !winner.decodeError) {
      suggested.set(
        winner.id,
        classifyByRulesAndSharpness(winner, { code: 'keep_best_exact' }, normalizedConfig)
      );
    }
    for (let i = 1; i < members.length; i += 1) {
      exactLoserIds.add(members[i].id);
      suggested.set(members[i].id, {
        bucket: 'duplicate',
        reason: { code: 'duplicate_of', refName: winner.name, score: 100 },
      });
    }
  }

  // 2. Non-100% visually similar groups with configurable threshold range
  const { nearDuplicateMinPercent } = normalizedConfig.params;
  const detectNearDuplicates = normalizedConfig.toggles.resizedDuplicates;

  for (const group of similarGroups) {
    const members = group.photoIds
      .map((id) => photosById.get(id))
      .filter((p): p is PhotoItem => Boolean(p) && !exactLoserIds.has(p!.id))
      .sort((a, b) => {
        // Prefer open eyes over closed eyes in burst series when face check is active
        if (normalizedConfig.toggles.closedEyes) {
          const closedA = a.face?.eyesClosed ? 1 : 0;
          const closedB = b.face?.eyesClosed ? 1 : 0;
          if (closedA !== closedB) return closedA - closedB;
        }
        const areaA = (a.width ?? 0) * (a.height ?? 0);
        const areaB = (b.width ?? 0) * (b.height ?? 0);
        if (detectNearDuplicates && areaA !== areaB) return areaB - areaA;
        if (a.face?.faceCount && b.face?.faceCount) {
          const smileDiff = (b.face.smileScore ?? 0) - (a.face.smileScore ?? 0);
          if (Math.abs(smileDiff) >= 25) return smileDiff;
        }
        const sharpA = Math.max(a.sharpness ?? -1, a.face?.faceSharpness ?? -1);
        const sharpB = Math.max(b.sharpness ?? -1, b.face?.faceSharpness ?? -1);
        const sharpDiff = sharpB - sharpA;
        if (Math.abs(sharpDiff) >= 6) return sharpDiff;
        return areaB - areaA || b.size - a.size || a.name.localeCompare(b.name);
      });
    if (members.length < 2) continue;
    const best = members[0];
    suggested.set(
      best.id,
      classifyByRulesAndSharpness(best, { code: 'keep_best_similar' }, normalizedConfig)
    );

    const bestArea = (best.width ?? 0) * (best.height ?? 0);

    for (let i = 1; i < members.length; i += 1) {
      const m = members[i];
      if (exactLoserIds.has(m.id)) continue;

      const dist = best.dhash && m.dhash ? hammingDistanceHex(best.dhash, m.dhash) : 64;
      const similarityPct = hammingDistanceToSimilarityPercent(dist);
      const mArea = (m.width ?? 0) * (m.height ?? 0);
      const isResized = mArea < bestArea;
      const detail =
        isResized && best.width && best.height && m.width && m.height
          ? `${m.width}×${m.height} vs ${best.width}×${best.height}`
          : undefined;

      if (detectNearDuplicates && similarityPct >= nearDuplicateMinPercent) {
        suggested.set(m.id, {
          bucket: 'duplicate',
          reason: {
            code: isResized ? 'resized_duplicate_of' : 'near_duplicate_of',
            refName: best.name,
            refDetail: detail,
            score: similarityPct,
          },
        });
      } else {
        suggested.set(m.id, {
          bucket: 'similar',
          reason: {
            code: 'similar_to',
            refName: best.name,
            score: similarityPct,
          },
        });
      }
    }
  }

  // 3. Classify remaining photos
  for (const photo of photos) {
    if (suggested.has(photo.id)) continue;

    if (!photo.supported) {
      suggested.set(photo.id, {
        bucket: 'unsupported',
        reason: { code: 'unsupported_raw' },
      });
      continue;
    }

    if (photo.decodeError) {
      suggested.set(photo.id, {
        bucket: 'unsupported',
        reason: { code: 'decode_error' },
      });
      continue;
    }

    suggested.set(
      photo.id,
      classifyByRulesAndSharpness(
        photo,
        { code: exactWinnerIds.has(photo.id) ? 'keep_best_exact' : 'keep_unique' },
        normalizedConfig
      )
    );
  }

  const entries = new Map<string, ClassificationEntry>();
  const byBucket: Record<AutonomousBucket, PhotoItem[]> = {
    keep: [],
    fair: [],
    duplicate: [],
    similar: [],
    closed_eyes: [],
    exposure: [],
    screenshots: [],
    small: [],
    blurry: [],
    unsupported: [],
  };
  const counts: Record<AutonomousBucket, number> = {
    keep: 0,
    fair: 0,
    duplicate: 0,
    similar: 0,
    closed_eyes: 0,
    exposure: 0,
    screenshots: 0,
    small: 0,
    blurry: 0,
    unsupported: 0,
  };
  const sizes: Record<AutonomousBucket, number> = {
    keep: 0,
    fair: 0,
    duplicate: 0,
    similar: 0,
    closed_eyes: 0,
    exposure: 0,
    screenshots: 0,
    small: 0,
    blurry: 0,
    unsupported: 0,
  };

  for (const photo of photos) {
    const base = suggested.get(photo.id) ?? {
      bucket: 'keep' as AutonomousBucket,
      reason: { code: 'keep_unique' as const },
    };
    const manual = overrides[photo.id];
    const overridden = Boolean(manual && manual !== base.bucket);
    const finalBucket = manual ?? base.bucket;

    entries.set(photo.id, {
      photoId: photo.id,
      suggestedBucket: base.bucket,
      bucket: finalBucket,
      overridden,
      suggestedReason: base.reason,
      reason: overridden ? { code: 'user_override' } : base.reason,
    });

    byBucket[finalBucket].push(photo);
    counts[finalBucket] += 1;
    sizes[finalBucket] += photo.size;
  }

  return { entries, byBucket, counts, sizes };
}
