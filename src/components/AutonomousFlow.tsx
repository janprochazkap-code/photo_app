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
  Upload,
} from 'lucide-react';
import type {
  AutonomousBucket,
  AutonomousOptions,
  AutonomousSaveResult,
  ClassificationEntry,
  FolderSource,
  PhotoItem,
} from '../types';
import { useLanguage } from '../i18n';
import { formatBytes } from '../utils/format';
import { BUCKET_ORDER, formatReasonText } from '../utils/classifier';
import {
  isLikelyIframe,
  isSameDirectoryHandle,
  pickOutputDirectoryHandle,
} from '../utils/folderAccess';
import { exportAutonomousOutputAsZip, writeAutonomousOutputToFolder } from '../utils/exporter';

const HERO_IMAGE_PATH = '/src/assets/images/hero_contact_sheet_1798475303145.jpg';

const BUCKET_ACCENT: Record<AutonomousBucket, string> = {
  keep: 'text-emerald-700 dark:text-emerald-400',
  duplicate: 'text-rose-700 dark:text-rose-400',
  similar: 'text-amber-700 dark:text-amber-400',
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
  isDragging: boolean;
  onPickFolder: () => void;
  onOverrideBucket: (photoId: string, bucket: AutonomousBucket | null) => void;
  onOpenLoupe: (photoId: string) => void;
  onOpenExpert: () => void;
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
  isDragging,
  onPickFolder,
  onOverrideBucket,
  onOpenLoupe,
  onOpenExpert,
  onNotify,
}: AutonomousFlowProps) {
  const { lang, t } = useLanguage();
  const inIframe = isLikelyIframe();

  const [imageError, setImageError] = useState(false);
  const [forceReview, setForceReview] = useState(false);
  const [expandedBucket, setExpandedBucket] = useState<AutonomousBucket | null>(null);
  const [options, setOptions] = useState<AutonomousOptions>({
    groupKeptByMonth: true,
    includeCsvLog: true,
    includeJsonLog: true,
  });

  const [saving, setSaving] = useState(false);
  const [saveProgress, setSaveProgress] = useState<{
    done: number;
    total: number;
    name: string;
  } | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [sameFolderWarning, setSameFolderWarning] = useState(false);
  const [saveResult, setSaveResult] = useState<AutonomousSaveResult | null>(null);

  // Reset per-run UI whenever a different folder is opened
  useEffect(() => {
    setForceReview(false);
    setExpandedBucket(null);
    setSaveResult(null);
    setSaveError(null);
    setSameFolderWarning(false);
  }, [source?.fingerprint]);

  const totalSize = useMemo(() => photos.reduce((acc, p) => acc + p.size, 0), [photos]);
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

    setSaving(true);
    setSaveProgress({ done: 0, total: photos.length, name: '' });
    try {
      const result = await writeAutonomousOutputToFolder(
        pick.handle,
        source.name,
        photos,
        entries,
        options,
        lang,
        (done, total, name) => setSaveProgress({ done, total, name })
      );
      setSaveResult(result);
      onNotify(t.autonomous.doneSubtitle(result.folderName, result.totalSaved));
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : t.exportView.errorFallbackWrite);
    } finally {
      setSaving(false);
      setSaveProgress(null);
    }
  };

  const handleDownloadZip = async () => {
    if (!source || photos.length === 0 || saving) return;
    setSaveError(null);
    setSaving(true);
    setSaveProgress({ done: 0, total: photos.length, name: '' });
    try {
      const result = await exportAutonomousOutputAsZip(
        source.name,
        photos,
        entries,
        options,
        lang,
        (done, total, name) => setSaveProgress({ done, total, name })
      );
      setSaveResult(result);
      onNotify(t.autonomous.doneZipSubtitle(result.folderName, result.totalSaved));
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : t.exportView.errorFallbackExport);
    } finally {
      setSaving(false);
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
        {renderStepper(2)}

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

          <dl className="grid grid-cols-2 gap-4 border-t border-zinc-200 pt-6 dark:border-zinc-800 sm:grid-cols-5">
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
        {renderStepper(3)}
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
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {t.autonomous.doneOriginalsSafe} {t.autonomous.doneLogNote}
              </p>
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-4 border-t border-zinc-200 pt-5 dark:border-zinc-800 sm:grid-cols-5">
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

          {/* Expandable category summary table */}
          <section className="overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-[#15171b]">
            {BUCKET_ORDER.map((bucket) => {
              const items = byBucket[bucket];
              const isOpen = expandedBucket === bucket;
              return (
                <div
                  key={bucket}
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

          {/* Safe output options & primary action */}
          <section className="flex flex-col gap-5 rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-[#15171b]">
            <div className="flex flex-col gap-2.5">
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
            </div>

            {sameFolderWarning && (
              <p className="rounded-lg border border-amber-500/40 bg-amber-50 px-3.5 py-2 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-300">
                {t.autonomous.sameFolderNotice}
              </p>
            )}

            {saveProgress && (
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between font-mono text-xs text-zinc-600 dark:text-zinc-300 tabular-nums">
                  <span>{t.autonomous.writingProgress(saveProgress.done, saveProgress.total)}</span>
                  <span className="max-w-[240px] truncate">{saveProgress.name}</span>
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
              </div>
            )}

            {saveError && (
              <p className="rounded-lg border border-rose-500/40 bg-rose-50 px-3.5 py-2 text-xs text-rose-700 dark:bg-rose-950/30 dark:text-rose-300">
                {saveError}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-3 border-t border-zinc-200 pt-5 dark:border-zinc-800">
              <button
                type="button"
                disabled={saving || photos.length === 0}
                onClick={handleSaveToFolder}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-zinc-900 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FolderOutput className="h-4 w-4" aria-hidden="true" />
                {t.autonomous.saveToNewFolder}
              </button>

              <button
                type="button"
                disabled={saving || photos.length === 0}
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
