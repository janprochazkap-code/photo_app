import { useEffect, useRef, useState } from 'react';
import {
  X,
  ChevronLeft,
  ChevronRight,
  Check,
  RotateCw,
  ZoomIn,
  ZoomOut,
  ImageOff,
  PanelRightClose,
  PanelRightOpen,
  Sparkles,
  Copy,
  MoveHorizontal,
} from 'lucide-react';
import type {
  EnhanceOptions,
  HistogramData,
  PhotoItem,
  PhotoStatus,
  SocialPhotoRecommendation,
} from '../types';
import {
  formatBytes,
  formatCameraLabel,
  formatDateTime,
  formatExposureSummary,
  getEffectiveTimestamp,
  getSharpnessLabel,
} from '../utils/format';
import {
  hasAnyEnhancement,
  renderEnhancedPreviewWithMetrics,
  type PreviewImageMetrics,
} from '../utils/enhance';
import { requestSocialAiReview } from '../utils/socialAi';
import { PAID_AI_ENABLED } from '../utils/featureFlags';
import { getLocaleTag, useLanguage } from '../i18n';

interface LoupeModalProps {
  photo: PhotoItem;
  index: number;
  total: number;
  matchingDuplicates: PhotoItem[];
  enhanceOptions: EnhanceOptions;
  initialShowEnhanced?: boolean;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSelectPhoto: (id: string) => void;
  onSetStatus: (id: string, status: PhotoStatus) => void;
  onRotate: (id: string) => void;
  onUpdateEnhance?: (patch: Partial<EnhanceOptions>) => void;
  savedSocialRec?: SocialPhotoRecommendation | null;
  onSaveSocialRec?: (rec: SocialPhotoRecommendation) => void;
  onNotify?: (msg: string) => void;
}

function HistogramChart({ data, ariaLabel }: { data: HistogramData; ariaLabel: string }) {
  const buildPath = (bins: number[]) => {
    const w = 100;
    const h = 44;
    const step = w / Math.max(1, bins.length - 1);
    const pts = bins.map((v, i) => `${(i * step).toFixed(2)},${(h - v * (h - 2)).toFixed(2)}`);
    return `M 0,${h} L ${pts.join(' L ')} L ${w},${h} Z`;
  };

  return (
    <div className="overflow-hidden rounded-lg border border-zinc-800 bg-[#0b0c0e] p-2">
      <svg
        viewBox="0 0 100 44"
        preserveAspectRatio="none"
        className="h-16 w-full"
        aria-label={ariaLabel}
      >
        <path d={buildPath(data.r)} fill="rgba(239,68,68,0.32)" />
        <path d={buildPath(data.g)} fill="rgba(34,197,94,0.30)" />
        <path d={buildPath(data.b)} fill="rgba(59,130,246,0.34)" />
        <path
          d={buildPath(data.l)}
          fill="rgba(244,244,245,0.20)"
          stroke="rgba(244,244,245,0.55)"
          strokeWidth="0.6"
        />
      </svg>
    </div>
  );
}

export function LoupeModal({
  photo,
  index,
  total,
  matchingDuplicates,
  enhanceOptions,
  initialShowEnhanced = false,
  onClose,
  onPrev,
  onNext,
  onSelectPhoto,
  onSetStatus,
  onRotate,
  onUpdateEnhance,
  savedSocialRec = null,
  onSaveSocialRec,
  onNotify,
}: LoupeModalProps) {
  const { lang, t } = useLanguage();
  const locale = getLocaleTag(lang);
  const [zoomed, setZoomed] = useState(false);
  const [showInfo, setShowInfo] = useState(true);
  const canEnhance = photo.supported && !photo.decodeError && hasAnyEnhancement(enhanceOptions);
  const [compareMode, setCompareMode] = useState<'before' | 'after' | 'stacked' | 'slider'>(
    initialShowEnhanced && canEnhance ? 'slider' : 'before'
  );
  const [splitPercent, setSplitPercent] = useState(50);
  const sliderBoxRef = useRef<HTMLDivElement | null>(null);
  const isDraggingSliderRef = useRef(false);
  const wantsEnhanced =
    compareMode === 'after' || compareMode === 'stacked' || compareMode === 'slider';
  const [enhancedUrl, setEnhancedUrl] = useState<string | null>(null);
  const [previewMetrics, setPreviewMetrics] = useState<{
    before: PreviewImageMetrics;
    after: PreviewImageMetrics;
  } | null>(null);
  const [renderingEnhanced, setRenderingEnhanced] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiTip, setAiTip] = useState<SocialPhotoRecommendation | null>(savedSocialRec);
  const enhancedUrlRef = useRef<string | null>(null);
  enhancedUrlRef.current = enhancedUrl;

  useEffect(() => {
    return () => {
      if (enhancedUrlRef.current) {
        URL.revokeObjectURL(enhancedUrlRef.current);
        enhancedUrlRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    setZoomed(false);
    setSplitPercent(50);
    setAiTip(savedSocialRec ?? null);
    setAiError(null);
    setAiLoading(false);
  }, [photo.id, savedSocialRec]);

  const handleRunSingleAi = async () => {
    if (!PAID_AI_ENABLED || aiLoading || !photo.supported || photo.decodeError) return;
    setAiError(null);
    setAiLoading(true);
    try {
      const res = await requestSocialAiReview([photo], lang);
      const rec = res.recommendations[0] ?? null;
      setAiTip(rec);
      if (rec) {
        onSaveSocialRec?.(rec);
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : String(err));
    } finally {
      setAiLoading(false);
    }
  };

  // Compute live canvas-enhanced preview + matched Before/After histograms on demand
  useEffect(() => {
    if (!wantsEnhanced || !canEnhance) {
      setEnhancedUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      setPreviewMetrics(null);
      setRenderingEnhanced(false);
      return;
    }

    let cancelled = false;
    setRenderingEnhanced(true);
    void renderEnhancedPreviewWithMetrics(photo, enhanceOptions, 1200)
      .then((res) => {
        if (cancelled) {
          if (res?.url) URL.revokeObjectURL(res.url);
          return;
        }
        setEnhancedUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return res ? res.url : null;
        });
        setPreviewMetrics(
          res ? { before: res.beforeMetrics, after: res.afterMetrics } : null
        );
      })
      .catch(() => {
        if (!cancelled) {
          setEnhancedUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return null;
          });
          setPreviewMetrics(null);
        }
      })
      .finally(() => {
        if (!cancelled) setRenderingEnhanced(false);
      });

    return () => {
      cancelled = true;
    };
  }, [photo, wantsEnhanced, canEnhance, enhanceOptions]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowLeft') onPrev();
      else if (e.key === 'ArrowRight') onNext();
      else if (e.key.toLowerCase() === 'k') {
        onSetStatus(photo.id, photo.status === 'keep' ? 'unreviewed' : 'keep');
      } else if (e.key.toLowerCase() === 'x') {
        onSetStatus(photo.id, photo.status === 'reject' ? 'unreviewed' : 'reject');
      } else if (e.key.toLowerCase() === 'u') {
        onSetStatus(photo.id, 'unreviewed');
      } else if (e.key.toLowerCase() === 'r' && photo.supported) {
        onRotate(photo.id);
      } else if (e.key.toLowerCase() === 'e' && canEnhance) {
        setCompareMode((m) =>
          m === 'before'
            ? 'after'
            : m === 'after'
              ? 'stacked'
              : m === 'stacked'
                ? 'slider'
                : 'before'
        );
      } else if (e.key === ' ') {
        e.preventDefault();
        setZoomed((z) => !z);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    onClose,
    onPrev,
    onNext,
    onSetStatus,
    onRotate,
    photo.id,
    photo.status,
    photo.supported,
    canEnhance,
  ]);

  const camera = formatCameraLabel(photo);
  const exposure = formatExposureSummary(photo);
  const originalSrc = photo.previewUrl || photo.thumbnailUrl;
  const fullSrc =
    compareMode === 'after' && enhancedUrl ? enhancedUrl : originalSrc;
  const activeEditLabels = enhanceOptions
    ? [
        enhanceOptions.autoLevels && t.autonomous.enhanceAutoLevels,
        enhanceOptions.autoWhiteBalance && t.autonomous.enhanceAutoWb,
        enhanceOptions.shadowLift && t.autonomous.enhanceShadowLift,
        enhanceOptions.unsharpMask && t.autonomous.enhanceUnsharp,
        enhanceOptions.vibrance && t.autonomous.enhanceVibrance,
      ].filter((x): x is string => Boolean(x))
    : [];

  const updateSplitFromClientPoint = (clientX: number, clientY: number) => {
    const el = sliderBoxRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const rot = ((photo.rotation % 360) + 360) % 360;
    let ratio: number;
    if (rot === 90) {
      ratio = (clientY - rect.top) / rect.height;
    } else if (rot === 180) {
      ratio = 1 - (clientX - rect.left) / rect.width;
    } else if (rot === 270) {
      ratio = 1 - (clientY - rect.top) / rect.height;
    } else {
      ratio = (clientX - rect.left) / rect.width;
    }
    setSplitPercent(Math.max(0, Math.min(100, ratio * 100)));
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.loupe.dialogLabel(photo.name)}
      className="fixed inset-0 z-50 flex flex-col bg-[#0b0c0e] text-zinc-100"
    >
      {/* Top bar */}
      <div className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-zinc-800 px-4">
        <div className="flex min-w-0 items-baseline gap-3">
          <p className="truncate text-sm font-medium text-zinc-100" title={photo.relativePath}>
            {photo.name}
          </p>
          <span className="shrink-0 font-mono text-xs text-zinc-400 tabular-nums">
            {index + 1} / {total}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {canEnhance && (
            <div
              className="mr-1 inline-flex items-center rounded-lg border border-zinc-700 bg-zinc-900 p-0.5 text-[11px] font-medium"
              role="group"
              aria-label={t.loupe.beforeAfterHint}
            >
              <button
                type="button"
                onClick={() => setCompareMode('before')}
                className={`rounded-md px-2.5 py-1 transition-colors cursor-pointer ${
                  compareMode === 'before'
                    ? 'bg-zinc-200 text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                {t.loupe.beforeAfterBefore}
              </button>
              <button
                type="button"
                onClick={() => setCompareMode('after')}
                className={`rounded-md px-2.5 py-1 transition-colors cursor-pointer ${
                  compareMode === 'after'
                    ? 'bg-blue-500 text-white'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                {renderingEnhanced && compareMode === 'after'
                  ? t.loupe.beforeAfterLoading
                  : t.loupe.beforeAfterAfter}
              </button>
              <button
                type="button"
                onClick={() => setCompareMode('stacked')}
                className={`rounded-md px-2.5 py-1 transition-colors cursor-pointer ${
                  compareMode === 'stacked'
                    ? 'bg-emerald-600 text-white'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                {t.loupe.beforeAfterStacked}
              </button>
              <button
                type="button"
                onClick={() => setCompareMode('slider')}
                className={`rounded-md px-2.5 py-1 transition-colors cursor-pointer ${
                  compareMode === 'slider'
                    ? 'bg-emerald-600 text-white'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                {renderingEnhanced && compareMode === 'slider'
                  ? t.loupe.beforeAfterLoading
                  : t.loupe.beforeAfterSlider}
              </button>
            </div>
          )}
          {photo.supported && (
            <>
              <button
                type="button"
                onClick={() => onRotate(photo.id)}
                title={t.loupe.rotateTitle}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-300 hover:bg-zinc-800 hover:text-white cursor-pointer"
                aria-label={t.loupe.rotateAria}
              >
                <RotateCw className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setZoomed((z) => !z)}
                title={t.loupe.zoomTitle}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-300 hover:bg-zinc-800 hover:text-white cursor-pointer"
                aria-label={zoomed ? t.loupe.zoomOut : t.loupe.zoomIn}
              >
                {zoomed ? (
                  <ZoomOut className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <ZoomIn className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setShowInfo((v) => !v)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-300 hover:bg-zinc-800 hover:text-white cursor-pointer"
            aria-label={showInfo ? t.loupe.hideInspector : t.loupe.showInspector}
          >
            {showInfo ? (
              <PanelRightClose className="h-4 w-4" aria-hidden="true" />
            ) : (
              <PanelRightOpen className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-300 hover:bg-zinc-800 hover:text-white cursor-pointer"
            aria-label={t.loupe.closeAria}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        {/* Image canvas */}
        <div className="relative flex min-h-0 flex-1 flex-col bg-[#08090b]">
          <div
            className={`flex min-h-0 flex-1 ${
              (compareMode === 'stacked' || compareMode === 'slider') &&
              canEnhance &&
              photo.supported &&
              !photo.decodeError
                ? 'flex-col items-center justify-center overflow-hidden p-3 md:p-5'
                : `items-center justify-center ${
                    zoomed ? 'overflow-auto p-6' : 'overflow-hidden p-4 md:p-8'
                  }`
            }`}
          >
            {photo.supported && originalSrc && !photo.decodeError ? (
              compareMode === 'slider' && canEnhance ? (
                <div className="flex h-full max-h-full w-full flex-col items-center justify-center gap-2.5">
                  {renderingEnhanced || !enhancedUrl ? (
                    <div className="flex flex-1 items-center justify-center text-xs text-zinc-400">
                      {t.loupe.beforeAfterLoading}
                    </div>
                  ) : (
                    <div className="relative flex min-h-0 flex-1 w-full items-center justify-center overflow-hidden">
                      <div
                        ref={sliderBoxRef}
                        onPointerDown={(e) => {
                          e.preventDefault();
                          isDraggingSliderRef.current = true;
                          e.currentTarget.setPointerCapture(e.pointerId);
                          updateSplitFromClientPoint(e.clientX, e.clientY);
                        }}
                        onPointerMove={(e) => {
                          if (!isDraggingSliderRef.current) return;
                          updateSplitFromClientPoint(e.clientX, e.clientY);
                        }}
                        onPointerUp={(e) => {
                          isDraggingSliderRef.current = false;
                          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                            e.currentTarget.releasePointerCapture(e.pointerId);
                          }
                        }}
                        onPointerCancel={() => {
                          isDraggingSliderRef.current = false;
                        }}
                        className="relative inline-flex max-h-full max-w-full cursor-ew-resize touch-none select-none overflow-hidden rounded-lg border border-zinc-800 bg-black/60"
                        style={
                          photo.rotation
                            ? { transform: `rotate(${photo.rotation}deg)` }
                            : undefined
                        }
                      >
                        <img
                          src={enhancedUrl}
                          alt={`${photo.name} (${t.loupe.beforeAfterAfter})`}
                          draggable={false}
                          referrerPolicy="no-referrer"
                          className="block max-h-[70vh] max-w-full w-auto h-auto pointer-events-none select-none"
                        />
                        <img
                          src={originalSrc}
                          alt={`${photo.name} (${t.loupe.beforeAfterBefore})`}
                          draggable={false}
                          referrerPolicy="no-referrer"
                          className="absolute inset-0 h-full w-full object-contain pointer-events-none select-none"
                          style={{
                            clipPath: `inset(0 ${Math.max(0, 100 - splitPercent)}% 0 0)`,
                          }}
                        />

                        {/* Divider line & draggable grip handle */}
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute top-0 bottom-0 w-0.5 -translate-x-1/2 bg-white/95 shadow-[0_0_8px_rgba(0,0,0,0.85)]"
                          style={{ left: `${splitPercent}%` }}
                        >
                          <div className="absolute top-1/2 left-1/2 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-white/90 bg-zinc-950/85 text-white shadow-lg">
                            <MoveHorizontal className="h-4 w-4" aria-hidden="true" />
                          </div>
                        </div>

                        <span className="pointer-events-none absolute top-2.5 left-2.5 rounded bg-black/70 px-2 py-0.5 text-[11px] font-medium text-zinc-100">
                          {t.loupe.beforeAfterBefore}
                        </span>
                        <span className="pointer-events-none absolute top-2.5 right-2.5 rounded bg-emerald-950/85 px-2 py-0.5 text-[11px] font-medium text-emerald-300 border border-emerald-500/40">
                          {t.loupe.beforeAfterAfter}
                        </span>

                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={Math.round(splitPercent)}
                          onChange={(e) => setSplitPercent(Number(e.target.value))}
                          aria-label={t.loupe.beforeAfterSliderHint}
                          className="sr-only"
                        />
                      </div>
                    </div>
                  )}

                  <div className="flex shrink-0 flex-wrap items-center justify-center gap-x-3 gap-y-0.5 text-[11px] text-zinc-400">
                    <span>{t.loupe.beforeAfterSliderHint}</span>
                    {activeEditLabels.length > 0 && (
                      <span className="text-emerald-300/90">
                        {activeEditLabels.join(' · ')}
                      </span>
                    )}
                  </div>
                </div>
              ) : compareMode === 'stacked' && canEnhance ? (
                <div className="grid h-full max-h-full w-full grid-cols-1 gap-3 md:grid-cols-2">
                  <figure className="flex min-h-0 flex-col gap-1.5 overflow-hidden rounded-xl border border-zinc-800 bg-[#0d0f12] p-2.5">
                    <figcaption className="flex shrink-0 items-center justify-between gap-2 px-1 text-[11px] font-medium text-zinc-300">
                      <span>{t.loupe.beforeAfterOriginalLabel}</span>
                    </figcaption>
                    <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-lg bg-black/50">
                      <img
                        src={originalSrc}
                        alt={`${photo.name} (${t.loupe.beforeAfterBefore})`}
                        referrerPolicy="no-referrer"
                        className="max-h-full max-w-full object-contain"
                        style={
                          photo.rotation ? { transform: `rotate(${photo.rotation}deg)` } : undefined
                        }
                      />
                    </div>
                  </figure>

                  <figure className="flex min-h-0 flex-col gap-1.5 overflow-hidden rounded-xl border border-emerald-500/40 bg-[#0d0f12] p-2.5">
                    <figcaption className="flex shrink-0 flex-wrap items-center justify-between gap-x-2 gap-y-0.5 px-1 text-[11px] font-medium text-emerald-300">
                      <span>{t.loupe.beforeAfterEnhancedLabel}</span>
                      {activeEditLabels.length > 0 && (
                        <span className="truncate font-normal text-zinc-400">
                          {activeEditLabels.join(' · ')}
                        </span>
                      )}
                    </figcaption>
                    <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-lg bg-black/50">
                      {renderingEnhanced || !enhancedUrl ? (
                        <span className="text-xs text-zinc-400">{t.loupe.beforeAfterLoading}</span>
                      ) : (
                        <img
                          src={enhancedUrl}
                          alt={`${photo.name} (${t.loupe.beforeAfterAfter})`}
                          referrerPolicy="no-referrer"
                          className="max-h-full max-w-full object-contain"
                          style={
                            photo.rotation
                              ? { transform: `rotate(${photo.rotation}deg)` }
                              : undefined
                          }
                        />
                      )}
                    </div>
                  </figure>
                </div>
              ) : (
                <img
                  src={fullSrc}
                  alt={photo.name}
                  referrerPolicy="no-referrer"
                  onClick={() => setZoomed((z) => !z)}
                  className={`transition-transform duration-150 ${
                    zoomed
                      ? 'max-w-none cursor-zoom-out'
                      : 'max-h-full max-w-full object-contain cursor-zoom-in'
                  }`}
                  style={
                    photo.rotation ? { transform: `rotate(${photo.rotation}deg)` } : undefined
                  }
                />
              )
            ) : (
              <div className="flex flex-col items-center gap-3 text-center text-zinc-400">
                <ImageOff className="h-10 w-10 opacity-60" aria-hidden="true" />
                <p className="text-sm font-medium text-zinc-200">
                  {photo.decodeError ? t.loupe.decodeError : t.loupe.previewUnsupported}
                </p>
                <p className="max-w-xs text-xs text-zinc-500">{t.loupe.unsupportedHint}</p>
              </div>
            )}
          </div>

          {/* Prev/Next controls */}
          {total > 1 && (
            <>
              <button
                type="button"
                onClick={onPrev}
                aria-label={t.loupe.prevAria}
                className="absolute top-1/2 left-3 -translate-y-1/2 rounded-full bg-black/60 p-2 text-zinc-200 transition-colors hover:bg-black/90 hover:text-white cursor-pointer"
              >
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={onNext}
                aria-label={t.loupe.nextAria}
                className="absolute top-1/2 right-3 -translate-y-1/2 rounded-full bg-black/60 p-2 text-zinc-200 transition-colors hover:bg-black/90 hover:text-white cursor-pointer"
              >
                <ChevronRight className="h-5 w-5" aria-hidden="true" />
              </button>
            </>
          )}

          {/* Bottom decision bar */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-zinc-800/80 bg-[#0d0f12] px-4 py-2.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onSetStatus(photo.id, photo.status === 'keep' ? 'unreviewed' : 'keep')}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  photo.status === 'keep'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-zinc-800 text-zinc-200 hover:bg-emerald-600 hover:text-white'
                }`}
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                {t.loupe.keepBtn}
              </button>
              <button
                type="button"
                onClick={() =>
                  onSetStatus(photo.id, photo.status === 'reject' ? 'unreviewed' : 'reject')
                }
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  photo.status === 'reject'
                    ? 'bg-rose-600 text-white'
                    : 'bg-zinc-800 text-zinc-200 hover:bg-rose-600 hover:text-white'
                }`}
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                {t.loupe.rejectBtn}
              </button>
              {photo.status !== 'unreviewed' && (
                <button
                  type="button"
                  onClick={() => onSetStatus(photo.id, 'unreviewed')}
                  className="px-2.5 py-1.5 text-xs text-zinc-400 hover:text-zinc-100 cursor-pointer"
                >
                  {t.loupe.clearBtn}
                </button>
              )}
            </div>

            <p className="hidden text-xs text-zinc-500 sm:block">
              {canEnhance ? `${t.loupe.beforeAfterHint} · ` : ''}
              {t.loupe.shortcutsHint}
            </p>
          </div>
        </div>

        {/* Right metadata drawer */}
        {showInfo && (
          <aside className="flex w-full shrink-0 flex-col gap-5 overflow-y-auto border-t border-zinc-800 bg-[#121418] p-5 md:w-[300px] md:border-t-0 md:border-l">
            {wantsEnhanced && previewMetrics ? (
              <div className="flex flex-col gap-3">
                <p className="text-xs font-medium text-zinc-300">
                  {t.loupe.histogramCompareTitle}
                </p>
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-zinc-400">
                      {t.loupe.histogramBeforeLabel}
                    </span>
                    <span className="font-mono text-zinc-500 tabular-nums">
                      {previewMetrics.before.shadowClip}% / {previewMetrics.before.highlightClip}%
                    </span>
                  </div>
                  <HistogramChart
                    data={previewMetrics.before.histogram}
                    ariaLabel={`${t.loupe.histogramAria} — ${t.loupe.histogramBeforeLabel}`}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-emerald-400">
                      {t.loupe.histogramAfterLabel}
                    </span>
                    <span className="font-mono text-zinc-400 tabular-nums">
                      {previewMetrics.after.shadowClip}% / {previewMetrics.after.highlightClip}%
                    </span>
                  </div>
                  <HistogramChart
                    data={previewMetrics.after.histogram}
                    ariaLabel={`${t.loupe.histogramAria} — ${t.loupe.histogramAfterLabel}`}
                  />
                </div>
                <dl className="flex flex-col gap-1 rounded-lg border border-zinc-800 bg-[#0b0c0e] p-2.5 font-mono text-[11px] tabular-nums">
                  {(
                    [
                      {
                        label: t.loupe.brightness,
                        before: previewMetrics.before.brightness,
                        after: previewMetrics.after.brightness,
                        unit: '',
                        digits: 0,
                        invert: false,
                      },
                      {
                        label: t.loupe.metricContrast,
                        before: previewMetrics.before.contrastSpread,
                        after: previewMetrics.after.contrastSpread,
                        unit: '',
                        digits: 0,
                        invert: false,
                      },
                      {
                        label: t.loupe.metricSaturation,
                        before: previewMetrics.before.meanSaturation,
                        after: previewMetrics.after.meanSaturation,
                        unit: '%',
                        digits: 1,
                        invert: false,
                      },
                      {
                        label: t.loupe.sharpness,
                        before: previewMetrics.before.sharpness,
                        after: previewMetrics.after.sharpness,
                        unit: '',
                        digits: 0,
                        invert: false,
                      },
                      {
                        label: t.loupe.metricShadowClip,
                        before: previewMetrics.before.shadowClip,
                        after: previewMetrics.after.shadowClip,
                        unit: '%',
                        digits: 1,
                        invert: true,
                      },
                      {
                        label: t.loupe.metricHighlightClip,
                        before: previewMetrics.before.highlightClip,
                        after: previewMetrics.after.highlightClip,
                        unit: '%',
                        digits: 1,
                        invert: true,
                      },
                    ] as const
                  ).map((row) => {
                    const delta = Number((row.after - row.before).toFixed(row.digits));
                    const deltaStr = `${delta > 0 ? '+' : ''}${delta.toFixed(row.digits)}${row.unit}`;
                    const improved = row.invert ? delta < 0 : delta > 0;
                    const worsened = row.invert ? delta > 0 : delta < 0;
                    const deltaClass =
                      delta === 0
                        ? 'text-zinc-500'
                        : improved
                          ? 'text-emerald-400'
                          : worsened
                            ? 'text-amber-400'
                            : 'text-zinc-400';
                    return (
                      <div key={row.label} className="flex items-center justify-between gap-2">
                        <dt className="truncate font-sans text-zinc-400">{row.label}</dt>
                        <dd className="flex shrink-0 items-center gap-1.5 text-zinc-200">
                          <span className="text-zinc-500">
                            {row.before.toFixed(row.digits)}
                            {row.unit}
                          </span>
                          <span className="text-zinc-600">→</span>
                          <span>
                            {row.after.toFixed(row.digits)}
                            {row.unit}
                          </span>
                          <span className={`min-w-[38px] text-right ${deltaClass}`}>
                            ({deltaStr})
                          </span>
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              </div>
            ) : (
              photo.histogram && (
                <div className="flex flex-col gap-2">
                  <p className="text-xs font-medium text-zinc-400">{t.loupe.histogram}</p>
                  <HistogramChart data={photo.histogram} ariaLabel={t.loupe.histogramAria} />
                  <div className="flex items-center justify-between font-mono text-[11px] text-zinc-500 tabular-nums">
                    <span>{t.loupe.blackClip(photo.shadowClip ?? 0)}</span>
                    <span>{t.loupe.whiteClip(photo.highlightClip ?? 0)}</span>
                  </div>
                </div>
              )
            )}

            <div className="flex flex-col gap-2 border-t border-zinc-800/80 pt-4">
              <p className="text-xs font-medium text-zinc-400">{t.loupe.fileSection}</p>
              <dl className="grid grid-cols-[90px_1fr] gap-y-1.5 text-xs">
                <dt className="text-zinc-500">{t.loupe.path}</dt>
                <dd className="truncate text-zinc-200" title={photo.relativePath}>
                  {photo.relativePath}
                </dd>
                <dt className="text-zinc-500">{t.loupe.size}</dt>
                <dd className="font-mono text-zinc-200 tabular-nums">{formatBytes(photo.size)}</dd>
                <dt className="text-zinc-500">{t.loupe.dimensions}</dt>
                <dd className="font-mono text-zinc-200 tabular-nums">
                  {photo.width && photo.height
                    ? `${photo.width} × ${photo.height} (${photo.megapixels?.toFixed(1)} MP)`
                    : '—'}
                </dd>
                <dt className="text-zinc-500">{t.loupe.captured}</dt>
                <dd className="font-mono text-zinc-200 tabular-nums">
                  {formatDateTime(getEffectiveTimestamp(photo), locale)}
                </dd>
                {photo.rotation !== 0 && (
                  <>
                    <dt className="text-zinc-500">{t.loupe.rotation}</dt>
                    <dd className="font-mono text-zinc-200 tabular-nums">{photo.rotation}°</dd>
                  </>
                )}
              </dl>
            </div>

            {(camera || exposure || photo.exif?.lens) && (
              <div className="flex flex-col gap-2 border-t border-zinc-800/80 pt-4">
                <p className="text-xs font-medium text-zinc-400">{t.loupe.cameraSection}</p>
                {camera && <p className="text-xs font-medium text-zinc-200">{camera}</p>}
                {photo.exif?.lens && <p className="text-xs text-zinc-400">{photo.exif.lens}</p>}
                {exposure && (
                  <p className="font-mono text-xs text-zinc-300 tabular-nums">{exposure}</p>
                )}
                {photo.exif?.latitude !== undefined && photo.exif?.longitude !== undefined && (
                  <p className="font-mono text-[11px] text-zinc-500 tabular-nums">
                    GPS {photo.exif.latitude.toFixed(4)}, {photo.exif.longitude.toFixed(4)}
                  </p>
                )}
              </div>
            )}

            {photo.sharpness !== undefined && (
              <div className="flex flex-col gap-2 border-t border-zinc-800/80 pt-4">
                <p className="text-xs font-medium text-zinc-400">{t.loupe.qualitySection}</p>
                <dl className="grid grid-cols-[96px_1fr] gap-y-1.5 text-xs">
                  {photo.qualityScore !== undefined && (
                    <>
                      <dt className="text-zinc-500">{t.loupe.qualityScore}</dt>
                      <dd className="font-mono font-medium text-emerald-400 tabular-nums">
                        {photo.qualityScore} / 100
                      </dd>
                    </>
                  )}
                  <dt className="text-zinc-500">{t.loupe.sharpness}</dt>
                  <dd className="font-mono text-zinc-200 tabular-nums">
                    {photo.sharpness} / 100 · {getSharpnessLabel(photo.sharpness, t.sharpness)}
                  </dd>
                  <dt className="text-zinc-500">{t.loupe.brightness}</dt>
                  <dd className="font-mono text-zinc-200 tabular-nums">{photo.brightness} / 255</dd>
                </dl>
                {photo.qualityBreakdown && (
                  <div className="mt-1 flex flex-col gap-1.5">
                    {(
                      [
                        ['sharpness', photo.qualityBreakdown.sharpness],
                        ['exposure', photo.qualityBreakdown.exposure],
                        ['resolution', photo.qualityBreakdown.resolution],
                        ['color', photo.qualityBreakdown.color],
                        ['composition', photo.qualityBreakdown.composition],
                      ] as const
                    ).map(([key, val]) => (
                      <div key={key} className="flex items-center gap-2 text-[11px]">
                        <span className="w-20 shrink-0 text-zinc-500">
                          {t.loupe.qualityBreakdownLabels[key]}
                        </span>
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-800">
                          <div
                            className="h-full bg-blue-500/80"
                            style={{ width: `${Math.max(0, Math.min(100, val))}%` }}
                          />
                        </div>
                        <span className="w-7 text-right font-mono text-zinc-400 tabular-nums">
                          {val}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {photo.face && photo.face.faceCount > 0 && (
              <div className="flex flex-col gap-2 border-t border-zinc-800/80 pt-4">
                <p className="text-xs font-medium text-zinc-400">{t.loupe.faceSection}</p>
                <dl className="grid grid-cols-[100px_1fr] gap-y-1.5 text-xs">
                  <dt className="text-zinc-500">{t.loupe.faceCountLabel}</dt>
                  <dd className="font-mono text-zinc-200 tabular-nums">{photo.face.faceCount}</dd>
                  <dt className="text-zinc-500">{t.loupe.eyesLabel}</dt>
                  <dd
                    className={`font-mono tabular-nums ${
                      photo.face.eyesClosed ? 'text-pink-400' : 'text-emerald-400'
                    }`}
                  >
                    {photo.face.eyesClosed
                      ? `${t.loupe.eyesClosed} (${photo.face.maxBlinkScore}%)`
                      : t.loupe.eyesOpen}
                  </dd>
                  <dt className="text-zinc-500">{t.loupe.smileLabel}</dt>
                  <dd className="font-mono text-zinc-200 tabular-nums">
                    {photo.face.smileScore}%
                  </dd>
                  {photo.face.faceSharpness !== undefined && (
                    <>
                      <dt className="text-zinc-500">{t.loupe.faceSharpnessLabel}</dt>
                      <dd className="font-mono text-zinc-200 tabular-nums">
                        {photo.face.faceSharpness} / 100
                      </dd>
                    </>
                  )}
                </dl>
              </div>
            )}

            {photo.supported &&
              !photo.decodeError &&
              photo.file.type !== 'image/svg+xml' &&
              (PAID_AI_ENABLED || aiTip) && (
                <div className="flex flex-col gap-2.5 border-t border-zinc-800/80 pt-4">
                  <p className="text-xs font-medium text-zinc-400">{t.loupe.socialAiSection}</p>
                  {PAID_AI_ENABLED ? (
                    <>
                      <button
                        type="button"
                        disabled={aiLoading}
                        onClick={() => void handleRunSingleAi()}
                        className="inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-500 disabled:opacity-50 cursor-pointer"
                      >
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                        {aiLoading ? t.loupe.socialAiLoading : t.loupe.socialAiBtn}
                      </button>
                      <p className="text-[11px] leading-snug text-amber-400/90">
                        {t.loupe.socialAiPaidNote}
                      </p>
                    </>
                  ) : (
                    <p className="text-[11px] leading-snug text-zinc-500">
                      {t.autonomous.socialAiDisabledBadge}
                    </p>
                  )}
                  {aiError && (
                    <p className="rounded border border-rose-500/40 bg-rose-950/40 px-2.5 py-2 text-[11px] text-rose-300">
                      {aiError}
                    </p>
                  )}
                {aiTip && (
                  <div className="flex flex-col gap-2 rounded-lg border border-zinc-800 bg-[#0d0f12] p-3 text-[11px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-zinc-100">{aiTip.headline}</span>
                      <span className="font-mono font-semibold text-blue-400 tabular-nums shrink-0">
                        {aiTip.socialScore}/100
                      </span>
                    </div>
                    <p className="text-zinc-400">
                      {aiTip.bestPlatforms.join(', ')} ·{' '}
                      <span className="font-mono text-zinc-300">{aiTip.recommendedCrop}</span>
                    </p>
                    <ul className="flex flex-col gap-1 text-zinc-300">
                      {aiTip.tips.map((tip, i) => (
                        <li key={i}>• {tip}</li>
                      ))}
                    </ul>
                    {aiTip.captionIdea && (
                      <>
                        <div className="flex items-start justify-between gap-2 rounded border border-zinc-800 bg-[#15171b] p-2 text-zinc-300">
                          <span>{aiTip.captionIdea}</span>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(aiTip.captionIdea);
                                onNotify?.(t.autonomous.socialAiCopiedToast);
                              } catch {
                                onNotify?.(aiTip.captionIdea);
                              }
                            }}
                            aria-label={t.autonomous.socialAiCopyCaption}
                            className="shrink-0 rounded p-0.5 text-zinc-400 hover:text-white cursor-pointer"
                          >
                            <Copy className="h-3 w-3" aria-hidden="true" />
                          </button>
                        </div>
                        <p className="text-[10px] text-emerald-400/90">
                          {t.loupe.socialAiCaptionSaved}
                        </p>
                      </>
                    )}
                    {onUpdateEnhance && (
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateEnhance(aiTip.suggestedEnhance);
                          setCompareMode('slider');
                          onNotify?.(t.autonomous.socialAiAppliedToast);
                        }}
                        className="rounded-md bg-zinc-200 px-2.5 py-1.5 text-[11px] font-medium text-zinc-950 hover:bg-white cursor-pointer"
                      >
                        {t.autonomous.socialAiApplyEnhance}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {photo.palette && photo.palette.length > 0 && (
              <div className="flex flex-col gap-2 border-t border-zinc-800/80 pt-4">
                <p className="text-xs font-medium text-zinc-400">{t.loupe.paletteSection}</p>
                <div className="grid grid-cols-4 gap-2">
                  {photo.palette.map((hex) => (
                    <div key={hex} className="flex flex-col gap-1">
                      <div
                        className="h-7 rounded border border-zinc-700/70"
                        style={{ backgroundColor: hex }}
                        title={hex}
                      />
                      <span className="font-mono text-[10px] text-zinc-400">{hex}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {matchingDuplicates.length > 0 && (
              <div className="flex flex-col gap-2 border-t border-zinc-800/80 pt-4">
                <p className="text-xs font-medium text-zinc-400">
                  {t.loupe.matchingCopies(matchingDuplicates.length)}
                </p>
                <div className="flex flex-col gap-1.5">
                  {matchingDuplicates.slice(0, 6).map((dup) => (
                    <button
                      key={dup.id}
                      type="button"
                      onClick={() => onSelectPhoto(dup.id)}
                      className="flex flex-col rounded-lg border border-zinc-800 bg-[#0d0f12] px-2.5 py-2 text-left hover:border-zinc-600 cursor-pointer"
                    >
                      <span className="truncate text-xs text-zinc-200">{dup.name}</span>
                      <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
                        {dup.folder} · {formatBytes(dup.size)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}
