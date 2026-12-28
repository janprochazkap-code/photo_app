import JSZip from 'jszip';
import type { ExportConfig, PhotoItem } from '../types';
import { buildCsvReport, buildOutputFilename } from './format';
import { ensureWritePermission } from './folderAccess';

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

import type {
  AutonomousBucket,
  AutonomousOptions,
  AutonomousSaveResult,
  ClassificationEntry,
} from '../types';
import type { Language } from '../i18n';
import { formatYearMonth, getEffectiveTimestamp } from './format';
import { formatReasonText, getBucketFolderName } from './classifier';

interface AutonomousOutputPlanItem {
  photo: PhotoItem;
  entry: ClassificationEntry;
  bucketFolder: string;
  relativeOutputPath: string;
  outputFileName: string;
  reasonText: string;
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
  counts: Record<AutonomousBucket, number>;
} {
  const usedPaths = new Set<string>();
  const counts: Record<AutonomousBucket, number> = {
    keep: 0,
    duplicate: 0,
    similar: 0,
    blurry: 0,
    unsupported: 0,
  };

  const unknownMonth = lang === 'cs' ? 'Nezname_datum' : 'Unknown_date';
  const plan: AutonomousOutputPlanItem[] = [];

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

    const desiredPath = monthFolder
      ? `${bucketFolder}/${monthFolder}/${photo.name}`
      : `${bucketFolder}/${photo.name}`;
    const uniquePath = makeUniqueName(desiredPath, usedPaths);
    const parts = uniquePath.split('/');
    const outputFileName = parts[parts.length - 1];

    counts[entry.bucket] += 1;
    plan.push({
      photo,
      entry,
      bucketFolder,
      relativeOutputPath: uniquePath,
      outputFileName,
      reasonText: formatReasonText(entry.reason, lang),
    });
  }

  return { plan, counts };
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
  lang: Language
): string {
  const payload = {
    app: 'Lighttable',
    createdAt: new Date().toISOString(),
    sourceFolder: sourceName,
    outputFolder: outputFolderName,
    language: lang,
    counts,
    files: plan.map((item) => ({
      originalPath: item.photo.relativePath,
      outputPath: item.relativeOutputPath,
      bucket: item.entry.bucket,
      bucketFolder: item.bucketFolder,
      suggestedBucket: item.entry.suggestedBucket,
      userOverride: item.entry.overridden,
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

export async function writeAutonomousOutputToFolder(
  targetRootHandle: FileSystemDirectoryHandle,
  sourceName: string,
  photos: PhotoItem[],
  entries: Map<string, ClassificationEntry>,
  options: AutonomousOptions,
  lang: Language,
  onProgress: (done: number, total: number, currentName: string) => void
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
  const { plan, counts } = buildAutonomousPlan(photos, entries, options, lang);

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

  for (let i = 0; i < plan.length; i += 1) {
    const item = plan[i];
    onProgress(i, plan.length, item.photo.name);
    const parts = item.relativeOutputPath.split('/');
    const fileName = parts.pop()!;
    const dirHandle = await getOrCreateDir(parts);
    const fileHandle = await dirHandle.getFileHandle(fileName, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(item.photo.file);
    await writable.close();
  }

  const logBase = lang === 'cs' ? 'protokol_zmen' : 'change_log';
  if (options.includeCsvLog) {
    const csvHandle = await outDir.getFileHandle(`${logBase}.csv`, { create: true });
    const writable = await csvHandle.createWritable();
    await writable.write(buildAuditCsv(plan, lang));
    await writable.close();
  }

  if (options.includeJsonLog) {
    const jsonHandle = await outDir.getFileHandle(`${logBase}.json`, { create: true });
    const writable = await jsonHandle.createWritable();
    await writable.write(buildAuditJson(sourceName, outFolderName, plan, counts, lang));
    await writable.close();
  }

  onProgress(plan.length, plan.length, lang === 'cs' ? 'Hotovo' : 'Complete');
  return {
    folderName: `${targetRootHandle.name}/${outFolderName}`,
    totalSaved: plan.length,
    counts,
    usedZip: false,
  };
}

export async function exportAutonomousOutputAsZip(
  sourceName: string,
  photos: PhotoItem[],
  entries: Map<string, ClassificationEntry>,
  options: AutonomousOptions,
  lang: Language,
  onProgress: (done: number, total: number, currentName: string) => void
): Promise<AutonomousSaveResult> {
  const outFolderName = buildTimestampFolderName(lang);
  const { plan, counts } = buildAutonomousPlan(photos, entries, options, lang);
  const zip = new JSZip();
  const rootZip = zip.folder(outFolderName) ?? zip;

  for (let i = 0; i < plan.length; i += 1) {
    const item = plan[i];
    onProgress(i, plan.length, item.photo.name);
    rootZip.file(item.relativeOutputPath, item.photo.file);
  }

  const logBase = lang === 'cs' ? 'protokol_zmen' : 'change_log';
  if (options.includeCsvLog) {
    rootZip.file(`${logBase}.csv`, buildAuditCsv(plan, lang));
  }
  if (options.includeJsonLog) {
    rootZip.file(`${logBase}.json`, buildAuditJson(sourceName, outFolderName, plan, counts, lang));
  }

  onProgress(
    plan.length,
    plan.length,
    lang === 'cs' ? 'Vytvářím ZIP archiv…' : 'Building ZIP archive…'
  );
  const blob = await zip.generateAsync({ type: 'blob' });
  triggerDownload(blob, `${outFolderName}.zip`);

  return {
    folderName: `${outFolderName}.zip`,
    totalSaved: plan.length,
    counts,
    usedZip: true,
  };
}

