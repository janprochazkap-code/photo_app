import { ArrowUpDown, Check, X, ImageOff } from 'lucide-react';
import type { PhotoItem, PhotoStatus, SortDirection, SortField } from '../types';
import {
  formatBytes,
  formatCameraLabel,
  formatDate,
  getEffectiveTimestamp,
  getSharpnessLabel,
} from '../utils/format';
import { getLocaleTag, useLanguage } from '../i18n';

interface InspectionTableProps {
  photos: PhotoItem[];
  selectedIds: Set<string>;
  exactIds: Set<string>;
  similarIds: Set<string>;
  sortBy: SortField;
  sortDir: SortDirection;
  onSort: (field: SortField) => void;
  onToggleSelect: (id: string, shiftKey: boolean) => void;
  onToggleSelectAll: () => void;
  onSetStatus: (id: string, status: PhotoStatus) => void;
  onOpenLoupe: (id: string) => void;
}

export function InspectionTable({
  photos,
  selectedIds,
  exactIds,
  similarIds,
  sortBy,
  sortDir,
  onSort,
  onToggleSelect,
  onToggleSelectAll,
  onSetStatus,
  onOpenLoupe,
}: InspectionTableProps) {
  const { lang, t } = useLanguage();
  const locale = getLocaleTag(lang);
  const allSelected = photos.length > 0 && photos.every((p) => selectedIds.has(p.id));

  const renderSortButton = (field: SortField, label: string, alignRight = false) => {
    const active = sortBy === field;
    return (
      <button
        type="button"
        onClick={() => onSort(field)}
        className={`inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
          alignRight ? 'ml-auto' : ''
        } ${
          active
            ? 'text-zinc-950 dark:text-zinc-50'
            : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
        }`}
      >
        <span>{label}</span>
        <ArrowUpDown
          className={`h-3 w-3 ${active ? 'opacity-100' : 'opacity-40'}`}
          aria-hidden="true"
        />
        {active && (
          <span className="sr-only">({sortDir === 'asc' ? t.table.asc : t.table.desc})</span>
        )}
      </button>
    );
  };

  if (photos.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-zinc-300 px-6 py-20 text-center dark:border-zinc-800">
        <p className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
          {t.table.emptyTitle}
        </p>
        <p className="mt-1.5 text-sm text-zinc-500 dark:text-zinc-400">{t.table.emptyDesc}</p>
      </div>
    );
  }

  return (
    <div className="w-full overflow-x-auto rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-[#15171b]">
      <table className="w-full min-w-[820px] border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-[#121418]">
            <th className="w-10 px-3 py-2.5">
              <input
                type="checkbox"
                checked={allSelected}
                onChange={onToggleSelectAll}
                aria-label={t.table.selectAll}
                className="h-4 w-4 rounded border-zinc-300 accent-blue-500 dark:border-zinc-700"
              />
            </th>
            <th className="px-3 py-2.5">{renderSortButton('name', t.table.file)}</th>
            <th className="px-3 py-2.5 text-xs font-medium text-zinc-500 dark:text-zinc-400">
              {t.table.folder}
            </th>
            <th className="px-3 py-2.5">{renderSortButton('dateTaken', t.table.date)}</th>
            <th className="px-3 py-2.5 text-right">
              {renderSortButton('dimensions', t.table.dimensions, true)}
            </th>
            <th className="px-3 py-2.5 text-right">
              {renderSortButton('size', t.table.size, true)}
            </th>
            <th className="px-3 py-2.5 text-right">
              {renderSortButton('sharpness', t.table.sharpness, true)}
            </th>
            <th className="px-3 py-2.5 text-xs font-medium text-zinc-500 dark:text-zinc-400">
              {t.table.cameraFlags}
            </th>
            <th className="px-3 py-2.5 text-right">
              {renderSortButton('status', t.table.decision, true)}
            </th>
          </tr>
        </thead>
        <tbody>
          {photos.map((photo) => {
            const selected = selectedIds.has(photo.id);
            const flags: string[] = [];
            if (photo.isNew) flags.push(t.table.flagNew);
            if (exactIds.has(photo.id)) flags.push(t.table.flagDuplicate);
            else if (similarIds.has(photo.id)) flags.push(t.table.flagSimilar);
            if (!photo.supported) flags.push(t.table.flagNoPreview);
            const camera = formatCameraLabel(photo);
            const infoLine = [...flags, camera].filter(Boolean).join(' · ');

            return (
              <tr
                key={photo.id}
                className={`h-[48px] border-b border-zinc-100 transition-colors last:border-b-0 dark:border-zinc-800/70 ${
                  selected
                    ? 'bg-blue-50/70 dark:bg-blue-950/25'
                    : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/35'
                }`}
              >
                <td className="px-3 py-2">
                  <input
                    type="checkbox"
                    checked={selected}
                    onChange={(e) =>
                      onToggleSelect(photo.id, (e.nativeEvent as MouseEvent).shiftKey)
                    }
                    aria-label={t.table.selectAria(photo.name)}
                    className="h-4 w-4 rounded border-zinc-300 accent-blue-500 dark:border-zinc-700"
                  />
                </td>
                <td className="px-3 py-2">
                  <button
                    type="button"
                    onClick={() => onOpenLoupe(photo.id)}
                    className="flex items-center gap-3 text-left cursor-pointer group"
                  >
                    <div className="flex h-9 w-12 shrink-0 items-center justify-center overflow-hidden rounded bg-zinc-100 dark:bg-zinc-900">
                      {photo.supported && (photo.thumbnailUrl || photo.previewUrl) ? (
                        <img
                          src={photo.thumbnailUrl || photo.previewUrl}
                          alt=""
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                          style={
                            photo.rotation
                              ? { transform: `rotate(${photo.rotation}deg)` }
                              : undefined
                          }
                        />
                      ) : (
                        <ImageOff className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                      )}
                    </div>
                    <span className="max-w-[240px] truncate text-xs font-medium text-zinc-900 group-hover:underline dark:text-zinc-100">
                      {photo.name}
                    </span>
                  </button>
                </td>
                <td className="max-w-[160px] truncate px-3 py-2 text-xs text-zinc-500 dark:text-zinc-400">
                  {photo.folder}
                </td>
                <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-zinc-600 dark:text-zinc-300 tabular-nums">
                  {formatDate(getEffectiveTimestamp(photo), locale)}
                </td>
                <td className="whitespace-nowrap px-3 py-2 text-right font-mono text-xs text-zinc-600 dark:text-zinc-300 tabular-nums">
                  {photo.width && photo.height ? `${photo.width}×${photo.height}` : '—'}
                </td>
                <td className="whitespace-nowrap px-3 py-2 text-right font-mono text-xs text-zinc-600 dark:text-zinc-300 tabular-nums">
                  {formatBytes(photo.size)}
                </td>
                <td className="whitespace-nowrap px-3 py-2 text-right font-mono text-xs tabular-nums">
                  {photo.sharpness !== undefined ? (
                    <span
                      className={
                        photo.sharpness < 38
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-zinc-700 dark:text-zinc-200'
                      }
                    >
                      {photo.sharpness} · {getSharpnessLabel(photo.sharpness, t.sharpness)}
                    </span>
                  ) : (
                    <span className="text-zinc-400">—</span>
                  )}
                </td>
                <td className="max-w-[210px] truncate px-3 py-2 text-xs text-zinc-500 dark:text-zinc-400">
                  {infoLine || '—'}
                </td>
                <td className="whitespace-nowrap px-3 py-2 text-right">
                  <div className="inline-flex items-center justify-end gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        onSetStatus(photo.id, photo.status === 'keep' ? 'unreviewed' : 'keep')
                      }
                      aria-label={t.table.keepAria(photo.name)}
                      className={`inline-flex h-7 items-center gap-1 rounded px-2 text-xs font-medium transition-colors cursor-pointer ${
                        photo.status === 'keep'
                          ? 'bg-emerald-600 text-white'
                          : 'text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100'
                      }`}
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onSetStatus(photo.id, photo.status === 'reject' ? 'unreviewed' : 'reject')
                      }
                      aria-label={t.table.rejectAria(photo.name)}
                      className={`inline-flex h-7 items-center gap-1 rounded px-2 text-xs font-medium transition-colors cursor-pointer ${
                        photo.status === 'reject'
                          ? 'bg-rose-600 text-white'
                          : 'text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100'
                      }`}
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
