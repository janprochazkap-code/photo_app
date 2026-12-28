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

export type SortField = 'name' | 'dateTaken' | 'size' | 'dimensions' | 'sharpness' | 'status';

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
  /** RGB + Luminance 32-bin histogram */
  histogram?: HistogramData;
  /** 4 dominant color hex swatches */
  palette?: string[];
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

export type AutonomousBucket = 'keep' | 'duplicate' | 'similar' | 'blurry' | 'unsupported';

export interface ClassificationReason {
  code:
    | 'keep_unique'
    | 'keep_best_exact'
    | 'keep_best_similar'
    | 'duplicate_of'
    | 'similar_to'
    | 'blurry_score'
    | 'unsupported_raw'
    | 'decode_error'
    | 'user_override';
  refName?: string;
  score?: number;
}

export interface ClassificationEntry {
  photoId: string;
  suggestedBucket: AutonomousBucket;
  bucket: AutonomousBucket;
  overridden: boolean;
  reason: ClassificationReason;
  suggestedReason: ClassificationReason;
}

export interface AutonomousOptions {
  groupKeptByMonth: boolean;
  includeJsonLog: boolean;
  includeCsvLog: boolean;
}

export interface AutonomousSaveResult {
  folderName: string;
  totalSaved: number;
  counts: Record<AutonomousBucket, number>;
  usedZip: boolean;
}

