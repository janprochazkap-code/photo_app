import { useEffect, useState } from 'react';
import { X, ShieldCheck, Trash2, Check } from 'lucide-react';
import { useLanguage } from '../i18n';
import { PAID_AI_ENABLED } from '../utils/featureFlags';

type LegalSection =
  | 'all'
  | 'author'
  | 'gdpr'
  | 'ai'
  | 'storage'
  | 'terms'
  | 'licenses'
  | 'accessibility'
  | 'changelog';

interface LegalFooterProps {
  onNotify?: (msg: string) => void;
}

const LAST_UPDATED_CS = '31. 12. 2026';
const LAST_UPDATED_EN = 'December 31, 2026';
const APP_VERSION = '1.0.5';

function clearLighttableLocalStorage(): number {
  let removed = 0;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key && key.startsWith('lighttable_')) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      localStorage.removeItem(key);
      removed += 1;
    }
  } catch {
    return 0;
  }
  return removed;
}

function listLighttableStorageKeys(): string[] {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key && key.startsWith('lighttable_')) {
        keys.push(key);
      }
    }
    return keys.sort();
  } catch {
    return [];
  }
}

export function LegalFooter({ onNotify }: LegalFooterProps) {
  const { lang } = useLanguage();
  const isCs = lang === 'cs';
  const [open, setOpen] = useState(false);
  const [activeSection, setActiveSection] = useState<LegalSection>('all');
  const [storageCount, setStorageCount] = useState(0);
  const [clearedCount, setClearedCount] = useState<number | null>(null);

  useEffect(() => {
    if (!open) return;
    setStorageCount(listLighttableStorageKeys().length);
    setClearedCount(null);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const openModal = (section: LegalSection) => {
    setActiveSection(section);
    setOpen(true);
  };

  const handleClearStorage = () => {
    const removed = clearLighttableLocalStorage();
    setStorageCount(0);
    setClearedCount(removed);
    onNotify?.(
      isCs
        ? `Smazáno uložených položek z prohlížeče: ${removed}.`
        : `Cleared ${removed} saved items from browser storage.`
    );
  };

  const showSection = (id: Exclude<LegalSection, 'all'>) =>
    activeSection === 'all' || activeSection === id;

  const tabs: Array<{ id: LegalSection; label: string }> = isCs
    ? [
        { id: 'all', label: 'Vše' },
        { id: 'author', label: 'Autor' },
        { id: 'gdpr', label: 'GDPR a soukromí' },
        { id: 'ai', label: 'AI (AI Act)' },
        { id: 'storage', label: 'Úložiště' },
        { id: 'terms', label: 'Podmínky' },
        { id: 'licenses', label: 'Licence' },
        { id: 'accessibility', label: 'Přístupnost' },
        { id: 'changelog', label: 'Changelog' },
      ]
    : [
        { id: 'all', label: 'All' },
        { id: 'author', label: 'Author' },
        { id: 'gdpr', label: 'GDPR & Privacy' },
        { id: 'ai', label: 'AI (AI Act)' },
        { id: 'storage', label: 'Storage' },
        { id: 'terms', label: 'Terms' },
        { id: 'licenses', label: 'Licenses' },
        { id: 'accessibility', label: 'Accessibility' },
        { id: 'changelog', label: 'Changelog' },
      ];

  return (
    <>
      <footer className="mt-auto border-t border-zinc-200 bg-white/80 px-5 py-4 text-xs text-zinc-500 dark:border-zinc-800/80 dark:bg-[#0e0f12] dark:text-zinc-400">
        <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-medium text-zinc-700 dark:text-zinc-300">
              © 2026 Jan Procházka
            </span>
            <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">
              ·
            </span>
            <span>
              {isCs
                ? 'Nepodnikající fyzická osoba · Bez analytických cookies'
                : 'Private individual (non-commercial) · No analytics cookies'}
            </span>
            <span aria-hidden="true" className="hidden text-zinc-300 dark:text-zinc-700 sm:inline">
              ·
            </span>
            <span className="hidden font-mono text-[11px] tabular-nums sm:inline">
              v{APP_VERSION}
            </span>
          </div>

          <nav
            aria-label={isCs ? 'Právní a informační odkazy' : 'Legal and information links'}
            className="flex flex-wrap items-center gap-x-4 gap-y-1.5"
          >
            <button
              type="button"
              onClick={() => openModal('author')}
              className="hover:text-zinc-900 hover:underline dark:hover:text-zinc-100 cursor-pointer"
            >
              {isCs ? 'Autor' : 'Author'}
            </button>
            <button
              type="button"
              onClick={() => openModal('gdpr')}
              className="hover:text-zinc-900 hover:underline dark:hover:text-zinc-100 cursor-pointer"
            >
              {isCs ? 'GDPR a soukromí' : 'GDPR & Privacy'}
            </button>
            <button
              type="button"
              onClick={() => openModal('ai')}
              className="hover:text-zinc-900 hover:underline dark:hover:text-zinc-100 cursor-pointer"
            >
              {isCs ? 'Informace o AI' : 'AI Notice'}
            </button>
            <button
              type="button"
              onClick={() => openModal('storage')}
              className="hover:text-zinc-900 hover:underline dark:hover:text-zinc-100 cursor-pointer"
            >
              {isCs ? 'Úložiště / cookies' : 'Storage / Cookies'}
            </button>
            <button
              type="button"
              onClick={() => openModal('terms')}
              className="hover:text-zinc-900 hover:underline dark:hover:text-zinc-100 cursor-pointer"
            >
              {isCs ? 'Podmínky použití' : 'Terms'}
            </button>
            <button
              type="button"
              onClick={() => openModal('licenses')}
              className="hover:text-zinc-900 hover:underline dark:hover:text-zinc-100 cursor-pointer"
            >
              {isCs ? 'Licence' : 'Licenses'}
            </button>
            <button
              type="button"
              onClick={() => openModal('accessibility')}
              className="hover:text-zinc-900 hover:underline dark:hover:text-zinc-100 cursor-pointer"
            >
              {isCs ? 'Přístupnost' : 'Accessibility'}
            </button>
            <button
              type="button"
              onClick={() => openModal('changelog')}
              className="hover:text-zinc-900 hover:underline dark:hover:text-zinc-100 cursor-pointer"
            >
              Changelog
            </button>
          </nav>
        </div>
      </footer>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="legal-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/75 p-4 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div className="flex max-h-[88vh] w-full max-w-[780px] flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white text-zinc-900 shadow-2xl dark:border-zinc-800 dark:bg-[#13151a] dark:text-zinc-100">
            {/* Header */}
            <div className="flex items-center justify-between gap-4 border-b border-zinc-200 px-6 py-4 dark:border-zinc-800">
              <div className="flex items-center gap-2.5 min-w-0">
                <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <div className="min-w-0">
                  <h2 id="legal-modal-title" className="font-display text-base font-semibold truncate">
                    {isCs
                      ? 'Právní informace, GDPR, AI a autor'
                      : 'Legal Notices, GDPR, AI & Author'}
                  </h2>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    {isCs
                      ? `Lighttable v${APP_VERSION} · Aktualizováno ${LAST_UPDATED_CS}`
                      : `Lighttable v${APP_VERSION} · Updated ${LAST_UPDATED_EN}`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label={isCs ? 'Zavřít okno' : 'Close dialog'}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* Section filter tabs */}
            <div className="flex flex-wrap gap-1.5 border-b border-zinc-200 bg-zinc-50/70 px-6 py-2.5 dark:border-zinc-800 dark:bg-[#0f1115]">
              {tabs.map((tab) => {
                const active = activeSection === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveSection(tab.id)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                        : 'text-zinc-600 hover:bg-zinc-200/70 dark:text-zinc-400 dark:hover:bg-zinc-800'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Content */}
            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6 text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
              {/* 1. Author */}
              {showSection('author') && (
                <section className="space-y-2">
                  <h3 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                    {isCs ? '1. Autor a provozovatel' : '1. Author & Operator'}
                  </h3>
                  <dl className="grid grid-cols-1 gap-y-1.5 rounded-lg border border-zinc-200 bg-zinc-50/70 p-3.5 sm:grid-cols-[180px_1fr] dark:border-zinc-800 dark:bg-[#0f1115]">
                    <dt className="text-zinc-500 dark:text-zinc-400">
                      {isCs ? 'Jméno' : 'Name'}
                    </dt>
                    <dd className="font-medium text-zinc-950 dark:text-zinc-50">Jan Procházka</dd>
                    <dt className="text-zinc-500 dark:text-zinc-400">
                      {isCs ? 'Právní postavení' : 'Legal status'}
                    </dt>
                    <dd>
                      {isCs
                        ? 'Fyzická osoba — nepodnikatel (projekt není provozován v rámci podnikání, bez IČO a DIČ).'
                        : 'Private individual — not a business entity / trader (no company ID or VAT).'}
                    </dd>
                    <dt className="text-zinc-500 dark:text-zinc-400">
                      {isCs ? 'Kontaktní e-mail' : 'Contact email'}
                    </dt>
                    <dd className="text-zinc-500 dark:text-zinc-400">
                      {isCs ? 'Zatím neuveden.' : 'Not yet provided.'}
                    </dd>
                    <dt className="text-zinc-500 dark:text-zinc-400">
                      {isCs ? 'Obchodní / spotřebitelské údaje' : 'Commercial / consumer terms'}
                    </dt>
                    <dd>
                      {isCs
                        ? 'V této verzi aplikace nejsou nabízeny žádné placené služby, předplatné ani uzavírání smluv se spotřebiteli.'
                        : 'This release offers no paid services, subscriptions, or consumer contracts.'}
                    </dd>
                  </dl>
                </section>
              )}

              {/* 2. GDPR & Privacy */}
              {showSection('gdpr') && (
                <section className="space-y-2.5">
                  <h3 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                    {isCs
                      ? '2. Ochrana osobních údajů (GDPR)'
                      : '2. Data Protection & Privacy (GDPR)'}
                  </h3>
                  <ul className="list-disc space-y-1.5 pl-5">
                    <li>
                      <strong>
                        {isCs
                          ? 'Fotky zůstávají lokálně ve vašem zařízení:'
                          : 'Photos stay locally on your device:'}
                      </strong>{' '}
                      {isCs
                        ? 'Veškerá analýza ostrosti, expozice, duplicit (SHA-256, dHash), histogramů i lokální úpravy probíhá výhradně v paměti prohlížeče. Zdrojová složka je otevírána pouze pro čtení a žádné fotky se nenahrávají na server autora.'
                        : 'All sharpness, exposure, duplicate (SHA-256, dHash), histogram, and enhancement processing runs strictly in browser memory. Source folders are opened read-only and no photos are uploaded to the author’s server.'}
                    </li>
                    <li>
                      <strong>
                        {isCs
                          ? 'Síťové požadavky třetích stran (přenos IP adresy):'
                          : 'Third-party network requests (IP address transfer):'}
                      </strong>{' '}
                      {isCs
                        ? 'Při běžném otevření stránky se nenačítají žádná externí písma ani analytické skripty (používají se lokální systémové fonty). Externí servery mohou být kontaktovány jen v těchto případech:'
                        : 'On normal page load, no external fonts or analytics scripts are loaded (native system fonts are used). External hosts may be contacted only in these cases:'}
                      <ul className="mt-1 list-disc space-y-1 pl-5 text-zinc-600 dark:text-zinc-400">
                        <li>
                          <strong>MediaPipe CDN / Google Cloud Storage</strong> (
                          <code>cdn.jsdelivr.net</code>, <code>www.gstatic.com</code>,{' '}
                          <code>storage.googleapis.com</code>) —{' '}
                          {isCs
                            ? 'protože všechny lokální kontroly včetně detekce obličejů a mrknutí jsou výchozí zapnuté, po načtení složky se stáhne lokální WASM prostředí a model (~4 MB) do cache prohlížeče; kontrolu můžete kdykoli vypnout v nastavení filtrů.'
                            : 'because all local checks including face/blink detection are enabled by default, opening a folder downloads the local WASM runtime and model (~4 MB) into browser cache; you can turn it off anytime in filter settings.'}
                        </li>
                        <li>
                          <strong>{isCs ? 'Hosting stránky (např. GitHub Pages):' : 'Hosting provider (e.g. GitHub Pages):'}</strong>{' '}
                          {isCs
                            ? 'poskytovatel hostingu může standardně vést přístupové logy (IP adresa, čas přístupu) podle vlastních zásad ochrany soukromí.'
                            : 'the hosting platform may log standard technical access data (IP address, timestamp) under its own privacy statement.'}
                        </li>
                      </ul>
                    </li>
                    <li>
                      <strong>
                        {isCs
                          ? 'Obličeje a citlivá / biometrická data (GDPR čl. 9):'
                          : 'Faces & sensitive / biometric data (GDPR Art. 9):'}
                      </strong>{' '}
                      {isCs
                        ? 'Detekce obličejů, úsměvu a zavřených očí probíhá výhradně v paměti RAM vašeho prohlížeče. Neukládají se ani neodesílají žádné biometrické šablony pro identifikaci osob; výsledkem je jen dočasný technický příznak (např. počet obličejů / mrknutí) pro vytřídění.'
                        : 'Face, smile, and closed-eye detection runs strictly in browser RAM. No biometric identification templates are stored or transmitted; only transient technical flags (e.g. face count / blink) are computed for culling.'}
                    </li>
                    <li>
                      <strong>
                        {isCs ? 'EXIF a GPS metadata:' : 'EXIF & GPS metadata:'}
                      </strong>{' '}
                      {isCs
                        ? 'Fotografie mohou obsahovat datum pořízení, model fotoaparátu nebo GPS souřadnice. Při exportu/úpravě překreslením přes HTML canvas se vložená EXIF metadata z nově vytvořených kopií odstraňují. Původní soubory zůstávají nedotčené.'
                        : 'Photos may embed timestamps, camera info, or GPS coordinates. Copies re-encoded through HTML canvas strip embedded EXIF metadata. Original files remain untouched.'}
                    </li>
                    <li>
                      <strong>
                        {isCs ? 'Fotografie třetích osob a vaše odpovědnost:' : 'Third-party photos & user responsibility:'}
                      </strong>{' '}
                      {isCs
                        ? 'Pokud pomocí aplikace zpracováváte fotografie, na nichž jsou zachyceny jiné osoby, jste správcem takových údajů vy a odpovídáte za to, že máte odpovídající právní základ (např. souhlas či oprávněný zájem).'
                        : 'If you process photos depicting other people, you remain the data controller for those files and are responsible for having an appropriate legal basis.'}
                    </li>
                    <li>
                      <strong>
                        {isCs ? 'Práva subjektů údajů (GDPR čl. 15–22):' : 'Data subject rights (GDPR Art. 15–22):'}
                      </strong>{' '}
                      {isCs
                        ? 'Protože autor neshromažďuje ani neukládá žádné vaše osobní údaje ani fotografie na server, nevytváří si databázi uživatelů. Údaje uložené lokálně v prohlížeči můžete kdykoli sami smazat v sekci Úložiště níže. Dozorovým úřadem v ČR je Úřad pro ochranu osobních údajů (uoou.cz).'
                        : 'Because the author does not collect or store your personal data or photos on any server, no user database exists. Locally stored preferences can be deleted directly in the Storage section below. In Czechia, the supervisory authority is ÚOOÚ (uoou.cz).'}
                    </li>
                  </ul>
                </section>
              )}

              {/* 3. AI Act */}
              {showSection('ai') && (
                <section className="space-y-2.5">
                  <h3 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                    {isCs
                      ? '3. Informace o umělé inteligenci (transparentnost dle EU AI Act)'
                      : '3. Artificial Intelligence Notice (EU AI Act Transparency)'}
                  </h3>
                  <ul className="list-disc space-y-1.5 pl-5">
                    <li>
                      <strong>
                        {isCs ? 'Lokální AI model (zdarma, v prohlížeči):' : 'Local AI model (free, in-browser):'}
                      </strong>{' '}
                      {isCs
                        ? 'Aplikace volitelně využívá model MediaPipe Face Landmarker (Google) běžící lokálně pro orientační detekci obličejů, úsměvu a mrknutí. Tato kontrola lze vypnout v nastavení filtrů.'
                        : 'Optionally uses Google’s MediaPipe Face Landmarker running locally to detect faces, smiles, and blinks. You can disable this check in filter settings.'}
                    </li>
                    <li>
                      <strong>
                        {isCs ? 'Volitelná cloudová AI (placená · Gemini API):' : 'Optional cloud AI (paid · Gemini API):'}
                      </strong>{' '}
                      {PAID_AI_ENABLED
                        ? isCs
                          ? 'V tomto sestavení je volitelná funkce Gemini API povolena. Po vašem výslovném kliknutí odešle zmenšené náhledy (max. 640 px JPEG) k návrhu ořezu, úprav a popisků pro sociální sítě.'
                          : 'Optional Gemini API support is enabled in this build. Only after you click does it send downscaled previews (max 640 px JPEG) for social media tips and captions.'
                        : isCs
                          ? 'V tomto vydání je placená cloudová AI funkce (Gemini API) technicky vypnuta jak v prohlížeči, tak na serveru (vrací chybu 403). Do žádné externí AI služby se tedy žádné fotky neodesílají.'
                          : 'In this release, the paid cloud AI feature (Gemini API) is technically disabled in both the client and server (returns HTTP 403). No photos are sent to any external AI service.'}
                    </li>
                    <li>
                      <strong>
                        {isCs ? 'Lidský dohled a omezená přesnost:' : 'Human oversight & limitations:'}
                      </strong>{' '}
                      {isCs
                        ? 'Veškerá skóre kvality, detekce duplicit, rozmazání, zavřených očí i případné AI popisky jsou pouze pomocná automatická doporučení a mohou být nepřesná. Konečné rozhodnutí má vždy uživatel — každou fotku lze před uložením ručně přesunout a originály na disku nejsou nikdy mazány.'
                        : 'All quality scores, duplicate/blur/blink detections, and any future AI captions are strictly assistive recommendations and may contain errors. Users retain full control to override every decision, and source originals are never deleted automatically.'}
                    </li>
                  </ul>
                </section>
              )}

              {/* 4. Storage / Cookies */}
              {showSection('storage') && (
                <section className="space-y-2.5">
                  <h3 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                    {isCs
                      ? '4. Cookies a lokální úložiště prohlížeče (ePrivacy)'
                      : '4. Cookies & Browser Storage (ePrivacy)'}
                  </h3>
                  <p>
                    {isCs
                      ? 'Aplikace nepoužívá žádné analytické, marketingové ani sledovací cookies (žádný Google Analytics, Facebook Pixel apod.). Pro technicky nezbytné zapamatování vašeho nastavení využívá pouze lokální úložiště prohlížeče (localStorage):'
                      : 'This app uses no analytics, advertising, or tracking cookies. For strictly necessary user preferences, it only stores local data inside your browser’s localStorage:'}
                  </p>
                  <ul className="list-disc space-y-1 pl-5 font-mono text-[11px] text-zinc-600 dark:text-zinc-400">
                    <li>lighttable_lang, lighttable_theme, lighttable_mode</li>
                    <li>lighttable_auto_checks_v3, lighttable_auto_check_params</li>
                    <li>lighttable_enhance_options_v2, lighttable_best_picks_v2</li>
                    <li>
                      lighttable_cull_&lt;hash&gt;{' '}
                      <span className="font-sans">
                        (
                        {isCs
                          ? 'hash složky bez ukládání názvů složek/souborů + stavy a rotace'
                          : 'hashed folder ID without plain-text folder/file names + statuses and rotations'}
                        )
                      </span>
                    </li>
                  </ul>

                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-200 bg-zinc-50/70 p-3 dark:border-zinc-800 dark:bg-[#0f1115]">
                    <span className="text-zinc-600 dark:text-zinc-400">
                      {isCs
                        ? `Uložených položek Lighttable v tomto prohlížeči: ${storageCount}`
                        : `Saved Lighttable items in this browser: ${storageCount}`}
                    </span>
                    <button
                      type="button"
                      onClick={handleClearStorage}
                      disabled={storageCount === 0}
                      className="inline-flex min-h-[32px] items-center gap-1.5 rounded-md border border-rose-500/40 bg-rose-50 px-3 py-1 text-xs font-medium text-rose-700 transition-colors hover:bg-rose-100 disabled:opacity-45 dark:bg-rose-950/30 dark:text-rose-300 dark:hover:bg-rose-950/60 cursor-pointer disabled:cursor-default"
                    >
                      {clearedCount !== null && storageCount === 0 ? (
                        <>
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          {isCs ? 'Vymazáno' : 'Cleared'}
                        </>
                      ) : (
                        <>
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          {isCs ? 'Smazat uložená data' : 'Clear saved data'}
                        </>
                      )}
                    </button>
                  </div>
                </section>
              )}

              {/* 5. Terms & Disclaimer */}
              {showSection('terms') && (
                <section className="space-y-2">
                  <h3 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                    {isCs
                      ? '5. Podmínky použití a omezení odpovědnosti'
                      : '5. Terms of Use & Disclaimer'}
                  </h3>
                  <ul className="list-disc space-y-1.5 pl-5">
                    <li>
                      {isCs
                        ? 'Aplikace je poskytována zdarma „tak jak je“ (as is), bez záruky bezchybnosti či nepřetržité dostupnosti.'
                        : 'This app is provided free of charge “as is”, without warranties of error-free or uninterrupted operation.'}
                    </li>
                    <li>
                      {isCs
                        ? 'Před jakýmkoli ručním mazáním souborů (včetně obsahu výstupní složky „To be deleted/“) si vždy ověřte výsledky a udržujte vlastní zálohu originálních fotografií.'
                        : 'Always verify saved outputs and keep your own backup of original photos before manually deleting anything (including files copied into “To be deleted/”).'}
                    </li>
                    <li>
                      {isCs
                        ? 'Autor neodpovídá za případnou ztrátu dat, nesprávnou klasifikaci snímků ani za způsob, jakým uživatel naloží s vyexportovanými kopiemi či popisky.'
                        : 'The author is not liable for data loss, misclassification of images, or how users handle exported copies or generated text.'}
                    </li>
                  </ul>
                </section>
              )}

              {/* 6. Licenses & Copyright */}
              {showSection('licenses') && (
                <section className="space-y-2">
                  <h3 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                    {isCs
                      ? '6. Autorská práva a licence třetích stran'
                      : '6. Copyright & Open-Source Licenses'}
                  </h3>
                  <p>
                    © 2026 Jan Procházka.{' '}
                    {isCs
                      ? 'Aplikace využívá tyto open-source knihovny a modely:'
                      : 'This application uses the following open-source libraries and models:'}
                  </p>
                  <ul className="grid grid-cols-1 gap-1 pl-5 list-disc sm:grid-cols-2 text-zinc-600 dark:text-zinc-400">
                    <li>React & React DOM (MIT)</li>
                    <li>Vite & Tailwind CSS (MIT)</li>
                    <li>TypeScript (Apache-2.0)</li>
                    <li>MediaPipe Tasks Vision (Apache-2.0)</li>
                    <li>exifr (MIT)</li>
                    <li>JSZip (MIT / GPLv3 dual)</li>
                    <li>lucide-react (ISC)</li>
                    <li>@google/genai (Apache-2.0)</li>
                    <li>Express (MIT)</li>
                  </ul>
                </section>
              )}

              {/* 7. Accessibility */}
              {showSection('accessibility') && (
                <section className="space-y-2">
                  <h3 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                    {isCs ? '7. Přístupnost' : '7. Accessibility'}
                  </h3>
                  <p>
                    {isCs
                      ? 'Aplikace podporuje ovládání klávesnicí (např. v náhledu šipky, K/X/U, R, Mezerník, E a Esc), světlý i tmavý kontrastní režim a sémantické ARIA popisky ovládacích prvků i dialogů.'
                      : 'The interface supports keyboard navigation (e.g. arrows, K/X/U, R, Space, E, and Esc in Loupe), light and dark high-contrast modes, and semantic ARIA labels across controls and dialogs.'}
                  </p>
                </section>
              )}

              {/* 8. Changelog */}
              {showSection('changelog') && (
                <section className="space-y-3">
                  <h3 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                    {isCs ? '8. Historie změn (Changelog)' : '8. Changelog'}
                  </h3>
                  <div className="space-y-4">
                    <div className="rounded-lg border border-zinc-200 bg-zinc-50/70 p-3.5 dark:border-zinc-800 dark:bg-[#0f1115]">
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-zinc-200/80 dark:border-zinc-800/80">
                        <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                          v1.0.5
                        </span>
                        <span className="font-mono text-[11px] text-zinc-500">
                          {isCs ? LAST_UPDATED_CS : LAST_UPDATED_EN}
                        </span>
                      </div>
                      <ul className="mt-2 list-disc space-y-1 pl-5">
                        <li>
                          {isCs
                            ? 'Tlačítko „Zpět na hlavní stránku“ (i logo Lighttable) nyní maže veškerou cache předchozích fotek (náhledy v paměti, refs, výběr souborů i uložené stavy složek lighttable_cull_*).'
                            : '“Back to home” (and the Lighttable logo) now clears all previous photo caches (in-memory blob previews, refs, file inputs, and saved lighttable_cull_* folder states).'}
                        </li>
                      </ul>
                    </div>

                    <div className="rounded-lg border border-zinc-200/80 p-3.5 dark:border-zinc-800/80">
                      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-zinc-200/70 dark:border-zinc-800/70">
                        <span className="font-mono text-xs font-medium text-zinc-900 dark:text-zinc-100">
                          v1.0.4
                        </span>
                        <span className="font-mono text-[11px] text-zinc-500">
                          {isCs ? LAST_UPDATED_CS : LAST_UPDATED_EN}
                        </span>
                      </div>
                      <ul className="mt-2 list-disc space-y-1 pl-5">
                        <li>
                          {isCs
                            ? 'Přidány živé stopky a průběžný odhad zbývajícího času (ETA) během exportu upravených fotek + orientační odhad délky před spuštěním.'
                            : 'Added live elapsed timer and remaining ETA during export, plus a rough pre-export duration estimate.'}
                        </li>
                      </ul>
                    </div>

                    <div className="rounded-lg border border-zinc-200/80 p-3.5 dark:border-zinc-800/80">
                      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-zinc-200/70 dark:border-zinc-800/70">
                        <span className="font-mono text-xs font-medium text-zinc-900 dark:text-zinc-100">
                          v1.0.3
                        </span>
                        <span className="font-mono text-[11px] text-zinc-500">
                          {isCs ? LAST_UPDATED_CS : LAST_UPDATED_EN}
                        </span>
                      </div>
                      <ul className="mt-2 list-disc space-y-1 pl-5">
                        <li>
                          {isCs
                            ? 'Všech 8 lokálních automatických kontrol (včetně detekce obličejů/mrknutí, nízkého kontrastu a vysokého ISO) je nově výchozí zapnutých (klíč lighttable_auto_checks_v3).'
                            : 'All 8 local automatic checks (including face/blink detection, low contrast, and high ISO) are now enabled by default (key lighttable_auto_checks_v3).'}
                        </li>
                        <li>
                          {isCs
                            ? 'Aktualizovány GDPR a AI texty tak, aby přesně odpovídaly výchozímu spuštění lokální kontroly obličejů.'
                            : 'Updated GDPR and AI notices to accurately reflect default-on local face detection.'}
                        </li>
                      </ul>
                    </div>

                    <div className="rounded-lg border border-zinc-200/80 p-3.5 dark:border-zinc-800/80">
                      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-zinc-200/70 dark:border-zinc-800/70">
                        <span className="font-mono text-xs font-medium text-zinc-900 dark:text-zinc-100">
                          v1.0.2
                        </span>
                        <span className="font-mono text-[11px] text-zinc-500">
                          {isCs ? LAST_UPDATED_CS : LAST_UPDATED_EN}
                        </span>
                      </div>
                      <ul className="mt-2 list-disc space-y-1 pl-5">
                        <li>
                          {isCs
                            ? 'Rychlejší export: výchozí volba „Ukládat jen upravené / změněné fotky a ostatní přeskočit“ s živým počtem ukládaných a přeskočených souborů.'
                            : 'Faster export: default “Save only enhanced / changed photos and skip the rest” option with live saved/skipped counts.'}
                        </li>
                        <li>
                          {isCs
                            ? 'Nový rozsah úprav „Jen Nejlepsi_vyber (nejrychlejší)“ a rychlé ukládání ZIP bez zbytečné rekomprese (STORE).'
                            : 'New “Best_picks only (fastest)” enhancement scope and fast STORE ZIP packaging.'}
                        </li>
                        <li>
                          {isCs
                            ? 'Viditelný náhled cílové cesty k uloženým fotkám (před i po uložení) s tlačítkem pro kopírování cesty.'
                            : 'Always-visible output location preview before and after saving, with a Copy path button.'}
                        </li>
                        <li>
                          {isCs
                            ? 'Přidána znovupoužitelná šablona LEGAL_FOOTER_SKILL.md pro snadné nasazení právní patičky do dalších aplikací.'
                            : 'Added reusable LEGAL_FOOTER_SKILL.md template for applying the legal footer to other apps.'}
                        </li>
                      </ul>
                    </div>

                    <div className="rounded-lg border border-zinc-200/80 p-3.5 dark:border-zinc-800/80">
                      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-zinc-200/70 dark:border-zinc-800/70">
                        <span className="font-mono text-xs font-medium text-zinc-900 dark:text-zinc-100">
                          v1.0.1
                        </span>
                        <span className="font-mono text-[11px] text-zinc-500">
                          {isCs ? LAST_UPDATED_CS : LAST_UPDATED_EN}
                        </span>
                      </div>
                      <ul className="mt-2 list-disc space-y-1 pl-5">
                        <li>
                          {isCs
                            ? 'GDPR posílení: odstraněno načítání externích Google Fonts (používají se lokální systémové fonty).'
                            : 'GDPR hardening: removed external Google Fonts requests (uses local system fonts).'}
                        </li>
                        <li>
                          {isCs
                            ? 'Lokální kontrola obličejů/mrknutí (MediaPipe) je nově výchozí vypnutá (opt-in), aby se model z CDN stahoval jen na vyžádání uživatele.'
                            : 'Local face/blink detection (MediaPipe) is now opt-in (off by default) so external CDN weights download only on user opt-in.'}
                        </li>
                        <li>
                          {isCs
                            ? 'Klíč složky v localStorage (lighttable_cull_*) se nyní ukládá jako hash bez čitelných názvů složek a souborů.'
                            : 'Folder key in localStorage (lighttable_cull_*) is now stored as a hash without plain-text folder or file names.'}
                        </li>
                        <li>
                          {isCs
                            ? 'Přidáno tlačítko „Zpět na hlavní stránku“ na obrazovce Návrh roztřídění (i kliknutím na logo Lighttable) a zpřesněny úvodní texty o lokálním zpracování.'
                            : 'Added “Back to home” button on the sorting proposal screen (plus clicking the Lighttable wordmark) and clarified local-processing wording.'}
                        </li>
                      </ul>
                    </div>

                    <div className="rounded-lg border border-zinc-200/80 p-3.5 dark:border-zinc-800/80">
                      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-zinc-200/70 dark:border-zinc-800/70">
                        <span className="font-mono text-xs font-medium text-zinc-900 dark:text-zinc-100">
                          v1.0.0
                        </span>
                        <span className="font-mono text-[11px] text-zinc-500">
                          {isCs ? LAST_UPDATED_CS : LAST_UPDATED_EN}
                        </span>
                      </div>
                      <ul className="mt-2 list-disc space-y-1 pl-5">
                        <li>
                          {isCs
                            ? 'Výchozí počet vybraných nejlepších fotek zvýšen na 10 (volitelně 5 / 10 / 15 / 20 nebo %).'
                            : 'Default best-picks count increased to 10 (selectable 5 / 10 / 15 / 20 or %).'}
                        </li>
                        <li>
                          {isCs
                            ? 'Bezpečná složka „To be deleted/“: originály na disku se nikdy nemažou; kopie originálů vybraných nejlepších snímků se ukládají do této výstupní složky až po úspěšném uložení jejich vylepšených kopií.'
                            : 'Safe “To be deleted/” folder: source originals are never deleted; untouched originals of selected best picks are copied there only after their enhanced copies are saved.'}
                        </li>
                        <li>
                          {isCs
                            ? 'Lehké oživení barev (Vibrance) je nově výchozí zapnuté.'
                            : 'Subtle color boost (Vibrance) is now enabled by default.'}
                        </li>
                        <li>
                          {isCs
                            ? 'Porovnání histogramu a metrik (jas, kontrast, sytost, ostrost, černé a bílé ořezy) pro oba stavy Před a Po v náhledu Loupe.'
                            : 'Before & After histograms and metric deltas (brightness, contrast, saturation, sharpness, shadow/highlight clipping) inside Loupe.'}
                        </li>
                        <li>
                          {isCs
                            ? 'Přidána patička s informacemi o autorovi (Jan Procházka), GDPR, EU AI Act, úložišti prohlížeče (včetně tlačítka pro vymazání), podmínkách použití, licencích, přístupnosti a changelogu.'
                            : 'Added footer and modal covering author info (Jan Procházka), GDPR, EU AI Act, browser storage (with clear button), terms, licenses, accessibility, and changelog.'}
                        </li>
                        <li>
                          {isCs
                            ? 'Placená AI část (Gemini API) je ve veřejném vydání technicky vypnuta na klientovi i serveru (HTTP 403).'
                            : 'Paid AI feature (Gemini API) locked off in both client and server (HTTP 403) for release.'}
                        </li>
                      </ul>
                    </div>

                    <div className="rounded-lg border border-zinc-200/80 p-3.5 dark:border-zinc-800/80">
                      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-zinc-200/70 dark:border-zinc-800/70">
                        <span className="font-mono text-xs font-medium text-zinc-900 dark:text-zinc-100">
                          v0.9.0
                        </span>
                        <span className="font-mono text-[11px] text-zinc-500">
                          {isCs ? 'Prosinec 2026' : 'December 2026'}
                        </span>
                      </div>
                      <ul className="mt-2 list-disc space-y-1 pl-5 text-zinc-600 dark:text-zinc-400">
                        <li>
                          {isCs
                            ? 'Porovnání Před / Po v Loupe: režimy Originál, Vylepšeno, Vedle sebe a interaktivní Posuvník (klávesa E).'
                            : 'Loupe Before/After modes: Original, Enhanced, Side by side, and interactive draggable Slider (key E).'}
                        </li>
                        <li>
                          {isCs
                            ? 'Lokální různorodý výběr nejlepších snímků (dHash + histogram + čas série + MMR) 100 % zdarma.'
                            : '100% free local diverse best-picks selection (dHash + histogram + burst proximity + MMR).'}
                        </li>
                        <li>
                          {isCs
                            ? 'Oprava nasazení na GitHub Pages (relativní cesta base: ./, statické importy obrázků, Bun workflow).'
                            : 'Fixed GitHub Pages static build & workflow (base: ./, ES image imports, Bun CI).'}
                        </li>
                      </ul>
                    </div>

                    <div className="rounded-lg border border-zinc-200/80 p-3.5 dark:border-zinc-800/80">
                      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-zinc-200/70 dark:border-zinc-800/70">
                        <span className="font-mono text-xs font-medium text-zinc-900 dark:text-zinc-100">
                          v0.8.0
                        </span>
                        <span className="font-mono text-[11px] text-zinc-500">
                          {isCs ? 'Prosinec 2026' : 'December 2026'}
                        </span>
                      </div>
                      <ul className="mt-2 list-disc space-y-1 pl-5 text-zinc-600 dark:text-zinc-400">
                        <li>
                          {isCs
                            ? 'Lokální kontrola obličejů, úsměvu a mrknutí přes MediaPipe Face Landmarker v prohlížeči.'
                            : 'In-browser face, smile, and closed-eye detection via MediaPipe Face Landmarker.'}
                        </li>
                        <li>
                          {isCs
                            ? 'Automatické třídění (duplicity SHA-256, podobné série, rozmazání, expozice, screenshoty, malé fotky, RAW), export do nové složky / ZIP + CSV/JSON protokol.'
                            : 'Automated culling (SHA-256 duplicates, similar bursts, blur, exposure, screenshots, small images, RAW), export to folder / ZIP + CSV/JSON audit logs.'}
                        </li>
                        <li>
                          {isCs
                            ? 'Jasné oddělení funkcí Zdarma · lokálně vs. Placená · Gemini API a export popisků (AI_popisky.csv/.txt).'
                            : 'Clear separation between Free · local vs. Paid · Gemini API features and AI captions export.'}
                        </li>
                      </ul>
                    </div>
                  </div>
                </section>
              )}
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between gap-3 border-t border-zinc-200 bg-zinc-50/70 px-6 py-3 dark:border-zinc-800 dark:bg-[#0f1115]">
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                {isCs
                  ? 'Informativní přehled — nenahrazuje individuální právní poradenství.'
                  : 'Informational overview — does not constitute formal legal advice.'}
              </p>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="min-h-[34px] rounded-lg bg-zinc-900 px-4 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white cursor-pointer"
              >
                {isCs ? 'Zavřít' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
