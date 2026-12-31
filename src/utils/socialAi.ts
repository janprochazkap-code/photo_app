import type { PhotoItem, SocialReviewResult } from '../types';
import type { Language } from '../i18n';
import { PAID_AI_ENABLED } from './featureFlags';

const MAX_AI_PREVIEW_EDGE = 640;
const AI_JPEG_QUALITY = 0.78;
export const MAX_AI_BATCH_PHOTOS = 8;

async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to encode preview image'));
    reader.readAsDataURL(blob);
  });
}

async function encodeCompactPreview(
  photo: PhotoItem
): Promise<{ id: string; name: string; mimeType: string; data: string; width?: number; height?: number } | null> {
  if (!photo.supported || photo.decodeError || photo.file.type === 'image/svg+xml') {
    return null;
  }

  let drawable: ImageBitmap | HTMLImageElement;
  let origW = 0;
  let origH = 0;
  let cleanup = () => {};

  try {
    if (typeof createImageBitmap === 'function') {
      const bitmap = await createImageBitmap(photo.file, { imageOrientation: 'from-image' });
      drawable = bitmap;
      origW = bitmap.width;
      origH = bitmap.height;
      cleanup = () => bitmap.close();
    } else {
      const url = photo.thumbnailUrl || photo.previewUrl;
      if (!url) return null;
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error(`Cannot decode ${photo.name}`));
        el.src = url;
      });
      drawable = img;
      origW = img.naturalWidth || img.width;
      origH = img.naturalHeight || img.height;
    }

    const scale = Math.min(1, MAX_AI_PREVIEW_EDGE / Math.max(1, origW, origH));
    const w = Math.max(16, Math.round(origW * scale));
    const h = Math.max(16, Math.round(origH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(drawable, 0, 0, w, h);

    const jpegBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((res) => resolve(res), 'image/jpeg', AI_JPEG_QUALITY)
    );
    if (!jpegBlob) return null;

    const data = await blobToBase64(jpegBlob);
    return {
      id: photo.id,
      name: photo.name,
      mimeType: 'image/jpeg',
      data,
      width: photo.width ?? origW,
      height: photo.height ?? origH,
    };
  } catch {
    return null;
  } finally {
    cleanup();
  }
}

/**
 * Encodes compact downscaled JPEG previews (max 640px) and sends them to the
 * server-side Gemini endpoint only when explicitly triggered by the user.
 */
export async function requestSocialAiReview(
  photos: PhotoItem[],
  lang: Language
): Promise<SocialReviewResult> {
  if (!PAID_AI_ENABLED) {
    throw new Error(
      lang === 'cs'
        ? 'Placená AI funkce je v této verzi vypnutá.'
        : 'The paid AI feature is disabled in this release.'
    );
  }
  const candidates = photos
    .filter((p) => p.supported && !p.decodeError && p.file.type !== 'image/svg+xml')
    .slice(0, MAX_AI_BATCH_PHOTOS);

  const encoded = (await Promise.all(candidates.map(encodeCompactPreview))).filter(
    (item): item is NonNullable<typeof item> => item !== null
  );

  if (encoded.length === 0) {
    throw new Error(
      lang === 'cs'
        ? 'Žádnou z vybraných fotek se nepodařilo připravit pro AI analýzu.'
        : 'None of the selected photos could be prepared for AI analysis.'
    );
  }

  const response = await fetch('/api/ai/social-review', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ photos: encoded, lang }),
  });

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const serverMsg =
      payload && typeof payload === 'object' && 'error' in payload && typeof (payload as { error?: unknown }).error === 'string'
        ? (payload as { error: string }).error
        : lang === 'cs'
          ? `Server vrátil chybu (${response.status}).`
          : `Server returned an error (${response.status}).`;
    throw new Error(serverMsg);
  }

  const data = payload as Partial<SocialReviewResult>;
  return {
    overallSummary: typeof data.overallSummary === 'string' ? data.overallSummary : '',
    recommendations: Array.isArray(data.recommendations) ? data.recommendations : [],
    analyzedAt: typeof data.analyzedAt === 'number' ? data.analyzedAt : Date.now(),
  };
}
