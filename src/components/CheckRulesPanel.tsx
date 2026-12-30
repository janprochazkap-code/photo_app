import { RotateCcw } from 'lucide-react';
import type {
  AutonomousCheckConfig,
  AutonomousCheckParams,
  AutonomousCheckToggles,
} from '../types';
import { getPhotoCheckRules } from '../utils/checkRules';
import { useLanguage } from '../i18n';

interface CheckRulesPanelProps {
  config: AutonomousCheckConfig;
  faceStatus?: 'idle' | 'loading' | 'scanning' | 'ready' | 'error';
  faceProgress?: { done: number; total: number };
  faceError?: string | null;
  faceSummary?: { withFaces: number; closedCount: number };
  onToggleRule: (key: keyof AutonomousCheckToggles) => void;
  onUpdateParam: (key: keyof AutonomousCheckParams, value: number) => void;
  onResetDefaults: () => void;
  onRetryFaceAnalysis?: () => void;
  compact?: boolean;
}

/**
 * Renders every inspection rule registered in `src/utils/checkRules.ts` dynamically.
 * Adding a new rule to the registry automatically surfaces its toggle and parameter
 * sliders here without editing this component.
 */
export function CheckRulesPanel({
  config,
  faceStatus,
  faceProgress,
  faceError,
  faceSummary,
  onToggleRule,
  onUpdateParam,
  onResetDefaults,
  onRetryFaceAnalysis,
  compact = false,
}: CheckRulesPanelProps) {
  const { lang, t } = useLanguage();
  const rules = getPhotoCheckRules();
  const activeCount = rules.filter((r) => config.toggles[r.id]).length;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-2.5">
          <p className="text-xs font-medium text-zinc-700 dark:text-zinc-200">
            {t.autonomous.setupHeading}
          </p>
          <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
            {t.autonomous.setupActiveCount(activeCount, rules.length)}
          </span>
        </div>

        <button
          type="button"
          onClick={onResetDefaults}
          className="inline-flex items-center gap-1.5 text-[11px] font-medium text-zinc-500 transition-colors hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
        >
          <RotateCcw className="h-3 w-3" aria-hidden="true" />
          {t.autonomous.setupResetDefaults}
        </button>
      </div>

      <div className={`grid grid-cols-1 gap-2.5 ${compact ? 'md:grid-cols-2' : 'sm:grid-cols-2'}`}>
        {rules.map((rule) => {
          const enabled = Boolean(config.toggles[rule.id]);
          const hasParams = Boolean(rule.params && rule.params.length > 0);
          return (
            <div
              key={rule.id}
              className={`flex flex-col gap-2.5 rounded-lg border p-3.5 transition-colors ${
                enabled
                  ? 'border-zinc-300 bg-zinc-50/70 dark:border-zinc-700/80 dark:bg-[#111317]'
                  : 'border-zinc-200/80 bg-transparent opacity-75 dark:border-zinc-800/80'
              }`}
            >
              <label className="flex cursor-pointer items-start gap-2.5">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={() => onToggleRule(rule.id)}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-zinc-300 accent-blue-500 dark:border-zinc-700"
                />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                      {rule.title[lang]}
                    </span>
                    <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-500 dark:text-zinc-500">
                      {t.autonomous.kindLabels[rule.kind]}
                    </span>
                  </span>
                  <span className="text-[11px] leading-snug text-zinc-500 dark:text-zinc-400">
                    {rule.description[lang]}
                  </span>
                </span>
              </label>

              {enabled && hasParams && (
                <div className="flex flex-col gap-2 border-t border-zinc-200/80 pt-2.5 dark:border-zinc-800/80">
                  {rule.params!.map((param) => {
                    const rawVal = config.params[param.key];
                    return (
                      <label
                        key={param.key}
                        className="flex flex-col gap-1 text-[11px] text-zinc-600 dark:text-zinc-300"
                      >
                        <span className="flex items-center justify-between gap-2">
                          <span>{param.label[lang]}</span>
                          <span className="font-mono font-medium text-zinc-900 dark:text-zinc-100 tabular-nums">
                            {param.format(rawVal)}
                          </span>
                        </span>
                        <input
                          type="range"
                          min={param.min}
                          max={param.max}
                          step={param.step}
                          value={rawVal}
                          onChange={(e) => onUpdateParam(param.key, Number(e.target.value))}
                          className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-zinc-300 accent-blue-500 dark:bg-zinc-700"
                        />
                      </label>
                    );
                  })}
                </div>
              )}

              {rule.id === 'closedEyes' && enabled && faceStatus && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200/80 pt-2 text-[11px] text-zinc-500 dark:border-zinc-800/80 dark:text-zinc-400">
                  <span>
                    {faceStatus === 'loading' && t.autonomous.faceLoadingModel}
                    {faceStatus === 'scanning' &&
                      faceProgress &&
                      t.autonomous.faceScanningProgress(faceProgress.done, faceProgress.total)}
                    {faceStatus === 'ready' &&
                      faceSummary &&
                      t.autonomous.faceReadySummary(faceSummary.withFaces, faceSummary.closedCount)}
                    {faceStatus === 'error' && t.autonomous.faceError(faceError ?? '')}
                    {faceStatus === 'idle' && t.autonomous.facePrivacyNote}
                  </span>
                  {faceStatus === 'error' && onRetryFaceAnalysis && (
                    <button
                      type="button"
                      onClick={onRetryFaceAnalysis}
                      className="font-medium text-blue-600 hover:underline dark:text-blue-400 cursor-pointer shrink-0"
                    >
                      {t.autonomous.faceRetry}
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <p className="text-[11px] text-zinc-500 dark:text-zinc-500">
        {t.autonomous.setupExtensibleNote}
      </p>
    </div>
  );
}
