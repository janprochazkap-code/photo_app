import { RefreshCw, Sun, Moon, FolderOpen, X } from 'lucide-react';
import type { CollectionFilter, FilterState, FolderSource } from '../types';
import { formatDateTime } from '../utils/format';
import { getLocaleTag, pluralPhotos, useLanguage } from '../i18n';

interface CollectionCounts {
  all: number;
  new: number;
  keep: number;
  reject: number;
  unreviewed: number;
  exact_duplicates: number;
  similar: number;
  soft: number;
  low_res: number;
  unsupported: number;
}

interface SidebarProps {
  source: FolderSource;
  counts: CollectionCounts;
  filter: FilterState;
  cameras: Array<[string, number]>;
  subfolders: Array<[string, number]>;
  extensions: Array<[string, number]>;
  yearMonths: Array<[string, number]>;
  autoCheck: boolean;
  isScanning: boolean;
  analyzingCount: number;
  totalCount: number;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onUpdateFilter: (patch: Partial<FilterState>) => void;
  onResetFilters: () => void;
  onRescan: () => void;
  onToggleAutoCheck: () => void;
  onOpenDifferentFolder: () => void;
  onSwitchToSimple?: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const COLLECTION_KEYS: Array<{ key: CollectionFilter; hideIfZero?: boolean }> = [
  { key: 'all' },
  { key: 'new', hideIfZero: true },
  { key: 'unreviewed' },
  { key: 'keep' },
  { key: 'reject' },
  { key: 'exact_duplicates' },
  { key: 'similar' },
  { key: 'soft' },
  { key: 'low_res', hideIfZero: true },
  { key: 'unsupported', hideIfZero: true },
];

export function Sidebar({
  source,
  counts,
  filter,
  cameras,
  subfolders,
  extensions,
  yearMonths,
  autoCheck,
  isScanning,
  analyzingCount,
  totalCount,
  theme,
  onToggleTheme,
  onUpdateFilter,
  onResetFilters,
  onRescan,
  onToggleAutoCheck,
  onOpenDifferentFolder,
  onSwitchToSimple,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const { lang, setLang, t } = useLanguage();
  const locale = getLocaleTag(lang);

  const hasSecondaryFilters =
    filter.camera !== '' ||
    filter.subfolder !== '' ||
    filter.extension !== '' ||
    filter.yearMonth !== '' ||
    filter.search.trim() !== '';

  const content = (
    <div className="flex h-full flex-col overflow-y-auto px-4 py-5">
      {/* Folder summary & live check */}
      <div className="mb-6 flex flex-col gap-3 border-b border-zinc-200 pb-5 dark:border-zinc-800/90">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p
              className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100"
              title={source.name}
            >
              {source.name}
            </p>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
              {pluralPhotos(totalCount, lang)} · {formatDateTime(source.lastScannedAt, locale)}
            </p>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            className="rounded p-1 text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-900 lg:hidden dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            aria-label={t.sidebar.closeSidebar}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {source.canRescan ? (
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={onRescan}
              disabled={isScanning}
              className="inline-flex min-h-[36px] w-full items-center justify-center gap-2 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 transition-colors hover:bg-zinc-100 disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isScanning ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {isScanning ? t.sidebar.checking : t.sidebar.checkNew}
            </button>
            <label className="flex cursor-pointer items-center justify-between text-xs text-zinc-600 dark:text-zinc-400">
              <span>{t.sidebar.autoCheck}</span>
              <input
                type="checkbox"
                checked={autoCheck}
                onChange={onToggleAutoCheck}
                className="h-4 w-4 rounded border-zinc-300 accent-blue-500 dark:border-zinc-700"
              />
            </label>
          </div>
        ) : (
          <button
            type="button"
            onClick={onOpenDifferentFolder}
            className="inline-flex min-h-[34px] w-full items-center justify-center gap-2 rounded-lg border border-zinc-200 bg-transparent px-3 py-1.5 text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800/70 dark:hover:text-zinc-200 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
            {t.sidebar.loadUpdated}
          </button>
        )}

        {analyzingCount > 0 && (
          <div className="flex flex-col gap-1.5 pt-1">
            <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
              <span>{t.sidebar.analyzing}</span>
              <span>
                {totalCount - analyzingCount}/{totalCount}
              </span>
            </div>
            <div className="h-1 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
              <div
                className="h-full bg-blue-500 transition-all duration-200"
                style={{
                  width: `${totalCount > 0 ? Math.round(((totalCount - analyzingCount) / totalCount) * 100) : 0}%`,
                }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Collection views */}
      <nav aria-label={t.sidebar.librarySection} className="mb-6 flex flex-col gap-0.5">
        <p className="mb-1.5 px-2 text-xs font-medium text-zinc-500 dark:text-zinc-400">
          {t.sidebar.librarySection}
        </p>
        {COLLECTION_KEYS.map((item) => {
          const count = counts[item.key];
          if (item.hideIfZero && count === 0 && filter.collection !== item.key) return null;
          const active = filter.collection === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                onUpdateFilter({ collection: item.key });
                onCloseMobile();
              }}
              className={`flex min-h-[34px] w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-zinc-200/80 font-medium text-zinc-950 dark:bg-zinc-800 dark:text-zinc-50'
                  : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/50 dark:hover:text-zinc-100'
              }`}
            >
              <span className="truncate">{t.sidebar.collections[item.key]}</span>
              <span
                className={`ml-2 font-mono text-xs tabular-nums ${
                  active ? 'text-zinc-800 dark:text-zinc-200' : 'text-zinc-400 dark:text-zinc-500'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Secondary facets */}
      {subfolders.length > 1 && (
        <div className="mb-5 flex flex-col gap-0.5">
          <p className="mb-1.5 px-2 text-xs font-medium text-zinc-500 dark:text-zinc-400">
            {t.sidebar.subfolders}
          </p>
          {subfolders.slice(0, 12).map(([folder, count]) => {
            const active = filter.subfolder === folder;
            return (
              <button
                key={folder}
                type="button"
                onClick={() => onUpdateFilter({ subfolder: active ? '' : folder })}
                className={`flex min-h-[32px] w-full items-center justify-between rounded-lg px-2.5 py-1 text-left text-xs transition-colors cursor-pointer ${
                  active
                    ? 'bg-zinc-200/80 font-medium text-zinc-950 dark:bg-zinc-800 dark:text-zinc-50'
                    : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/50 dark:hover:text-zinc-200'
                }`}
              >
                <span className="truncate" title={folder}>
                  {folder}
                </span>
                <span className="ml-2 font-mono tabular-nums text-zinc-400 dark:text-zinc-500">
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {cameras.length > 0 && (
        <div className="mb-5 flex flex-col gap-0.5">
          <p className="mb-1.5 px-2 text-xs font-medium text-zinc-500 dark:text-zinc-400">
            {t.sidebar.cameras}
          </p>
          {cameras.slice(0, 8).map(([camera, count]) => {
            const active = filter.camera === camera;
            return (
              <button
                key={camera}
                type="button"
                onClick={() => onUpdateFilter({ camera: active ? '' : camera })}
                className={`flex min-h-[32px] w-full items-center justify-between rounded-lg px-2.5 py-1 text-left text-xs transition-colors cursor-pointer ${
                  active
                    ? 'bg-zinc-200/80 font-medium text-zinc-950 dark:bg-zinc-800 dark:text-zinc-50'
                    : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/50 dark:hover:text-zinc-200'
                }`}
              >
                <span className="truncate" title={camera}>
                  {camera}
                </span>
                <span className="ml-2 font-mono tabular-nums text-zinc-400 dark:text-zinc-500">
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {extensions.length > 1 && (
        <div className="mb-5 flex flex-col gap-0.5">
          <p className="mb-1.5 px-2 text-xs font-medium text-zinc-500 dark:text-zinc-400">
            {t.sidebar.fileTypes}
          </p>
          {extensions.map(([ext, count]) => {
            const active = filter.extension === ext;
            return (
              <button
                key={ext}
                type="button"
                onClick={() => onUpdateFilter({ extension: active ? '' : ext })}
                className={`flex min-h-[32px] w-full items-center justify-between rounded-lg px-2.5 py-1 text-left text-xs transition-colors cursor-pointer ${
                  active
                    ? 'bg-zinc-200/80 font-medium text-zinc-950 dark:bg-zinc-800 dark:text-zinc-50'
                    : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/50 dark:hover:text-zinc-200'
                }`}
              >
                <span className="font-mono uppercase">{ext}</span>
                <span className="ml-2 font-mono tabular-nums text-zinc-400 dark:text-zinc-500">
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {yearMonths.length > 1 && (
        <div className="mb-5 flex flex-col gap-0.5">
          <p className="mb-1.5 px-2 text-xs font-medium text-zinc-500 dark:text-zinc-400">
            {t.sidebar.months}
          </p>
          {yearMonths.slice(0, 12).map(([ym, count]) => {
            const active = filter.yearMonth === ym;
            return (
              <button
                key={ym}
                type="button"
                onClick={() => onUpdateFilter({ yearMonth: active ? '' : ym })}
                className={`flex min-h-[32px] w-full items-center justify-between rounded-lg px-2.5 py-1 text-left text-xs transition-colors cursor-pointer ${
                  active
                    ? 'bg-zinc-200/80 font-medium text-zinc-950 dark:bg-zinc-800 dark:text-zinc-50'
                    : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/50 dark:hover:text-zinc-200'
                }`}
              >
                <span className="font-mono tabular-nums">{ym}</span>
                <span className="ml-2 font-mono tabular-nums text-zinc-400 dark:text-zinc-500">
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {hasSecondaryFilters && (
        <button
          type="button"
          onClick={onResetFilters}
          className="mb-5 text-left px-2 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400 cursor-pointer"
        >
          {t.sidebar.clearFilters}
        </button>
      )}

      {/* Mode, Language & Theme toggles at bottom of sidebar */}
      <div className="mt-auto flex flex-col gap-1 border-t border-zinc-200 pt-4 dark:border-zinc-800/90">
        {onSwitchToSimple && (
          <button
            type="button"
            onClick={onSwitchToSimple}
            className="flex min-h-[34px] w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/60 dark:hover:text-zinc-100 cursor-pointer"
          >
            <span>← {t.nav.simpleMode}</span>
          </button>
        )}
        <div className="flex min-h-[34px] items-center justify-between px-2.5 text-xs text-zinc-600 dark:text-zinc-400">
          <span>{t.nav.language}</span>
          <div className="inline-flex items-center gap-1.5 font-mono text-xs">
            <button
              type="button"
              onClick={() => setLang('cs')}
              aria-pressed={lang === 'cs'}
              className={`cursor-pointer transition-colors ${
                lang === 'cs'
                  ? 'font-semibold text-zinc-950 dark:text-zinc-50'
                  : 'text-zinc-400 hover:text-zinc-700 dark:text-zinc-500 dark:hover:text-zinc-300'
              }`}
            >
              CZ
            </button>
            <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">
              /
            </span>
            <button
              type="button"
              onClick={() => setLang('en')}
              aria-pressed={lang === 'en'}
              className={`cursor-pointer transition-colors ${
                lang === 'en'
                  ? 'font-semibold text-zinc-950 dark:text-zinc-50'
                  : 'text-zinc-400 hover:text-zinc-700 dark:text-zinc-500 dark:hover:text-zinc-300'
              }`}
            >
              EN
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          className="flex min-h-[36px] w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/60 dark:hover:text-zinc-100 cursor-pointer"
        >
          <span>{theme === 'dark' ? t.nav.switchToLight : t.nav.switchToDark}</span>
          {theme === 'dark' ? (
            <Sun className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <Moon className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden w-[252px] shrink-0 border-r border-zinc-200 bg-zinc-50/70 dark:border-zinc-800/90 dark:bg-[#121418] lg:sticky lg:top-14 lg:block lg:h-[calc(100vh-3.5rem)]">
        {content}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full w-[272px] max-w-[85vw] border-r border-zinc-200 bg-zinc-50 shadow-xl dark:border-zinc-800 dark:bg-[#121418]">
            {content}
          </aside>
        </div>
      )}
    </>
  );
}
