import { Check, X, RotateCw, ImageOff } from 'lucide-react';
import type { GridDensity, PhotoItem, PhotoStatus } from '../types';
import { formatBytes, getSharpnessLabel } from '../utils/format';
import { useLanguage } from '../i18n';

interface ContactGridProps {
  photos: PhotoItem[];
  selectedIds: Set<string>;
  exactIds: Set<string>;
  similarIds: Set<string>;
  density: GridDensity;
  onToggleSelect: (id: string, shiftKey: boolean) => void;
  onSetStatus: (id: string, status: PhotoStatus) => void;
  onRotate: (id: string) => void;
  onOpenLoupe: (id: string) => void;
  onClearFilters: () => void;
}

const GRID_COLUMNS: Record<GridDensity, string> = {
  compact: 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-3',
  medium: 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4',
  large: 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5',
};

export function ContactGrid({
  photos,
  selectedIds,
  exactIds,
  similarIds,
  density,
  onToggleSelect,
  onSetStatus,
  onRotate,
  onOpenLoupe,
  onClearFilters,
}: ContactGridProps) {
  const { t } = useLanguage();

  if (photos.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-zinc-300 px-6 py-20 text-center dark:border-zinc-800">
        <p className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
          {t.grid.emptyTitle}
        </p>
        <p className="mt-1.5 max-w-md text-sm text-zinc-500 dark:text-zinc-400">
          {t.grid.emptyDesc}
        </p>
        <button
          type="button"
          onClick={onClearFilters}
          className="mt-5 inline-flex min-h-[38px] items-center rounded-lg border border-zinc-300 bg-white px-4 py-2 text-xs font-medium text-zinc-800 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
        >
          {t.grid.showAll}
        </button>
      </div>
    );
  }

  return (
    <div className={`grid ${GRID_COLUMNS[density]}`}>
      {photos.map((photo) => {
        const selected = selectedIds.has(photo.id);
        const isExactDup = exactIds.has(photo.id);
        const isSimilar = similarIds.has(photo.id);
        const isSoft = photo.sharpness !== undefined && photo.sharpness < 50;
        const src = photo.thumbnailUrl || photo.previewUrl;

        const metaParts: string[] = [];
        if (photo.width && photo.height) {
          metaParts.push(`${photo.width}×${photo.height}`);
        } else {
          metaParts.push(photo.extension.toUpperCase());
        }
        metaParts.push(formatBytes(photo.size));
        if (photo.sharpness !== undefined && density !== 'compact') {
          metaParts.push(getSharpnessLabel(photo.sharpness, t.sharpness));
        }

        const flags: string[] = [];
        if (photo.isNew) flags.push(t.grid.flagNew);
        if (isExactDup) flags.push(t.grid.flagDuplicate);
        else if (isSimilar) flags.push(t.grid.flagSimilar);
        if (isSoft) flags.push(t.grid.flagSoft);

        const ringClass = selected
          ? 'ring-2 ring-blue-500 border-blue-500'
          : photo.status === 'keep'
            ? 'border-emerald-600/70 dark:border-emerald-500/60'
            : photo.status === 'reject'
              ? 'border-rose-500/60 opacity-65 hover:opacity-100'
              : 'border-zinc-200 dark:border-zinc-800';

        return (
          <article
            key={photo.id}
            className={`group flex flex-col overflow-hidden rounded-lg border bg-white transition-all duration-150 dark:bg-[#15171b] ${ringClass}`}
          >
            {/* Thumbnail frame */}
            <div className="relative aspect-[4/3] w-full overflow-hidden bg-zinc-100 dark:bg-[#0b0c0e]">
              {photo.supported && src && !photo.decodeError ? (
                <button
                  type="button"
                  onClick={() => onOpenLoupe(photo.id)}
                  className="block h-full w-full focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-blue-500 cursor-zoom-in"
                  aria-label={t.grid.inspect(photo.name)}
                >
                  <img
                    src={src}
                    alt={photo.name}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-contain transition-transform duration-150"
                    style={
                      photo.rotation ? { transform: `rotate(${photo.rotation}deg)` } : undefined
                    }
                  />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onOpenLoupe(photo.id)}
                  className="flex h-full w-full flex-col items-center justify-center gap-2 bg-zinc-200/70 p-4 text-center text-zinc-500 dark:bg-zinc-900 dark:text-zinc-400 cursor-pointer"
                  aria-label={t.grid.inspectMeta(photo.name)}
                >
                  <ImageOff className="h-6 w-6 opacity-70" aria-hidden="true" />
                  <span className="font-mono text-xs uppercase">{photo.extension}</span>
                  <span className="text-[11px]">
                    {photo.decodeError ? t.grid.decodeError : t.grid.previewUnsupported}
                  </span>
                </button>
              )}

              {/* Subtle top scrim controls on hover or when selected */}
              <div
                className={`pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between p-2 transition-opacity duration-150 ${
                  selected
                    ? 'opacity-100'
                    : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'
                }`}
              >
                <div
                  className="absolute inset-0 bg-gradient-to-b from-black/65 via-black/25 to-transparent"
                  aria-hidden="true"
                />
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleSelect(photo.id, e.shiftKey);
                  }}
                  aria-label={selected ? t.grid.deselect(photo.name) : t.grid.select(photo.name)}
                  className={`pointer-events-auto relative flex h-7 w-7 items-center justify-center rounded border transition-colors cursor-pointer ${
                    selected
                      ? 'border-blue-500 bg-blue-500 text-white'
                      : 'border-white/60 bg-black/40 text-transparent hover:border-white hover:bg-black/60'
                  }`}
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                </button>

                {photo.supported && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRotate(photo.id);
                    }}
                    title={t.grid.rotateTitle}
                    aria-label={t.grid.rotateAria(photo.name)}
                    className="pointer-events-auto relative flex h-7 w-7 items-center justify-center rounded bg-black/50 text-white transition-colors hover:bg-black/80 cursor-pointer"
                  >
                    <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>

              {/* Bottom quick culling bar on hover */}
              <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-end gap-1.5 bg-gradient-to-t from-black/75 via-black/35 to-transparent p-2 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSetStatus(photo.id, photo.status === 'keep' ? 'unreviewed' : 'keep');
                  }}
                  title={t.grid.keepTitle}
                  aria-label={t.grid.keepAria(photo.name)}
                  className={`pointer-events-auto flex h-7 items-center gap-1 rounded px-2 text-xs font-medium transition-colors cursor-pointer ${
                    photo.status === 'keep'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-black/60 text-zinc-100 hover:bg-emerald-600'
                  }`}
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  {density !== 'compact' && t.grid.keep}
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSetStatus(photo.id, photo.status === 'reject' ? 'unreviewed' : 'reject');
                  }}
                  title={t.grid.rejectTitle}
                  aria-label={t.grid.rejectAria(photo.name)}
                  className={`pointer-events-auto flex h-7 items-center gap-1 rounded px-2 text-xs font-medium transition-colors cursor-pointer ${
                    photo.status === 'reject'
                      ? 'bg-rose-600 text-white'
                      : 'bg-black/60 text-zinc-100 hover:bg-rose-600'
                  }`}
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  {density !== 'compact' && t.grid.reject}
                </button>
              </div>
            </div>

            {/* Clean unboxed caption */}
            <div className="flex flex-col gap-0.5 px-3 py-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onOpenLoupe(photo.id)}
                  className="truncate text-left text-xs font-medium text-zinc-900 hover:underline dark:text-zinc-100 cursor-pointer"
                  title={photo.relativePath}
                >
                  {photo.name}
                </button>
                {photo.status !== 'unreviewed' && (
                  <span
                    className={`shrink-0 text-[11px] font-medium ${
                      photo.status === 'keep'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {photo.status === 'keep' ? t.grid.statusKeep : t.grid.statusReject}
                  </span>
                )}
              </div>

              <p className="truncate font-mono text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                {metaParts.join(' · ')}
              </p>

              {flags.length > 0 && density !== 'compact' && (
                <p className="truncate text-[11px] text-amber-700 dark:text-amber-400">
                  {flags.join(' · ')}
                </p>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}
