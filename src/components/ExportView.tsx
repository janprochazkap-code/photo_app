import { useMemo, useState } from 'react';
import { Download, FolderOutput, FileSpreadsheet } from 'lucide-react';
import type { ExportConfig, ExportFormat, ExportScope, FolderSource, PhotoItem } from '../types';
import { buildOutputFilename, formatBytes } from '../utils/format';
import { downloadCsvReport, exportPhotosAsZip, savePhotosToSubfolder } from '../utils/exporter';
import { useLanguage } from '../i18n';

interface ExportViewProps {
  source: FolderSource;
  allPhotos: PhotoItem[];
  visiblePhotos: PhotoItem[];
  selectedPhotos: PhotoItem[];
  keptPhotos: PhotoItem[];
  onNotify: (message: string) => void;
}

export function ExportView({
  source,
  allPhotos,
  visiblePhotos,
  selectedPhotos,
  keptPhotos,
  onNotify,
}: ExportViewProps) {
  const { lang, t } = useLanguage();
  const defaultScope: ExportScope =
    selectedPhotos.length > 0 ? 'selected' : keptPhotos.length > 0 ? 'keep' : 'all';

  const [config, setConfig] = useState<ExportConfig>({
    scope: defaultScope,
    pattern: '{orig}',
    customPrefix: 'photo',
    startIndex: 1,
    lowercase: false,
    format: 'original',
    maxEdge: 0,
    quality: 88,
    includeCsv: true,
    preserveSubfolders: false,
  });

  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; name: string } | null>(
    null
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const targetPhotos = useMemo(() => {
    if (config.scope === 'selected') return selectedPhotos;
    if (config.scope === 'keep') return keptPhotos;
    if (config.scope === 'visible') return visiblePhotos;
    return allPhotos;
  }, [config.scope, selectedPhotos, keptPhotos, visiblePhotos, allPhotos]);

  const totalSourceSize = useMemo(
    () => targetPhotos.reduce((acc, p) => acc + p.size, 0),
    [targetPhotos]
  );

  const previewRows = useMemo(
    () =>
      targetPhotos.slice(0, 8).map((p, idx) => ({
        id: p.id,
        before: p.name,
        after: buildOutputFilename(p, idx, config),
        rotated: p.rotation !== 0,
      })),
    [targetPhotos, config]
  );

  const runZipExport = async () => {
    if (targetPhotos.length === 0 || busy) return;
    setBusy(true);
    setErrorMsg(null);
    setProgress({ done: 0, total: targetPhotos.length, name: t.exportView.starting });
    try {
      const count = await exportPhotosAsZip(
        targetPhotos,
        source.name,
        config,
        (done, total, name) => {
          setProgress({ done, total, name });
        },
        {
          buildingZip: lang === 'cs' ? 'Vytvářím ZIP archiv…' : 'Building ZIP archive…',
        }
      );
      onNotify(t.exportView.exportedZipToast(count));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.exportView.errorFallbackExport);
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const runSaveToSubfolder = async () => {
    if (!source.handle || targetPhotos.length === 0 || busy) return;
    setBusy(true);
    setErrorMsg(null);
    setProgress({ done: 0, total: targetPhotos.length, name: t.exportView.requestingWrite });
    try {
      const res = await savePhotosToSubfolder(
        source.handle,
        targetPhotos,
        config,
        (done, total, name) => {
          setProgress({ done, total, name });
        },
        {
          permissionDenied:
            lang === 'cs'
              ? 'Oprávnění k zápisu bylo odepřeno. Dávku můžete stále stáhnout jako ZIP.'
              : 'Write permission was denied. You can still download the batch as a ZIP.',
          complete: lang === 'cs' ? 'Hotovo' : 'Complete',
        }
      );
      onNotify(t.exportView.savedSubfolderToast(res.saved, res.subfolder));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.exportView.errorFallbackWrite);
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const runCsvDownload = () => {
    if (targetPhotos.length === 0) return;
    downloadCsvReport(targetPhotos, source.name);
    onNotify(t.exportView.csvToast(targetPhotos.length));
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="border-b border-zinc-200 pb-5 dark:border-zinc-800">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
          {t.exportView.title}
        </h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{t.exportView.subtitle}</p>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Controls */}
        <div className="flex flex-col gap-6 lg:col-span-5">
          {/* Scope */}
          <fieldset className="flex flex-col gap-2">
            <legend className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
              {t.exportView.scopeLegend}
            </legend>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'keep', label: t.exportView.scopeKeep(keptPhotos.length) },
                  { id: 'selected', label: t.exportView.scopeSelected(selectedPhotos.length) },
                  { id: 'visible', label: t.exportView.scopeVisible(visiblePhotos.length) },
                  { id: 'all', label: t.exportView.scopeAll(allPhotos.length) },
                ] as Array<{ id: ExportScope; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setConfig((c) => ({ ...c, scope: opt.id }))}
                  className={`rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors tabular-nums cursor-pointer ${
                    config.scope === opt.id
                      ? 'border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950'
                      : 'border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-[#15171b] dark:text-zinc-300 dark:hover:bg-zinc-800'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </fieldset>

          {/* Rename pattern */}
          <div className="flex flex-col gap-3 border-t border-zinc-200 pt-5 dark:border-zinc-800">
            <label
              htmlFor="rename-pattern"
              className="text-xs font-medium text-zinc-500 dark:text-zinc-400"
            >
              {t.exportView.patternLabel}
            </label>
            <input
              id="rename-pattern"
              type="text"
              value={config.pattern}
              onChange={(e) => setConfig((c) => ({ ...c, pattern: e.target.value }))}
              className="min-h-[38px] rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-xs text-zinc-900 focus:border-blue-500 focus:outline-none dark:border-zinc-700 dark:bg-[#15171b] dark:text-zinc-100"
            />
            <div className="flex flex-wrap gap-1.5">
              {t.exportView.presets.map((preset) => (
                <button
                  key={preset.value}
                  type="button"
                  onClick={() => setConfig((c) => ({ ...c, pattern: preset.value }))}
                  className="rounded border border-zinc-200 px-2 py-1 text-[11px] text-zinc-600 hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
              {t.exportView.tokensLabel}: <code className="font-mono">{'{orig}'}</code>,{' '}
              <code className="font-mono">{'{date}'}</code>,{' '}
              <code className="font-mono">{'{index}'}</code>,{' '}
              <code className="font-mono">{'{prefix}'}</code>,{' '}
              <code className="font-mono">{'{folder}'}</code>,{' '}
              <code className="font-mono">{'{camera}'}</code>,{' '}
              <code className="font-mono">{'{status}'}</code>
            </p>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <div className="flex flex-col gap-1">
                <label htmlFor="custom-prefix" className="text-xs text-zinc-500 dark:text-zinc-400">
                  {t.exportView.prefixLabel}
                </label>
                <input
                  id="custom-prefix"
                  type="text"
                  value={config.customPrefix}
                  onChange={(e) => setConfig((c) => ({ ...c, customPrefix: e.target.value }))}
                  className="min-h-[36px] rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-[#15171b] dark:text-zinc-100"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="start-index" className="text-xs text-zinc-500 dark:text-zinc-400">
                  {t.exportView.startNumberLabel}
                </label>
                <input
                  id="start-index"
                  type="number"
                  min={0}
                  value={config.startIndex}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      startIndex: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  className="min-h-[36px] rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 font-mono text-xs text-zinc-900 tabular-nums dark:border-zinc-700 dark:bg-[#15171b] dark:text-zinc-100"
                />
              </div>
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300">
              <input
                type="checkbox"
                checked={config.lowercase}
                onChange={(e) => setConfig((c) => ({ ...c, lowercase: e.target.checked }))}
                className="h-4 w-4 rounded border-zinc-300 accent-blue-500 dark:border-zinc-700"
              />
              {t.exportView.lowercaseLabel}
            </label>
          </div>

          {/* Resize & format */}
          <div className="flex flex-col gap-3 border-t border-zinc-200 pt-5 dark:border-zinc-800">
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1">
                <label
                  htmlFor="export-format"
                  className="text-xs font-medium text-zinc-500 dark:text-zinc-400"
                >
                  {t.exportView.formatLabel}
                </label>
                <select
                  id="export-format"
                  value={config.format}
                  onChange={(e) =>
                    setConfig((c) => ({ ...c, format: e.target.value as ExportFormat }))
                  }
                  className="min-h-[38px] rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-[#15171b] dark:text-zinc-100"
                >
                  <option value="original">{t.exportView.formats.original}</option>
                  <option value="image/jpeg">{t.exportView.formats['image/jpeg']}</option>
                  <option value="image/webp">{t.exportView.formats['image/webp']}</option>
                  <option value="image/png">{t.exportView.formats['image/png']}</option>
                </select>
              </div>
              <div className="flex flex-col gap-1">
                <label
                  htmlFor="export-size"
                  className="text-xs font-medium text-zinc-500 dark:text-zinc-400"
                >
                  {t.exportView.maxEdgeLabel}
                </label>
                <select
                  id="export-size"
                  value={config.maxEdge}
                  onChange={(e) => setConfig((c) => ({ ...c, maxEdge: Number(e.target.value) }))}
                  className="min-h-[38px] rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-[#15171b] dark:text-zinc-100"
                >
                  <option value={0}>{t.exportView.edgeOriginal}</option>
                  <option value={3840}>{t.exportView.edge4k}</option>
                  <option value={2048}>{t.exportView.edge2048}</option>
                  <option value={1600}>{t.exportView.edge1600}</option>
                  <option value={1200}>{t.exportView.edge1200}</option>
                  <option value={800}>{t.exportView.edge800}</option>
                </select>
              </div>
            </div>

            {config.format !== 'image/png' && (
              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-400">
                  <label htmlFor="export-quality">{t.exportView.qualityLabel}</label>
                  <span className="font-mono tabular-nums">{config.quality}%</span>
                </div>
                <input
                  id="export-quality"
                  type="range"
                  min={50}
                  max={100}
                  step={2}
                  value={config.quality}
                  onChange={(e) => setConfig((c) => ({ ...c, quality: Number(e.target.value) }))}
                  className="accent-blue-500"
                />
              </div>
            )}

            <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300">
              <input
                type="checkbox"
                checked={config.preserveSubfolders}
                onChange={(e) =>
                  setConfig((c) => ({ ...c, preserveSubfolders: e.target.checked }))
                }
                className="h-4 w-4 rounded border-zinc-300 accent-blue-500 dark:border-zinc-700"
              />
              {t.exportView.preserveSubfolders}
            </label>

            <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300">
              <input
                type="checkbox"
                checked={config.includeCsv}
                onChange={(e) => setConfig((c) => ({ ...c, includeCsv: e.target.checked }))}
                className="h-4 w-4 rounded border-zinc-300 accent-blue-500 dark:border-zinc-700"
              />
              {t.exportView.includeCsv}
            </label>

            {(config.format !== 'original' || config.maxEdge > 0) && (
              <p className="text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                {t.exportView.exifNotice}
              </p>
            )}
          </div>
        </div>

        {/* Live preview & export actions */}
        <div className="flex flex-col gap-5 lg:col-span-7">
          <div className="flex flex-col gap-4 rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-[#15171b]">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {t.exportView.previewTitle}
              </h2>
              <p className="font-mono text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                {t.exportView.previewSummary(targetPhotos.length, formatBytes(totalSourceSize))}
              </p>
            </div>

            {targetPhotos.length === 0 ? (
              <p className="py-10 text-center text-sm text-zinc-500 dark:text-zinc-400">
                {t.exportView.emptyScope}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-zinc-200 text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
                      <th className="py-2 pr-4 font-medium">{t.exportView.colOriginal}</th>
                      <th className="py-2 font-medium">{t.exportView.colExported}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {previewRows.map((row) => (
                      <tr
                        key={row.id}
                        className="border-b border-zinc-100 last:border-b-0 dark:border-zinc-800/70"
                      >
                        <td className="max-w-[200px] truncate py-2 pr-4 font-mono text-zinc-500 dark:text-zinc-400">
                          {row.before}
                        </td>
                        <td className="max-w-[240px] truncate py-2 font-mono text-zinc-900 dark:text-zinc-100">
                          {row.after}
                          {row.rotated ? ` ${t.exportView.rotatedTag}` : ''}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {targetPhotos.length > previewRows.length && (
                  <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                    {t.exportView.moreFiles(targetPhotos.length - previewRows.length)}
                  </p>
                )}
              </div>
            )}

            {progress && (
              <div className="flex flex-col gap-1.5 border-t border-zinc-200 pt-4 dark:border-zinc-800">
                <div className="flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-300 tabular-nums">
                  <span className="truncate">{progress.name}</span>
                  <span>
                    {progress.done} / {progress.total}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                  <div
                    className="h-full bg-blue-500 transition-all duration-150"
                    style={{
                      width: `${progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0}%`,
                    }}
                  />
                </div>
              </div>
            )}

            {errorMsg && (
              <p className="rounded-lg border border-rose-500/40 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/30 dark:text-rose-300">
                {errorMsg}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-3 border-t border-zinc-200 pt-4 dark:border-zinc-800">
              <button
                type="button"
                disabled={targetPhotos.length === 0 || busy}
                onClick={runZipExport}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-zinc-900 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                {t.exportView.downloadZip}
              </button>

              {source.handle && source.canWrite && (
                <button
                  type="button"
                  disabled={targetPhotos.length === 0 || busy}
                  onClick={runSaveToSubfolder}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-zinc-300 bg-white px-4 py-2 text-xs font-medium text-zinc-800 transition-colors hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <FolderOutput className="h-4 w-4" aria-hidden="true" />
                  {t.exportView.saveSubfolder}
                </button>
              )}

              <button
                type="button"
                disabled={targetPhotos.length === 0 || busy}
                onClick={runCsvDownload}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-zinc-300 bg-transparent px-4 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                {t.exportView.exportCsv}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
