import JSZip from 'jszip';
import type {
  AutonomousBucket,
  AutonomousOptions,
  AutonomousSaveResult,
  ClassificationEntry,
  ExportConfig,
  PhotoItem,
  SocialPhotoRecommendation,
} from '../types';
import type { Language } from '../i18n';
import {
  buildCsvReport,
  buildOutputFilename,
  formatYearMonth,
  getEffectiveTimestamp,
} from './format';
import { ensureWritePermission } from './folderAccess';
import { formatReasonText, getBucketFolderName } from './classifier';
import { enhancePhotoBlob, hasAnyEnhancement } from './enhance';
import { selectBestPicks } from './quality';

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadCsvReport(photos: PhotoItem[], folderName: string): void {
  const csv = buildCsvReport(photos);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const safeName = folderName.replace(/[^\w-]+/g, '_').toLowerCase() || 'photos';
  triggerDownload(blob, `${safeName}_report.csv`);
}

function makeUniqueName(desired: string, used: Set<string>): string {
  if (!used.has(desired.toLowerCase())) {
    used.add(desired.toLowerCase());
    return desired;
  }
  const dotIdx = desired.lastIndexOf('.');
  const stem = dotIdx === -1 ? desired : desired.slice(0, dotIdx);
  const ext = dotIdx === -1 ? '' : desired.slice(dotIdx);
  let counter = 2;
  while (used.has(`${stem}_${counter}${ext}`.toLowerCase())) {
    counter += 1;
  }
  const finalName = `${stem}_${counter}${ext}`;
  used.add(finalName.toLowerCase());
  return finalName;
}

async function processPhotoBlob(photo: PhotoItem, config: ExportConfig): Promise<Blob> {
  const needsTransform =
    photo.supported &&
    photo.file.type !== 'image/svg+xml' &&
    (config.format !== 'original' || config.maxEdge > 0 || photo.rotation % 360 !== 0);

  if (!needsTransform) {
    return photo.file;
  }

  let drawable: ImageBitmap | HTMLImageElement;
  let origW = 0;
  let origH = 0;
  let cleanup = () => {};

  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(photo.file, { imageOrientation: 'from-image' });
    drawable = bitmap;
    origW = bitmap.width;
    origH = bitmap.height;
    cleanup = () => bitmap.close();
  } else {
    const url = URL.createObjectURL(photo.file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Failed to decode ${photo.name}`));
      el.src = url;
    });
    drawable = img;
    origW = img.naturalWidth || img.width;
    origH = img.naturalHeight || img.height;
    cleanup = () => URL.revokeObjectURL(url);
  }

  try {
    const rot = ((photo.rotation % 360) + 360) % 360;
    const swapped = rot === 90 || rot === 270;
    const srcW = origW;
    const srcH = origH;

    let scale = 1;
    const longest = Math.max(srcW, srcH);
    if (config.maxEdge > 0 && longest > config.maxEdge) {
      scale = config.maxEdge / longest;
    }

    const drawW = Math.max(1, Math.round(srcW * scale));
    const drawH = Math.max(1, Math.round(srcH * scale));
    const canvasW = swapped ? drawH : drawW;
    const canvasH = swapped ? drawW : drawH;

    const canvas = document.createElement('canvas');
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas context unavailable');

    const mime =
      config.format === 'original'
        ? photo.file.type === 'image/png' || photo.file.type === 'image/webp'
          ? photo.file.type
          : 'image/jpeg'
        : config.format;

    if (mime === 'image/jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvasW, canvasH);
    }

    ctx.translate(canvasW / 2, canvasH / 2);
    ctx.rotate((rot * Math.PI) / 180);
    ctx.drawImage(drawable, -drawW / 2, -drawH / 2, drawW, drawH);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => {
          if (result) resolve(result);
          else reject(new Error(`Failed to encode ${photo.name}`));
        },
        mime,
        mime === 'image/png' ? undefined : config.quality / 100
      );
    });

    return blob;
  } finally {
    cleanup();
  }
}

export async function exportPhotosAsZip(
  photos: PhotoItem[],
  folderName: string,
  config: ExportConfig,
  onProgress: (done: number, total: number, currentName: string) => void,
  messages?: { buildingZip?: string }
): Promise<number> {
  const zip = new JSZip();
  const usedPaths = new Set<string>();

  for (let i = 0; i < photos.length; i += 1) {
    const photo = photos[i];
    onProgress(i, photos.length, photo.name);
    const baseOutput = buildOutputFilename(photo, i, config);
    const relOutput =
      config.preserveSubfolders && photo.folder !== 'Root'
        ? `${photo.folder}/${baseOutput}`
        : baseOutput;
    const uniquePath = makeUniqueName(relOutput, usedPaths);
    const blob = await processPhotoBlob(photo, config);
    zip.file(uniquePath, blob);
  }

  if (config.includeCsv) {
    zip.file('manifest.csv', buildCsvReport(photos));
  }

  onProgress(photos.length, photos.length, messages?.buildingZip ?? 'Building ZIP archive…');
  const archive = await zip.generateAsync({ type: 'blob' });
  const safeName = folderName.replace(/[^\w-]+/g, '_').toLowerCase() || 'photos';
  triggerDownload(archive, `${safeName}_export.zip`);
  return photos.length;
}

export async function savePhotosToSubfolder(
  rootHandle: FileSystemDirectoryHandle,
  photos: PhotoItem[],
  config: ExportConfig,
  onProgress: (done: number, total: number, currentName: string) => void,
  messages?: { permissionDenied?: string; complete?: string }
): Promise<{ saved: number; subfolder: string }> {
  const ok = await ensureWritePermission(rootHandle);
  if (!ok) {
    throw new Error(
      messages?.permissionDenied ??
        'Write permission was denied. You can still download the batch as a ZIP.'
    );
  }

  const stamp = new Date().toISOString().slice(0, 10);
  const subfolderName = `_lighttable_exports`;
  const exportsRoot = await rootHandle.getDirectoryHandle(subfolderName, { create: true });
  const batchFolderName = `batch_${stamp}_${photos.length}`;
  const batchDir = await exportsRoot.getDirectoryHandle(batchFolderName, { create: true });

  const usedPaths = new Set<string>();

  for (let i = 0; i < photos.length; i += 1) {
    const photo = photos[i];
    onProgress(i, photos.length, photo.name);
    const baseOutput = buildOutputFilename(photo, i, config);
    const relOutput =
      config.preserveSubfolders && photo.folder !== 'Root'
        ? `${photo.folder}/${baseOutput}`
        : baseOutput;
    const uniquePath = makeUniqueName(relOutput, usedPaths);
    const parts = uniquePath.split('/');
    const fileName = parts.pop()!;

    let targetDir = batchDir;
    for (const seg of parts) {
      targetDir = await targetDir.getDirectoryHandle(seg, { create: true });
    }

    const blob = await processPhotoBlob(photo, config);
    const fileHandle = await targetDir.getFileHandle(fileName, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(blob);
    await writable.close();
  }

  if (config.includeCsv) {
    const csvHandle = await batchDir.getFileHandle('manifest.csv', { create: true });
    const writable = await csvHandle.createWritable();
    await writable.write(buildCsvReport(photos));
    await writable.close();
  }

  onProgress(photos.length, photos.length, messages?.complete ?? 'Complete');
  return { saved: photos.length, subfolder: `${subfolderName}/${batchFolderName}` };
}

interface AutonomousOutputPlanItem {
  photo: PhotoItem;
  entry: ClassificationEntry;
  bucketFolder: string;
  relativeOutputPath: string;
  outputFileName: string;
  reasonText: string;
  shouldEnhance: boolean;
  isBestPickCopy: boolean;
}

function buildTimestampFolderName(lang: Language): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const min = String(now.getMinutes()).padStart(2, '0');
  const prefix = lang === 'cs' ? 'Lighttable_Vysledek' : 'Lighttable_Result';
  return `${prefix}_${yyyy}-${mm}-${dd}_${hh}${min}`;
}

function buildAutonomousPlan(
  photos: PhotoItem[],
  entries: Map<string, ClassificationEntry>,
  options: AutonomousOptions,
  lang: Language
): {
  plan: AutonomousOutputPlanItem[];
  skippedPlan: AutonomousOutputPlanItem[];
  counts: Record<AutonomousBucket, number>;
  bestPicksCount: number;
  enhancedCount: number;
  skippedCount: number;
  usedPaths: Set<string>;
} {
  const usedPaths = new Set<string>();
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

  const enhanceEnabled = hasAnyEnhancement(options.enhance);
  const enhanceScope = options.enhance?.scope ?? 'kept_best';
  const enhanceAll = enhanceEnabled && enhanceScope === 'all_supported';
  const enhanceBestOnly = enhanceEnabled && enhanceScope === 'best_only';
  const onlyChanged = Boolean(options.onlyChangedPhotos);
  const bestPicksList = options.bestPicks?.enabled
    ? selectBestPicks(photos, entries, options.bestPicks.topPercent, {
        diversify: options.bestPicks.diversify ?? true,
        fixedCount: options.bestPicks.fixedCount,
      })
    : [];
  const bestPickIds = new Set(bestPicksList.map((p) => p.id));

  const unknownMonth = lang === 'cs' ? 'Nezname_datum' : 'Unknown_date';
  const bestFolder = lang === 'cs' ? 'Nejlepsi_vyber' : 'Best_picks';
  const plan: AutonomousOutputPlanItem[] = [];
  const skippedPlan: AutonomousOutputPlanItem[] = [];
  let enhancedCount = 0;

  for (const photo of photos) {
    const entry = entries.get(photo.id) ?? {
      photoId: photo.id,
      suggestedBucket: 'keep' as AutonomousBucket,
      bucket: 'keep' as AutonomousBucket,
      overridden: false,
      reason: { code: 'keep_unique' as const },
      suggestedReason: { code: 'keep_unique' as const },
    };

    const bucketFolder = getBucketFolderName(entry.bucket, lang);
    const monthFolder =
      entry.bucket === 'keep' && options.groupKeptByMonth
        ? formatYearMonth(getEffectiveTimestamp(photo), unknownMonth)
        : '';

    const canEnhance =
      enhanceEnabled && photo.supported && !photo.decodeError && photo.file.type !== 'image/svg+xml';
    const shouldEnhance =
      canEnhance &&
      (enhanceAll ||
        (enhanceBestOnly ? false : entry.bucket === 'keep' || bestPickIds.has(photo.id)));

    counts[entry.bucket] += 1;

    if (onlyChanged && !shouldEnhance) {
      skippedPlan.push({
        photo,
        entry,
        bucketFolder: lang === 'cs' ? 'Preskoceno' : 'Skipped',
        relativeOutputPath: '',
        outputFileName: '',
        reasonText:
          lang === 'cs'
            ? `Přeskočeno (beze změn · ${formatReasonText(entry.reason, lang)})`
            : `Skipped (unchanged · ${formatReasonText(entry.reason, lang)})`,
        shouldEnhance: false,
        isBestPickCopy: false,
      });
      continue;
    }

    const desiredPath = monthFolder
      ? `${bucketFolder}/${monthFolder}/${photo.name}`
      : `${bucketFolder}/${photo.name}`;
    const uniquePath = makeUniqueName(desiredPath, usedPaths);
    const parts = uniquePath.split('/');
    const outputFileName = parts[parts.length - 1];

    if (shouldEnhance) enhancedCount += 1;

    plan.push({
      photo,
      entry,
      bucketFolder,
      relativeOutputPath: uniquePath,
      outputFileName,
      reasonText: formatReasonText(entry.reason, lang),
      shouldEnhance,
      isBestPickCopy: false,
    });
  }

  // Optional curated Best_picks / Nejlepsi_vyber copies (originals in Ponechane remain intact)
  if (bestPicksList.length > 0) {
    for (const photo of bestPicksList) {
      const entry = entries.get(photo.id) ?? {
        photoId: photo.id,
        suggestedBucket: 'keep' as AutonomousBucket,
        bucket: 'keep' as AutonomousBucket,
        overridden: false,
        reason: { code: 'keep_unique' as const },
        suggestedReason: { code: 'keep_unique' as const },
      };
      const desiredPath = `${bestFolder}/${photo.name}`;
      const uniquePath = makeUniqueName(desiredPath, usedPaths);
      const parts = uniquePath.split('/');
      const outputFileName = parts[parts.length - 1];
      const canEnhance =
        enhanceEnabled &&
        photo.supported &&
        !photo.decodeError &&
        photo.file.type !== 'image/svg+xml';

      if (onlyChanged && !canEnhance) {
        continue;
      }

      if (canEnhance && enhanceBestOnly) enhancedCount += 1;

      plan.push({
        photo,
        entry,
        bucketFolder: bestFolder,
        relativeOutputPath: uniquePath,
        outputFileName,
        reasonText:
          lang === 'cs'
            ? `Nejlepší výběr (skóre kvality ${photo.qualityScore ?? '—'}/100)`
            : `Best pick (quality score ${photo.qualityScore ?? '—'}/100)`,
        shouldEnhance: canEnhance,
        isBestPickCopy: true,
      });
    }
  }

  return {
    plan,
    skippedPlan,
    counts,
    bestPicksCount: bestPicksList.length,
    enhancedCount,
    skippedCount: skippedPlan.length,
    usedPaths,
  };
}

/**
 * Estimates how many files will be saved vs. skipped for the current export options.
 */
export function estimateAutonomousSaveCounts(
  photos: PhotoItem[],
  entries: Map<string, ClassificationEntry>,
  options: AutonomousOptions,
  lang: Language
): { toSave: number; toSkip: number; enhancedCount: number } {
  const { plan, skippedCount, enhancedCount } = buildAutonomousPlan(photos, entries, options, lang);
  return { toSave: plan.length, toSkip: skippedCount, enhancedCount };
}

function buildAuditCsv(plan: AutonomousOutputPlanItem[], lang: Language): string {
  const headers =
    lang === 'cs'
      ? [
          'puvodni_cesta',
          'cilova_kategorie',
          'nova_cesta',
          'duvod_zarazeni',
          'upraveno_uzivatelem',
          'vylepseno',
          'skore_kvality',
          'obliceje',
          'zavrene_oci',
          'usmev_procenta',
          'velikost_bajty',
          'rozmery',
          'ostrost',
          'sha256',
        ]
      : [
          'original_path',
          'target_bucket',
          'output_path',
          'reason',
          'user_override',
          'enhanced',
          'quality_score',
          'faces',
          'closed_eyes',
          'smile_score',
          'size_bytes',
          'dimensions',
          'sharpness',
          'sha256',
        ];

  const esc = (val: unknown): string => {
    const str = val === undefined || val === null ? '' : String(val);
    return /[",\n\r]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };

  const rows = plan.map((item) => [
    item.photo.relativePath,
    item.bucketFolder,
    item.relativeOutputPath,
    item.reasonText,
    item.entry.overridden ? (lang === 'cs' ? 'ano' : 'yes') : lang === 'cs' ? 'ne' : 'no',
    item.shouldEnhance ? (lang === 'cs' ? 'ano' : 'yes') : lang === 'cs' ? 'ne' : 'no',
    item.photo.qualityScore ?? '',
    item.photo.face?.faceCount ?? '',
    item.photo.face
      ? item.photo.face.eyesClosed
        ? lang === 'cs'
          ? 'ano'
          : 'yes'
        : lang === 'cs'
          ? 'ne'
          : 'no'
      : '',
    item.photo.face && item.photo.face.faceCount > 0 ? item.photo.face.smileScore : '',
    item.photo.size,
    item.photo.width && item.photo.height ? `${item.photo.width}x${item.photo.height}` : '',
    item.photo.sharpness ?? '',
    item.photo.sha256 ?? '',
  ]);

  return [headers.join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
}

function buildAuditJson(
  sourceName: string,
  outputFolderName: string,
  plan: AutonomousOutputPlanItem[],
  counts: Record<AutonomousBucket, number>,
  bestPicksCount: number,
  enhancedCount: number,
  toBeDeletedCount: number,
  lang: Language
): string {
  const payload = {
    app: 'Lighttable',
    createdAt: new Date().toISOString(),
    sourceFolder: sourceName,
    outputFolder: outputFolderName,
    language: lang,
    counts,
    bestPicksCount,
    enhancedCount,
    toBeDeletedCount,
    files: plan.map((item) => ({
      originalPath: item.photo.relativePath,
      outputPath: item.relativeOutputPath,
      bucket:
        item.bucketFolder === 'To be deleted'
          ? 'to_be_deleted'
          : item.isBestPickCopy
            ? 'best_picks'
            : item.entry.bucket,
      bucketFolder: item.bucketFolder,
      suggestedBucket: item.entry.suggestedBucket,
      userOverride: item.entry.overridden,
      enhanced: item.shouldEnhance,
      qualityScore: item.photo.qualityScore ?? null,
      faceCount: item.photo.face?.faceCount ?? null,
      eyesClosed: item.photo.face?.eyesClosed ?? null,
      smileScore: item.photo.face && item.photo.face.faceCount > 0 ? item.photo.face.smileScore : null,
      faceSharpness: item.photo.face?.faceSharpness ?? null,
      reason: item.reasonText,
      sizeBytes: item.photo.size,
      width: item.photo.width ?? null,
      height: item.photo.height ?? null,
      sharpness: item.photo.sharpness ?? null,
      sha256: item.photo.sha256 ?? null,
    })),
  };
  return JSON.stringify(payload, null, 2);
}

function csvEscapeField(value: string): string {
  const safe = value.replace(/\r?\n/g, ' ').replace(/"/g, '""');
  return `"${safe}"`;
}

export function buildAiCaptionsCsv(
  photos: PhotoItem[],
  socialAiRecs: Record<string, SocialPhotoRecommendation>,
  lang: Language
): string {
  const header =
    lang === 'cs'
      ? ['Soubor', 'Cesta', 'Skore_site', 'Platformy', 'Orez', 'Titulek', 'Popisek']
      : ['File', 'Path', 'Social_Score', 'Platforms', 'Crop', 'Headline', 'Caption'];
  const rows: string[] = [header.join(';')];
  for (const photo of photos) {
    const rec = socialAiRecs[photo.id];
    if (!rec) continue;
    rows.push(
      [
        csvEscapeField(photo.name),
        csvEscapeField(photo.relativePath),
        String(rec.socialScore),
        csvEscapeField(rec.bestPlatforms.join(', ')),
        csvEscapeField(rec.recommendedCrop),
        csvEscapeField(rec.headline),
        csvEscapeField(rec.captionIdea),
      ].join(';')
    );
  }
  return `\uFEFF${rows.join('\n')}`;
}

export function buildAiCaptionsText(
  photos: PhotoItem[],
  socialAiRecs: Record<string, SocialPhotoRecommendation>,
  lang: Language
): string {
  const blocks: string[] = [];
  for (const photo of photos) {
    const rec = socialAiRecs[photo.id];
    if (!rec) continue;
    if (lang === 'cs') {
      blocks.push(
        [
          `${photo.name} (${photo.relativePath})`,
          `Hodnocení sítí: ${rec.socialScore}/100 | Doporučené sítě: ${rec.bestPlatforms.join(', ')} | Ořez: ${rec.recommendedCrop}`,
          `Titulek: ${rec.headline}`,
          `Popisek: ${rec.captionIdea}`,
        ].join('\n')
      );
    } else {
      blocks.push(
        [
          `${photo.name} (${photo.relativePath})`,
          `Social score: ${rec.socialScore}/100 | Platforms: ${rec.bestPlatforms.join(', ')} | Crop: ${rec.recommendedCrop}`,
          `Headline: ${rec.headline}`,
          `Caption: ${rec.captionIdea}`,
        ].join('\n')
      );
    }
  }
  return blocks.join('\n\n---\n\n');
}

export function downloadAiCaptionsText(
  photos: PhotoItem[],
  socialAiRecs: Record<string, SocialPhotoRecommendation>,
  lang: Language
): number {
  const count = photos.filter((p) => Boolean(socialAiRecs[p.id])).length;
  if (count === 0) return 0;
  const content = buildAiCaptionsText(photos, socialAiRecs, lang);
  const blob = new Blob([`\uFEFF${content}`], { type: 'text/plain;charset=utf-8' });
  triggerDownload(blob, lang === 'cs' ? 'AI_popisky.txt' : 'AI_captions.txt');
  return count;
}

export async function writeAutonomousOutputToFolder(
  targetRootHandle: FileSystemDirectoryHandle,
  sourceName: string,
  photos: PhotoItem[],
  entries: Map<string, ClassificationEntry>,
  options: AutonomousOptions,
  lang: Language,
  onProgress: (done: number, total: number, currentName: string) => void,
  socialAiRecs?: Record<string, SocialPhotoRecommendation>
): Promise<AutonomousSaveResult> {
  const ok = await ensureWritePermission(targetRootHandle);
  if (!ok) {
    throw new Error(
      lang === 'cs'
        ? 'Oprávnění k zápisu do zvolené složky bylo odepřeno. Výsledek můžete stáhnout jako ZIP.'
        : 'Write permission for the chosen folder was denied. You can download the result as a ZIP.'
    );
  }

  const outFolderName = buildTimestampFolderName(lang);
  const outDir = await targetRootHandle.getDirectoryHandle(outFolderName, { create: true });
  const { plan, skippedPlan, counts, bestPicksCount, enhancedCount, skippedCount, usedPaths } =
    buildAutonomousPlan(photos, entries, options, lang);

  // Cache enhanced blob per photo id so best-pick copies don't re-run canvas processing twice
  const enhancedCache = new Map<string, Blob>();
  const getOutputBlob = async (item: AutonomousOutputPlanItem): Promise<Blob> => {
    if (!item.shouldEnhance || !options.enhance) return item.photo.file;
    const cached = enhancedCache.get(item.photo.id);
    if (cached) return cached;
    const blob = await enhancePhotoBlob(item.photo, options.enhance);
    enhancedCache.set(item.photo.id, blob);
    return blob;
  };

  const dirCache = new Map<string, FileSystemDirectoryHandle>();
  const getOrCreateDir = async (parts: string[]): Promise<FileSystemDirectoryHandle> => {
    let current = outDir;
    let acc = '';
    for (const part of parts) {
      acc = acc ? `${acc}/${part}` : part;
      let cached = dirCache.get(acc);
      if (!cached) {
        cached = await current.getDirectoryHandle(part, { create: true });
        dirCache.set(acc, cached);
      }
      current = cached;
    }
    return current;
  };

  const savedEnhancedBestPickItems: AutonomousOutputPlanItem[] = [];
  const savedEnhancedBestPickIds = new Set<string>();

  for (let i = 0; i < plan.length; i += 1) {
    const item = plan[i];
    onProgress(i, plan.length, item.photo.name);
    const parts = item.relativeOutputPath.split('/');
    const fileName = parts.pop()!;
    const outputBlob = await getOutputBlob(item);
    const dirHandle = await getOrCreateDir(parts);
    const fileHandle = await dirHandle.getFileHandle(fileName, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(outputBlob);
    await writable.close();

    // Mark original eligible for "To be deleted" ONLY AFTER its enhanced best-pick copy is saved
    if (
      item.isBestPickCopy &&
      item.shouldEnhance &&
      outputBlob !== item.photo.file &&
      !savedEnhancedBestPickIds.has(item.photo.id)
    ) {
      savedEnhancedBestPickIds.add(item.photo.id);
      savedEnhancedBestPickItems.push(item);
    }
  }

  // Copy untouched originals of saved enhanced best picks into "To be deleted/" (never delete source files)
  const auditPlan: AutonomousOutputPlanItem[] = [...plan, ...skippedPlan];
  const enhanceEnabled = hasAnyEnhancement(options.enhance);
  let toBeDeletedCount = 0;
  if (enhanceEnabled && savedEnhancedBestPickItems.length > 0) {
    const toDeleteFolder = 'To be deleted';
    const toDeleteDir = await getOrCreateDir([toDeleteFolder]);
    for (const bestItem of savedEnhancedBestPickItems) {
      const uniquePath = makeUniqueName(`${toDeleteFolder}/${bestItem.photo.name}`, usedPaths);
      const parts = uniquePath.split('/');
      const outputFileName = parts[parts.length - 1];
      const fileHandle = await toDeleteDir.getFileHandle(outputFileName, { create: true });
      const writable = await fileHandle.createWritable();
      await writable.write(bestItem.photo.file);
      await writable.close();
      toBeDeletedCount += 1;
      auditPlan.push({
        photo: bestItem.photo,
        entry: bestItem.entry,
        bucketFolder: toDeleteFolder,
        relativeOutputPath: uniquePath,
        outputFileName,
        reasonText:
          lang === 'cs'
            ? 'Originál vybrané fotky (vylepšená kopie již byla bezpečně uložena)'
            : 'Original of selected best pick (enhanced copy already saved)',
        shouldEnhance: false,
        isBestPickCopy: false,
      });
    }
  }

  const logBase = lang === 'cs' ? 'protokol_zmen' : 'change_log';
  if (options.includeCsvLog) {
    const csvHandle = await outDir.getFileHandle(`${logBase}.csv`, { create: true });
    const writable = await csvHandle.createWritable();
    await writable.write(buildAuditCsv(auditPlan, lang));
    await writable.close();
  }

  if (options.includeJsonLog) {
    const jsonHandle = await outDir.getFileHandle(`${logBase}.json`, { create: true });
    const writable = await jsonHandle.createWritable();
    await writable.write(
      buildAuditJson(
        sourceName,
        outFolderName,
        auditPlan,
        counts,
        bestPicksCount,
        enhancedCount,
        toBeDeletedCount,
        lang
      )
    );
    await writable.close();
  }

  const hasSavedCaptions =
    options.includeAiCaptions &&
    socialAiRecs &&
    photos.some((p) => Boolean(socialAiRecs[p.id]));
  if (hasSavedCaptions && socialAiRecs) {
    const captionBase = lang === 'cs' ? 'AI_popisky' : 'AI_captions';
    const csvCapHandle = await outDir.getFileHandle(`${captionBase}.csv`, { create: true });
    const csvCapWritable = await csvCapHandle.createWritable();
    await csvCapWritable.write(buildAiCaptionsCsv(photos, socialAiRecs, lang));
    await csvCapWritable.close();

    const txtCapHandle = await outDir.getFileHandle(`${captionBase}.txt`, { create: true });
    const txtCapWritable = await txtCapHandle.createWritable();
    await txtCapWritable.write(`\uFEFF${buildAiCaptionsText(photos, socialAiRecs, lang)}`);
    await txtCapWritable.close();
  }

  onProgress(plan.length, plan.length, lang === 'cs' ? 'Hotovo' : 'Complete');
  return {
    folderName: `${targetRootHandle.name}/${outFolderName}`,
    totalSaved: plan.length + toBeDeletedCount,
    counts,
    bestPicksCount,
    enhancedCount,
    toBeDeletedCount,
    skippedCount,
    usedZip: false,
  };
}

export async function exportAutonomousOutputAsZip(
  sourceName: string,
  photos: PhotoItem[],
  entries: Map<string, ClassificationEntry>,
  options: AutonomousOptions,
  lang: Language,
  onProgress: (done: number, total: number, currentName: string) => void,
  socialAiRecs?: Record<string, SocialPhotoRecommendation>
): Promise<AutonomousSaveResult> {
  const outFolderName = buildTimestampFolderName(lang);
  const { plan, skippedPlan, counts, bestPicksCount, enhancedCount, skippedCount, usedPaths } =
    buildAutonomousPlan(photos, entries, options, lang);
  const zip = new JSZip();
  const rootZip = zip.folder(outFolderName) ?? zip;

  const enhancedCache = new Map<string, Blob>();
  const getOutputBlob = async (item: AutonomousOutputPlanItem): Promise<Blob> => {
    if (!item.shouldEnhance || !options.enhance) return item.photo.file;
    const cached = enhancedCache.get(item.photo.id);
    if (cached) return cached;
    const blob = await enhancePhotoBlob(item.photo, options.enhance);
    enhancedCache.set(item.photo.id, blob);
    return blob;
  };

  const savedEnhancedBestPickItems: AutonomousOutputPlanItem[] = [];
  const savedEnhancedBestPickIds = new Set<string>();

  for (let i = 0; i < plan.length; i += 1) {
    const item = plan[i];
    onProgress(i, plan.length, item.photo.name);
    const outputBlob = await getOutputBlob(item);
    rootZip.file(item.relativeOutputPath, outputBlob);

    if (
      item.isBestPickCopy &&
      item.shouldEnhance &&
      outputBlob !== item.photo.file &&
      !savedEnhancedBestPickIds.has(item.photo.id)
    ) {
      savedEnhancedBestPickIds.add(item.photo.id);
      savedEnhancedBestPickItems.push(item);
    }
  }

  // Copy untouched originals of saved enhanced best picks into "To be deleted/" (never delete source files)
  const auditPlan: AutonomousOutputPlanItem[] = [...plan, ...skippedPlan];
  const enhanceEnabled = hasAnyEnhancement(options.enhance);
  let toBeDeletedCount = 0;
  if (enhanceEnabled && savedEnhancedBestPickItems.length > 0) {
    const toDeleteFolder = 'To be deleted';
    for (const bestItem of savedEnhancedBestPickItems) {
      const uniquePath = makeUniqueName(`${toDeleteFolder}/${bestItem.photo.name}`, usedPaths);
      const parts = uniquePath.split('/');
      const outputFileName = parts[parts.length - 1];
      rootZip.file(uniquePath, bestItem.photo.file);
      toBeDeletedCount += 1;
      auditPlan.push({
        photo: bestItem.photo,
        entry: bestItem.entry,
        bucketFolder: toDeleteFolder,
        relativeOutputPath: uniquePath,
        outputFileName,
        reasonText:
          lang === 'cs'
            ? 'Originál vybrané fotky (vylepšená kopie již byla bezpečně uložena)'
            : 'Original of selected best pick (enhanced copy already saved)',
        shouldEnhance: false,
        isBestPickCopy: false,
      });
    }
  }

  const logBase = lang === 'cs' ? 'protokol_zmen' : 'change_log';
  if (options.includeCsvLog) {
    rootZip.file(`${logBase}.csv`, buildAuditCsv(auditPlan, lang));
  }
  if (options.includeJsonLog) {
    rootZip.file(
      `${logBase}.json`,
      buildAuditJson(
        sourceName,
        outFolderName,
        auditPlan,
        counts,
        bestPicksCount,
        enhancedCount,
        toBeDeletedCount,
        lang
      )
    );
  }
  const hasSavedCaptions =
    options.includeAiCaptions &&
    socialAiRecs &&
    photos.some((p) => Boolean(socialAiRecs[p.id]));
  if (hasSavedCaptions && socialAiRecs) {
    const captionBase = lang === 'cs' ? 'AI_popisky' : 'AI_captions';
    rootZip.file(`${captionBase}.csv`, buildAiCaptionsCsv(photos, socialAiRecs, lang));
    rootZip.file(`${captionBase}.txt`, `\uFEFF${buildAiCaptionsText(photos, socialAiRecs, lang)}`);
  }

  onProgress(
    plan.length,
    plan.length,
    lang === 'cs' ? 'Vytvářím ZIP archiv…' : 'Building ZIP archive…'
  );
  const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
  triggerDownload(blob, `${outFolderName}.zip`);

  return {
    folderName: `${outFolderName}.zip`,
    totalSaved: plan.length + toBeDeletedCount,
    counts,
    bestPicksCount,
    enhancedCount,
    toBeDeletedCount,
    skippedCount,
    usedZip: true,
  };
}

