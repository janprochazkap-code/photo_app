import type { PhotoItem, ExportConfig } from '../types';

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let value = bytes;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  return `${value >= 100 || idx === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[idx]}`;
}

export function formatDate(timestamp?: number, locale = 'cs-CZ'): string {
  if (!timestamp) return '—';
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function formatDateTime(timestamp?: number, locale = 'cs-CZ'): string {
  if (!timestamp) return '—';
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatYearMonth(timestamp?: number, unknownLabel = 'Unknown date'): string {
  if (!timestamp) return unknownLabel;
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return unknownLabel;
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function formatShutterSpeed(seconds?: number): string | undefined {
  if (!seconds || seconds <= 0) return undefined;
  if (seconds >= 1) {
    return `${seconds >= 10 ? Math.round(seconds) : Number(seconds.toFixed(1))}s`;
  }
  const denom = Math.round(1 / seconds);
  return `1/${denom}s`;
}

export function formatCameraLabel(photo: PhotoItem): string {
  const make = photo.exif?.make?.trim();
  const model = photo.exif?.model?.trim();
  if (!make && !model) return '';
  if (!make) return model!;
  if (!model) return make;
  if (model.toLowerCase().startsWith(make.toLowerCase())) return model;
  return `${make} ${model}`;
}

export function formatExposureSummary(photo: PhotoItem): string {
  const parts: string[] = [];
  if (photo.exif?.focalLength) parts.push(`${Math.round(photo.exif.focalLength)}mm`);
  if (photo.exif?.aperture) parts.push(`f/${Number(photo.exif.aperture.toFixed(1))}`);
  const shutter = formatShutterSpeed(photo.exif?.exposureTime);
  if (shutter) parts.push(shutter);
  if (photo.exif?.iso) parts.push(`ISO ${photo.exif.iso}`);
  return parts.join(' · ');
}

export function getEffectiveTimestamp(photo: PhotoItem): number {
  return photo.exif?.dateTaken ?? photo.lastModified;
}

export function getSharpnessLabel(
  score?: number,
  labels?: { sharp: string; fair: string; soft: string }
): string {
  if (score === undefined) return '—';
  if (score >= 90) return labels?.sharp ?? 'Sharp';
  if (score >= 50) return labels?.fair ?? 'Fair';
  return labels?.soft ?? 'Soft';
}

export function getOutputExtension(photo: PhotoItem, format: ExportConfig['format']): string {
  if (format === 'original') return photo.extension || 'jpg';
  if (format === 'image/jpeg') return 'jpg';
  if (format === 'image/webp') return 'webp';
  return 'png';
}

function slugifyToken(raw: string): string {
  return raw
    .trim()
    .replace(/[^\w.-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
}

export function buildOutputFilename(
  photo: PhotoItem,
  indexOffset: number,
  config: ExportConfig
): string {
  const ext = getOutputExtension(photo, config.format);
  const baseName = photo.name.replace(/\.[^.]+$/, '');
  const d = new Date(getEffectiveTimestamp(photo));
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const dateToken = `${yyyy}-${mm}-${dd}`;
  const seq = String(config.startIndex + indexOffset).padStart(3, '0');
  const folderToken =
    photo.folder && photo.folder !== 'Root' ? slugifyToken(photo.folder) : 'photos';
  const prefixToken = slugifyToken(config.customPrefix || 'photo');
  const cameraToken = slugifyToken(formatCameraLabel(photo) || 'camera');

  let stem = (config.pattern || '{orig}')
    .replaceAll('{orig}', baseName)
    .replaceAll('{date}', dateToken)
    .replaceAll('{index}', seq)
    .replaceAll('{folder}', folderToken)
    .replaceAll('{prefix}', prefixToken)
    .replaceAll('{camera}', cameraToken)
    .replaceAll('{status}', photo.status);

  stem = stem.replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, '_').trim();
  if (!stem) stem = `${prefixToken}_${seq}`;
  if (config.lowercase) stem = stem.toLowerCase();

  return `${stem}.${ext.toLowerCase()}`;
}

export function buildCsvReport(photos: PhotoItem[]): string {
  const headers = [
    'filename',
    'relative_path',
    'folder',
    'status',
    'rotation_deg',
    'extension',
    'size_bytes',
    'width',
    'height',
    'megapixels',
    'date_taken',
    'last_modified',
    'camera',
    'lens',
    'focal_length_mm',
    'aperture',
    'shutter_speed',
    'iso',
    'sharpness_score',
    'sharpness_label',
    'brightness_mean',
    'sha256',
    'dhash',
  ];

  const escapeCell = (val: unknown): string => {
    const str = val === undefined || val === null ? '' : String(val);
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = photos.map((p) => [
    p.name,
    p.relativePath,
    p.folder,
    p.status,
    p.rotation,
    p.extension,
    p.size,
    p.width ?? '',
    p.height ?? '',
    p.megapixels ? p.megapixels.toFixed(2) : '',
    p.exif?.dateTaken ? new Date(p.exif.dateTaken).toISOString() : '',
    new Date(p.lastModified).toISOString(),
    formatCameraLabel(p),
    p.exif?.lens ?? '',
    p.exif?.focalLength ?? '',
    p.exif?.aperture ?? '',
    formatShutterSpeed(p.exif?.exposureTime) ?? '',
    p.exif?.iso ?? '',
    p.sharpness ?? '',
    getSharpnessLabel(p.sharpness),
    p.brightness ?? '',
    p.sha256 ?? '',
    p.dhash ?? '',
  ]);

  return [headers.join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
}
