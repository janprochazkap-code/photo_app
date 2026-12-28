import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { CollectionFilter, ExportConfig, PhotoStatus } from './types';

export type Language = 'cs' | 'en';

export const LANG_STORAGE_KEY = 'lighttable_lang';

export function getLocaleTag(lang: Language): string {
  return lang === 'cs' ? 'cs-CZ' : 'en-US';
}

export function pluralPhotos(count: number, lang: Language): string {
  if (lang === 'en') return `${count} ${count === 1 ? 'photo' : 'photos'}`;
  if (count === 1) return '1 fotka';
  if (count >= 2 && count <= 4) return `${count} fotky`;
  return `${count} fotek`;
}

export function pluralFiles(count: number, lang: Language): string {
  if (lang === 'en') return `${count} ${count === 1 ? 'file' : 'files'}`;
  if (count === 1) return '1 soubor';
  if (count >= 2 && count <= 4) return `${count} soubory`;
  return `${count} souborů`;
}

export function pluralGroups(count: number, lang: Language): string {
  if (lang === 'en') return `${count} ${count === 1 ? 'group' : 'groups'}`;
  if (count === 1) return '1 skupina';
  if (count >= 2 && count <= 4) return `${count} skupiny`;
  return `${count} skupin`;
}

export function pluralExactGroups(count: number, lang: Language): string {
  if (lang === 'en') return `${count} exact ${count === 1 ? 'group' : 'groups'}`;
  if (count === 1) return '1 přesná skupina';
  if (count >= 2 && count <= 4) return `${count} přesné skupiny`;
  return `${count} přesných skupin`;
}

export function pluralSimilarGroups(count: number, lang: Language): string {
  if (lang === 'en') return `${count} visually similar ${count === 1 ? 'group' : 'groups'}`;
  if (count === 1) return '1 podobná skupina';
  if (count >= 2 && count <= 4) return `${count} podobné skupiny`;
  return `${count} podobných skupin`;
}

export function pluralIdenticalFiles(count: number, lang: Language): string {
  if (lang === 'en') return `${count} identical files`;
  if (count >= 2 && count <= 4) return `${count} shodné soubory`;
  return `${count} shodných souborů`;
}

export function pluralSimilarShots(count: number, lang: Language): string {
  if (lang === 'en') return `${count} similar shots`;
  if (count >= 2 && count <= 4) return `${count} podobné snímky`;
  return `${count} podobných snímků`;
}

interface Translations {
  documentTitle: string;
  nav: {
    library: string;
    duplicates: string;
    table: string;
    export: string;
    openFolder: string;
    simpleMode: string;
    expertMode: string;
    daylight: string;
    darkroom: string;
    switchToLight: string;
    switchToDark: string;
    language: string;
  };
  autonomous: {
    step1Label: string;
    step2Label: string;
    step3Label: string;
    headline: string;
    lead: string;
    pickFolderBtn: string;
    readOnlyNote: string;
    dropNote: string;
    iframeWriteNote: string;
    scanningTitle: (folder: string) => string;
    scanningSubtitle: string;
    scanningProgress: (done: number, total: number) => string;
    skipToPreview: string;
    summaryTitle: (folder: string) => string;
    summarySubtitle: (count: number, size: string) => string;
    redundantHint: (size: string) => string;
    groupByMonth: string;
    includeAuditLog: string;
    saveToNewFolder: string;
    downloadZip: string;
    openExpert: string;
    checkAnotherFolder: string;
    writingProgress: (done: number, total: number) => string;
    sameFolderNotice: string;
    bucketTitles: Record<'keep' | 'duplicate' | 'similar' | 'blurry' | 'unsupported', string>;
    bucketDescs: Record<'keep' | 'duplicate' | 'similar' | 'blurry' | 'unsupported', string>;
    emptyBucket: string;
    moveToLabel: string;
    resetOverride: string;
    doneTitle: string;
    doneSubtitle: (folderName: string, count: number) => string;
    doneZipSubtitle: (zipName: string, count: number) => string;
    doneOriginalsSafe: string;
    doneLogNote: string;
    openExpertAfterDone: string;
    cap1Title: string;
    cap1Desc: string;
    cap2Title: string;
    cap2Desc: string;
    cap3Title: string;
    cap3Desc: string;
  };
  welcome: {
    kicker: string;
    headline: string;
    lead: string;
    chooseFolder: string;
    selectPhotos: string;
    dropHint: string;
    iframeHint: string;
    dirPickerHint: string;
    fallbackHint: string;
    heroAlt: string;
    heroFallbackTitle: string;
    cap1Title: string;
    cap1Desc: string;
    cap2Title: string;
    cap2Desc: string;
    cap3Title: string;
    cap3Desc: string;
  };
  sidebar: {
    closeSidebar: string;
    checkNew: string;
    checking: string;
    autoCheck: string;
    loadUpdated: string;
    analyzing: string;
    librarySection: string;
    subfolders: string;
    cameras: string;
    fileTypes: string;
    months: string;
    clearFilters: string;
    collections: Record<CollectionFilter, string>;
  };
  toolbar: {
    openFilters: string;
    searchPlaceholder: string;
    shown: (count: number) => string;
    sortLabel: string;
    sortOptions: {
      newest: string;
      oldest: string;
      nameAsc: string;
      nameDesc: string;
      largest: string;
      resolution: string;
      sharpest: string;
      softest: string;
    };
    densityLabel: string;
    compactGrid: string;
    mediumGrid: string;
    largeGrid: string;
    selectedCount: (count: number) => string;
    keep: string;
    reject: string;
    rotate: string;
    export: string;
    clear: string;
    folderAndFilters: string;
  };
  grid: {
    emptyTitle: string;
    emptyDesc: string;
    showAll: string;
    inspect: (name: string) => string;
    inspectMeta: (name: string) => string;
    decodeError: string;
    previewUnsupported: string;
    select: (name: string) => string;
    deselect: (name: string) => string;
    rotateTitle: string;
    rotateAria: (name: string) => string;
    keepTitle: string;
    rejectTitle: string;
    keepAria: (name: string) => string;
    rejectAria: (name: string) => string;
    keep: string;
    reject: string;
    statusKeep: string;
    statusReject: string;
    flagNew: string;
    flagDuplicate: string;
    flagSimilar: string;
    flagSoft: string;
  };
  table: {
    emptyTitle: string;
    emptyDesc: string;
    selectAll: string;
    selectAria: (name: string) => string;
    file: string;
    folder: string;
    date: string;
    dimensions: string;
    size: string;
    sharpness: string;
    cameraFlags: string;
    decision: string;
    flagNew: string;
    flagDuplicate: string;
    flagSimilar: string;
    flagNoPreview: string;
    keepAria: (name: string) => string;
    rejectAria: (name: string) => string;
    asc: string;
    desc: string;
  };
  duplicates: {
    title: string;
    exactCount: (count: number) => string;
    redundant: (size: string) => string;
    similarCount: (count: number) => string;
    stillScanning: (count: number) => string;
    tabExact: (count: number) => string;
    tabSimilar: (count: number) => string;
    markExtraRejected: string;
    emptyExactTitle: string;
    emptySimilarTitle: string;
    emptyScanningDesc: string;
    emptyExactDesc: string;
    emptySimilarDesc: string;
    groupHeading: (index: number, count: number, mode: 'exact' | 'similar') => string;
    totalSize: (size: string) => string;
    potentialSavings: (size: string) => string;
    keepNewest: string;
    keepSharpest: string;
    keepLargest: string;
    keep: string;
    reject: string;
  };
  loupe: {
    dialogLabel: (name: string) => string;
    rotateTitle: string;
    rotateAria: string;
    zoomTitle: string;
    zoomIn: string;
    zoomOut: string;
    hideInspector: string;
    showInspector: string;
    closeAria: string;
    decodeError: string;
    previewUnsupported: string;
    unsupportedHint: string;
    prevAria: string;
    nextAria: string;
    keepBtn: string;
    rejectBtn: string;
    clearBtn: string;
    shortcutsHint: string;
    histogram: string;
    histogramAria: string;
    blackClip: (pct: number) => string;
    whiteClip: (pct: number) => string;
    fileSection: string;
    path: string;
    size: string;
    dimensions: string;
    captured: string;
    rotation: string;
    cameraSection: string;
    qualitySection: string;
    sharpness: string;
    brightness: string;
    paletteSection: string;
    matchingCopies: (count: number) => string;
  };
  exportView: {
    title: string;
    subtitle: string;
    scopeLegend: string;
    scopeKeep: (count: number) => string;
    scopeSelected: (count: number) => string;
    scopeVisible: (count: number) => string;
    scopeAll: (count: number) => string;
    patternLabel: string;
    presets: Array<{ label: string; value: string }>;
    tokensLabel: string;
    prefixLabel: string;
    startNumberLabel: string;
    lowercaseLabel: string;
    formatLabel: string;
    formats: Record<ExportConfig['format'], string>;
    maxEdgeLabel: string;
    edgeOriginal: string;
    edge4k: string;
    edge2048: string;
    edge1600: string;
    edge1200: string;
    edge800: string;
    qualityLabel: string;
    preserveSubfolders: string;
    includeCsv: string;
    exifNotice: string;
    previewTitle: string;
    previewSummary: (count: number, size: string) => string;
    emptyScope: string;
    colOriginal: string;
    colExported: string;
    rotatedTag: string;
    moreFiles: (count: number) => string;
    downloadZip: string;
    saveSubfolder: string;
    exportCsv: string;
    starting: string;
    requestingWrite: string;
    errorFallbackExport: string;
    errorFallbackWrite: string;
    exportedZipToast: (count: number) => string;
    savedSubfolderToast: (count: number, subfolder: string) => string;
    csvToast: (count: number) => string;
  };
  sharpness: {
    sharp: string;
    fair: string;
    soft: string;
  };
  statusLabels: Record<PhotoStatus, string>;
  dropOverlay: {
    title: string;
    subtitle: string;
  };
  toasts: {
    noSupportedImages: string;
    loaded: (count: number, folder: string) => string;
    updatedAdded: (count: number) => string;
    updatedRemoved: (count: number) => string;
    folderUpdated: (summary: string) => string;
    noChanges: string;
    rescanError: (message?: string) => string;
    dropError: string;
    markedBatch: (count: number, status: PhotoStatus) => string;
  };
  unknownDate: string;
  defaultFolderNames: {
    selected: string;
    dropped: string;
  };
}

const cs: Translations = {
  documentTitle: 'Lighttable — Lokální prohlížeč fotek',
  nav: {
    library: 'Knihovna',
    duplicates: 'Duplicity',
    table: 'Tabulka',
    export: 'Export',
    openFolder: 'Vybrat složku',
    simpleMode: 'Jednoduchý',
    expertMode: 'Expertní',
    daylight: 'Světlý',
    darkroom: 'Tmavý',
    switchToLight: 'Světlý režim',
    switchToDark: 'Tmavý režim',
    language: 'Jazyk',
  },
  autonomous: {
    step1Label: '1. Výběr složky',
    step2Label: '2. Automatická kontrola',
    step3Label: '3. Návrh a uložení',
    headline: 'Roztřiďte složku s fotkami bezpečně a bez zbytečné práce',
    lead: 'Vyberte složku na počítači. Aplikace ji otevře jen pro čtení, sama vyhledá duplicity, podobné série i rozmazané snímky a jedním kliknutím uloží přehledně roztříděné kopie do nové složky.',
    pickFolderBtn: 'Vybrat složku na PC',
    readOnlyNote: '100% lokální běh · Zdrojová složka je jen pro čtení · Žádné mazání originálů',
    dropNote: 'Složku můžete také přetáhnout přímo do tohoto okna.',
    iframeWriteNote:
      'Ve vloženém okně náhledu prohlížeč omezuje přímý zápis na disk – výsledek si stáhnete jako přehledně roztříděný ZIP. V samostatné kartě Chrome nebo Edge se uloží přímo do nové složky.',
    scanningTitle: (folder) => `Kontroluji složku ${folder}`,
    scanningSubtitle:
      'Analýza probíhá čistě v paměti prohlížeče. Původní soubory na disku zůstávají nedotčené.',
    scanningProgress: (done, total) => `Zkontrolováno ${done} z ${total}`,
    skipToPreview: 'Zobrazit předběžný návrh',
    summaryTitle: (folder) => `Návrh roztřídění: ${folder}`,
    summarySubtitle: (count, size) => `Zdroj obsahuje ${pluralPhotos(count, 'cs')} (${size}).`,
    redundantHint: (size) => `Přesné duplicity zabírají navíc ${size}.`,
    groupByMonth: 'Členit Ponechane podle roku a měsíce (např. 2026-08/)',
    includeAuditLog: 'Přiložit protokol změn (CSV a JSON)',
    saveToNewFolder: 'Uložit výsledek do nové složky',
    downloadZip: 'Stáhnout jako ZIP',
    openExpert: 'Otevřít expertní režim',
    checkAnotherFolder: 'Zkontrolovat jinou složku',
    writingProgress: (done, total) => `Ukládám kopie: ${done} / ${total}`,
    sameFolderNotice:
      'Vybrali jste stejnou složku jako zdroj – pro bezpečnost uvnitř ní vytvořím novou oddělenou podsložku s výsledkem.',
    bucketTitles: {
      keep: 'Ponechane',
      duplicate: 'Duplicity',
      similar: 'Podobne_k_prohlidce',
      blurry: 'Neostre',
      unsupported: 'RAW_bez_nahledu',
    },
    bucketDescs: {
      keep: 'Originální a ostré snímky bez zjištěných problémů',
      duplicate: 'Bytově shodné kopie (SHA-256) – po jedné kopii zůstává v Ponechane',
      similar: 'Vizuálně podobné snímky ze sérií pro rychlou lidskou kontrolu',
      blurry: 'Výrazně neostré snímky pod konzervativním prahem ostrosti',
      unsupported: 'RAW / HEIC / nepodporované formáty bez náhledu v prohlížeči',
    },
    emptyBucket: 'V této složce nebudou žádné soubory.',
    moveToLabel: 'Přesunout do',
    resetOverride: 'Vrátit návrh',
    doneTitle: 'Výsledek byl bezpečně uložen',
    doneSubtitle: (folderName, count) =>
      `Do nové složky ${folderName} bylo zkopírováno ${pluralFiles(count, 'cs')}.`,
    doneZipSubtitle: (zipName, count) =>
      `Byl stažen archiv ${zipName} obsahující ${pluralFiles(count, 'cs')}.`,
    doneOriginalsSafe: 'Vaše původní složka zůstala zcela beze změny.',
    doneLogNote: 'Uvnitř složky najdete také soubory protokol_zmen.csv a protokol_zmen.json s důvodem zařazení každé fotky.',
    openExpertAfterDone: 'Prohlédnout v expertním režimu',
    cap1Title: '01. Zdroj jen pro čtení',
    cap1Desc:
      'Vybranou složku prohlížeč otevře s oprávněním pouze pro čtení. Aplikace nemůže žádný originál přepsat ani smazat.',
    cap2Title: '02. Automatický návrh',
    cap2Desc:
      'Rozpozná přesné duplicity, podobné série, rozmazané snímky i RAW soubory a u každé fotky jasně zdůvodní své doporučení.',
    cap3Title: '03. Nová výstupní složka + protokol',
    cap3Desc:
      'Jedním kliknutím zapíše roztříděné kopie do nové složky spolu s CSV a JSON protokolem všech provedených rozhodnutí.',
  },
  welcome: {
    kicker: 'Lokální pracovní plocha · Originály zůstávají beze změny',
    headline: 'Zkontrolujte a roztřiďte lokální složku s fotkami',
    lead: 'Vyberte složku s kopiemi fotek a prohlížejte je na jednom místě. Vše běží lokálně v prohlížeči – žádné soubory se nikam nenahrávají a původní snímky se nikdy nepřepisují ani nemažou.',
    chooseFolder: 'Vybrat složku',
    selectPhotos: 'Vybrat fotky',
    dropHint: 'Složku můžete také přetáhnout kamkoli do okna prohlížeče.',
    iframeHint:
      'Vložený náhled omezuje přímé sledování složky; pokud aplikaci otevřete v samostatné kartě Chrome nebo Edge, získáte kontrolu nových fotek jedním kliknutím a ukládání kopií přímo na disk.',
    dirPickerHint:
      'V prohlížečích Chrome a Edge můžete stejnou složku průběžně kontrolovat kvůli novým fotkám a ukládat zpracované kopie do podsložky.',
    fallbackHint:
      'Tento prohlížeč používá standardní nahrání složky; exportované fotky se stáhnou jako ZIP archiv.',
    heroAlt:
      'Pohled shora na 35mm kontaktní archy a diapozitivy uspořádané na matně tmavém fotografickém prosvětlovacím stole se skleněnou lupou',
    heroFallbackTitle: 'Lokální prosvětlovací stůl na fotky',
    cap1Title: '01. Detekce duplicit a sérií',
    cap1Desc:
      'Najde bytově shodné kopie pomocí SHA-256 a seskupí vizuálně podobné snímky, abyste je mohli porovnat vedle sebe a ponechat nejostřejší nebo největší verzi.',
    cap2Title: '02. Ostrost a EXIF metadata',
    cap2Desc:
      'Načte fotoaparát, objektiv, datum pořízení, clonu, čas závěrky a ISO a lokálně spočítá ostrost, přepaly/podpaly, histogram i paletu barev.',
    cap3Title: '03. Bezpečné přejmenování a export',
    cap3Desc:
      'Označujte snímky Ponechat nebo Vyřadit klávesovými zkratkami, přejmenujte je podle šablony s živým náhledem, zmenšete či převeďte formát a exportujte jako ZIP, CSV nebo podsložku.',
  },
  sidebar: {
    closeSidebar: 'Zavřít postranní panel',
    checkNew: 'Zkontrolovat nové fotky',
    checking: 'Kontroluji složku…',
    autoCheck: 'Automatická kontrola (10 s)',
    loadUpdated: 'Načíst aktualizovanou složku',
    analyzing: 'Lokální analýza',
    librarySection: 'Knihovna',
    subfolders: 'Podsložky',
    cameras: 'Fotoaparáty',
    fileTypes: 'Typy souborů',
    months: 'Měsíce',
    clearFilters: 'Zrušit aktivní filtry',
    collections: {
      all: 'Všechny fotky',
      new: 'Nové při kontrole',
      unreviewed: 'Neprohlédnuté',
      keep: 'Ponechané',
      reject: 'Vyřazené',
      exact_duplicates: 'Přesné duplicity',
      similar: 'Podobné skupiny',
      soft: 'Neostré / rozmazané',
      low_res: 'Malé (< 1 MP)',
      unsupported: 'RAW / bez náhledu',
    },
  },
  toolbar: {
    openFilters: 'Otevřít filtry',
    searchPlaceholder: 'Filtrovat podle názvu, fotoaparátu, složky…',
    shown: (count) => `Zobrazeno: ${count}`,
    sortLabel: 'Řazení fotek',
    sortOptions: {
      newest: 'Nejnovější',
      oldest: 'Nejstarší',
      nameAsc: 'Název A–Z',
      nameDesc: 'Název Z–A',
      largest: 'Největší soubor',
      resolution: 'Nejvyšší rozlišení',
      sharpest: 'Nejostřejší',
      softest: 'Nejméně ostré',
    },
    densityLabel: 'Velikost mřížky',
    compactGrid: 'Kompaktní mřížka',
    mediumGrid: 'Střední mřížka',
    largeGrid: 'Velká mřížka',
    selectedCount: (count) => `Vybráno: ${count}`,
    keep: 'Ponechat',
    reject: 'Vyřadit',
    rotate: 'Otočit',
    export: 'Export',
    clear: 'Zrušit',
    folderAndFilters: 'Složka a filtry',
  },
  grid: {
    emptyTitle: 'Tomuto filtru neodpovídají žádné fotky',
    emptyDesc: 'Upravte hledaný výraz nebo v postranním panelu vyberte jinou kategorii.',
    showAll: 'Zobrazit všechny fotky',
    inspect: (name) => `Zobrazit detail ${name}`,
    inspectMeta: (name) => `Zobrazit metadata ${name}`,
    decodeError: 'Chyba načtení',
    previewUnsupported: 'Náhled není podporován',
    select: (name) => `Vybrat ${name}`,
    deselect: (name) => `Zrušit výběr ${name}`,
    rotateTitle: 'Otočit o 90° po směru hodinových ručiček',
    rotateAria: (name) => `Otočit ${name}`,
    keepTitle: 'Ponechat (K)',
    rejectTitle: 'Vyřadit (X)',
    keepAria: (name) => `Ponechat ${name}`,
    rejectAria: (name) => `Vyřadit ${name}`,
    keep: 'Ponechat',
    reject: 'Vyřadit',
    statusKeep: 'Ponecháno',
    statusReject: 'Vyřazeno',
    flagNew: 'Nová',
    flagDuplicate: 'Duplicita',
    flagSimilar: 'Podobná',
    flagSoft: 'Neostrá',
  },
  table: {
    emptyTitle: 'Žádné fotky k zobrazení',
    emptyDesc: 'Zkuste zrušit vyhledávání nebo přepnout na jinou kategorii.',
    selectAll: 'Vybrat všechny zobrazené fotky',
    selectAria: (name) => `Vybrat ${name}`,
    file: 'Soubor',
    folder: 'Složka',
    date: 'Datum',
    dimensions: 'Rozměry',
    size: 'Velikost',
    sharpness: 'Ostrost',
    cameraFlags: 'Fotoaparát / Štítky',
    decision: 'Rozhodnutí',
    flagNew: 'Nová',
    flagDuplicate: 'Duplicita',
    flagSimilar: 'Podobná',
    flagNoPreview: 'Bez náhledu',
    keepAria: (name) => `Ponechat ${name}`,
    rejectAria: (name) => `Vyřadit ${name}`,
    asc: 'vzestupně',
    desc: 'sestupně',
  },
  duplicates: {
    title: 'Kontrola duplicit a sérií',
    exactCount: (count) => pluralExactGroups(count, 'cs'),
    redundant: (size) => `${size} navíc`,
    similarCount: (count) => pluralSimilarGroups(count, 'cs'),
    stillScanning: (count) => `ještě analyzuji: ${count}`,
    tabExact: (count) => `Přesné kopie (${count})`,
    tabSimilar: (count) => `Vizuálně podobné (${count})`,
    markExtraRejected: 'Označit nadbytečné jako vyřazené',
    emptyExactTitle: 'Žádné přesné duplicity nebyly nalezeny',
    emptySimilarTitle: 'Žádné podobné skupiny nebyly nalezeny',
    emptyScanningDesc:
      'Stále počítám otisky a porovnávám snímky lokálně. Skupiny se zobrazí automaticky po dokončení.',
    emptyExactDesc: 'Každý zkontrolovaný soubor ve složce má jedinečný otisk SHA-256.',
    emptySimilarDesc:
      'Žádné podobné snímky, série ani zmenšené kopie nepřekročily práh vizuální podobnosti.',
    groupHeading: (index, count, mode) =>
      `Skupina ${index} · ${
        mode === 'exact' ? pluralIdenticalFiles(count, 'cs') : pluralSimilarShots(count, 'cs')
      }`,
    totalSize: (size) => `Celkem ${size}`,
    potentialSavings: (size) => `Možná úspora ${size}`,
    keepNewest: 'Ponechat nejnovější, ostatní vyřadit',
    keepSharpest: 'Ponechat nejostřejší',
    keepLargest: 'Ponechat největší',
    keep: 'Ponechat',
    reject: 'Vyřadit',
  },
  loupe: {
    dialogLabel: (name) => `Detail ${name}`,
    rotateTitle: 'Otočit o 90° (R)',
    rotateAria: 'Otočit po směru hodinových ručiček',
    zoomTitle: 'Přepnout přiblížení (Mezerník)',
    zoomIn: 'Přiblížit obrázek',
    zoomOut: 'Přizpůsobit oknu',
    hideInspector: 'Skrýt panel informací',
    showInspector: 'Zobrazit panel informací',
    closeAria: 'Zavřít náhled (Esc)',
    decodeError: 'Náhled obrázku se nepodařilo dekódovat',
    previewUnsupported: 'Prohlížeč tento formát nezobrazí',
    unsupportedHint: 'Metadata souboru a kontrola přesných duplicit SHA-256 jsou dostupné v panelu.',
    prevAria: 'Předchozí fotka',
    nextAria: 'Další fotka',
    keepBtn: 'Ponechat (K)',
    rejectBtn: 'Vyřadit (X)',
    clearBtn: 'Zrušit (U)',
    shortcutsHint: '←/→ posun · Mezerník zoom · R otočit · Esc zavřít',
    histogram: 'Histogram',
    histogramAria: 'Histogram RGB a jasu',
    blackClip: (pct) => `Černé ořezy ${pct}%`,
    whiteClip: (pct) => `Bílé ořezy ${pct}%`,
    fileSection: 'Soubor',
    path: 'Cesta',
    size: 'Velikost',
    dimensions: 'Rozměry',
    captured: 'Pořízeno',
    rotation: 'Otočení',
    cameraSection: 'Fotoaparát a expozice',
    qualitySection: 'Kvalita snímku',
    sharpness: 'Ostrost',
    brightness: 'Jas',
    paletteSection: 'Barevná paleta',
    matchingCopies: (count) => `Odpovídající kopie (${count})`,
  },
  exportView: {
    title: 'Hromadné zpracování a export kopií',
    subtitle:
      'Původní soubory zůstávají nedotčené. Export vytvoří přejmenované, zmenšené nebo převedené kopie lokálně v prohlížeči.',
    scopeLegend: 'Fotky k zahrnutí',
    scopeKeep: (count) => `Ponechané (${count})`,
    scopeSelected: (count) => `Vybrané (${count})`,
    scopeVisible: (count) => `Aktuální filtr (${count})`,
    scopeAll: (count) => `Vše (${count})`,
    patternLabel: 'Šablona názvu souboru',
    presets: [
      { label: 'Původní název', value: '{orig}' },
      { label: 'Datum + pořadí', value: '{date}_{index}' },
      { label: 'Předpona + pořadí', value: '{prefix}_{index}' },
      { label: 'Datum + původní', value: '{date}_{orig}' },
      { label: 'Složka + pořadí', value: '{folder}_{index}' },
    ],
    tokensLabel: 'Značky',
    prefixLabel: 'Předpona',
    startNumberLabel: 'Počáteční číslo',
    lowercaseLabel: 'Převést názvy na malá písmena',
    formatLabel: 'Formát',
    formats: {
      original: 'Zachovat původní',
      'image/jpeg': 'Převést na JPEG',
      'image/webp': 'Převést na WebP',
      'image/png': 'Převést na PNG',
    },
    maxEdgeLabel: 'Delší strana max.',
    edgeOriginal: 'Původní rozměry',
    edge4k: '3840 px (4K)',
    edge2048: '2048 px (Velký web)',
    edge1600: '1600 px (Standard)',
    edge1200: '1200 px (Sdílení)',
    edge800: '800 px (Náhled)',
    qualityLabel: 'Kvalita komprese',
    preserveSubfolders: 'Zachovat strukturu podsložek',
    includeCsv: 'Přiložit CSV přehled metadat',
    exifNotice:
      'Při změně velikosti nebo formátu se obrázky překreslují přes canvas, čímž se z exportovaných kopií odstraní vložená EXIF metadata. Originální soubory zůstávají beze změny.',
    previewTitle: 'Náhled výstupu',
    previewSummary: (count, size) => `${pluralFiles(count, 'cs')} · Zdroj ${size}`,
    emptyScope:
      'V tomto rozsahu nejsou žádné fotky. Změňte výběr vlevo nebo označte fotky v knihovně.',
    colOriginal: 'Původní',
    colExported: 'Exportovaná kopie',
    rotatedTag: '(otočeno)',
    moreFiles: (count) => `+ ${pluralFiles(count, 'cs')} navíc`,
    downloadZip: 'Stáhnout ZIP',
    saveSubfolder: 'Uložit do podsložky',
    exportCsv: 'Exportovat CSV přehled',
    starting: 'Spouštím…',
    requestingWrite: 'Žádám o oprávnění k zápisu…',
    errorFallbackExport: 'Export se nezdařil.',
    errorFallbackWrite: 'Kopie se nepodařilo uložit na disk.',
    exportedZipToast: (count) => `Exportováno do ZIP archivu: ${pluralPhotos(count, 'cs')}.`,
    savedSubfolderToast: (count, subfolder) =>
      `Uloženo do podsložky ${subfolder} (${pluralPhotos(count, 'cs')}).`,
    csvToast: (count) => `Stažen CSV přehled metadat (${pluralPhotos(count, 'cs')}).`,
  },
  sharpness: {
    sharp: 'Ostrá',
    fair: 'Střední',
    soft: 'Neostrá',
  },
  statusLabels: {
    keep: 'ponecháno',
    reject: 'vyřazeno',
    unreviewed: 'neprohlédnuto',
  },
  dropOverlay: {
    title: 'Pusťte složku pro otevření',
    subtitle: 'Fotky zůstávají lokálně ve vašem prohlížeči.',
  },
  toasts: {
    noSupportedImages: 'Ve výběru nebyly nalezeny žádné podporované obrázky.',
    loaded: (count, folder) => `Ze složky ${folder} načteno: ${pluralPhotos(count, 'cs')}.`,
    updatedAdded: (count) => `nové: ${count}`,
    updatedRemoved: (count) => `odebrané: ${count}`,
    folderUpdated: (summary) => `Složka aktualizována (${summary}).`,
    noChanges: 'Složka zkontrolována — žádné nové ani odebrané fotky.',
    rescanError: (message) =>
      message
        ? `Složku se nepodařilo znovu zkontrolovat: ${message}`
        : 'Složku se nepodařilo znovu zkontrolovat.',
    dropError: 'Přetaženou složku se nepodařilo načíst.',
    markedBatch: (count, status) =>
      status === 'keep'
        ? `Označeno jako ponechané: ${pluralPhotos(count, 'cs')}.`
        : status === 'reject'
          ? `Označeno jako vyřazené: ${pluralPhotos(count, 'cs')}.`
          : `Vráceno do neprohlédnutých: ${pluralPhotos(count, 'cs')}.`,
  },
  unknownDate: 'Neznámé datum',
  defaultFolderNames: {
    selected: 'Vybrané fotky',
    dropped: 'Přetažené fotky',
  },
};

const en: Translations = {
  documentTitle: 'Lighttable — Local Photo Folder Inspector',
  nav: {
    library: 'Library',
    duplicates: 'Duplicates',
    table: 'Table',
    export: 'Export',
    openFolder: 'Open Folder',
    simpleMode: 'Simple',
    expertMode: 'Expert',
    daylight: 'Daylight',
    darkroom: 'Darkroom',
    switchToLight: 'Daylight surface',
    switchToDark: 'Darkroom surface',
    language: 'Language',
  },
  autonomous: {
    step1Label: '1. Select folder',
    step2Label: '2. Automatic check',
    step3Label: '3. Review & save',
    headline: 'Organize a photo folder safely with minimal effort',
    lead: 'Pick a folder on your PC. The app opens it strictly read-only, finds duplicates, burst shots, and blurry photos automatically, and saves organized copies to a new folder in one click.',
    pickFolderBtn: 'Choose Folder on PC',
    readOnlyNote: '100% local · Source folder is read-only · Originals are never deleted',
    dropNote: 'You can also drag and drop a folder directly onto this window.',
    iframeWriteNote:
      'Embedded previews limit direct disk writing—results download as an organized ZIP. Opening in its own Chrome or Edge tab saves directly to a new folder.',
    scanningTitle: (folder) => `Checking folder ${folder}`,
    scanningSubtitle:
      'Analysis runs entirely in browser memory. Original files on disk remain untouched.',
    scanningProgress: (done, total) => `Checked ${done} of ${total}`,
    skipToPreview: 'Show preview now',
    summaryTitle: (folder) => `Suggested layout: ${folder}`,
    summarySubtitle: (count, size) => `Source contains ${pluralPhotos(count, 'en')} (${size}).`,
    redundantHint: (size) => `Exact duplicates account for ${size} of extra space.`,
    groupByMonth: 'Group Kept photos by year and month (e.g. 2026-08/)',
    includeAuditLog: 'Include change log (CSV and JSON)',
    saveToNewFolder: 'Save result to new folder',
    downloadZip: 'Download as ZIP',
    openExpert: 'Open expert mode',
    checkAnotherFolder: 'Check another folder',
    writingProgress: (done, total) => `Saving copies: ${done} / ${total}`,
    sameFolderNotice:
      'You selected the source folder itself—for safety, a new separate result subfolder will be created inside it.',
    bucketTitles: {
      keep: 'Kept',
      duplicate: 'Duplicates',
      similar: 'Similar_to_review',
      blurry: 'Blurry',
      unsupported: 'RAW_no_preview',
    },
    bucketDescs: {
      keep: 'Unique, sharp photos with no detected issues',
      duplicate: 'Byte-identical copies (SHA-256) — one copy remains in Kept',
      similar: 'Visually similar burst shots for quick human review',
      blurry: 'Significantly blurry photos below a conservative threshold',
      unsupported: 'RAW / HEIC / formats without browser preview',
    },
    emptyBucket: 'No files will be placed in this folder.',
    moveToLabel: 'Move to',
    resetOverride: 'Reset',
    doneTitle: 'Result saved safely',
    doneSubtitle: (folderName, count) =>
      `Copied ${pluralFiles(count, 'en')} into new folder ${folderName}.`,
    doneZipSubtitle: (zipName, count) =>
      `Downloaded archive ${zipName} containing ${pluralFiles(count, 'en')}.`,
    doneOriginalsSafe: 'Your original source folder was left completely unchanged.',
    doneLogNote: 'The output includes change_log.csv and change_log.json explaining every decision.',
    openExpertAfterDone: 'Inspect in expert mode',
    cap1Title: '01. Read-only source',
    cap1Desc:
      'The browser opens your chosen folder strictly for reading. No original photo can be overwritten or deleted.',
    cap2Title: '02. Automatic proposal',
    cap2Desc:
      'Detects exact duplicates, similar bursts, blurry shots, and RAW files, explaining every suggestion clearly.',
    cap3Title: '03. New output folder + log',
    cap3Desc:
      'One click writes organized copies into a brand-new folder alongside CSV and JSON audit logs.',
  },
  welcome: {
    kicker: 'Local browser workspace · Originals stay untouched',
    headline: 'Check and organize a local photo folder',
    lead: 'Select a folder of photo copies to inspect them in one place. Everything runs locally inside your browser tab—no files are uploaded, and your original images are never overwritten or deleted.',
    chooseFolder: 'Choose Folder',
    selectPhotos: 'Select Photos',
    dropHint: 'Drag and drop a folder anywhere on this window to load it recursively.',
    iframeHint:
      'Embedded previews limit direct folder watching; opening this app in its own Chrome or Edge tab enables one-click re-checking and saving copies back to disk.',
    dirPickerHint:
      'In Chrome and Edge you can re-check the same folder for newly added photos and save processed copies into a subfolder.',
    fallbackHint:
      'This browser uses standard folder upload; exports download cleanly as a ZIP archive.',
    heroAlt:
      'Overhead photograph of 35mm contact sheets and color slides arranged on a matte charcoal photographer light table with a glass loupe',
    heroFallbackTitle: 'Local Photo Inspection Table',
    cap1Title: '01. Duplicate & burst detection',
    cap1Desc:
      'Finds byte-identical copies with SHA-256 hashing and groups visually similar frames so you can compare side by side and keep the sharpest or largest version.',
    cap2Title: '02. Sharpness & EXIF inspection',
    cap2Desc:
      'Reads camera, lens, date taken, aperture, shutter speed, and ISO while calculating focus sharpness, exposure clipping, histograms, and color swatches locally.',
    cap3Title: '03. Safe batch rename & export',
    cap3Desc:
      'Mark frames Keep or Reject with keyboard shortcuts, rename with live pattern previews, resize or convert formats, and export as a ZIP, CSV report, or new subfolder.',
  },
  sidebar: {
    closeSidebar: 'Close sidebar',
    checkNew: 'Check for new photos',
    checking: 'Checking folder…',
    autoCheck: 'Auto-check every 10s',
    loadUpdated: 'Load updated folder',
    analyzing: 'Analyzing locally',
    librarySection: 'Library',
    subfolders: 'Subfolders',
    cameras: 'Cameras',
    fileTypes: 'File types',
    months: 'Months',
    clearFilters: 'Clear active filters',
    collections: {
      all: 'All photos',
      new: 'New this scan',
      unreviewed: 'Unreviewed',
      keep: 'Kept',
      reject: 'Rejected',
      exact_duplicates: 'Exact duplicates',
      similar: 'Similar groups',
      soft: 'Soft / blurry',
      low_res: 'Small (< 1 MP)',
      unsupported: 'RAW / no preview',
    },
  },
  toolbar: {
    openFilters: 'Open filters sidebar',
    searchPlaceholder: 'Filter by filename, camera, folder…',
    shown: (count) => `${count} shown`,
    sortLabel: 'Sort photos',
    sortOptions: {
      newest: 'Newest first',
      oldest: 'Oldest first',
      nameAsc: 'Name A–Z',
      nameDesc: 'Name Z–A',
      largest: 'Largest file',
      resolution: 'Highest resolution',
      sharpest: 'Sharpest first',
      softest: 'Softest first',
    },
    densityLabel: 'Grid density',
    compactGrid: 'Compact grid',
    mediumGrid: 'Medium grid',
    largeGrid: 'Large grid',
    selectedCount: (count) => `${count} selected`,
    keep: 'Keep',
    reject: 'Reject',
    rotate: 'Rotate',
    export: 'Export',
    clear: 'Clear',
    folderAndFilters: 'Folder & filters',
  },
  grid: {
    emptyTitle: 'No photos match this filter',
    emptyDesc: 'Adjust your search query or switch back to another collection in the sidebar.',
    showAll: 'Show all photos',
    inspect: (name) => `Inspect ${name}`,
    inspectMeta: (name) => `Inspect metadata for ${name}`,
    decodeError: 'Decode error',
    previewUnsupported: 'Preview unsupported',
    select: (name) => `Select ${name}`,
    deselect: (name) => `Deselect ${name}`,
    rotateTitle: 'Rotate 90° clockwise',
    rotateAria: (name) => `Rotate ${name}`,
    keepTitle: 'Keep (K)',
    rejectTitle: 'Reject (X)',
    keepAria: (name) => `Keep ${name}`,
    rejectAria: (name) => `Reject ${name}`,
    keep: 'Keep',
    reject: 'Reject',
    statusKeep: 'Keep',
    statusReject: 'Reject',
    flagNew: 'New',
    flagDuplicate: 'Duplicate',
    flagSimilar: 'Similar',
    flagSoft: 'Soft',
  },
  table: {
    emptyTitle: 'No photos to tabulate',
    emptyDesc: 'Try clearing your search or selecting another collection.',
    selectAll: 'Select all visible photos',
    selectAria: (name) => `Select ${name}`,
    file: 'File',
    folder: 'Folder',
    date: 'Date',
    dimensions: 'Dimensions',
    size: 'Size',
    sharpness: 'Sharpness',
    cameraFlags: 'Camera / Flags',
    decision: 'Decision',
    flagNew: 'New',
    flagDuplicate: 'Duplicate',
    flagSimilar: 'Similar',
    flagNoPreview: 'No preview',
    keepAria: (name) => `Keep ${name}`,
    rejectAria: (name) => `Reject ${name}`,
    asc: 'ascending',
    desc: 'descending',
  },
  duplicates: {
    title: 'Duplicate & burst review',
    exactCount: (count) => `${count} exact ${count === 1 ? 'group' : 'groups'}`,
    redundant: (size) => `${size} redundant`,
    similarCount: (count) => `${count} visually similar ${count === 1 ? 'group' : 'groups'}`,
    stillScanning: (count) => `${count} still scanning`,
    tabExact: (count) => `Exact copies (${count})`,
    tabSimilar: (count) => `Visually similar (${count})`,
    markExtraRejected: 'Mark extra copies rejected',
    emptyExactTitle: 'No byte-identical duplicates found',
    emptySimilarTitle: 'No visually similar groups found',
    emptyScanningDesc:
      'Still hashing and comparing photos locally. Groups appear automatically as scans finish.',
    emptyExactDesc: 'Every scanned file in this folder has a unique SHA-256 fingerprint.',
    emptySimilarDesc:
      'No near-duplicate, burst, or resized copies exceeded the visual similarity threshold.',
    groupHeading: (index, count, mode) =>
      `Group ${index} · ${
        mode === 'exact' ? pluralIdenticalFiles(count, 'en') : pluralSimilarShots(count, 'en')
      }`,
    totalSize: (size) => `Total ${size}`,
    potentialSavings: (size) => `Potential savings ${size}`,
    keepNewest: 'Keep newest, reject others',
    keepSharpest: 'Keep sharpest',
    keepLargest: 'Keep largest',
    keep: 'Keep',
    reject: 'Reject',
  },
  loupe: {
    dialogLabel: (name) => `Inspect ${name}`,
    rotateTitle: 'Rotate 90° (R)',
    rotateAria: 'Rotate clockwise',
    zoomTitle: 'Toggle zoom (Space)',
    zoomIn: 'Zoom image',
    zoomOut: 'Fit image',
    hideInspector: 'Hide inspector panel',
    showInspector: 'Show inspector panel',
    closeAria: 'Close inspector (Escape)',
    decodeError: 'Could not decode image preview',
    previewUnsupported: 'Browser preview not supported',
    unsupportedHint:
      'File metadata and SHA-256 duplicate checks are still available in the inspector panel.',
    prevAria: 'Previous photo',
    nextAria: 'Next photo',
    keepBtn: 'Keep (K)',
    rejectBtn: 'Reject (X)',
    clearBtn: 'Clear (U)',
    shortcutsHint: '←/→ navigate · Space zoom · R rotate · Esc close',
    histogram: 'Histogram',
    histogramAria: 'RGB and luminance histogram',
    blackClip: (pct) => `Black clip ${pct}%`,
    whiteClip: (pct) => `White clip ${pct}%`,
    fileSection: 'File',
    path: 'Path',
    size: 'Size',
    dimensions: 'Dimensions',
    captured: 'Captured',
    rotation: 'Rotation',
    cameraSection: 'Camera & exposure',
    qualitySection: 'Quality readout',
    sharpness: 'Sharpness',
    brightness: 'Brightness',
    paletteSection: 'Palette',
    matchingCopies: (count) => `Matching copies (${count})`,
  },
  exportView: {
    title: 'Batch process & export copies',
    subtitle:
      'Your original files stay untouched. Exports create renamed, resized, or converted copies locally in your browser.',
    scopeLegend: 'Photos to include',
    scopeKeep: (count) => `Kept (${count})`,
    scopeSelected: (count) => `Selected (${count})`,
    scopeVisible: (count) => `Current filter (${count})`,
    scopeAll: (count) => `All (${count})`,
    patternLabel: 'Filename pattern',
    presets: [
      { label: 'Keep original', value: '{orig}' },
      { label: 'Date + index', value: '{date}_{index}' },
      { label: 'Prefix + index', value: '{prefix}_{index}' },
      { label: 'Date + original', value: '{date}_{orig}' },
      { label: 'Folder + index', value: '{folder}_{index}' },
    ],
    tokensLabel: 'Tokens',
    prefixLabel: 'Prefix token',
    startNumberLabel: 'Start number',
    lowercaseLabel: 'Lowercase output filenames',
    formatLabel: 'Format',
    formats: {
      original: 'Keep original',
      'image/jpeg': 'Convert to JPEG',
      'image/webp': 'Convert to WebP',
      'image/png': 'Convert to PNG',
    },
    maxEdgeLabel: 'Max edge',
    edgeOriginal: 'Original dimensions',
    edge4k: '3840 px (4K)',
    edge2048: '2048 px (Large web)',
    edge1600: '1600 px (Standard)',
    edge1200: '1200 px (Sharing)',
    edge800: '800 px (Thumbnail)',
    qualityLabel: 'Compression quality',
    preserveSubfolders: 'Preserve subfolder structure',
    includeCsv: 'Include metadata CSV manifest',
    exifNotice:
      'Resizing or converting re-encodes images on a canvas, which strips embedded EXIF metadata from the exported copies. Original files are untouched.',
    previewTitle: 'Output preview',
    previewSummary: (count, size) => `${pluralFiles(count, 'en')} · Source ${size}`,
    emptyScope:
      'No photos in this export scope. Select a different scope on the left or mark photos in the Library.',
    colOriginal: 'Original',
    colExported: 'Exported copy',
    rotatedTag: '(rotated)',
    moreFiles: (count) => `+ ${count} more files`,
    downloadZip: 'Download ZIP',
    saveSubfolder: 'Save to subfolder',
    exportCsv: 'Export CSV report',
    starting: 'Starting…',
    requestingWrite: 'Requesting write access…',
    errorFallbackExport: 'Export failed.',
    errorFallbackWrite: 'Could not save copies to disk.',
    exportedZipToast: (count) => `Exported ${pluralPhotos(count, 'en')} as a ZIP archive.`,
    savedSubfolderToast: (count, subfolder) => `Saved ${count} copies to ${subfolder}.`,
    csvToast: (count) => `Downloaded metadata report for ${pluralPhotos(count, 'en')}.`,
  },
  sharpness: {
    sharp: 'Sharp',
    fair: 'Fair',
    soft: 'Soft',
  },
  statusLabels: {
    keep: 'keep',
    reject: 'reject',
    unreviewed: 'unreviewed',
  },
  dropOverlay: {
    title: 'Drop folder to open',
    subtitle: 'Images stay local in your browser tab.',
  },
  toasts: {
    noSupportedImages: 'No supported image files were found in that selection.',
    loaded: (count, folder) => `Loaded ${pluralPhotos(count, 'en')} from ${folder}.`,
    updatedAdded: (count) => `${count} new`,
    updatedRemoved: (count) => `${count} removed`,
    folderUpdated: (summary) => `Folder updated: ${summary}.`,
    noChanges: 'Folder checked — no new or removed photos.',
    rescanError: (message) =>
      message ? `Could not re-check folder: ${message}` : 'Could not re-check folder.',
    dropError: 'Could not read the dropped folder.',
    markedBatch: (count, status) =>
      `Marked ${pluralPhotos(count, 'en')} as ${status === 'unreviewed' ? 'unreviewed' : status}.`,
  },
  unknownDate: 'Unknown date',
  defaultFolderNames: {
    selected: 'Selected photos',
    dropped: 'Dropped photos',
  },
};

export const TRANSLATIONS: Record<Language, Translations> = { cs, en };

interface LanguageContextValue {
  lang: Language;
  setLang: (lang: Language) => void;
  t: Translations;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: 'cs',
  setLang: () => {},
  t: cs,
});

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Language>(() => {
    try {
      const saved = localStorage.getItem(LANG_STORAGE_KEY);
      return saved === 'en' ? 'en' : 'cs';
    } catch {
      return 'cs';
    }
  });

  const t = TRANSLATIONS[lang];

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = t.documentTitle;
    try {
      localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      // ignore storage errors
    }
  }, [lang, t.documentTitle]);

  return (
    <LanguageContext.Provider value={{ lang, setLang, t }}>{children}</LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}
