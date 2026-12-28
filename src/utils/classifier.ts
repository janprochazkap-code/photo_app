import type {
  AutonomousBucket,
  ClassificationEntry,
  ClassificationReason,
  DuplicateGroup,
  PhotoItem,
} from '../types';
import type { Language } from '../i18n';
import { getEffectiveTimestamp } from './format';

/** Conservative threshold so shallow depth-of-field portraits are not falsely flagged. */
export const BLURRY_THRESHOLD = 30;

export const BUCKET_ORDER: AutonomousBucket[] = [
  'keep',
  'duplicate',
  'similar',
  'blurry',
  'unsupported',
];

export function getBucketFolderName(bucket: AutonomousBucket, lang: Language): string {
  if (lang === 'cs') {
    switch (bucket) {
      case 'keep':
        return 'Ponechane';
      case 'duplicate':
        return 'Duplicity';
      case 'similar':
        return 'Podobne_k_prohlidce';
      case 'blurry':
        return 'Neostre';
      case 'unsupported':
        return 'RAW_bez_nahledu';
    }
  }
  switch (bucket) {
    case 'keep':
      return 'Kept';
    case 'duplicate':
      return 'Duplicates';
    case 'similar':
      return 'Similar_to_review';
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
        return 'Jedinečný snímek, bez zjištěných problémů';
      case 'keep_best_exact':
        return 'Zachovaný originál z přesných duplicit';
      case 'keep_best_similar':
        return 'Nejostřejší / největší snímek ze série';
      case 'duplicate_of':
        return reason.refName
          ? `Shodná kopie souboru ${reason.refName} (SHA-256)`
          : 'Shodná kopie jiného souboru (SHA-256)';
      case 'similar_to':
        return reason.refName
          ? `Podobný snímek jako ${reason.refName}`
          : 'Vizuálně podobný snímek ze série';
      case 'blurry_score':
        return `Výrazně nízká ostrost (${reason.score ?? 0}/100)`;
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
      return 'Unique photo with no issues detected';
    case 'keep_best_exact':
      return 'Primary copy kept from exact duplicates';
    case 'keep_best_similar':
      return 'Sharpest / largest shot in the series';
    case 'duplicate_of':
      return reason.refName
        ? `Identical copy of ${reason.refName} (SHA-256)`
        : 'Identical copy of another file (SHA-256)';
    case 'similar_to':
      return reason.refName
        ? `Visually similar to ${reason.refName}`
        : 'Visually similar burst shot';
    case 'blurry_score':
      return `Significantly low sharpness (${reason.score ?? 0}/100)`;
    case 'unsupported_raw':
      return 'RAW / unsupported browser preview format';
    case 'decode_error':
      return 'File could not be decoded as an image';
    case 'user_override':
      return 'Moved manually by user';
  }
}

export function classifyLibrary(
  photos: PhotoItem[],
  exactGroups: DuplicateGroup[],
  similarGroups: DuplicateGroup[],
  overrides: Record<string, AutonomousBucket>
): {
  entries: Map<string, ClassificationEntry>;
  byBucket: Record<AutonomousBucket, PhotoItem[]>;
  counts: Record<AutonomousBucket, number>;
  sizes: Record<AutonomousBucket, number>;
} {
  const photosById = new Map(photos.map((p) => [p.id, p]));
  const suggested = new Map<string, { bucket: AutonomousBucket; reason: ClassificationReason }>();

  // 1. Exact duplicates (SHA-256): keep shortest path / oldest timestamp, mark others duplicate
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
      suggested.set(winner.id, { bucket: 'keep', reason: { code: 'keep_best_exact' } });
    }
    for (let i = 1; i < members.length; i += 1) {
      exactLoserIds.add(members[i].id);
      suggested.set(members[i].id, {
        bucket: 'duplicate',
        reason: { code: 'duplicate_of', refName: winner.name },
      });
    }
  }

  // 2. Visually similar / burst groups (dHash): keep sharpest / largest, mark others for review
  for (const group of similarGroups) {
    const members = group.photoIds
      .map((id) => photosById.get(id))
      .filter((p): p is PhotoItem => Boolean(p) && !exactLoserIds.has(p!.id))
      .sort((a, b) => {
        const sharpDiff = (b.sharpness ?? -1) - (a.sharpness ?? -1);
        if (Math.abs(sharpDiff) >= 6) return sharpDiff;
        const areaA = (a.width ?? 0) * (a.height ?? 0);
        const areaB = (b.width ?? 0) * (b.height ?? 0);
        return areaB - areaA || b.size - a.size || a.name.localeCompare(b.name);
      });
    if (members.length < 2) continue;
    const best = members[0];
    suggested.set(best.id, { bucket: 'keep', reason: { code: 'keep_best_similar' } });
    for (let i = 1; i < members.length; i += 1) {
      if (!exactLoserIds.has(members[i].id)) {
        suggested.set(members[i].id, {
          bucket: 'similar',
          reason: { code: 'similar_to', refName: best.name },
        });
      }
    }
  }

  // 3. Classify remaining photos conservatively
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

    if (photo.sharpness !== undefined && photo.sharpness < BLURRY_THRESHOLD) {
      suggested.set(photo.id, {
        bucket: 'blurry',
        reason: { code: 'blurry_score', score: photo.sharpness },
      });
      continue;
    }

    suggested.set(photo.id, {
      bucket: 'keep',
      reason: { code: exactWinnerIds.has(photo.id) ? 'keep_best_exact' : 'keep_unique' },
    });
  }

  const entries = new Map<string, ClassificationEntry>();
  const byBucket: Record<AutonomousBucket, PhotoItem[]> = {
    keep: [],
    duplicate: [],
    similar: [],
    blurry: [],
    unsupported: [],
  };
  const counts: Record<AutonomousBucket, number> = {
    keep: 0,
    duplicate: 0,
    similar: 0,
    blurry: 0,
    unsupported: 0,
  };
  const sizes: Record<AutonomousBucket, number> = {
    keep: 0,
    duplicate: 0,
    similar: 0,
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
