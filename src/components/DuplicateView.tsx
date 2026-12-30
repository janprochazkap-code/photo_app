import { useState } from 'react';
import { Check, X, CheckCheck, ImageOff } from 'lucide-react';
import type { DuplicateGroup, PhotoItem, PhotoStatus } from '../types';
import { formatBytes, formatDate, getEffectiveTimestamp, getSharpnessLabel } from '../utils/format';
import { getLocaleTag, useLanguage } from '../i18n';

interface DuplicateViewProps {
  photosById: Map<string, PhotoItem>;
  exactGroups: DuplicateGroup[];
  similarGroups: DuplicateGroup[];
  similarityPercent: number;
  onChangeSimilarityPercent: (value: number) => void;
  analyzingCount: number;
  onSetStatus: (id: string, status: PhotoStatus) => void;
  onBatchSetStatus: (updates: Array<{ id: string; status: PhotoStatus }>) => void;
  onOpenLoupe: (id: string) => void;
}

export function DuplicateView({
  photosById,
  exactGroups,
  similarGroups,
  similarityPercent,
  onChangeSimilarityPercent,
  analyzingCount,
  onSetStatus,
  onBatchSetStatus,
  onOpenLoupe,
}: DuplicateViewProps) {
  const { lang, t } = useLanguage();
  const locale = getLocaleTag(lang);
  const [mode, setMode] = useState<'exact' | 'similar'>(
    exactGroups.length > 0 ? 'exact' : similarGroups.length > 0 ? 'similar' : 'exact'
  );

  const activeGroups = mode === 'exact' ? exactGroups : similarGroups;
  const totalReclaimable = exactGroups.reduce((acc, g) => acc + g.reclaimableSize, 0);

  const handleResolveGroup = (
    group: DuplicateGroup,
    strategy: 'largest' | 'sharpest' | 'newest' | 'best'
  ) => {
    const items = group.photoIds
      .map((id) => photosById.get(id))
      .filter((p): p is PhotoItem => Boolean(p));
    if (items.length < 2) return;

    const sorted = [...items].sort((a, b) => {
      if (strategy === 'best') {
        return (
          (b.qualityScore ?? -1) - (a.qualityScore ?? -1) ||
          (b.sharpness ?? -1) - (a.sharpness ?? -1) ||
          b.size - a.size
        );
      }
      if (strategy === 'sharpest') {
        return (b.sharpness ?? -1) - (a.sharpness ?? -1) || b.size - a.size;
      }
      if (strategy === 'newest') {
        return getEffectiveTimestamp(b) - getEffectiveTimestamp(a) || b.size - a.size;
      }
      const resA = (a.width ?? 0) * (a.height ?? 0);
      const resB = (b.width ?? 0) * (b.height ?? 0);
      return resB - resA || b.size - a.size || a.name.localeCompare(b.name);
    });

    const updates: Array<{ id: string; status: PhotoStatus }> = sorted.map((item, idx) => ({
      id: item.id,
      status: idx === 0 ? 'keep' : 'reject',
    }));
    onBatchSetStatus(updates);
  };

  const handleAutoMarkAllExact = () => {
    const updates: Array<{ id: string; status: PhotoStatus }> = [];
    for (const group of exactGroups) {
      const items = group.photoIds
        .map((id) => photosById.get(id))
        .filter((p): p is PhotoItem => Boolean(p))
        .sort((a, b) => a.relativePath.length - b.relativePath.length || a.name.localeCompare(b.name));
      items.forEach((item, idx) => {
        updates.push({ id: item.id, status: idx === 0 ? 'keep' : 'reject' });
      });
    }
    if (updates.length > 0) onBatchSetStatus(updates);
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Header & segmented switch */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-200 pb-5 dark:border-zinc-800">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
            {t.duplicates.title}
          </h1>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400 tabular-nums">
            {t.duplicates.exactCount(exactGroups.length)} ({t.duplicates.redundant(formatBytes(totalReclaimable))})
            <span aria-hidden="true"> · </span>
            {t.duplicates.similarCount(similarGroups.length)}
            {analyzingCount > 0 ? ` · ${t.duplicates.stillScanning(analyzingCount)}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center rounded-lg bg-zinc-200/70 p-1 dark:bg-zinc-900">
            <button
              type="button"
              onClick={() => setMode('exact')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mode === 'exact'
                  ? 'bg-white text-zinc-950 shadow-sm dark:bg-zinc-800 dark:text-zinc-50'
                  : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
              }`}
            >
              {t.duplicates.tabExact(exactGroups.length)}
            </button>
            <button
              type="button"
              onClick={() => setMode('similar')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mode === 'similar'
                  ? 'bg-white text-zinc-950 shadow-sm dark:bg-zinc-800 dark:text-zinc-50'
                  : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
              }`}
            >
              {t.duplicates.tabSimilar(similarGroups.length)}
            </button>
          </div>

          <label className="flex items-center gap-2 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs text-zinc-600 dark:border-zinc-800 dark:bg-[#15171b] dark:text-zinc-300">
            <span className="whitespace-nowrap">{t.duplicates.similarityThresholdLabel}</span>
            <input
              type="range"
              min={50}
              max={99}
              step={1}
              value={similarityPercent}
              onChange={(e) => onChangeSimilarityPercent(Number(e.target.value))}
              className="h-1.5 w-24 cursor-pointer appearance-none rounded-lg bg-zinc-300 accent-blue-500 dark:bg-zinc-700"
            />
            <span className="w-9 text-right font-mono font-medium text-zinc-900 dark:text-zinc-100 tabular-nums">
              {similarityPercent}%
            </span>
          </label>

          {mode === 'exact' && exactGroups.length > 0 && (
            <button
              type="button"
              onClick={handleAutoMarkAllExact}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white whitespace-nowrap shrink-0 cursor-pointer"
            >
              <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
              {t.duplicates.markExtraRejected}
            </button>
          )}
        </div>
      </div>

      {activeGroups.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-zinc-300 px-6 py-20 text-center dark:border-zinc-800">
          <p className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            {mode === 'exact' ? t.duplicates.emptyExactTitle : t.duplicates.emptySimilarTitle}
          </p>
          <p className="mt-1.5 max-w-md text-sm text-zinc-500 dark:text-zinc-400">
            {analyzingCount > 0
              ? t.duplicates.emptyScanningDesc
              : mode === 'exact'
                ? t.duplicates.emptyExactDesc
                : t.duplicates.emptySimilarDesc}
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          {activeGroups.map((group, idx) => {
            const members = group.photoIds
              .map((id) => photosById.get(id))
              .filter((p): p is PhotoItem => Boolean(p));

            return (
              <section
                key={group.id}
                className="flex flex-col gap-4 rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-[#15171b]"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="flex flex-wrap items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      <span>{t.duplicates.groupHeading(idx + 1, members.length, mode)}</span>
                      {group.minSimilarityPercent !== undefined &&
                        group.maxSimilarityPercent !== undefined && (
                          <span className="font-mono text-[11px] font-medium text-blue-600 dark:text-blue-400 tabular-nums">
                            {t.duplicates.similarityBadge(
                              group.minSimilarityPercent,
                              group.maxSimilarityPercent
                            )}
                          </span>
                        )}
                    </h2>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                      {t.duplicates.totalSize(formatBytes(group.totalSize))} ·{' '}
                      {t.duplicates.potentialSavings(formatBytes(group.reclaimableSize))}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {mode === 'exact' ? (
                      <button
                        type="button"
                        onClick={() => handleResolveGroup(group, 'newest')}
                        className="rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {t.duplicates.keepNewest}
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => handleResolveGroup(group, 'best')}
                          className="rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {t.duplicates.keepBest}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleResolveGroup(group, 'sharpest')}
                          className="rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {t.duplicates.keepSharpest}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleResolveGroup(group, 'largest')}
                          className="rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {t.duplicates.keepLargest}
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {members.map((photo) => {
                    const src = photo.thumbnailUrl || photo.previewUrl;
                    return (
                      <div
                        key={photo.id}
                        className={`flex flex-col overflow-hidden rounded-lg border transition-opacity ${
                          photo.status === 'keep'
                            ? 'border-emerald-600/70 dark:border-emerald-500/70'
                            : photo.status === 'reject'
                              ? 'border-rose-500/60 opacity-60'
                              : 'border-zinc-200 dark:border-zinc-800'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onOpenLoupe(photo.id)}
                          className="relative aspect-[4/3] w-full overflow-hidden bg-zinc-100 dark:bg-[#0b0c0e] cursor-zoom-in"
                        >
                          {photo.supported && src ? (
                            <img
                              src={src}
                              alt={photo.name}
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-contain"
                              style={
                                photo.rotation
                                  ? { transform: `rotate(${photo.rotation}deg)` }
                                  : undefined
                              }
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-zinc-400">
                              <ImageOff className="h-5 w-5" aria-hidden="true" />
                            </div>
                          )}
                        </button>

                        <div className="flex flex-1 flex-col gap-2 bg-zinc-50/70 p-3 dark:bg-[#111317]">
                          <div className="min-w-0">
                            <p
                              className="truncate text-xs font-medium text-zinc-900 dark:text-zinc-100"
                              title={photo.relativePath}
                            >
                              {photo.name}
                            </p>
                            <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                              {photo.folder} · {formatDate(getEffectiveTimestamp(photo), locale)}
                            </p>
                            <p className="mt-0.5 font-mono text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                              {photo.width && photo.height ? `${photo.width}×${photo.height} · ` : ''}
                              {formatBytes(photo.size)}
                              {photo.sharpness !== undefined
                                ? ` · ${getSharpnessLabel(photo.sharpness, t.sharpness)} (${photo.sharpness})`
                                : ''}
                            </p>
                          </div>

                          <div className="mt-auto flex items-center gap-1.5 pt-1">
                            <button
                              type="button"
                              onClick={() =>
                                onSetStatus(photo.id, photo.status === 'keep' ? 'unreviewed' : 'keep')
                              }
                              className={`inline-flex flex-1 items-center justify-center gap-1 rounded px-2 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                                photo.status === 'keep'
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-zinc-200/80 text-zinc-800 hover:bg-emerald-600 hover:text-white dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-emerald-600'
                              }`}
                            >
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              {t.duplicates.keep}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onSetStatus(photo.id, photo.status === 'reject' ? 'unreviewed' : 'reject')
                              }
                              className={`inline-flex flex-1 items-center justify-center gap-1 rounded px-2 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                                photo.status === 'reject'
                                  ? 'bg-rose-600 text-white'
                                  : 'bg-zinc-200/80 text-zinc-800 hover:bg-rose-600 hover:text-white dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-rose-600'
                              }`}
                            >
                              <X className="h-3.5 w-3.5" aria-hidden="true" />
                              {t.duplicates.reject}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
