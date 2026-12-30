import type {
  AutonomousBucket,
  AutonomousCheckConfig,
  ClassificationEntry,
  DuplicateGroup,
  EnhanceOptions,
  InspectionRecommendation,
  InspectionSummary,
  PhotoItem,
} from '../types';
import type { Language } from '../i18n';
import { formatBytes } from './format';

/**
 * Computes an executive summary (health score, averages, duplicate savings)
 * and prioritized, actionable recommendations with one-click UI actions.
 */
export function buildInspectionSummary(
  photos: PhotoItem[],
  entries: Map<string, ClassificationEntry>,
  counts: Record<AutonomousBucket, number>,
  sizes: Record<AutonomousBucket, number>,
  exactGroups: DuplicateGroup[],
  similarGroups: DuplicateGroup[],
  checkConfig: AutonomousCheckConfig,
  enhance: EnhanceOptions,
  lang: Language
): InspectionSummary {
  const totalCount = photos.length;
  const totalSize = photos.reduce((acc, p) => acc + p.size, 0);
  const keepCount = counts.keep;
  const keepPercent = totalCount > 0 ? Math.round((keepCount / totalCount) * 100) : 0;

  let exactDuplicateCount = 0;
  let nearDuplicateCount = 0;
  let darkCount = 0;
  let overexposedCount = 0;
  let sharpSum = 0;
  let sharpCount = 0;
  let qualSum = 0;
  let qualCount = 0;

  for (const photo of photos) {
    const entry = entries.get(photo.id);
    if (entry?.bucket === 'duplicate') {
      if (entry.reason.code === 'duplicate_of') exactDuplicateCount += 1;
      else nearDuplicateCount += 1;
    }
    if (entry?.bucket === 'exposure') {
      if (entry.reason.code === 'underexposed') darkCount += 1;
      else if (entry.reason.code === 'overexposed') overexposedCount += 1;
    }
    if (photo.sharpness !== undefined) {
      sharpSum += photo.sharpness;
      sharpCount += 1;
    }
    if (photo.qualityScore !== undefined) {
      qualSum += photo.qualityScore;
      qualCount += 1;
    }
  }

  const avgSharpness = sharpCount > 0 ? Math.round(sharpSum / sharpCount) : null;
  const avgQuality = qualCount > 0 ? Math.round(qualSum / qualCount) : null;

  const duplicateReclaimableSize = sizes.duplicate;
  const issueCount =
    counts.duplicate +
    counts.blurry +
    counts.closed_eyes +
    counts.exposure +
    counts.screenshots +
    counts.small;

  // Transparent health score (0-100) reflecting proportion of clean usable photos
  const duplicatePenalty = totalCount > 0 ? Math.min(35, (counts.duplicate / totalCount) * 70) : 0;
  const blurryPenalty = totalCount > 0 ? Math.min(30, (counts.blurry / totalCount) * 80) : 0;
  const otherPenalty =
    totalCount > 0
      ? Math.min(
          25,
          ((counts.closed_eyes + counts.exposure + counts.screenshots + counts.small) /
            totalCount) *
            45
        )
      : 0;
  const healthScore =
    totalCount === 0
      ? 100
      : Math.max(5, Math.min(100, Math.round(100 - duplicatePenalty - blurryPenalty - otherPenalty)));

  let verdictTitle: string;
  let verdictDetail: string;
  if (lang === 'cs') {
    if (healthScore >= 85) {
      verdictTitle = 'Výborný stav složky';
      verdictDetail = `Většina snímků je ostrá a čistá (${keepPercent} % připraveno rovnou k uložení).`;
    } else if (healthScore >= 65) {
      verdictTitle = 'Dobrá knihovna s několika nálezy';
      verdictDetail = `Automatická kontrola našla ${issueCount} souborů k vytřídění nebo revizi.`;
    } else {
      verdictTitle = 'Doporučujeme důkladnější pročištění';
      verdictDetail = `Ve složce je vyšší podíl duplicit, rozmazaných nebo problémových snímků (${issueCount} z ${totalCount}).`;
    }
  } else {
    if (healthScore >= 85) {
      verdictTitle = 'Excellent folder health';
      verdictDetail = `Most frames are sharp and clean (${keepPercent}% ready to keep immediately).`;
    } else if (healthScore >= 65) {
      verdictTitle = 'Good library with minor findings';
      verdictDetail = `The automatic check flagged ${issueCount} files worth separating or reviewing.`;
    } else {
      verdictTitle = 'Cleanup recommended';
      verdictDetail = `A large share of photos are duplicates, blurry, or flagged (${issueCount} of ${totalCount}).`;
    }
  }

  const recommendations: InspectionRecommendation[] = [];

  // 1. Duplicates (exact + near-duplicates)
  if (counts.duplicate > 0) {
    const pctSaved = totalSize > 0 ? Math.round((duplicateReclaimableSize / totalSize) * 100) : 0;
    recommendations.push({
      id: 'rec-duplicates',
      severity: pctSaved >= 15 || counts.duplicate >= 5 ? 'high' : 'medium',
      title:
        lang === 'cs'
          ? `Možná úspora ${formatBytes(duplicateReclaimableSize)} (${pctSaved} % složky)`
          : `Save ${formatBytes(duplicateReclaimableSize)} (${pctSaved}% of folder)`,
      description:
        lang === 'cs'
          ? `Nalezeno ${counts.duplicate} duplicit (${exactDuplicateCount} přesných 100 %, ${nearDuplicateCount} podobných ≥ ${checkConfig.params.nearDuplicateMinPercent} %). Nejlepší verze zůstává zachována.`
          : `Found ${counts.duplicate} duplicates (${exactDuplicateCount} exact 100%, ${nearDuplicateCount} near-duplicates ≥ ${checkConfig.params.nearDuplicateMinPercent}%). The best copy stays kept.`,
      action: {
        type: 'open_bucket',
        bucket: 'duplicate',
        label: lang === 'cs' ? 'Zobrazit Duplicity/' : 'Review Duplicates/',
      },
    });
  }

  // 2. Blurry / soft photos
  if (counts.blurry > 0) {
    recommendations.push({
      id: 'rec-blurry',
      severity: counts.blurry / Math.max(1, totalCount) >= 0.15 ? 'high' : 'medium',
      title:
        lang === 'cs'
          ? `${counts.blurry} rozmazaných snímků pod prahem ${checkConfig.params.blurMaxSharpness}`
          : `${counts.blurry} blurry photos below score ${checkConfig.params.blurMaxSharpness}`,
      description:
        lang === 'cs'
          ? 'Byly přesunuty do složky Neostre/. Pokud mezi nimi jsou záměrně měkké portréty nebo noční snímky, snižte práh rozmazanosti.'
          : 'Moved into Blurry/. Lower the blur threshold if intentional soft portraits or night shots were flagged.',
      action: {
        type: 'open_bucket',
        bucket: 'blurry',
        label: lang === 'cs' ? 'Zkontrolovat Neostre/' : 'Check Blurry/',
      },
    });
  }

  // 3. Similar bursts to review (non-100% below auto-duplicate cutoff)
  if (counts.similar > 0) {
    const canCompare = exactGroups.length > 0 || similarGroups.length > 0;
    recommendations.push({
      id: 'rec-similar',
      severity: 'info',
      title:
        lang === 'cs'
          ? `${counts.similar} podobných sérií (${checkConfig.params.similarityPercent}–${Math.max(checkConfig.params.similarityPercent, checkConfig.params.nearDuplicateMinPercent - 1)} % shoda)`
          : `${counts.similar} similar burst shots (${checkConfig.params.similarityPercent}–${Math.max(checkConfig.params.similarityPercent, checkConfig.params.nearDuplicateMinPercent - 1)}% match)`,
      description:
        lang === 'cs'
          ? 'U podobných snímků si nechte jen nejlepší záběr. Chcete-li je třídit agresivněji, snižte práh „Automaticky jako duplicita“.'
          : 'Pick the single best shot from similar bursts. Lower the auto-duplicate cutoff to treat closer matches as duplicates automatically.',
      action: canCompare
        ? {
            type: 'open_duplicates',
            label: lang === 'cs' ? 'Porovnat vedle sebe' : 'Compare side by side',
          }
        : undefined,
    });
  } else if (checkConfig.params.similarityPercent > 84 && totalCount >= 8) {
    recommendations.push({
      id: 'rec-loosen-similarity',
      severity: 'info',
      title:
        lang === 'cs'
          ? 'Chcete najít i volnější série a ořezy?'
          : 'Want to catch looser bursts or crops?',
      description:
        lang === 'cs'
          ? `Při prahu ${checkConfig.params.similarityPercent} % nebyly nalezeny žádné další podobné série. Zkuste snížit shodu na 82 %.`
          : `No extra similar bursts matched at ${checkConfig.params.similarityPercent}%. Try loosening similarity to 82%.`,
      action: {
        type: 'set_similarity',
        percent: 82,
        label: lang === 'cs' ? 'Nastavit 82 %' : 'Try 82%',
      },
    });
  }

  // 4. Closed eyes
  if (counts.closed_eyes > 0) {
    recommendations.push({
      id: 'rec-closed-eyes',
      severity: 'medium',
      title:
        lang === 'cs'
          ? `${counts.closed_eyes} portrétů se zavřenýma očima`
          : `${counts.closed_eyes} portraits with closed eyes`,
      description:
        lang === 'cs'
          ? 'Lokální AI detekovala mrknutí. V sériích byla automaticky upřednostněna verze s otevřenýma očima.'
          : 'Local AI detected blinks. Burst series automatically prioritized frames with open eyes.',
      action: {
        type: 'open_bucket',
        bucket: 'closed_eyes',
        label: lang === 'cs' ? 'Zobrazit Zavrene_oci/' : 'Check Closed_eyes/',
      },
    });
  }

  // 5. Dark photos -> suggest shadowLift enhancement
  if (darkCount > 0 && !enhance.shadowLift) {
    recommendations.push({
      id: 'rec-shadow-lift',
      severity: 'info',
      title:
        lang === 'cs'
          ? `${darkCount} podexponovaných fotek lze zesvětlit`
          : `${darkCount} dark photos can be lifted`,
      description:
        lang === 'cs'
          ? 'Zapnutím projasnění tmavých stínů se ukládané kopie automaticky a šetrně rozjasní.'
          : 'Enabling shadow lift gently brightens dark regions on saved output copies.',
      action: {
        type: 'enable_enhance',
        key: 'shadowLift',
        label: lang === 'cs' ? 'Zapnout projasnění stínů' : 'Enable shadow lift',
      },
    });
  } else if (overexposedCount > 0) {
    recommendations.push({
      id: 'rec-exposure',
      severity: 'info',
      title:
        lang === 'cs'
          ? `${overexposedCount} přepálených snímků`
          : `${overexposedCount} overexposed shots`,
      description:
        lang === 'cs'
          ? 'Zkontrolujte složku Spatna_expozice/, zda neobsahuje silně přepálené záběry proti slunci.'
          : 'Check Bad_exposure/ for heavily blown highlights.',
      action: {
        type: 'open_bucket',
        bucket: 'exposure',
        label: lang === 'cs' ? 'Otevřít Spatna_expozice/' : 'Open Bad_exposure/',
      },
    });
  }

  // 6. Fair sharpness -> suggest unsharp mask
  if (counts.fair > 0 && !enhance.unsharpMask) {
    recommendations.push({
      id: 'rec-unsharp',
      severity: 'info',
      title:
        lang === 'cs'
          ? `${counts.fair} středně ostrých fotek — zvažte doostření`
          : `${counts.fair} fair-sharpness photos — consider sharpening`,
      description:
        lang === 'cs'
          ? 'Jemný Unsharp Mask pomůže fotografiím ve středním pásmu bez zásahu do originálů.'
          : 'Subtle Unsharp Mask crisps up mid-sharpness copies without touching originals.',
      action: {
        type: 'enable_enhance',
        key: 'unsharpMask',
        label: lang === 'cs' ? 'Zapnout jemné doostření' : 'Enable sharpening',
      },
    });
  }

  // 7. Screenshots & small images
  if (counts.screenshots > 0 || counts.small > 0) {
    recommendations.push({
      id: 'rec-clutter',
      severity: 'info',
      title:
        lang === 'cs'
          ? `Odděleno ${counts.screenshots + counts.small} ne-fotek / miniatur`
          : `Separated ${counts.screenshots + counts.small} non-photos / thumbnails`,
      description:
        lang === 'cs'
          ? `Screenshoty a dokumenty: ${counts.screenshots}, malé obrázky: ${counts.small}. Hlavní album zůstane čisté.`
          : `Screenshots & docs: ${counts.screenshots}, small images: ${counts.small}. Your main album stays clean.`,
      action: {
        type: 'open_bucket',
        bucket: counts.screenshots >= counts.small ? 'screenshots' : 'small',
        label:
          lang === 'cs'
            ? counts.screenshots >= counts.small
              ? 'Zobrazit Screenshoty'
              : 'Zobrazit Male_obrazky'
            : counts.screenshots >= counts.small
              ? 'View Screenshots'
              : 'View Small_images',
      },
    });
  }

  // 8. Clean state celebration
  if (recommendations.length === 0) {
    recommendations.push({
      id: 'rec-clean',
      severity: 'info',
      title:
        lang === 'cs'
          ? 'Složka je čistá a připravená k uložení'
          : 'Folder looks clean and ready to save',
      description:
        lang === 'cs'
          ? 'Aktivní filtry neodhalily žádné duplicity, rozmazané ani problémové snímky.'
          : 'Active filters found no duplicates, blurry shots, or flagged issues.',
    });
  }

  const severityOrder = { high: 0, medium: 1, info: 2 };
  recommendations.sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity]);

  return {
    healthScore,
    verdictTitle,
    verdictDetail,
    totalCount,
    totalSize,
    keepCount,
    keepPercent,
    exactDuplicateCount,
    nearDuplicateCount,
    similarCount: counts.similar,
    duplicateReclaimableSize,
    blurryCount: counts.blurry,
    fairCount: counts.fair,
    issueCount,
    avgSharpness,
    avgQuality,
    recommendations,
  };
}
