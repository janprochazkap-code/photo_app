import { useEffect, useMemo, useState } from 'react';
import {
  FolderOpen,
  FolderOutput,
  Download,
  ChevronDown,
  ChevronRight,
  Check,
  ImageOff,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Copy,
  Upload,
  Loader2,
  ArrowLeft,
  Clock,
} from 'lucide-react';
import type {
  AutonomousBucket,
  AutonomousCheckConfig,
  AutonomousCheckParams,
  AutonomousCheckToggles,
  AutonomousOptions,
  AutonomousSaveResult,
  BestPicksOptions,
  ClassificationEntry,
  DuplicateGroup,
  EnhanceOptions,
  EnhanceScope,
  FolderSource,
  PhotoItem,
  RecommendationAction,
  SocialPhotoRecommendation,
  SocialReviewResult,
} from '../types';
import { useLanguage } from '../i18n';
import { formatBytes } from '../utils/format';
import { BUCKET_ORDER, formatReasonText } from '../utils/classifier';
import { buildInspectionSummary } from '../utils/recommendations';
import { MAX_AI_BATCH_PHOTOS, requestSocialAiReview } from '../utils/socialAi';
import { CheckRulesPanel } from './CheckRulesPanel';
import {
  isLikelyIframe,
  isSameDirectoryHandle,
  pickOutputDirectoryHandle,
} from '../utils/folderAccess';
import {
  downloadAiCaptionsText,
  estimateAutonomousSaveCounts,
  exportAutonomousOutputAsZip,
  writeAutonomousOutputToFolder,
} from '../utils/exporter';
import { selectBestPicksWithStats } from '../utils/quality';
import { hasAnyEnhancement } from '../utils/enhance';
import { PAID_AI_ENABLED } from '../utils/featureFlags';
import heroContactSheet from '../assets/images/hero_contact_sheet_1798475303145.jpg';

const HERO_IMAGE_PATH = heroContactSheet;

const BUCKET_ACCENT: Record<AutonomousBucket, string> = {
  keep: 'text-emerald-700 dark:text-emerald-400',
  fair: 'text-sky-700 dark:text-sky-400',
  duplicate: 'text-rose-700 dark:text-rose-400',
  similar: 'text-amber-700 dark:text-amber-400',
  closed_eyes: 'text-pink-700 dark:text-pink-400',
  exposure: 'text-orange-700 dark:text-orange-400',
  screenshots: 'text-violet-700 dark:text-violet-400',
  small: 'text-zinc-600 dark:text-zinc-300',
  blurry: 'text-amber-700 dark:text-amber-400',
  unsupported: 'text-zinc-600 dark:text-zinc-400',
};

interface AutonomousFlowProps {
  source: FolderSource | null;
  photos: PhotoItem[];
  analyzingCount: number;
  entries: Map<string, ClassificationEntry>;
  byBucket: Record<AutonomousBucket, PhotoItem[]>;
  counts: Record<AutonomousBucket, number>;
  sizes: Record<AutonomousBucket, number>;
  exactGroups: DuplicateGroup[];
  similarGroups: DuplicateGroup[];
  checkConfig: AutonomousCheckConfig;
  bestPicks: BestPicksOptions;
  enhance: EnhanceOptions;
  faceStatus: 'idle' | 'loading' | 'scanning' | 'ready' | 'error';
  faceProgress: { done: number; total: number };
  faceError: string | null;
  isDragging: boolean;
  onPickFolder: () => void;
  onToggleCheck: (key: keyof AutonomousCheckToggles) => void;
  onUpdateCheckParam: (key: keyof AutonomousCheckParams, value: number) => void;
  onResetCheckConfig: () => void;
  onRetryFaceAnalysis: () => void;
  onUpdateBestPicks: (patch: Partial<BestPicksOptions>) => void;
  onUpdateEnhance: (patch: Partial<EnhanceOptions>) => void;
  onOverrideBucket: (photoId: string, bucket: AutonomousBucket | null) => void;
  onOpenLoupe: (photoId: string, startEnhanced?: boolean) => void;
  socialAiRecs: Record<string, SocialPhotoRecommendation>;
  onSaveSocialAiRecs: (recs: SocialPhotoRecommendation[]) => void;
  onOpenExpertDuplicates: () => void;
  onOpenExpert: () => void;
  onGoHome?: () => void;
  onNotify: (msg: string) => void;
}

export function AutonomousFlow({
  source,
  photos,
  analyzingCount,
  entries,
  byBucket,
  counts,
  sizes,
  exactGroups,
  similarGroups,
  checkConfig,
  bestPicks,
  enhance,
  faceStatus,
  faceProgress,
  faceError,
  isDragging,
  onPickFolder,
  onToggleCheck,
  onUpdateCheckParam,
  onResetCheckConfig,
  onRetryFaceAnalysis,
  onUpdateBestPicks,
  onUpdateEnhance,
  onOverrideBucket,
  onOpenLoupe,
  socialAiRecs,
  onSaveSocialAiRecs,
  onOpenExpertDuplicates,
  onOpenExpert,
  onGoHome,
  onNotify,
}: AutonomousFlowProps) {
  const { lang, t } = useLanguage();
  const inIframe = isLikelyIframe();

  const [imageError, setImageError] = useState(false);
  const [showPreScanRules, setShowPreScanRules] = useState(false);
  const [forceReview, setForceReview] = useState(false);
  const [expandedBucket, setExpandedBucket] = useState<AutonomousBucket | null>(null);
  const [options, setOptions] = useState<AutonomousOptions>({
    groupKeptByMonth: true,
    includeCsvLog: true,
    includeJsonLog: true,
    includeAiCaptions: true,
    onlyChangedPhotos: true,
  });

  const [saving, setSaving] = useState(false);
  const [saveStartedAt, setSaveStartedAt] = useState<number | null>(null);
  const [saveNowMs, setSaveNowMs] = useState<number>(() => Date.now());
  const [saveProgress, setSaveProgress] = useState<{
    done: number;
    total: number;
    name: string;
  } | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [sameFolderWarning, setSameFolderWarning] = useState(false);
  const [saveResult, setSaveResult] = useState<AutonomousSaveResult | null>(null);
  const [socialAiLoading, setSocialAiLoading] = useState(false);
  const [socialAiError, setSocialAiError] = useState<string | null>(null);
  const [socialAiResult, setSocialAiResult] = useState<SocialReviewResult | null>(null);

  // Reset per-run UI whenever a different folder is opened
  useEffect(() => {
    setForceReview(false);
    setExpandedBucket(null);
    setSaveResult(null);
    setSaveError(null);
    setSameFolderWarning(false);
    setSocialAiResult(null);
    setSocialAiError(null);
    setSocialAiLoading(false);
  }, [source?.fingerprint]);

  useEffect(() => {
    if (!saving) return;
    setSaveNowMs(Date.now());
    const id = window.setInterval(() => {
      setSaveNowMs(Date.now());
    }, 250);
    return () => window.clearInterval(id);
  }, [saving]);

  const formatDuration = (ms: number): string => {
    const totalSec = Math.max(0, Math.round(ms / 1000));
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    const mm = String(mins).padStart(2, '0');
    const ss = String(secs).padStart(2, '0');
    return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
  };

  const totalSize = useMemo(() => photos.reduce((acc, p) => acc + p.size, 0), [photos]);
  const faceSummary = useMemo(() => {
    let withFaces = 0;
    let closedCount = 0;
    for (const p of photos) {
      if (p.face && p.face.faceCount > 0) withFaces += 1;
      if (p.face?.eyesClosed) closedCount += 1;
    }
    return { withFaces, closedCount };
  }, [photos]);
  const bestPicksDiversify = bestPicks.diversify ?? true;
  const bestPicksResult = useMemo(
    () =>
      selectBestPicksWithStats(photos, entries, bestPicks.topPercent, {
        diversify: bestPicksDiversify,
        fixedCount: bestPicks.fixedCount,
      }),
    [photos, entries, bestPicks.topPercent, bestPicks.fixedCount, bestPicksDiversify]
  );
  const bestPicksList = bestPicksResult.picks;
  const socialAiCandidates = useMemo(() => {
    const sourcePool =
      bestPicksList.length > 0
        ? bestPicksList
        : byBucket.keep.length > 0
          ? byBucket.keep
          : photos.filter((p) => p.supported && !p.decodeError && p.file.type !== 'image/svg+xml');
    return sourcePool
      .filter((p) => p.supported && !p.decodeError && p.file.type !== 'image/svg+xml')
      .slice(0, MAX_AI_BATCH_PHOTOS);
  }, [bestPicksList, byBucket.keep, photos]);
  const photosByIdMap = useMemo(() => new Map(photos.map((p) => [p.id, p])), [photos]);
  const summary = useMemo(
    () =>
      buildInspectionSummary(
        photos,
        entries,
        counts,
        sizes,
        exactGroups,
        similarGroups,
        checkConfig,
        enhance,
        lang
      ),
    [photos, entries, counts, sizes, exactGroups, similarGroups, checkConfig, enhance, lang]
  );

  const handleRunSocialAi = async () => {
    if (!PAID_AI_ENABLED || socialAiLoading) return;
    if (socialAiCandidates.length === 0) {
      setSocialAiError(t.autonomous.socialAiNoPhotos);
      return;
    }
    setSocialAiError(null);
    setSocialAiLoading(true);
    try {
      const result = await requestSocialAiReview(socialAiCandidates, lang);
      setSocialAiResult(result);
      onSaveSocialAiRecs(result.recommendations);
    } catch (err) {
      setSocialAiError(err instanceof Error ? err.message : String(err));
    } finally {
      setSocialAiLoading(false);
    }
  };
  const savedCaptionCount = useMemo(
    () => photos.filter((p) => Boolean(socialAiRecs[p.id])).length,
    [photos, socialAiRecs]
  );

  const handleCopyCaption = async (caption: string) => {
    try {
      await navigator.clipboard.writeText(caption);
      onNotify(t.autonomous.socialAiCopiedToast);
    } catch {
      onNotify(caption);
    }
  };
  const enhanceActive = hasAnyEnhancement(enhance);
  const effectiveOptions = useMemo<AutonomousOptions>(
    () => ({
      ...options,
      bestPicks,
      enhance,
    }),
    [options, bestPicks, enhance]
  );
  const saveEstimate = useMemo(
    () => estimateAutonomousSaveCounts(photos, entries, effectiveOptions, lang),
    [photos, entries, effectiveOptions, lang]
  );
  const outputRootExample =
    lang === 'cs' ? 'Lighttable_Vysledek_RRRR-MM-DD_HHMM' : 'Lighttable_Result_YYYY-MM-DD_HHMM';
  const bestFolderLabel = lang === 'cs' ? 'Nejlepsi_vyber' : 'Best_picks';
  const keepFolderLabel = lang === 'cs' ? 'Ponechane' : 'Kept';
  const previewSubfolders = useMemo(() => {
    const folders: string[] = [];
    if (enhanceActive && enhance.scope !== 'best_only' && counts.keep > 0) {
      folders.push(`${keepFolderLabel}/`);
    }
    if (bestPicks.enabled && bestPicksList.length > 0 && (!options.onlyChangedPhotos || enhanceActive)) {
      folders.push(`${bestFolderLabel}/`);
    }
    if (enhanceActive && bestPicks.enabled && bestPicksList.length > 0) {
      folders.push('To be deleted/');
    }
    return folders;
  }, [
    enhanceActive,
    enhance.scope,
    counts.keep,
    bestPicks.enabled,
    bestPicksList.length,
    options.onlyChangedPhotos,
    keepFolderLabel,
    bestFolderLabel,
  ]);

  const handleCopyPath = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onNotify(t.autonomous.copiedPathToast);
    } catch {
      onNotify(text);
    }
  };

  const handleRecommendationAction = (action: RecommendationAction) => {
    if (action.type === 'open_bucket') {
      setExpandedBucket(action.bucket);
      const el = document.getElementById(`bucket-${action.bucket}`);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else if (action.type === 'enable_enhance') {
      onUpdateEnhance({ [action.key]: true });
    } else if (action.type === 'set_similarity') {
      onUpdateCheckParam('similarityPercent', action.percent);
    } else if (action.type === 'open_duplicates') {
      onOpenExpertDuplicates();
    }
  };
  const doneCount = photos.length - analyzingCount;
  const pct = photos.length > 0 ? Math.round((doneCount / photos.length) * 100) : 0;

  const step: 1 | 2 | 3 = !source
    ? 1
    : analyzingCount > 0 && !forceReview
      ? 2
      : 3;

  const handleSaveToFolder = async () => {
    if (!source || photos.length === 0 || saving) return;
    setSaveError(null);
    setSameFolderWarning(false);

    const pick = await pickOutputDirectoryHandle();
    if (pick.cancelled) return;
    if (pick.fallbackNeeded || !pick.handle) {
      await handleDownloadZip();
      return;
    }

    const isSame = await isSameDirectoryHandle(source.handle, pick.handle);
    if (isSame) {
      setSameFolderWarning(true);
    }

    const started = Date.now();
    setSaving(true);
    setSaveStartedAt(started);
    setSaveNowMs(started);
    setSaveProgress({ done: 0, total: Math.max(1, saveEstimate.toSave), name: '' });
    try {
      const result = await writeAutonomousOutputToFolder(
        pick.handle,
        source.name,
        photos,
        entries,
        effectiveOptions,
        lang,
        (done, total, name) => setSaveProgress({ done, total, name }),
        socialAiRecs
      );
      setSaveResult(result);
      onNotify(t.autonomous.doneSubtitle(result.folderName, result.totalSaved));
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : t.exportView.errorFallbackWrite);
    } finally {
      setSaving(false);
      setSaveStartedAt(null);
      setSaveProgress(null);
    }
  };

  const handleDownloadZip = async () => {
    if (!source || photos.length === 0 || saving) return;
    setSaveError(null);
    const started = Date.now();
    setSaving(true);
    setSaveStartedAt(started);
    setSaveNowMs(started);
    setSaveProgress({ done: 0, total: Math.max(1, saveEstimate.toSave), name: '' });
    try {
      const result = await exportAutonomousOutputAsZip(
        source.name,
        photos,
        entries,
        effectiveOptions,
        lang,
        (done, total, name) => setSaveProgress({ done, total, name }),
        socialAiRecs
      );
      setSaveResult(result);
      onNotify(t.autonomous.doneZipSubtitle(result.folderName, result.totalSaved));
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : t.exportView.errorFallbackExport);
    } finally {
      setSaving(false);
      setSaveStartedAt(null);
      setSaveProgress(null);
    }
  };

  const renderStepper = (current: 1 | 2 | 3) => (
    <ol
      className="flex flex-wrap items-center gap-4 text-xs"
      aria-label={lang === 'cs' ? 'Postup' : 'Steps'}
    >
      {[
        { num: 1 as const, label: t.autonomous.step1Label },
        { num: 2 as const, label: t.autonomous.step2Label },
        { num: 3 as const, label: t.autonomous.step3Label },
      ].map((s, idx) => {
        const active = current === s.num;
        const done = current > s.num || Boolean(saveResult);
        return (
          <li key={s.num} className="flex items-center gap-3">
            <span
              className={`font-medium whitespace-nowrap ${
                active
                  ? 'text-zinc-950 dark:text-zinc-50'
                  : done
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-zinc-400 dark:text-zinc-500'
              }`}
            >
              {s.label}
            </span>
            {idx < 2 && (
              <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">
                →
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );

  // STEP 1: Select folder on PC
  if (step === 1) {
    return (
      <main className="mx-auto flex w-full max-w-[1160px] flex-1 flex-col justify-center gap-10 px-6 py-10 lg:px-10 lg:py-14">
        {renderStepper(1)}

        <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="flex flex-col justify-between gap-8 lg:col-span-6">
            <div className="flex flex-col gap-5">
              <p className="text-sm font-medium text-zinc-500 dark:text-zinc-400">
                {t.autonomous.readOnlyNote}
              </p>
              <h1 className="font-display text-4xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50 sm:text-[2.75rem] leading-[1.08] [text-wrap:balance]">
                {t.autonomous.headline}
              </h1>
              <p className="max-w-[54ch] text-base leading-relaxed text-zinc-600 dark:text-zinc-300">
                {t.autonomous.lead}
              </p>
            </div>

            <div
              className={`flex flex-col gap-4 rounded-xl border p-6 transition-colors ${
                isDragging
                  ? 'border-blue-500 bg-blue-50/70 dark:border-blue-400 dark:bg-blue-950/30'
                  : 'border-zinc-200 bg-white dark:border-zinc-800 dark:bg-[#15171b]'
              }`}
            >
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onPickFolder}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-zinc-900 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <FolderOpen className="h-4 w-4" aria-hidden="true" />
                  {t.autonomous.pickFolderBtn}
                </button>
                <button
                  type="button"
                  onClick={() => setShowPreScanRules((v) => !v)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-zinc-300 px-4 py-2.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                  {showPreScanRules ? t.autonomous.setupToggleClose : t.autonomous.setupToggleOpen}
                </button>
              </div>

              <div className="flex items-start gap-2.5 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                <Upload className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <p>
                  {t.autonomous.dropNote}{' '}
                  {inIframe ? t.autonomous.iframeWriteNote : ''}
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-full min-h-[300px] overflow-hidden rounded-xl border border-zinc-200 bg-zinc-100 dark:border-zinc-800 dark:bg-[#15171b]">
              {!imageError ? (
                <img
                  src={HERO_IMAGE_PATH}
                  alt={t.welcome.heroAlt}
                  referrerPolicy="no-referrer"
                  onError={() => setImageError(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center bg-zinc-200 p-8 text-sm text-zinc-600 dark:bg-zinc-900 dark:text-zinc-400">
                  {t.welcome.heroFallbackTitle}
                </div>
              )}
            </div>
          </div>
        </div>

        {showPreScanRules && (
          <section className="rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-[#15171b]">
            <CheckRulesPanel
              config={checkConfig}
              compact
              onToggleRule={onToggleCheck}
              onUpdateParam={onUpdateCheckParam}
              onResetDefaults={onResetCheckConfig}
            />
          </section>
        )}

        <section
          aria-label={t.welcome.heroFallbackTitle}
          className="grid grid-cols-1 gap-8 border-t border-zinc-200 pt-8 dark:border-zinc-800 md:grid-cols-3"
        >
          <div className="flex flex-col gap-1.5">
            <h2 className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-100">
              {t.autonomous.cap1Title}
            </h2>
            <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
              {t.autonomous.cap1Desc}
            </p>
          </div>
          <div className="flex flex-col gap-1.5">
            <h2 className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-100">
              {t.autonomous.cap2Title}
            </h2>
            <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
              {t.autonomous.cap2Desc}
            </p>
          </div>
          <div className="flex flex-col gap-1.5">
            <h2 className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-100">
              {t.autonomous.cap3Title}
            </h2>
            <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
              {t.autonomous.cap3Desc}
            </p>
          </div>
        </section>
      </main>
    );
  }

  // STEP 2: Automatic check running in memory
  if (step === 2 && source) {
    return (
      <main className="mx-auto flex w-full max-w-[820px] flex-1 flex-col justify-center gap-8 px-6 py-12">
        <div className="flex flex-wrap items-center justify-between gap-4">
          {renderStepper(2)}
          {onGoHome && (
            <button
              type="button"
              onClick={onGoHome}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 hover:text-zinc-950 hover:underline dark:text-zinc-400 dark:hover:text-zinc-100 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              {t.autonomous.backToHome}
            </button>
          )}
        </div>

        <div className="flex flex-col gap-6 rounded-xl border border-zinc-200 bg-white p-8 dark:border-zinc-800 dark:bg-[#15171b]">
          <div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
              {t.autonomous.scanningTitle(source.name)}
            </h1>
            <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-400">
              {t.autonomous.scanningSubtitle}
            </p>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between font-mono text-xs text-zinc-600 dark:text-zinc-300 tabular-nums">
              <span>{t.autonomous.scanningProgress(doneCount, photos.length)}</span>
              <span>{pct}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
              <div
                className="h-full bg-blue-500 transition-all duration-200"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-4 border-t border-zinc-200 pt-6 dark:border-zinc-800 sm:grid-cols-3 md:grid-cols-5">
            {BUCKET_ORDER.map((bucket) => (
              <div key={bucket} className="flex flex-col gap-1">
                <dt className="truncate text-xs text-zinc-500 dark:text-zinc-400">
                  {t.autonomous.bucketTitles[bucket]}
                </dt>
                <dd className={`font-mono text-xl font-medium tabular-nums ${BUCKET_ACCENT[bucket]}`}>
                  {counts[bucket]}
                </dd>
              </div>
            ))}
          </dl>

          <div className="flex justify-end border-t border-zinc-200 pt-4 dark:border-zinc-800">
            <button
              type="button"
              onClick={() => setForceReview(true)}
              className="text-xs font-medium text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
            >
              {t.autonomous.skipToPreview}
            </button>
          </div>
        </div>
      </main>
    );
  }

  // STEP 3: Clear summary + optional inline review + 1-click safe save
  return (
    <main className="mx-auto flex w-full max-w-[960px] flex-1 flex-col gap-8 px-6 py-10 lg:py-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4">
          {onGoHome && (
            <button
              type="button"
              onClick={onGoHome}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 hover:text-zinc-950 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              {t.autonomous.backToHome}
            </button>
          )}
          {renderStepper(3)}
        </div>
        <button
          type="button"
          onClick={onOpenExpert}
          className="text-xs font-medium text-zinc-600 hover:text-zinc-950 hover:underline dark:text-zinc-400 dark:hover:text-zinc-100 whitespace-nowrap shrink-0 cursor-pointer"
        >
          {t.autonomous.openExpert}
        </button>
      </div>

      {/* Completion confirmation */}
      {saveResult ? (
        <section className="flex flex-col gap-6 rounded-xl border border-emerald-600/40 bg-white p-8 dark:border-emerald-500/40 dark:bg-[#15171b]">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white">
              <Check className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="flex flex-col gap-1">
              <h1 className="font-display text-2xl font-semibold text-zinc-950 dark:text-zinc-50">
                {t.autonomous.doneTitle}
              </h1>
              <p className="text-sm text-zinc-700 dark:text-zinc-300">
                {saveResult.usedZip
                  ? t.autonomous.doneZipSubtitle(saveResult.folderName, saveResult.totalSaved)
                  : t.autonomous.doneSubtitle(saveResult.folderName, saveResult.totalSaved)}
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 dark:border-zinc-800 dark:bg-[#0f1115]">
                <span className="font-mono text-xs text-zinc-900 dark:text-zinc-100 break-all">
                  {saveResult.usedZip
                    ? `${lang === 'cs' ? 'Stažené soubory' : 'Downloads'}/${saveResult.folderName}`
                    : `${saveResult.folderName}/`}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    void handleCopyPath(
                      saveResult.usedZip
                        ? `${lang === 'cs' ? 'Stažené soubory' : 'Downloads'}/${saveResult.folderName}`
                        : `${saveResult.folderName}/`
                    )
                  }
                  className="inline-flex items-center gap-1 rounded border border-zinc-300 bg-white px-2 py-0.5 text-[11px] font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer shrink-0"
                >
                  <Copy className="h-3 w-3" aria-hidden="true" />
                  {t.autonomous.copyPathBtn}
                </button>
              </div>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {t.autonomous.doneOriginalsSafe} {t.autonomous.doneLogNote}
              </p>
              {(saveResult.bestPicksCount > 0 ||
                saveResult.enhancedCount > 0 ||
                (saveResult.toBeDeletedCount ?? 0) > 0 ||
                (saveResult.skippedCount ?? 0) > 0) && (
                <p className="font-mono text-xs text-emerald-700 dark:text-emerald-400 tabular-nums">
                  {t.autonomous.doneExtras(
                    saveResult.bestPicksCount,
                    saveResult.enhancedCount,
                    saveResult.toBeDeletedCount,
                    saveResult.skippedCount
                  )}
                </p>
              )}
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-4 border-t border-zinc-200 pt-5 dark:border-zinc-800 sm:grid-cols-3 md:grid-cols-5">
            {BUCKET_ORDER.map((bucket) => (
              <div key={bucket} className="flex flex-col gap-0.5">
                <dt className="truncate text-xs text-zinc-500 dark:text-zinc-400">
                  {t.autonomous.bucketTitles[bucket]}
                </dt>
                <dd className="font-mono text-lg font-medium text-zinc-900 dark:text-zinc-100 tabular-nums">
                  {saveResult.counts[bucket]}
                </dd>
              </div>
            ))}
          </dl>

          <div className="flex flex-wrap items-center gap-3 border-t border-zinc-200 pt-5 dark:border-zinc-800">
            {onGoHome && (
              <button
                type="button"
                onClick={onGoHome}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-zinc-300 px-4 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                {t.autonomous.backToHome}
              </button>
            )}
            <button
              type="button"
              onClick={onPickFolder}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-zinc-900 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white cursor-pointer"
            >
              <FolderOpen className="h-4 w-4" aria-hidden="true" />
              {t.autonomous.checkAnotherFolder}
            </button>
            <button
              type="button"
              onClick={onOpenExpert}
              className="inline-flex min-h-[40px] items-center rounded-lg border border-zinc-300 px-4 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
            >
              {t.autonomous.openExpertAfterDone}
            </button>
          </div>
        </section>
      ) : (
        <>
          {/* Heading */}
          <div className="flex flex-col gap-1.5 border-b border-zinc-200 pb-5 dark:border-zinc-800">
            <h1 className="font-display text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50 sm:text-3xl">
              {t.autonomous.summaryTitle(source?.name ?? '')}
            </h1>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 tabular-nums">
              {t.autonomous.summarySubtitle(photos.length, formatBytes(totalSize))}
              {sizes.duplicate > 0 ? ` · ${t.autonomous.redundantHint(formatBytes(sizes.duplicate))}` : ''}
            </p>
          </div>

          {/* Summary & Actionable Recommendations */}
          <section className="flex flex-col gap-5 rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-[#15171b]">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex flex-col gap-1">
                <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  {t.autonomous.summaryCardTitle}
                </p>
                <h2 className="font-display text-xl font-semibold text-zinc-950 dark:text-zinc-50">
                  {summary.verdictTitle}
                </h2>
                <p className="text-xs text-zinc-600 dark:text-zinc-400">{summary.verdictDetail}</p>
              </div>

              <div className="flex items-baseline gap-2 shrink-0">
                <span className="text-xs text-zinc-500 dark:text-zinc-400">
                  {t.autonomous.healthScoreLabel}
                </span>
                <span
                  className={`font-mono text-2xl font-semibold tabular-nums ${
                    summary.healthScore >= 85
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : summary.healthScore >= 65
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-rose-700 dark:text-rose-400'
                  }`}
                >
                  {summary.healthScore}
                  <span className="text-xs font-normal text-zinc-500">/100</span>
                </span>
              </div>
            </div>

            <dl className="grid grid-cols-2 gap-4 border-t border-zinc-200 pt-4 dark:border-zinc-800 sm:grid-cols-3 lg:grid-cols-6">
              <div className="flex flex-col gap-0.5">
                <dt className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  {t.autonomous.statClean}
                </dt>
                <dd className="font-mono text-base font-medium text-emerald-700 dark:text-emerald-400 tabular-nums">
                  {summary.keepCount}{' '}
                  <span className="text-[11px] text-zinc-500">({summary.keepPercent}%)</span>
                </dd>
              </div>
              <div className="flex flex-col gap-0.5">
                <dt className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  {t.autonomous.statDuplicates}
                </dt>
                <dd className="font-mono text-base font-medium text-rose-700 dark:text-rose-400 tabular-nums">
                  {summary.exactDuplicateCount + summary.nearDuplicateCount}
                </dd>
                <span className="text-[10px] text-zinc-500 dark:text-zinc-500 tabular-nums">
                  {t.autonomous.statDuplicatesDetail(
                    summary.exactDuplicateCount,
                    summary.nearDuplicateCount
                  )}
                </span>
              </div>
              <div className="flex flex-col gap-0.5">
                <dt className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  {t.autonomous.statSavings}
                </dt>
                <dd className="font-mono text-base font-medium text-zinc-900 dark:text-zinc-100 tabular-nums">
                  {formatBytes(summary.duplicateReclaimableSize)}
                </dd>
              </div>
              <div className="flex flex-col gap-0.5">
                <dt className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  {t.autonomous.statBlurry}
                </dt>
                <dd className="font-mono text-base font-medium text-amber-700 dark:text-amber-400 tabular-nums">
                  {summary.blurryCount}
                </dd>
              </div>
              <div className="flex flex-col gap-0.5">
                <dt className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  {t.autonomous.statAvgSharpness}
                </dt>
                <dd className="font-mono text-base font-medium text-zinc-900 dark:text-zinc-100 tabular-nums">
                  {summary.avgSharpness !== null ? `${summary.avgSharpness}/100` : '—'}
                </dd>
              </div>
              <div className="flex flex-col gap-0.5">
                <dt className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  {t.autonomous.statAvgQuality}
                </dt>
                <dd className="font-mono text-base font-medium text-zinc-900 dark:text-zinc-100 tabular-nums">
                  {summary.avgQuality !== null ? `${summary.avgQuality}/100` : '—'}
                </dd>
              </div>
            </dl>

            <div className="flex flex-col gap-2.5 border-t border-zinc-200 pt-4 dark:border-zinc-800">
              <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                {t.autonomous.recommendationsLabel}
              </p>
              <ul className="flex flex-col gap-2">
                {summary.recommendations.map((rec) => (
                  <li
                    key={rec.id}
                    className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 ${
                      rec.severity === 'high'
                        ? 'border-rose-500/35 bg-rose-50/60 dark:border-rose-500/30 dark:bg-rose-950/20'
                        : rec.severity === 'medium'
                          ? 'border-amber-500/35 bg-amber-50/60 dark:border-amber-500/30 dark:bg-amber-950/20'
                          : 'border-zinc-200 bg-zinc-50/70 dark:border-zinc-800 dark:bg-[#111317]'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                        {rec.title}
                      </p>
                      <p className="text-[11px] text-zinc-600 dark:text-zinc-400">
                        {rec.description}
                      </p>
                    </div>
                    {rec.action && (
                      <button
                        type="button"
                        onClick={() => handleRecommendationAction(rec.action!)}
                        className="rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-zinc-800 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {rec.action.label}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </section>

          {/* Expandable category summary table */}
          <section className="overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-[#15171b]">
            {BUCKET_ORDER.map((bucket) => {
              const items = byBucket[bucket];
              const isOpen = expandedBucket === bucket;
              return (
                <div
                  key={bucket}
                  id={`bucket-${bucket}`}
                  className="border-b border-zinc-200 last:border-b-0 dark:border-zinc-800/80"
                >
                  <button
                    type="button"
                    onClick={() => setExpandedBucket(isOpen ? null : bucket)}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-800/40 cursor-pointer"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      {isOpen ? (
                        <ChevronDown className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden="true" />
                      ) : (
                        <ChevronRight className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden="true" />
                      )}
                      <div className="min-w-0">
                        <p className="font-mono text-sm font-medium text-zinc-950 dark:text-zinc-50">
                          {t.autonomous.bucketTitles[bucket]}/
                        </p>
                        <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">
                          {t.autonomous.bucketDescs[bucket]}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-baseline gap-4 shrink-0 font-mono text-xs tabular-nums">
                      <span className="hidden text-zinc-500 dark:text-zinc-400 sm:inline">
                        {formatBytes(sizes[bucket])}
                      </span>
                      <span
                        className={`min-w-[36px] text-right text-base font-medium ${
                          items.length > 0
                            ? BUCKET_ACCENT[bucket]
                            : 'text-zinc-400 dark:text-zinc-600'
                        }`}
                      >
                        {items.length}
                      </span>
                    </div>
                  </button>

                  {isOpen && (
                    <div className="border-t border-zinc-100 bg-zinc-50/70 px-5 py-4 dark:border-zinc-800/70 dark:bg-[#111317]">
                      {items.length === 0 ? (
                        <p className="text-xs text-zinc-500 dark:text-zinc-400">
                          {t.autonomous.emptyBucket}
                        </p>
                      ) : (
                        <ul className="flex flex-col divide-y divide-zinc-200/70 dark:divide-zinc-800/70">
                          {items.slice(0, 60).map((photo) => {
                            const entry = entries.get(photo.id);
                            const src = photo.thumbnailUrl || photo.previewUrl;
                            return (
                              <li
                                key={photo.id}
                                className="flex flex-wrap items-center justify-between gap-3 py-2.5"
                              >
                                <div className="flex min-w-0 flex-1 items-center gap-3">
                                  <button
                                    type="button"
                                    onClick={() => onOpenLoupe(photo.id)}
                                    className="flex h-11 w-14 shrink-0 items-center justify-center overflow-hidden rounded bg-zinc-200/80 dark:bg-zinc-900 cursor-zoom-in"
                                    aria-label={t.grid.inspect(photo.name)}
                                  >
                                    {photo.supported && src ? (
                                      <img
                                        src={src}
                                        alt={photo.name}
                                        loading="lazy"
                                        referrerPolicy="no-referrer"
                                        className="h-full w-full object-cover"
                                      />
                                    ) : (
                                      <ImageOff className="h-4 w-4 text-zinc-400" aria-hidden="true" />
                                    )}
                                  </button>

                                  <div className="min-w-0">
                                    <button
                                      type="button"
                                      onClick={() => onOpenLoupe(photo.id)}
                                      className="block max-w-full truncate text-left text-xs font-medium text-zinc-900 hover:underline dark:text-zinc-100 cursor-pointer"
                                    >
                                      {photo.name}
                                    </button>
                                    <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                                      {entry ? formatReasonText(entry.reason, lang) : ''} ·{' '}
                                      {formatBytes(photo.size)}
                                    </p>
                                  </div>
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                  {entry?.overridden && (
                                    <button
                                      type="button"
                                      onClick={() => onOverrideBucket(photo.id, null)}
                                      title={t.autonomous.resetOverride}
                                      aria-label={t.autonomous.resetOverride}
                                      className="inline-flex h-7 w-7 items-center justify-center rounded text-zinc-500 hover:bg-zinc-200 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 cursor-pointer"
                                    >
                                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                                    </button>
                                  )}
                                  <select
                                    aria-label={t.autonomous.moveToLabel}
                                    value={bucket}
                                    onChange={(e) =>
                                      onOverrideBucket(photo.id, e.target.value as AutonomousBucket)
                                    }
                                    className="min-h-[30px] rounded border border-zinc-300 bg-white px-2 py-1 font-mono text-[11px] text-zinc-800 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                                  >
                                    {BUCKET_ORDER.map((target) => (
                                      <option key={target} value={target}>
                                        {t.autonomous.bucketTitles[target]}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              </li>
                            );
                          })}
                          {items.length > 60 && (
                            <li className="pt-3 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                              {t.exportView.moreFiles(items.length - 60)}
                            </li>
                          )}
                        </ul>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </section>

          {/* Best picks preview section */}
          <section className="flex flex-col gap-4 rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-[#15171b]">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-base font-semibold text-zinc-950 dark:text-zinc-50">
                    {t.autonomous.bestPicksTitle}
                  </h2>
                  <span className="rounded border border-emerald-500/30 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                    {t.autonomous.freeBadge}
                  </span>
                </div>
                <p className="max-w-[60ch] text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                  {t.autonomous.bestPicksDesc}
                </p>
              </div>

              <label className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-300 shrink-0">
                <span>{t.autonomous.bestPicksTopLabel}</span>
                <select
                  value={
                    bestPicks.fixedCount && bestPicks.fixedCount > 0
                      ? `count:${bestPicks.fixedCount}`
                      : `pct:${bestPicks.topPercent}`
                  }
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val.startsWith('count:')) {
                      onUpdateBestPicks({ fixedCount: Number(val.slice(6)) });
                    } else {
                      onUpdateBestPicks({
                        fixedCount: undefined,
                        topPercent: Number(val.slice(4)),
                      });
                    }
                  }}
                  className="min-h-[30px] rounded border border-zinc-300 bg-white px-2 py-1 font-mono text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                >
                  <option value="count:5">{t.autonomous.bestPicksCountOption(5)}</option>
                  <option value="count:10">{t.autonomous.bestPicksCountOption(10)}</option>
                  <option value="count:15">{t.autonomous.bestPicksCountOption(15)}</option>
                  <option value="count:20">{t.autonomous.bestPicksCountOption(20)}</option>
                  <option value="pct:20">Top 20 %</option>
                  <option value="pct:30">Top 30 %</option>
                  <option value="pct:50">Top 50 %</option>
                </select>
              </label>
            </div>

            <div className="flex flex-col gap-2">
              <label className="flex cursor-pointer items-center gap-2.5 text-sm text-zinc-800 dark:text-zinc-200">
                <input
                  type="checkbox"
                  checked={bestPicks.enabled}
                  onChange={(e) => onUpdateBestPicks({ enabled: e.target.checked })}
                  className="h-4 w-4 shrink-0 rounded border-zinc-300 accent-blue-500 dark:border-zinc-700"
                />
                <span>
                  {t.autonomous.bestPicksToggle}
                  {bestPicksList.length > 0 ? ` (${bestPicksList.length})` : ''}
                </span>
              </label>

              <label className="flex cursor-pointer items-center gap-2.5 text-xs text-zinc-600 dark:text-zinc-300">
                <input
                  type="checkbox"
                  checked={bestPicksDiversify}
                  onChange={(e) => onUpdateBestPicks({ diversify: e.target.checked })}
                  className="h-4 w-4 shrink-0 rounded border-zinc-300 accent-blue-500 dark:border-zinc-700"
                />
                <span>{t.autonomous.bestPicksDiversifyToggle}</span>
              </label>

              {bestPicksDiversify && bestPicksResult.skippedSimilarCount > 0 && (
                <p className="pl-6 text-[11px] text-zinc-500 dark:text-zinc-400">
                  {t.autonomous.bestPicksDiversifySkipped(bestPicksResult.skippedSimilarCount)}
                </p>
              )}

              <p className="pl-6 text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                {t.autonomous.bestPicksToDeleteNote}
              </p>
            </div>

            {(analyzingCount > 0 || faceStatus === 'loading' || faceStatus === 'scanning') && (
              <div
                role="status"
                aria-live="polite"
                className="flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-2 text-xs text-blue-800 dark:border-blue-500/30 dark:bg-blue-950/30 dark:text-blue-200"
              >
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                <span>
                  {analyzingCount > 0
                    ? t.autonomous.bestPicksUpdatingAnalyze(analyzingCount)
                    : faceStatus === 'loading'
                      ? t.autonomous.bestPicksUpdatingFaceLoad
                      : t.autonomous.bestPicksUpdatingFaceScan(
                          faceProgress.done,
                          faceProgress.total
                        )}
                </span>
              </div>
            )}

            {bestPicksList.length === 0 ? (
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {t.autonomous.bestPicksEmpty}
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
                {bestPicksList.slice(0, 15).map((photo) => {
                  const src = photo.thumbnailUrl || photo.previewUrl;
                  return (
                    <button
                      key={photo.id}
                      type="button"
                      onClick={() => onOpenLoupe(photo.id, enhanceActive)}
                      className="group flex flex-col overflow-hidden rounded-lg border border-zinc-200 bg-zinc-50 text-left transition-colors hover:border-blue-500/70 dark:border-zinc-800 dark:bg-[#111317] cursor-pointer"
                    >
                      <div className="aspect-[4/3] w-full overflow-hidden bg-zinc-200 dark:bg-zinc-900">
                        {src ? (
                          <img
                            src={src}
                            alt={photo.name}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                          />
                        ) : null}
                      </div>
                      <div className="flex flex-col gap-0.5 px-2.5 py-2">
                        <span className="truncate text-[11px] font-medium text-zinc-900 dark:text-zinc-100">
                          {photo.name}
                        </span>
                        <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400 tabular-nums">
                          {t.autonomous.bestPicksScore(photo.qualityScore ?? 0)}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Opt-in AI Social Media Review (Facebook / Instagram / Stories) */}
          <section className="flex flex-col gap-4 rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-[#15171b]">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-base font-semibold text-zinc-950 dark:text-zinc-50">
                    {t.autonomous.socialAiTitle}
                  </h2>
                  <span className="rounded border border-amber-500/40 bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
                    {PAID_AI_ENABLED ? t.autonomous.paidBadge : t.autonomous.socialAiDisabledBadge}
                  </span>
                </div>
                <p className="max-w-[64ch] text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                  {t.autonomous.socialAiDesc}
                </p>
                <p className="max-w-[64ch] text-[11px] text-zinc-500 dark:text-zinc-500">
                  {PAID_AI_ENABLED
                    ? t.autonomous.socialAiPrivacyNote
                    : t.autonomous.socialAiDisabledNote}
                </p>
                {savedCaptionCount > 0 && (
                  <div className="mt-1 flex flex-wrap items-center gap-3">
                    <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                      {t.autonomous.socialAiSavedCount(savedCaptionCount)}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const count = downloadAiCaptionsText(photos, socialAiRecs, lang);
                        if (count > 0) onNotify(t.autonomous.socialAiDownloadedToast(count));
                      }}
                      className="inline-flex items-center gap-1 rounded border border-zinc-300 px-2 py-0.5 text-[11px] font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
                    >
                      <Download className="h-3 w-3" aria-hidden="true" />
                      {t.autonomous.socialAiDownloadCaptions}
                    </button>
                  </div>
                )}
              </div>

              <div className="flex flex-col items-end gap-1 shrink-0">
                <button
                  type="button"
                  disabled={!PAID_AI_ENABLED || socialAiLoading || socialAiCandidates.length === 0}
                  onClick={() => void handleRunSocialAi()}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-500 disabled:cursor-not-allowed disabled:bg-zinc-400 disabled:text-zinc-100 dark:disabled:bg-zinc-700 dark:disabled:text-zinc-400 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  {!PAID_AI_ENABLED
                    ? t.autonomous.socialAiDisabledBtn
                    : socialAiLoading
                      ? t.autonomous.socialAiLoading
                      : socialAiResult
                        ? t.autonomous.socialAiRerun
                        : t.autonomous.socialAiBtn(socialAiCandidates.length)}
                </button>
                <span className="text-[11px] text-amber-700 dark:text-amber-400">
                  {PAID_AI_ENABLED ? t.autonomous.socialAiPaidNote : t.autonomous.socialAiDisabledBadge}
                </span>
              </div>
            </div>

            {socialAiError && (
              <p className="rounded-lg border border-rose-500/40 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:bg-rose-950/30 dark:text-rose-300">
                {socialAiError}
              </p>
            )}

            {socialAiResult && (
              <div className="flex flex-col gap-4 border-t border-zinc-200 pt-4 dark:border-zinc-800">
                {socialAiResult.overallSummary && (
                  <p className="text-sm text-zinc-800 dark:text-zinc-200">
                    {socialAiResult.overallSummary}
                  </p>
                )}

                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {socialAiResult.recommendations.map((rec) => {
                    const photo = photosByIdMap.get(rec.photoId);
                    if (!photo) return null;
                    const src = photo.thumbnailUrl || photo.previewUrl;
                    return (
                      <article
                        key={rec.photoId}
                        className="flex flex-col gap-3 rounded-lg border border-zinc-200 bg-zinc-50/70 p-4 dark:border-zinc-800 dark:bg-[#111317]"
                      >
                        <div className="flex items-start gap-3">
                          <button
                            type="button"
                            onClick={() => onOpenLoupe(photo.id, true)}
                            className="h-16 w-20 shrink-0 overflow-hidden rounded bg-zinc-200 dark:bg-zinc-900 cursor-zoom-in"
                            aria-label={t.grid.inspect(photo.name)}
                          >
                            {src && (
                              <img
                                src={src}
                                alt={photo.name}
                                referrerPolicy="no-referrer"
                                className="h-full w-full object-cover"
                              />
                            )}
                          </button>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate text-xs font-medium text-zinc-900 dark:text-zinc-100">
                                {photo.name}
                              </span>
                              <span className="font-mono text-xs font-semibold text-blue-600 dark:text-blue-400 tabular-nums shrink-0">
                                {t.autonomous.socialAiScoreLabel(rec.socialScore)}
                              </span>
                            </div>
                            <p className="mt-0.5 text-xs font-medium text-zinc-800 dark:text-zinc-200">
                              {rec.headline}
                            </p>
                            <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                              {t.autonomous.socialAiPlatformsLabel}: {rec.bestPlatforms.join(', ')} ·{' '}
                              {t.autonomous.socialAiCropLabel}:{' '}
                              <span className="font-mono">{rec.recommendedCrop}</span>
                            </p>
                          </div>
                        </div>

                        {rec.tips.length > 0 && (
                          <ul className="flex flex-col gap-1 border-t border-zinc-200/80 pt-2.5 text-xs text-zinc-700 dark:border-zinc-800/80 dark:text-zinc-300">
                            {rec.tips.map((tip, i) => (
                              <li key={i} className="leading-snug">
                                • {tip}
                              </li>
                            ))}
                          </ul>
                        )}

                        {rec.captionIdea && (
                          <div className="flex items-start justify-between gap-2 rounded border border-zinc-200/80 bg-white px-2.5 py-2 text-[11px] text-zinc-700 dark:border-zinc-800 dark:bg-[#15171b] dark:text-zinc-300">
                            <span>
                              <span className="font-medium text-zinc-500 dark:text-zinc-400">
                                {t.autonomous.socialAiCaptionLabel}:{' '}
                              </span>
                              {rec.captionIdea}
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleCopyCaption(rec.captionIdea)}
                              title={t.autonomous.socialAiCopyCaption}
                              aria-label={t.autonomous.socialAiCopyCaption}
                              className="shrink-0 rounded p-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 cursor-pointer"
                            >
                              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        )}

                        <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              onUpdateEnhance(rec.suggestedEnhance);
                              onNotify(t.autonomous.socialAiAppliedToast);
                            }}
                            className="rounded-md bg-zinc-900 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white cursor-pointer"
                          >
                            {t.autonomous.socialAiApplyEnhance}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onUpdateEnhance(rec.suggestedEnhance);
                              onOpenLoupe(photo.id, true);
                            }}
                            className="rounded-md border border-zinc-300 px-3 py-1.5 text-[11px] font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
                          >
                            {t.autonomous.socialAiPreviewBeforeAfter}
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>
            )}
          </section>

          {/* Safe output options, automatic check toggles & local enhancements */}
          <section className="flex flex-col gap-5 rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-[#15171b]">
            <CheckRulesPanel
              config={checkConfig}
              faceStatus={faceStatus}
              faceProgress={faceProgress}
              faceError={faceError}
              faceSummary={faceSummary}
              onToggleRule={onToggleCheck}
              onUpdateParam={onUpdateCheckParam}
              onResetDefaults={onResetCheckConfig}
              onRetryFaceAnalysis={onRetryFaceAnalysis}
            />

            <div className="flex flex-col gap-3 border-t border-zinc-200 pt-4 dark:border-zinc-800">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                      {t.autonomous.enhanceTitle}
                    </p>
                    <span className="rounded border border-emerald-500/30 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                      {t.autonomous.freeBadge}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                    {t.autonomous.enhanceNote}
                  </p>
                </div>
                {enhanceActive && (bestPicksList[0] || photos.find((p) => p.supported)) && (
                  <button
                    type="button"
                    onClick={() => {
                      const sample = bestPicksList[0] ?? photos.find((p) => p.supported);
                      if (sample) onOpenLoupe(sample.id, true);
                    }}
                    className="rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-800 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {t.autonomous.enhancePreviewBtn}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {(
                  [
                    { key: 'autoLevels', label: t.autonomous.enhanceAutoLevels },
                    { key: 'autoWhiteBalance', label: t.autonomous.enhanceAutoWb },
                    { key: 'shadowLift', label: t.autonomous.enhanceShadowLift },
                    { key: 'unsharpMask', label: t.autonomous.enhanceUnsharp },
                    { key: 'vibrance', label: t.autonomous.enhanceVibrance },
                  ] as Array<{ key: keyof Omit<EnhanceOptions, 'scope'>; label: string }>
                ).map((item) => (
                  <label
                    key={item.key}
                    className="flex cursor-pointer items-center gap-2.5 text-sm text-zinc-800 dark:text-zinc-200"
                  >
                    <input
                      type="checkbox"
                      checked={enhance[item.key]}
                      onChange={(e) => onUpdateEnhance({ [item.key]: e.target.checked })}
                      className="h-4 w-4 shrink-0 rounded border-zinc-300 accent-blue-500 dark:border-zinc-700"
                    />
                    <span>{item.label}</span>
                  </label>
                ))}
              </div>

              {enhanceActive && (
                <label className="flex flex-wrap items-center gap-2.5 pt-1 text-xs text-zinc-600 dark:text-zinc-300">
                  <span>{t.autonomous.enhanceScopeLabel}</span>
                  <select
                    value={enhance.scope}
                    onChange={(e) =>
                      onUpdateEnhance({ scope: e.target.value as EnhanceScope })
                    }
                    className="min-h-[30px] rounded border border-zinc-300 bg-white px-2 py-1 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  >
                    <option value="best_only">{t.autonomous.enhanceScopeBestOnly}</option>
                    <option value="kept_best">{t.autonomous.enhanceScopeKeptBest}</option>
                    <option value="all_supported">{t.autonomous.enhanceScopeAll}</option>
                  </select>
                </label>
              )}
            </div>

            <div className="flex flex-col gap-2.5 border-t border-zinc-200 pt-4 dark:border-zinc-800">
              <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium text-zinc-900 dark:text-zinc-100">
                <input
                  type="checkbox"
                  checked={Boolean(options.onlyChangedPhotos)}
                  onChange={(e) =>
                    setOptions((o) => ({ ...o, onlyChangedPhotos: e.target.checked }))
                  }
                  className="h-4 w-4 shrink-0 rounded border-zinc-300 accent-blue-500 dark:border-zinc-700"
                />
                <span>
                  {t.autonomous.onlyChangedLabel(saveEstimate.toSave, saveEstimate.toSkip)}
                </span>
              </label>
              {options.onlyChangedPhotos && !enhanceActive && (
                <p className="pl-6 text-[11px] text-amber-700 dark:text-amber-400">
                  {t.autonomous.onlyChangedNoEnhanced}
                </p>
              )}
              <label className="flex cursor-pointer items-center gap-2.5 text-sm text-zinc-800 dark:text-zinc-200">
                <input
                  type="checkbox"
                  checked={options.groupKeptByMonth}
                  onChange={(e) =>
                    setOptions((o) => ({ ...o, groupKeptByMonth: e.target.checked }))
                  }
                  className="h-4 w-4 rounded border-zinc-300 accent-blue-500 dark:border-zinc-700"
                />
                <span>{t.autonomous.groupByMonth}</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2.5 text-sm text-zinc-800 dark:text-zinc-200">
                <input
                  type="checkbox"
                  checked={options.includeCsvLog}
                  onChange={(e) =>
                    setOptions((o) => ({
                      ...o,
                      includeCsvLog: e.target.checked,
                      includeJsonLog: e.target.checked,
                    }))
                  }
                  className="h-4 w-4 rounded border-zinc-300 accent-blue-500 dark:border-zinc-700"
                />
                <span>{t.autonomous.includeAuditLog}</span>
              </label>
              {savedCaptionCount > 0 && (
                <label className="flex cursor-pointer items-center gap-2.5 text-sm text-zinc-800 dark:text-zinc-200">
                  <input
                    type="checkbox"
                    checked={Boolean(options.includeAiCaptions)}
                    onChange={(e) =>
                      setOptions((o) => ({ ...o, includeAiCaptions: e.target.checked }))
                    }
                    className="h-4 w-4 rounded border-zinc-300 accent-blue-500 dark:border-zinc-700"
                  />
                  <span>
                    {t.autonomous.includeAiCaptionsLabel} ({savedCaptionCount})
                  </span>
                </label>
              )}
            </div>

            {sameFolderWarning && (
              <p className="rounded-lg border border-amber-500/40 bg-amber-50 px-3.5 py-2 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-300">
                {t.autonomous.sameFolderNotice}
              </p>
            )}

            {saveProgress && (
              <div className="flex flex-col gap-2 rounded-lg border border-blue-500/30 bg-blue-50/50 p-3.5 dark:bg-blue-950/20">
                <div className="flex items-center justify-between gap-2 font-mono text-xs text-zinc-800 dark:text-zinc-200 tabular-nums">
                  <span>{t.autonomous.writingProgress(saveProgress.done, saveProgress.total)}</span>
                  <span className="max-w-[240px] truncate text-zinc-500 dark:text-zinc-400">
                    {saveProgress.name}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                  <div
                    className="h-full bg-blue-500 transition-all duration-150"
                    style={{
                      width: `${
                        saveProgress.total > 0
                          ? Math.round((saveProgress.done / saveProgress.total) * 100)
                          : 0
                      }%`,
                    }}
                  />
                </div>
                {saveStartedAt !== null && (
                  (() => {
                    const elapsedMs = Math.max(0, saveNowMs - saveStartedAt);
                    const hasEta = saveProgress.done >= 1 && saveProgress.total > saveProgress.done;
                    const avgPerItemMs = hasEta ? elapsedMs / saveProgress.done : 0;
                    const etaMs = hasEta
                      ? avgPerItemMs * (saveProgress.total - saveProgress.done)
                      : null;
                    const isFinished = saveProgress.done >= saveProgress.total && saveProgress.total > 0;
                    return (
                      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-zinc-600 dark:text-zinc-300 tabular-nums">
                        <span className="inline-flex items-center gap-1.5">
                          <Clock className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                          <span>
                            {lang === 'cs' ? 'Uběhlo' : 'Elapsed'}: {formatDuration(elapsedMs)}
                          </span>
                        </span>
                        <span>
                          {isFinished
                            ? lang === 'cs'
                              ? 'Dokončuji zápis…'
                              : 'Finalizing…'
                            : etaMs !== null
                              ? `${lang === 'cs' ? 'Odhad do konce' : 'ETA'}: ~${formatDuration(etaMs)}`
                              : lang === 'cs'
                                ? 'Počítám odhad…'
                                : 'Estimating time…'}
                        </span>
                      </div>
                    );
                  })()
                )}
              </div>
            )}

            {saveError && (
              <p className="rounded-lg border border-rose-500/40 bg-rose-50 px-3.5 py-2 text-xs text-rose-700 dark:bg-rose-950/30 dark:text-rose-300">
                {saveError}
              </p>
            )}

            {/* Always-visible output location preview */}
            <div className="flex flex-col gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50/80 p-3.5 text-xs dark:border-zinc-800 dark:bg-[#111317]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-medium text-zinc-800 dark:text-zinc-200">
                  {t.autonomous.outputPathTitle}
                </p>
                {saveEstimate.toSave > 0 && (
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] text-zinc-600 dark:text-zinc-300 tabular-nums">
                    <Clock className="h-3 w-3 text-zinc-500" aria-hidden="true" />
                    {(() => {
                      const estMs = Math.max(
                        1000,
                        saveEstimate.enhancedCount * 450 +
                          Math.max(0, saveEstimate.toSave - saveEstimate.enhancedCount) * 80
                      );
                      return `${lang === 'cs' ? 'Odhad' : 'Est.'}: ~${formatDuration(estMs)}`;
                    })()}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                {inIframe ? t.autonomous.outputPathZipHint : t.autonomous.outputPathFolderHint}
              </p>
              <p className="font-mono text-[11px] text-zinc-900 dark:text-zinc-100 break-all">
                {inIframe
                  ? `${lang === 'cs' ? 'Stažené soubory' : 'Downloads'}/${outputRootExample}.zip`
                  : `<${lang === 'cs' ? 'vybraná složka' : 'chosen folder'}>/${outputRootExample}/`}
                {previewSubfolders.length > 0 && (
                  <span className="text-emerald-700 dark:text-emerald-400">
                    {' '}
                    [{previewSubfolders.join(', ')}]
                  </span>
                )}
              </p>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                {t.autonomous.outputPathBrowserLimit}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 border-t border-zinc-200 pt-5 dark:border-zinc-800">
              <button
                type="button"
                disabled={saving || photos.length === 0 || (Boolean(options.onlyChangedPhotos) && saveEstimate.toSave === 0)}
                onClick={handleSaveToFolder}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-zinc-900 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FolderOutput className="h-4 w-4" aria-hidden="true" />
                {t.autonomous.saveToNewFolder}
              </button>

              <button
                type="button"
                disabled={saving || photos.length === 0 || (Boolean(options.onlyChangedPhotos) && saveEstimate.toSave === 0)}
                onClick={handleDownloadZip}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-zinc-300 bg-transparent px-4 py-2.5 text-sm font-medium text-zinc-800 transition-colors hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                {t.autonomous.downloadZip}
              </button>
            </div>
          </section>
        </>
      )}
    </main>
  );
}
