import { useState } from 'react';
import { FolderOpen, Files, Upload } from 'lucide-react';
import { isLikelyIframe, supportsDirectoryPicker } from '../utils/folderAccess';
import { useLanguage } from '../i18n';
import heroContactSheet from '../assets/images/hero_contact_sheet_1798475303145.jpg';

interface WelcomeViewProps {
  onOpenFolder: () => void;
  onSelectFiles: () => void;
  isDragging: boolean;
}

const HERO_IMAGE_PATH = heroContactSheet;

export function WelcomeView({ onOpenFolder, onSelectFiles, isDragging }: WelcomeViewProps) {
  const { t } = useLanguage();
  const [imageError, setImageError] = useState(false);
  const inIframe = isLikelyIframe();
  const hasDirPicker = supportsDirectoryPicker();

  return (
    <main className="mx-auto flex w-full max-w-[1200px] flex-1 flex-col justify-center px-6 py-12 lg:px-10 lg:py-16">
      <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12 lg:gap-12">
        {/* Left editorial column */}
        <div className="flex flex-col justify-between gap-8 lg:col-span-6">
          <div className="flex flex-col gap-5">
            <p className="text-sm font-medium text-zinc-500 dark:text-zinc-400">
              {t.welcome.kicker}
            </p>
            <h1 className="font-display text-4xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-5xl [text-wrap:balance] leading-[1.08]">
              {t.welcome.headline}
            </h1>
            <p className="max-w-[54ch] text-base leading-relaxed text-zinc-600 dark:text-zinc-300">
              {t.welcome.lead}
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
                onClick={onOpenFolder}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-zinc-900 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FolderOpen className="h-4 w-4" aria-hidden="true" />
                {t.welcome.chooseFolder}
              </button>
              <button
                type="button"
                onClick={onSelectFiles}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-zinc-300 bg-transparent px-4 py-2.5 text-sm font-medium text-zinc-800 transition-colors hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800/70 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Files className="h-4 w-4" aria-hidden="true" />
                {t.welcome.selectPhotos}
              </button>
            </div>

            <div className="flex items-start gap-2.5 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
              <Upload className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <p>
                {t.welcome.dropHint}{' '}
                {inIframe
                  ? t.welcome.iframeHint
                  : hasDirPicker
                    ? t.welcome.dirPickerHint
                    : t.welcome.fallbackHint}
              </p>
            </div>
          </div>
        </div>

        {/* Right visual anchor */}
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
              <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-zinc-200 to-zinc-300 p-8 text-center dark:from-zinc-900 dark:to-zinc-800">
                <span className="font-display text-lg font-medium text-zinc-700 dark:text-zinc-200">
                  {t.welcome.heroFallbackTitle}
                </span>
                <span className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
                  JPEG · PNG · WebP · GIF · AVIF · BMP · SVG
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Full-width numbered capabilities strip below hero split */}
      <section
        aria-label={t.welcome.heroFallbackTitle}
        className="mt-12 grid grid-cols-1 gap-8 border-t border-zinc-200 pt-8 dark:border-zinc-800 md:grid-cols-3"
      >
        <div className="flex flex-col gap-2">
          <h2 className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-100">
            {t.welcome.cap1Title}
          </h2>
          <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
            {t.welcome.cap1Desc}
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <h2 className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-100">
            {t.welcome.cap2Title}
          </h2>
          <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
            {t.welcome.cap2Desc}
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <h2 className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-100">
            {t.welcome.cap3Title}
          </h2>
          <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
            {t.welcome.cap3Desc}
          </p>
        </div>
      </section>
    </main>
  );
}
