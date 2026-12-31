import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FolderOpen,
  Search,
  Check,
  X,
  RotateCw,
  Download,
  SlidersHorizontal,
  Grid2x2,
  LayoutGrid,
  Square,
  Upload,
} from 'lucide-react';
import type {
  AppMode,
  AutonomousBucket,
  AutonomousCheckConfig,
  AutonomousCheckParams,
  AutonomousCheckToggles,
  BestPicksOptions,
  EnhanceOptions,
  FilterState,
  FolderSource,
  GridDensity,
  PhotoItem,
  PhotoStatus,
  SocialPhotoRecommendation,
  SortField,
  WorkspaceTab,
} from './types';
import {
  buildFolderFingerprint,
  clearAllSavedCullingStates,
  createInitialPhotoItem,
  extractDroppedFiles,
  loadSavedCullingState,
  normalizeFileList,
  pickDirectoryHandle,
  saveCullingState,
  scanDirectoryHandle,
  type DiscoveredFile,
} from './utils/folderAccess';
import { analyzePhoto, computeDuplicateGroups } from './utils/analysis';
import { classifyLibrary } from './utils/classifier';
import {
  DEFAULT_CHECK_CONFIG,
  DEFAULT_CHECK_PARAMS,
  DEFAULT_CHECK_TOGGLES,
  normalizeCheckParams,
  similarityPercentToHammingDistance,
} from './utils/checkRules';
import { DEFAULT_ENHANCE_OPTIONS } from './utils/enhance';
import { analyzeFacesInPhoto, getFaceLandmarker } from './utils/faceAnalysis';
import { computeQualityScore } from './utils/quality';
import {
  formatCameraLabel,
  formatYearMonth,
  getEffectiveTimestamp,
} from './utils/format';
import { useLanguage } from './i18n';
import { AutonomousFlow } from './components/AutonomousFlow';
import { Sidebar } from './components/Sidebar';
import { ContactGrid } from './components/ContactGrid';
import { InspectionTable } from './components/InspectionTable';
import { DuplicateView } from './components/DuplicateView';
import { LoupeModal } from './components/LoupeModal';
import { ExportView } from './components/ExportView';
import { LegalFooter } from './components/LegalFooter';

const DEFAULT_FILTER: FilterState = {
  collection: 'all',
  search: '',
  camera: '',
  subfolder: '',
  extension: '',
  yearMonth: '',
  sortBy: 'dateTaken',
  sortDir: 'desc',
};

const THEME_STORAGE_KEY = 'lighttable_theme';
const MODE_STORAGE_KEY = 'lighttable_mode';
const CHECKS_STORAGE_KEY = 'lighttable_auto_checks_v3';
const CHECK_PARAMS_STORAGE_KEY = 'lighttable_auto_check_params';
const ENHANCE_STORAGE_KEY = 'lighttable_enhance_options_v2';
const BEST_PICKS_STORAGE_KEY = 'lighttable_best_picks_v2';

const DEFAULT_BEST_PICKS: BestPicksOptions = {
  enabled: true,
  topPercent: 20,
  fixedCount: 10,
  diversify: true,
};

export default function App() {
  const { lang, setLang, t } = useLanguage();
  const [appMode, setAppMode] = useState<AppMode>(() => {
    try {
      const saved = localStorage.getItem(MODE_STORAGE_KEY);
      return saved === 'expert' ? 'expert' : 'simple';
    } catch {
      return 'simple';
    }
  });
  const [checkConfig, setCheckConfig] = useState<AutonomousCheckConfig>(() => {
    let toggles = DEFAULT_CHECK_TOGGLES;
    let params = DEFAULT_CHECK_PARAMS;
    try {
      const savedToggles = localStorage.getItem(CHECKS_STORAGE_KEY);
      if (savedToggles) {
        const parsed: unknown = JSON.parse(savedToggles);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          toggles = { ...DEFAULT_CHECK_TOGGLES, ...(parsed as Partial<AutonomousCheckToggles>) };
        }
      }
    } catch {
      // ignore
    }
    try {
      const savedParams = localStorage.getItem(CHECK_PARAMS_STORAGE_KEY);
      if (savedParams) {
        const parsed: unknown = JSON.parse(savedParams);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          params = normalizeCheckParams({
            ...DEFAULT_CHECK_PARAMS,
            ...(parsed as Partial<AutonomousCheckParams>),
          });
        }
      }
    } catch {
      // ignore
    }
    return { toggles, params };
  });
  const [enhanceOptions, setEnhanceOptions] = useState<EnhanceOptions>(() => {
    try {
      const saved = localStorage.getItem(ENHANCE_STORAGE_KEY);
      if (!saved) return DEFAULT_ENHANCE_OPTIONS;
      const parsed: unknown = JSON.parse(saved);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return DEFAULT_ENHANCE_OPTIONS;
      }
      return { ...DEFAULT_ENHANCE_OPTIONS, ...(parsed as Partial<EnhanceOptions>) };
    } catch {
      return DEFAULT_ENHANCE_OPTIONS;
    }
  });
  const [bestPicksOptions, setBestPicksOptions] = useState<BestPicksOptions>(() => {
    try {
      const saved = localStorage.getItem(BEST_PICKS_STORAGE_KEY);
      if (!saved) return DEFAULT_BEST_PICKS;
      const parsed: unknown = JSON.parse(saved);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return DEFAULT_BEST_PICKS;
      return { ...DEFAULT_BEST_PICKS, ...(parsed as Partial<BestPicksOptions>) };
    } catch {
      return DEFAULT_BEST_PICKS;
    }
  });
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      return saved === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('library');
  const [source, setSource] = useState<FolderSource | null>(null);
  const [photos, setPhotos] = useState<PhotoItem[]>([]);
  const [filter, setFilter] = useState<FilterState>(DEFAULT_FILTER);
  const [density, setDensity] = useState<GridDensity>('medium');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [autonomousOverrides, setAutonomousOverrides] = useState<Record<string, AutonomousBucket>>({});
  const [socialAiRecs, setSocialAiRecs] = useState<Record<string, SocialPhotoRecommendation>>({});
  const [loupePhotoId, setLoupePhotoId] = useState<string | null>(null);
  const [loupeStartEnhanced, setLoupeStartEnhanced] = useState(false);
  const [faceStatus, setFaceStatus] = useState<'idle' | 'loading' | 'scanning' | 'ready' | 'error'>('idle');
  const [faceProgress, setFaceProgress] = useState<{ done: number; total: number }>({ done: 0, total: 0 });
  const [faceError, setFaceError] = useState<string | null>(null);
  const [faceRetryNonce, setFaceRetryNonce] = useState(0);
  const faceRunRef = useRef(0);
  const [autoCheck, setAutoCheck] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const folderInputRef = useRef<HTMLInputElement>(null);
  const filesInputRef = useRef<HTMLInputElement>(null);
  const photosRef = useRef<PhotoItem[]>([]);
  const sourceRef = useRef<FolderSource | null>(null);
  const analysisRunRef = useRef(0);
  const dragCounterRef = useRef(0);
  const lastSelectedIdRef = useRef<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const tRef = useRef(t);

  photosRef.current = photos;
  sourceRef.current = source;
  tRef.current = t;

  // Apply Tailwind dark class cleanly
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem(MODE_STORAGE_KEY, appMode);
    } catch {
      // ignore
    }
  }, [appMode]);

  useEffect(() => {
    try {
      localStorage.setItem(CHECKS_STORAGE_KEY, JSON.stringify(checkConfig.toggles));
      localStorage.setItem(CHECK_PARAMS_STORAGE_KEY, JSON.stringify(checkConfig.params));
    } catch {
      // ignore
    }
  }, [checkConfig]);

  useEffect(() => {
    try {
      localStorage.setItem(ENHANCE_STORAGE_KEY, JSON.stringify(enhanceOptions));
    } catch {
      // ignore
    }
  }, [enhanceOptions]);

  useEffect(() => {
    try {
      localStorage.setItem(BEST_PICKS_STORAGE_KEY, JSON.stringify(bestPicksOptions));
    } catch {
      // ignore
    }
  }, [bestPicksOptions]);

  // Revoke object URLs on unmount
  useEffect(() => {
    return () => {
      for (const p of photosRef.current) {
        if (p.previewUrl) URL.revokeObjectURL(p.previewUrl);
      }
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const notify = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4000);
  }, []);

  // Persist culling decisions & rotations per folder fingerprint
  useEffect(() => {
    if (!source || photos.length === 0) return;
    saveCullingState(source.fingerprint, photos);
  }, [photos, source]);

  // Incremental background photo analyzer
  const runAnalysisQueue = useCallback((items: PhotoItem[], runId: number) => {
    const pending = items.filter((p) => !p.analyzed);
    if (pending.length === 0) return;

    const concurrency = 3;
    let cursor = 0;

    const worker = async () => {
      while (cursor < pending.length) {
        if (analysisRunRef.current !== runId) return;
        const current = pending[cursor++];
        const result = await analyzePhoto(current);
        if (analysisRunRef.current !== runId) {
          if (result.previewUrl) URL.revokeObjectURL(result.previewUrl);
          return;
        }
        setPhotos((prev) =>
          prev.map((item) => (item.id === current.id ? { ...item, ...result } : item))
        );
      }
    };

    for (let i = 0; i < Math.min(concurrency, pending.length); i += 1) {
      void worker();
    }
  }, []);

  const ingestNewLibrary = useCallback(
    (
      folderName: string,
      files: DiscoveredFile[],
      mode: FolderSource['mode'],
      handle?: FileSystemDirectoryHandle,
      canWrite = false
    ) => {
      // Cancel previous run and release previous object URLs
      analysisRunRef.current += 1;
      const runId = analysisRunRef.current;

      for (const old of photosRef.current) {
        if (old.previewUrl) URL.revokeObjectURL(old.previewUrl);
      }

      if (files.length === 0) {
        notify(tRef.current.toasts.noSupportedImages);
        return;
      }

      const displayFolder =
        folderName === 'Selected photos'
          ? tRef.current.defaultFolderNames.selected
          : folderName === 'Dropped photos'
            ? tRef.current.defaultFolderNames.dropped
            : folderName;

      const fingerprint = buildFolderFingerprint(folderName, files);
      const saved = loadSavedCullingState(fingerprint);
      const items = files.map((f) => createInitialPhotoItem(f, false, saved));

      setSource({
        name: displayFolder,
        mode,
        handle,
        canRescan: Boolean(handle),
        canWrite,
        lastScannedAt: Date.now(),
        lastNewCount: 0,
        lastRemovedCount: 0,
        fingerprint,
      });
      setPhotos(items);
      setFilter(DEFAULT_FILTER);
      setSelectedIds(new Set());
      setAutonomousOverrides({});
      setSocialAiRecs({});
      setLoupePhotoId(null);
      setActiveTab('library');
      setAutoCheck(false);
      faceRunRef.current += 1;
      setFaceStatus('idle');
      setFaceProgress({ done: 0, total: 0 });
      setFaceError(null);
      notify(tRef.current.toasts.loaded(items.length, displayFolder));
      runAnalysisQueue(items, runId);
    },
    [notify, runAnalysisQueue]
  );

  const handleGoHome = useCallback(() => {
    analysisRunRef.current += 1;
    faceRunRef.current += 1;
    for (const old of photosRef.current) {
      if (old.previewUrl) URL.revokeObjectURL(old.previewUrl);
      if (old.thumbnailUrl && old.thumbnailUrl.startsWith('blob:')) {
        URL.revokeObjectURL(old.thumbnailUrl);
      }
    }
    photosRef.current = [];
    sourceRef.current = null;
    clearAllSavedCullingStates();
    if (folderInputRef.current) folderInputRef.current.value = '';
    if (filesInputRef.current) filesInputRef.current.value = '';
    setSource(null);
    setPhotos([]);
    setFilter(DEFAULT_FILTER);
    setSelectedIds(new Set());
    setAutonomousOverrides({});
    setSocialAiRecs({});
    setLoupePhotoId(null);
    setLoupeStartEnhanced(false);
    setActiveTab('library');
    setAutoCheck(false);
    setFaceStatus('idle');
    setFaceProgress({ done: 0, total: 0 });
    setFaceError(null);
    setAppMode('simple');
    notify(
      lang === 'cs'
        ? 'Cache předchozích fotek byla vymazána.'
        : 'Previous photo cache cleared.'
    );
  }, [lang, notify]);

  const rescanCurrentFolder = useCallback(
    async (silent = false) => {
      const currentSource = sourceRef.current;
      if (!currentSource?.handle) return;

      setIsScanning(true);
      try {
        const discovered = await scanDirectoryHandle(currentSource.handle);
        const existingMap = new Map(photosRef.current.map((p) => [p.id, p]));
        const nextIds = new Set<string>();
        const saved = loadSavedCullingState(currentSource.fingerprint);

        let addedCount = 0;
        let removedCount = 0;
        const merged: PhotoItem[] = [];
        const newItemsToAnalyze: PhotoItem[] = [];

        for (const f of discovered) {
          const temp = createInitialPhotoItem(f, true, saved);
          nextIds.add(temp.id);
          const existing = existingMap.get(temp.id);
          if (existing) {
            merged.push(existing);
          } else {
            addedCount += 1;
            merged.push(temp);
            newItemsToAnalyze.push(temp);
          }
        }

        for (const old of photosRef.current) {
          if (!nextIds.has(old.id)) {
            removedCount += 1;
            if (old.previewUrl) URL.revokeObjectURL(old.previewUrl);
          }
        }

        setSource((prev) =>
          prev
            ? {
                ...prev,
                lastScannedAt: Date.now(),
                lastNewCount: addedCount,
                lastRemovedCount: removedCount,
              }
            : prev
        );

        if (addedCount > 0 || removedCount > 0) {
          setPhotos(merged);
          setSelectedIds((prev) => {
            const cleaned = new Set<string>();
            prev.forEach((id) => {
              if (nextIds.has(id)) cleaned.add(id);
            });
            return cleaned;
          });
          if (newItemsToAnalyze.length > 0) {
            runAnalysisQueue(newItemsToAnalyze, analysisRunRef.current);
          }
          const parts: string[] = [];
          if (addedCount > 0) parts.push(tRef.current.toasts.updatedAdded(addedCount));
          if (removedCount > 0) parts.push(tRef.current.toasts.updatedRemoved(removedCount));
          notify(tRef.current.toasts.folderUpdated(parts.join(', ')));
        } else if (!silent) {
          notify(tRef.current.toasts.noChanges);
        }
      } catch (err) {
        if (!silent) {
          notify(tRef.current.toasts.rescanError(err instanceof Error ? err.message : undefined));
        }
        setAutoCheck(false);
      } finally {
        setIsScanning(false);
      }
    },
    [notify, runAnalysisQueue]
  );

  // Auto-check timer when enabled
  useEffect(() => {
    if (!autoCheck || !source?.canRescan) return;
    const timer = window.setInterval(() => {
      void rescanCurrentFolder(true);
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [autoCheck, source?.canRescan, rescanCurrentFolder]);

  const handleOpenFolder = useCallback(async () => {
    const result = await pickDirectoryHandle();
    if (result.cancelled) return;
    if (result.fallbackNeeded || !result.handle) {
      folderInputRef.current?.click();
      return;
    }

    setIsScanning(true);
    try {
      const files = await scanDirectoryHandle(result.handle);
      ingestNewLibrary(result.handle.name, files, 'handle', result.handle, result.canWrite);
    } catch {
      folderInputRef.current?.click();
    } finally {
      setIsScanning(false);
    }
  }, [ingestNewLibrary]);

  const handleFolderInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = e.target.files;
    if (!list || list.length === 0) return;
    const { folderName, files } = normalizeFileList(list);
    ingestNewLibrary(folderName, files, 'input');
    e.target.value = '';
  };

  const handleFilesInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = e.target.files;
    if (!list || list.length === 0) return;
    const { folderName, files } = normalizeFileList(list);
    ingestNewLibrary(folderName, files, 'input');
    e.target.value = '';
  };

  // Drag & drop across entire app window
  useEffect(() => {
    const onDragEnter = (e: DragEvent) => {
      if (!e.dataTransfer?.types?.includes('Files')) return;
      e.preventDefault();
      dragCounterRef.current += 1;
      setIsDragging(true);
    };
    const onDragOver = (e: DragEvent) => {
      if (!e.dataTransfer?.types?.includes('Files')) return;
      e.preventDefault();
    };
    const onDragLeave = (e: DragEvent) => {
      e.preventDefault();
      dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
      if (dragCounterRef.current === 0) setIsDragging(false);
    };
    const onDrop = async (e: DragEvent) => {
      e.preventDefault();
      dragCounterRef.current = 0;
      setIsDragging(false);
      if (!e.dataTransfer) return;
      setIsScanning(true);
      try {
        const { folderName, files } = await extractDroppedFiles(e.dataTransfer);
        ingestNewLibrary(folderName, files, 'drop');
      } catch {
        notify(tRef.current.toasts.dropError);
      } finally {
        setIsScanning(false);
      }
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [ingestNewLibrary, notify]);

  // Duplicate & autonomous classification analysis (instant live recompute on threshold change)
  const duplicateDistanceThreshold = useMemo(
    () => similarityPercentToHammingDistance(checkConfig.params.similarityPercent),
    [checkConfig.params.similarityPercent]
  );
  const duplicateData = useMemo(
    () => computeDuplicateGroups(photos, duplicateDistanceThreshold),
    [photos, duplicateDistanceThreshold]
  );
  const classification = useMemo(
    () =>
      classifyLibrary(
        photos,
        duplicateData.exactGroups,
        duplicateData.similarGroups,
        autonomousOverrides,
        checkConfig
      ),
    [
      photos,
      duplicateData.exactGroups,
      duplicateData.similarGroups,
      autonomousOverrides,
      checkConfig,
    ]
  );
  const photosById = useMemo(() => new Map(photos.map((p) => [p.id, p])), [photos]);

  const handleToggleAutoCheck = useCallback((key: keyof AutonomousCheckToggles) => {
    setCheckConfig((prev) => ({
      ...prev,
      toggles: { ...prev.toggles, [key]: !prev.toggles[key] },
    }));
  }, []);

  const handleUpdateCheckParam = useCallback((key: keyof AutonomousCheckParams, value: number) => {
    setCheckConfig((prev) => ({
      ...prev,
      params: normalizeCheckParams({ ...prev.params, [key]: value }),
    }));
  }, []);

  const handleResetCheckConfig = useCallback(() => {
    setCheckConfig(DEFAULT_CHECK_CONFIG);
  }, []);

  const handleUpdateBestPicks = useCallback((patch: Partial<BestPicksOptions>) => {
    setBestPicksOptions((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleUpdateEnhance = useCallback((patch: Partial<EnhanceOptions>) => {
    setEnhanceOptions((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleOpenLoupe = useCallback((photoId: string, startEnhanced = false) => {
    setLoupeStartEnhanced(startEnhanced);
    setLoupePhotoId(photoId);
  }, []);

  const handleOverrideBucket = useCallback(
    (photoId: string, bucket: AutonomousBucket | null) => {
      setAutonomousOverrides((prev) => {
        const next = { ...prev };
        if (bucket === null) delete next[photoId];
        else next[photoId] = bucket;
        return next;
      });
    },
    []
  );

  const analyzingCount = useMemo(
    () => photos.reduce((acc, p) => acc + (p.analyzed ? 0 : 1), 0),
    [photos]
  );

  // Opt-in/autonomous local in-browser MediaPipe face, blink & smile pass
  // Runs after base scan completes whenever closedEyes check is enabled.
  useEffect(() => {
    if (!checkConfig.toggles.closedEyes || !source || photos.length === 0 || analyzingCount > 0) {
      return;
    }

    const pending = photos.filter((p) => p.supported && !p.decodeError && !p.face);
    if (pending.length === 0) {
      setFaceStatus((s) => (s === 'idle' || s === 'scanning' || s === 'loading' ? 'ready' : s));
      return;
    }

    const runId = ++faceRunRef.current;
    let cancelled = false;

    const run = async () => {
      setFaceError(null);
      setFaceStatus('loading');
      setFaceProgress({ done: 0, total: pending.length });

      let landmarker;
      try {
        landmarker = await getFaceLandmarker();
      } catch (err) {
        if (cancelled || faceRunRef.current !== runId) return;
        setFaceStatus('error');
        setFaceError(err instanceof Error ? err.message : 'Model load failed');
        return;
      }

      if (cancelled || faceRunRef.current !== runId) return;
      setFaceStatus('scanning');

      let done = 0;
      for (const item of pending) {
        if (cancelled || faceRunRef.current !== runId) return;
        try {
          const face = await analyzeFacesInPhoto(landmarker, item);
          if (cancelled || faceRunRef.current !== runId) return;
          if (face) {
            setPhotos((prev) =>
              prev.map((p) => {
                if (p.id !== item.id) return p;
                const nextPhoto = { ...p, face };
                const quality = computeQualityScore(nextPhoto);
                return quality
                  ? { ...nextPhoto, qualityScore: quality.score, qualityBreakdown: quality.breakdown }
                  : nextPhoto;
              })
            );
          }
        } catch {
          // Skip individual image decode failure without aborting the batch
        }
        done += 1;
        setFaceProgress({ done, total: pending.length });
        // Yield briefly to keep UI responsive while running WASM/WebGL inference
        await new Promise((r) => setTimeout(r, 0));
      }

      if (!cancelled && faceRunRef.current === runId) {
        setFaceStatus('ready');
      }
    };

    void run();

    return () => {
      cancelled = true;
    };
    // Only restart when folder changes, base scan finishes, toggle changes, or retry clicked
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkConfig.toggles.closedEyes, source?.fingerprint, analyzingCount, faceRetryNonce]);

  const handleRetryFaceAnalysis = useCallback(() => {
    setFaceError(null);
    setFaceRetryNonce((n) => n + 1);
  }, []);

  // Facets & counts
  const { counts, cameras, subfolders, extensions, yearMonths } = useMemo(() => {
    const c = {
      all: photos.length,
      new: 0,
      keep: 0,
      reject: 0,
      unreviewed: 0,
      exact_duplicates: duplicateData.exactIds.size,
      similar: duplicateData.similarIds.size,
      soft: 0,
      low_res: 0,
      unsupported: 0,
    };

    const camMap = new Map<string, number>();
    const folderMap = new Map<string, number>();
    const extMap = new Map<string, number>();
    const ymMap = new Map<string, number>();

    for (const p of photos) {
      if (p.isNew) c.new += 1;
      if (p.status === 'keep') c.keep += 1;
      else if (p.status === 'reject') c.reject += 1;
      else c.unreviewed += 1;
      if (p.sharpness !== undefined && p.sharpness < checkConfig.params.blurMaxSharpness) c.soft += 1;
      if (p.megapixels !== undefined && p.megapixels < checkConfig.params.minMegapixels) c.low_res += 1;
      if (!p.supported) c.unsupported += 1;

      const cam = formatCameraLabel(p);
      if (cam) camMap.set(cam, (camMap.get(cam) ?? 0) + 1);
      folderMap.set(p.folder, (folderMap.get(p.folder) ?? 0) + 1);
      extMap.set(p.extension || 'other', (extMap.get(p.extension || 'other') ?? 0) + 1);
      const ym = formatYearMonth(getEffectiveTimestamp(p), t.unknownDate);
      ymMap.set(ym, (ymMap.get(ym) ?? 0) + 1);
    }

    return {
      counts: c,
      cameras: Array.from(camMap.entries()).sort((a, b) => b[1] - a[1]),
      subfolders: Array.from(folderMap.entries()).sort((a, b) => a[0].localeCompare(b[0])),
      extensions: Array.from(extMap.entries()).sort((a, b) => b[1] - a[1]),
      yearMonths: Array.from(ymMap.entries()).sort((a, b) => b[0].localeCompare(a[0])),
    };
  }, [
    photos,
    duplicateData.exactIds.size,
    duplicateData.similarIds.size,
    checkConfig.params.blurMaxSharpness,
    checkConfig.params.minMegapixels,
    t.unknownDate,
  ]);

  // Filtered & sorted photo list
  const visiblePhotos = useMemo(() => {
    const query = filter.search.trim().toLowerCase();

    const filtered = photos.filter((p) => {
      switch (filter.collection) {
        case 'new':
          if (!p.isNew) return false;
          break;
        case 'keep':
          if (p.status !== 'keep') return false;
          break;
        case 'reject':
          if (p.status !== 'reject') return false;
          break;
        case 'unreviewed':
          if (p.status !== 'unreviewed') return false;
          break;
        case 'exact_duplicates':
          if (!duplicateData.exactIds.has(p.id)) return false;
          break;
        case 'similar':
          if (!duplicateData.similarIds.has(p.id)) return false;
          break;
        case 'soft':
          if (p.sharpness === undefined || p.sharpness >= checkConfig.params.blurMaxSharpness) {
            return false;
          }
          break;
        case 'low_res':
          if (p.megapixels === undefined || p.megapixels >= checkConfig.params.minMegapixels) {
            return false;
          }
          break;
        case 'unsupported':
          if (p.supported) return false;
          break;
        default:
          break;
      }

      if (filter.camera && formatCameraLabel(p) !== filter.camera) return false;
      if (filter.subfolder && p.folder !== filter.subfolder) return false;
      if (filter.extension && (p.extension || 'other') !== filter.extension) return false;
      if (
        filter.yearMonth &&
        formatYearMonth(getEffectiveTimestamp(p), t.unknownDate) !== filter.yearMonth
      ) {
        return false;
      }

      if (query) {
        const hay =
          `${p.name} ${p.folder} ${formatCameraLabel(p)} ${p.exif?.lens ?? ''} ${p.extension}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }

      return true;
    });

    const dir = filter.sortDir === 'asc' ? 1 : -1;
    filtered.sort((a, b) => {
      switch (filter.sortBy) {
        case 'name':
          return a.name.localeCompare(b.name) * dir;
        case 'size':
          return (a.size - b.size) * dir;
        case 'dimensions': {
          const areaA = (a.width ?? 0) * (a.height ?? 0);
          const areaB = (b.width ?? 0) * (b.height ?? 0);
          return (areaA - areaB) * dir;
        }
        case 'sharpness':
          return ((a.sharpness ?? -1) - (b.sharpness ?? -1)) * dir;
        case 'quality':
          return ((a.qualityScore ?? -1) - (b.qualityScore ?? -1)) * dir;
        case 'status': {
          const rank: Record<PhotoStatus, number> = { keep: 2, unreviewed: 1, reject: 0 };
          return (rank[a.status] - rank[b.status]) * dir;
        }
        case 'dateTaken':
        default:
          return (getEffectiveTimestamp(a) - getEffectiveTimestamp(b)) * dir;
      }
    });

    return filtered;
  }, [
    photos,
    filter,
    duplicateData.exactIds,
    duplicateData.similarIds,
    checkConfig.params.blurMaxSharpness,
    checkConfig.params.minMegapixels,
    t.unknownDate,
  ]);

  const selectedPhotos = useMemo(
    () => photos.filter((p) => selectedIds.has(p.id)),
    [photos, selectedIds]
  );

  const keptPhotos = useMemo(() => photos.filter((p) => p.status === 'keep'), [photos]);

  const handleSetStatus = useCallback((id: string, status: PhotoStatus) => {
    setPhotos((prev) => prev.map((p) => (p.id === id ? { ...p, status } : p)));
  }, []);

  const handleBatchSetStatus = useCallback((updates: Array<{ id: string; status: PhotoStatus }>) => {
    const map = new Map(updates.map((u) => [u.id, u.status]));
    setPhotos((prev) =>
      prev.map((p) => {
        const next = map.get(p.id);
        return next ? { ...p, status: next } : p;
      })
    );
  }, []);

  const handleRotate = useCallback((id: string) => {
    setPhotos((prev) =>
      prev.map((p) => (p.id === id ? { ...p, rotation: (p.rotation + 90) % 360 } : p))
    );
  }, []);

  const handleToggleSelect = useCallback(
    (id: string, shiftKey: boolean) => {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        if (shiftKey && lastSelectedIdRef.current) {
          const idxA = visiblePhotos.findIndex((p) => p.id === lastSelectedIdRef.current);
          const idxB = visiblePhotos.findIndex((p) => p.id === id);
          if (idxA !== -1 && idxB !== -1) {
            const [lo, hi] = idxA < idxB ? [idxA, idxB] : [idxB, idxA];
            for (let i = lo; i <= hi; i += 1) {
              next.add(visiblePhotos[i].id);
            }
            return next;
          }
        }
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
      lastSelectedIdRef.current = id;
    },
    [visiblePhotos]
  );

  const handleToggleSelectAll = useCallback(() => {
    setSelectedIds((prev) => {
      const allVisibleSelected =
        visiblePhotos.length > 0 && visiblePhotos.every((p) => prev.has(p.id));
      if (allVisibleSelected) return new Set();
      return new Set(visiblePhotos.map((p) => p.id));
    });
  }, [visiblePhotos]);

  const handleApplyStatusToSelected = (status: PhotoStatus) => {
    if (selectedIds.size === 0) return;
    setPhotos((prev) => prev.map((p) => (selectedIds.has(p.id) ? { ...p, status } : p)));
    notify(t.toasts.markedBatch(selectedIds.size, status));
  };

  const handleRotateSelected = () => {
    if (selectedIds.size === 0) return;
    setPhotos((prev) =>
      prev.map((p) =>
        selectedIds.has(p.id) && p.supported ? { ...p, rotation: (p.rotation + 90) % 360 } : p
      )
    );
  };

  const handleSort = (field: SortField) => {
    setFilter((prev) => ({
      ...prev,
      sortBy: field,
      sortDir: prev.sortBy === field && prev.sortDir === 'desc' ? 'asc' : 'desc',
    }));
  };

  const updateFilter = useCallback((patch: Partial<FilterState>) => {
    setFilter((prev) => ({ ...prev, ...patch }));
    if (patch.collection !== undefined) {
      setActiveTab((tab) => (tab === 'duplicates' || tab === 'export' ? 'library' : tab));
    }
  }, []);

  const resetFilters = useCallback(() => {
    setFilter((prev) => ({
      ...DEFAULT_FILTER,
      sortBy: prev.sortBy,
      sortDir: prev.sortDir,
    }));
  }, []);

  // Loupe modal navigation
  const loupeIndex = useMemo(() => {
    if (!loupePhotoId) return -1;
    const idx = visiblePhotos.findIndex((p) => p.id === loupePhotoId);
    if (idx !== -1) return idx;
    return photos.findIndex((p) => p.id === loupePhotoId);
  }, [loupePhotoId, visiblePhotos, photos]);

  const loupeList = useMemo(() => {
    if (!loupePhotoId) return visiblePhotos;
    return visiblePhotos.some((p) => p.id === loupePhotoId) ? visiblePhotos : photos;
  }, [loupePhotoId, visiblePhotos, photos]);

  const activeLoupePhoto = loupePhotoId ? photosById.get(loupePhotoId) : undefined;

  const matchingDuplicatesForLoupe = useMemo(() => {
    if (!activeLoupePhoto) return [];
    const ids = new Set<string>();
    for (const g of [...duplicateData.exactGroups, ...duplicateData.similarGroups]) {
      if (g.photoIds.includes(activeLoupePhoto.id)) {
        g.photoIds.forEach((id) => {
          if (id !== activeLoupePhoto.id) ids.add(id);
        });
      }
    }
    return Array.from(ids)
      .map((id) => photosById.get(id))
      .filter((p): p is PhotoItem => Boolean(p));
  }, [activeLoupePhoto, duplicateData, photosById]);

  const navItems: Array<{ id: WorkspaceTab; label: string }> = [
    { id: 'library', label: t.nav.library },
    { id: 'duplicates', label: t.nav.duplicates },
    { id: 'table', label: t.nav.table },
    { id: 'export', label: t.nav.export },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-zinc-50 text-zinc-900 dark:bg-[#0e0f12] dark:text-zinc-100">
      {/* Hidden native inputs for cross-browser & iframe fallback */}
      <input
        ref={folderInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={handleFolderInputChange}
        {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
      />
      <input
        ref={filesInputRef}
        type="file"
        multiple
        accept="image/*,.raw,.cr2,.cr3,.nef,.nrw,.arw,.dng,.orf,.rw2,.pef,.raf,.heic,.heif,.tif,.tiff"
        className="hidden"
        onChange={handleFilesInputChange}
      />

      {/* Top Bar — strict 3-zone contract */}
      <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-8 border-b border-zinc-200 bg-white/95 px-5 backdrop-blur-sm dark:border-zinc-800/90 dark:bg-[#0e0f12]/95">
        {/* Zone 1: single wordmark element */}
        <button
          type="button"
          onClick={handleGoHome}
          title={source ? t.autonomous.backToHome : undefined}
          className="font-display text-lg font-semibold tracking-tight text-zinc-950 dark:text-zinc-50 whitespace-nowrap shrink-0 cursor-pointer"
        >
          Lighttable
        </button>

        {/* Zone 2: concise single-line nav links */}
        {source && appMode === 'expert' ? (
          <nav
            aria-label={lang === 'cs' ? 'Zobrazení pracovní plochy' : 'Workspace views'}
            className="flex items-center gap-5 sm:gap-6"
          >
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`relative py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'text-zinc-950 dark:text-zinc-50'
                      : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute inset-x-0 -bottom-[17px] h-[2px] bg-zinc-950 dark:bg-zinc-100" />
                  )}
                </button>
              );
            })}
          </nav>
        ) : (
          <nav
            aria-label={lang === 'cs' ? 'Nastavení' : 'Settings'}
            className="flex items-center gap-5 text-sm font-medium text-zinc-500 dark:text-zinc-400"
          >
            <div
              className="inline-flex items-center gap-1.5 font-mono text-xs whitespace-nowrap shrink-0"
              role="group"
              aria-label={t.nav.language}
            >
              <button
                type="button"
                onClick={() => setLang('cs')}
                aria-pressed={lang === 'cs'}
                className={`cursor-pointer transition-colors ${
                  lang === 'cs'
                    ? 'font-semibold text-zinc-950 dark:text-zinc-50'
                    : 'text-zinc-400 hover:text-zinc-900 dark:text-zinc-500 dark:hover:text-zinc-200'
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
                    : 'text-zinc-400 hover:text-zinc-900 dark:text-zinc-500 dark:hover:text-zinc-200'
                }`}
              >
                EN
              </button>
            </div>
            <button
              type="button"
              onClick={() => setTheme((cur) => (cur === 'dark' ? 'light' : 'dark'))}
              className="hidden sm:inline hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {theme === 'dark' ? t.nav.daylight : t.nav.darkroom}
            </button>
            {source && (
              <button
                type="button"
                onClick={() => setAppMode('expert')}
                className="hidden sm:inline hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {t.nav.expertMode}
              </button>
            )}
          </nav>
        )}

        {/* Zone 3: 1 primary action */}
        <button
          type="button"
          onClick={handleOpenFolder}
          className="inline-flex min-h-[34px] items-center gap-2 rounded-lg bg-zinc-900 px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white whitespace-nowrap shrink-0 cursor-pointer"
        >
          <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
          {t.nav.openFolder}
        </button>
      </header>

      {/* Main Content */}
      {appMode === 'simple' || !source ? (
        <AutonomousFlow
          source={source}
          photos={photos}
          analyzingCount={analyzingCount}
          entries={classification.entries}
          byBucket={classification.byBucket}
          counts={classification.counts}
          sizes={classification.sizes}
          exactGroups={duplicateData.exactGroups}
          similarGroups={duplicateData.similarGroups}
          checkConfig={checkConfig}
          bestPicks={bestPicksOptions}
          enhance={enhanceOptions}
          faceStatus={faceStatus}
          faceProgress={faceProgress}
          faceError={faceError}
          isDragging={isDragging}
          onPickFolder={handleOpenFolder}
          onToggleCheck={handleToggleAutoCheck}
          onUpdateCheckParam={handleUpdateCheckParam}
          onResetCheckConfig={handleResetCheckConfig}
          onRetryFaceAnalysis={handleRetryFaceAnalysis}
          onUpdateBestPicks={handleUpdateBestPicks}
          onUpdateEnhance={handleUpdateEnhance}
          onOverrideBucket={handleOverrideBucket}
          onOpenLoupe={handleOpenLoupe}
          socialAiRecs={socialAiRecs}
          onSaveSocialAiRecs={(recs) => {
            if (recs.length === 0) return;
            setSocialAiRecs((prev) => {
              const next = { ...prev };
              for (const rec of recs) next[rec.photoId] = rec;
              return next;
            });
          }}
          onOpenExpertDuplicates={() => {
            setAppMode('expert');
            setActiveTab('duplicates');
          }}
          onOpenExpert={() => setAppMode('expert')}
          onGoHome={handleGoHome}
          onNotify={notify}
        />
      ) : (
        <div className="flex min-h-0 flex-1">
          <Sidebar
            source={source}
            counts={counts}
            filter={filter}
            cameras={cameras}
            subfolders={subfolders}
            extensions={extensions}
            yearMonths={yearMonths}
            autoCheck={autoCheck}
            isScanning={isScanning}
            analyzingCount={analyzingCount}
            totalCount={photos.length}
            theme={theme}
            onToggleTheme={() => setTheme((cur) => (cur === 'dark' ? 'light' : 'dark'))}
            onUpdateFilter={updateFilter}
            onResetFilters={resetFilters}
            onRescan={() => void rescanCurrentFolder(false)}
            onToggleAutoCheck={() => setAutoCheck((v) => !v)}
            onOpenDifferentFolder={handleOpenFolder}
            onSwitchToSimple={() => setAppMode('simple')}
            mobileOpen={mobileSidebarOpen}
            onCloseMobile={() => setMobileSidebarOpen(false)}
          />

          <main className="flex min-w-0 flex-1 flex-col gap-5 p-5 lg:p-6">
            {/* Workspace toolbar for Library & Table tabs */}
            {(activeTab === 'library' || activeTab === 'table') && (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-1 items-center gap-2.5 min-w-[220px]">
                  <button
                    type="button"
                    onClick={() => setMobileSidebarOpen(true)}
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-zinc-300 bg-white text-zinc-700 lg:hidden dark:border-zinc-700 dark:bg-[#15171b] dark:text-zinc-200 cursor-pointer"
                    aria-label={t.toolbar.openFilters}
                  >
                    <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                  </button>

                  <div className="relative flex-1 max-w-sm">
                    <Search
                      className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={filter.search}
                      onChange={(e) => updateFilter({ search: e.target.value })}
                      placeholder={t.toolbar.searchPlaceholder}
                      className="min-h-[36px] w-full rounded-lg border border-zinc-300 bg-white pr-3 pl-9 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-blue-500 focus:outline-none dark:border-zinc-800 dark:bg-[#15171b] dark:text-zinc-100 dark:placeholder:text-zinc-500"
                    />
                  </div>

                  <span className="hidden text-xs text-zinc-500 dark:text-zinc-400 sm:inline tabular-nums whitespace-nowrap shrink-0">
                    {t.toolbar.shown(visiblePhotos.length)}
                  </span>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <select
                    aria-label={t.toolbar.sortLabel}
                    value={`${filter.sortBy}:${filter.sortDir}`}
                    onChange={(e) => {
                      const [sortBy, sortDir] = e.target.value.split(':') as [
                        SortField,
                        'asc' | 'desc',
                      ];
                      updateFilter({ sortBy, sortDir });
                    }}
                    className="min-h-[36px] rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs text-zinc-800 focus:border-blue-500 focus:outline-none dark:border-zinc-800 dark:bg-[#15171b] dark:text-zinc-200"
                  >
                    <option value="dateTaken:desc">{t.toolbar.sortOptions.newest}</option>
                    <option value="dateTaken:asc">{t.toolbar.sortOptions.oldest}</option>
                    <option value="name:asc">{t.toolbar.sortOptions.nameAsc}</option>
                    <option value="name:desc">{t.toolbar.sortOptions.nameDesc}</option>
                    <option value="size:desc">{t.toolbar.sortOptions.largest}</option>
                    <option value="dimensions:desc">{t.toolbar.sortOptions.resolution}</option>
                    <option value="quality:desc">{t.toolbar.sortOptions.quality}</option>
                    <option value="sharpness:desc">{t.toolbar.sortOptions.sharpest}</option>
                    <option value="sharpness:asc">{t.toolbar.sortOptions.softest}</option>
                  </select>

                  {activeTab === 'library' && (
                    <div
                      className="inline-flex items-center rounded-lg border border-zinc-200 bg-zinc-100 p-0.5 dark:border-zinc-800 dark:bg-[#15171b]"
                      role="group"
                      aria-label={t.toolbar.densityLabel}
                    >
                      {(
                        [
                          { id: 'compact', Icon: LayoutGrid, label: t.toolbar.compactGrid },
                          { id: 'medium', Icon: Grid2x2, label: t.toolbar.mediumGrid },
                          { id: 'large', Icon: Square, label: t.toolbar.largeGrid },
                        ] as const
                      ).map(({ id, Icon, label }) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setDensity(id)}
                          aria-label={label}
                          title={label}
                          className={`inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors cursor-pointer ${
                            density === id
                              ? 'bg-white text-zinc-950 shadow-sm dark:bg-zinc-800 dark:text-zinc-50'
                              : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Contextual selection bar */}
            {selectedIds.size > 0 && activeTab !== 'export' && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-500/30 bg-blue-50/80 px-4 py-2.5 dark:border-blue-500/30 dark:bg-blue-950/25">
                <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100 tabular-nums">
                  {t.toolbar.selectedCount(selectedIds.size)}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleApplyStatusToSelected('keep')}
                    className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 cursor-pointer"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    {t.toolbar.keep}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyStatusToSelected('reject')}
                    className="inline-flex items-center gap-1 rounded bg-rose-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-rose-500 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                    {t.toolbar.reject}
                  </button>
                  <button
                    type="button"
                    onClick={handleRotateSelected}
                    className="inline-flex items-center gap-1 rounded border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                    {t.toolbar.rotate}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('export')}
                    className="inline-flex items-center gap-1 rounded border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    {t.toolbar.export}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedIds(new Set())}
                    className="px-2 py-1 text-xs text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
                  >
                    {t.toolbar.clear}
                  </button>
                </div>
              </div>
            )}

            {/* Mobile filters button on Duplicates/Export */}
            {(activeTab === 'duplicates' || activeTab === 'export') && (
              <div className="lg:hidden">
                <button
                  type="button"
                  onClick={() => setMobileSidebarOpen(true)}
                  className="inline-flex min-h-[36px] items-center gap-2 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 dark:border-zinc-700 dark:bg-[#15171b] dark:text-zinc-200 cursor-pointer"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                  {t.toolbar.folderAndFilters}
                </button>
              </div>
            )}

            {activeTab === 'library' && (
              <ContactGrid
                photos={visiblePhotos}
                selectedIds={selectedIds}
                exactIds={duplicateData.exactIds}
                similarIds={duplicateData.similarIds}
                density={density}
                onToggleSelect={handleToggleSelect}
                onSetStatus={handleSetStatus}
                onRotate={handleRotate}
                onOpenLoupe={(id) => setLoupePhotoId(id)}
                onClearFilters={resetFilters}
              />
            )}

            {activeTab === 'table' && (
              <InspectionTable
                photos={visiblePhotos}
                selectedIds={selectedIds}
                exactIds={duplicateData.exactIds}
                similarIds={duplicateData.similarIds}
                sortBy={filter.sortBy}
                sortDir={filter.sortDir}
                onSort={handleSort}
                onToggleSelect={handleToggleSelect}
                onToggleSelectAll={handleToggleSelectAll}
                onSetStatus={handleSetStatus}
                onOpenLoupe={(id) => setLoupePhotoId(id)}
              />
            )}

            {activeTab === 'duplicates' && (
              <DuplicateView
                photosById={photosById}
                exactGroups={duplicateData.exactGroups}
                similarGroups={duplicateData.similarGroups}
                similarityPercent={checkConfig.params.similarityPercent}
                onChangeSimilarityPercent={(val) =>
                  handleUpdateCheckParam('similarityPercent', val)
                }
                analyzingCount={analyzingCount}
                onSetStatus={handleSetStatus}
                onBatchSetStatus={handleBatchSetStatus}
                onOpenLoupe={(id) => setLoupePhotoId(id)}
              />
            )}

            {activeTab === 'export' && (
              <ExportView
                source={source}
                allPhotos={photos}
                visiblePhotos={visiblePhotos}
                selectedPhotos={selectedPhotos}
                keptPhotos={keptPhotos}
                onNotify={notify}
              />
            )}
          </main>
        </div>
      )}

      <LegalFooter onNotify={notify} />

      {/* Full-window drag overlay */}
      {isDragging && source && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/70 backdrop-blur-xs">
          <div className="flex flex-col items-center gap-3 rounded-xl border-2 border-dashed border-blue-400 bg-[#15171b] px-10 py-8 text-center text-zinc-100">
            <Upload className="h-8 w-8 text-blue-400" aria-hidden="true" />
            <p className="font-display text-lg font-semibold">{t.dropOverlay.title}</p>
            <p className="text-xs text-zinc-400">{t.dropOverlay.subtitle}</p>
          </div>
        </div>
      )}

      {/* Fullscreen Loupe Modal */}
      {activeLoupePhoto && (
        <LoupeModal
          photo={activeLoupePhoto}
          index={Math.max(0, loupeIndex)}
          total={loupeList.length}
          matchingDuplicates={matchingDuplicatesForLoupe}
          enhanceOptions={enhanceOptions}
          initialShowEnhanced={loupeStartEnhanced}
          onClose={() => {
            setLoupePhotoId(null);
            setLoupeStartEnhanced(false);
          }}
          onPrev={() => {
            if (loupeList.length < 2) return;
            const prevIdx = (loupeIndex - 1 + loupeList.length) % loupeList.length;
            setLoupePhotoId(loupeList[prevIdx].id);
          }}
          onNext={() => {
            if (loupeList.length < 2) return;
            const nextIdx = (loupeIndex + 1) % loupeList.length;
            setLoupePhotoId(loupeList[nextIdx].id);
          }}
          onSelectPhoto={(id) => setLoupePhotoId(id)}
          onSetStatus={handleSetStatus}
          onRotate={handleRotate}
          onUpdateEnhance={handleUpdateEnhance}
          savedSocialRec={socialAiRecs[activeLoupePhoto.id] ?? null}
          onSaveSocialRec={(rec) =>
            setSocialAiRecs((prev) => ({ ...prev, [rec.photoId]: rec }))
          }
          onNotify={notify}
        />
      )}

      {/* Subtle transient feedback toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed right-5 bottom-5 z-50 rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-2.5 text-xs font-medium text-zinc-100 shadow-lg dark:border-zinc-700 dark:bg-zinc-100 dark:text-zinc-950"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
