export type PhotoStatus = 'unreviewed' | 'keep' | 'reject';

export type WorkspaceTab = 'library' | 'duplicates' | 'table' | 'export';

export type CollectionFilter =
  | 'all'
  | 'new'
  | 'keep'
  | 'reject'
  | 'unreviewed'
  | 'exact_duplicates'
  | 'similar'
  | 'soft'
  | 'low_res'
  | 'unsupported';

export type SortField =
  | 'name'
  | 'dateTaken'
  | 'size'
  | 'dimensions'
  | 'sharpness'
  | 'quality'
  | 'status';

export type SortDirection = 'asc' | 'desc';

export type GridDensity = 'compact' | 'medium' | 'large';

export interface PhotoExif {
  make?: string;
  model?: string;
  lens?: string;
  dateTaken?: number;
  focalLength?: number;
  aperture?: number;
  exposureTime?: number;
  iso?: number;
  latitude?: number;
  longitude?: number;
  orientation?: number;
  colorSpace?: string;
}

export interface HistogramData {
  r: number[];
  g: number[];
  b: number[];
  l: number[];
}

export interface FaceAnalysisResult {
  faceCount: number;
  eyesClosed: boolean;
  /** Peak blink likelihood 0–100 across detected prominent faces */
  maxBlinkScore: number;
  /** Average/best smile intensity 0–100 across detected faces */
  smileScore: number;
  isSmiling: boolean;
  /** Laplacian sharpness 0–100 measured directly inside detected face box(es) */
  faceSharpness?: number;
  analyzedAt: number;
}

export interface PhotoItem {
  id: string;
  file: File;
  name: string;
  relativePath: string;
  folder: string;
  extension: string;
  mimeType: string;
  size: number;
  lastModified: number;
  supported: boolean;
  /** Preview URL (object URL) created lazily or during scan */
  previewUrl?: string;
  /** Compact thumbnail data URL for fast scrolling without decoding full raw JPEGs */
  thumbnailUrl?: string;
  width?: number;
  height?: number;
  aspectRatio?: number;
  megapixels?: number;
  exif?: PhotoExif;
  /** Exact SHA-256 hex digest of file bytes */
  sha256?: string;
  /** 64-bit perceptual difference hash as hex string (16 chars) */
  dhash?: string;
  /** Sharpness score 0-100 computed from Laplacian variance */
  sharpness?: number;
  /** Mean perceived luminance 0-255 */
  brightness?: number;
  /** % pixels clipped pure black / pure white */
  shadowClip?: number;
  highlightClip?: number;
  /** Mean HSV saturation 0-100 */
  meanSaturation?: number;
  /** % near-white desaturated pixels (documents/receipts/white UI) */
  nearWhiteRatio?: number;
  /** % strong local edge pixels (text/UI detection) */
  edgeDensity?: number;
  /** Luminance spread (p95 - p5) 0-255 */
  contrastSpread?: number;
  /** Ratio of edge sharpness in center/thirds vs outer border (>1 means sharp main subject / bokeh) */
  centerSharpnessRatio?: number;
  /** Composite local quality score 0-100 for ranking the best shots */
  qualityScore?: number;
  /** Breakdown of composite quality score (each 0-100) */
  qualityBreakdown?: {
    sharpness: number;
    exposure: number;
    resolution: number;
    color: number;
    composition: number;
  };
  /** RGB + Luminance 32-bin histogram */
  histogram?: HistogramData;
  /** 4 dominant color hex swatches */
  palette?: string[];
  /** Optional local in-browser MediaPipe face/blink/smile analysis */
  face?: FaceAnalysisResult;
  /** Culling state */
  status: PhotoStatus;
  /** Non-destructive rotation in degrees (0, 90, 180, 270) applied in viewer and exports */
  rotation: number;
  /** True if discovered on a subsequent rescan */
  isNew: boolean;
  /** Analysis completion flag */
  analyzed: boolean;
  /** Optional error if image could not be decoded */
  decodeError?: string;
}

export interface DuplicateGroup {
  id: string;
  type: 'exact' | 'similar';
  photoIds: string[];
  totalSize: number;
  reclaimableSize: number;
  /** Similarity percentage range across members (100 for exact SHA-256 matches) */
  minSimilarityPercent?: number;
  maxSimilarityPercent?: number;
}

export interface FolderSource {
  name: string;
  mode: 'handle' | 'input' | 'drop';
  handle?: FileSystemDirectoryHandle;
  canRescan: boolean;
  canWrite: boolean;
  lastScannedAt: number;
  lastNewCount: number;
  lastRemovedCount: number;
  fingerprint: string;
}

export interface SavedCullingState {
  statuses: Record<string, PhotoStatus>;
  rotations: Record<string, number>;
}

export interface FilterState {
  collection: CollectionFilter;
  search: string;
  camera: string;
  subfolder: string;
  extension: string;
  yearMonth: string;
  sortBy: SortField;
  sortDir: SortDirection;
}

export type ExportScope = 'selected' | 'keep' | 'visible' | 'all';
export type ExportFormat = 'original' | 'image/jpeg' | 'image/webp' | 'image/png';

export interface ExportConfig {
  scope: ExportScope;
  pattern: string;
  customPrefix: string;
  startIndex: number;
  lowercase: boolean;
  format: ExportFormat;
  maxEdge: number; // 0 = original size
  quality: number; // 50-100
  includeCsv: boolean;
  preserveSubfolders: boolean;
}

export interface ScanSummary {
  total: number;
  added: number;
  removed: number;
  unchanged: number;
}

export type AppMode = 'simple' | 'expert';

export type AutonomousBucket =
  | 'keep'
  | 'fair'
  | 'duplicate'
  | 'similar'
  | 'closed_eyes'
  | 'exposure'
  | 'screenshots'
  | 'small'
  | 'blurry'
  | 'unsupported';

export interface AutonomousCheckToggles {
  closedEyes: boolean;
  blur: boolean;
  badExposure: boolean;
  screenshotsDocs: boolean;
  smallImages: boolean;
  resizedDuplicates: boolean;
  lowContrast: boolean;
  highIso: boolean;
}

export interface AutonomousCheckParams {
  /** Minimum visual similarity % (50–99) to group photos as similar / near-duplicates */
  similarityPercent: number;
  /** Similarity % (50–100) at or above which a non-100% copy is auto-classified into Duplicates */
  nearDuplicateMinPercent: number;
  /** Sharpness below this (10–75) is classified as blurry */
  blurMaxSharpness: number;
  /** Sharpness at or above this (65–98) is classified as sharp/kept */
  sharpMinSharpness: number;
  /** Minimum blink score % (30–80) to flag closed eyes */
  blinkThreshold: number;
  /** Average brightness below this (15–75) flags underexposed photos */
  minBrightness: number;
  /** Highlight clipping % (10–60) above which overexposure is flagged */
  maxHighlightClip: number;
  /** Minimum megapixels (0.3–4.0) before flagging small images */
  minMegapixels: number;
  /** Minimum short edge in px (320–1200) before flagging small images */
  minEdgePx: number;
  /** Contrast spread (p95-p5, 20–90) below which a photo is flagged as flat/low-contrast */
  minContrastSpread: number;
  /** ISO above this (800–12800) flags potential high-ISO noise */
  maxIso: number;
}

export interface AutonomousCheckConfig {
  toggles: AutonomousCheckToggles;
  params: AutonomousCheckParams;
}

export interface ClassificationReason {
  code:
    | 'keep_unique'
    | 'keep_best_exact'
    | 'keep_best_similar'
    | 'fair_score'
    | 'duplicate_of'
    | 'resized_duplicate_of'
    | 'near_duplicate_of'
    | 'similar_to'
    | 'closed_eyes_detected'
    | 'screenshot_detected'
    | 'document_detected'
    | 'small_image'
    | 'underexposed'
    | 'overexposed'
    | 'flat_image'
    | 'low_contrast'
    | 'high_iso'
    | 'blurry_score'
    | 'unsupported_raw'
    | 'decode_error'
    | 'user_override';
  refName?: string;
  refDetail?: string;
  score?: number;
}

export type RecommendationSeverity = 'high' | 'medium' | 'info';

export type RecommendationAction =
  | { type: 'open_bucket'; bucket: AutonomousBucket; label: string }
  | { type: 'enable_enhance'; key: keyof Omit<EnhanceOptions, 'scope'>; label: string }
  | { type: 'set_similarity'; percent: number; label: string }
  | { type: 'open_duplicates'; label: string };

export interface InspectionRecommendation {
  id: string;
  severity: RecommendationSeverity;
  title: string;
  description: string;
  action?: RecommendationAction;
}

export interface InspectionSummary {
  healthScore: number;
  verdictTitle: string;
  verdictDetail: string;
  totalCount: number;
  totalSize: number;
  keepCount: number;
  keepPercent: number;
  exactDuplicateCount: number;
  nearDuplicateCount: number;
  similarCount: number;
  duplicateReclaimableSize: number;
  blurryCount: number;
  fairCount: number;
  issueCount: number;
  avgSharpness: number | null;
  avgQuality: number | null;
  recommendations: InspectionRecommendation[];
}

export interface ClassificationEntry {
  photoId: string;
  suggestedBucket: AutonomousBucket;
  bucket: AutonomousBucket;
  overridden: boolean;
  reason: ClassificationReason;
  suggestedReason: ClassificationReason;
}

export type EnhanceScope = 'best_only' | 'kept_best' | 'all_supported';

export interface EnhanceOptions {
  autoLevels: boolean;
  autoWhiteBalance: boolean;
  shadowLift: boolean;
  unsharpMask: boolean;
  vibrance: boolean;
  scope: EnhanceScope;
}

export interface BestPicksOptions {
  enabled: boolean;
  topPercent: number;
  fixedCount?: number;
  diversify?: boolean;
}

export interface AutonomousOptions {
  groupKeptByMonth: boolean;
  includeJsonLog: boolean;
  includeCsvLog: boolean;
  includeAiCaptions?: boolean;
  onlyChangedPhotos?: boolean;
  bestPicks?: BestPicksOptions;
  enhance?: EnhanceOptions;
}

export interface AutonomousSaveResult {
  folderName: string;
  totalSaved: number;
  counts: Record<AutonomousBucket, number>;
  bestPicksCount: number;
  enhancedCount: number;
  toBeDeletedCount?: number;
  skippedCount?: number;
  usedZip: boolean;
}

export type SocialPlatform = 'Instagram' | 'Facebook' | 'Stories/Reels' | 'LinkedIn';
export type SocialCrop = '4:5' | '1:1' | '16:9' | '9:16' | 'original';

export interface SocialPhotoRecommendation {
  photoId: string;
  socialScore: number;
  bestPlatforms: SocialPlatform[];
  recommendedCrop: SocialCrop;
  headline: string;
  tips: string[];
  suggestedEnhance: Pick<
    EnhanceOptions,
    'autoLevels' | 'autoWhiteBalance' | 'shadowLift' | 'unsharpMask' | 'vibrance'
  >;
  captionIdea: string;
}

export interface SocialReviewResult {
  overallSummary: string;
  recommendations: SocialPhotoRecommendation[];
  analyzedAt: number;
}

