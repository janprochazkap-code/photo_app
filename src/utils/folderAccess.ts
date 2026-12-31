import type { PhotoItem, SavedCullingState } from '../types';

export const SUPPORTED_EXTENSIONS = new Set([
  'jpg',
  'jpeg',
  'png',
  'webp',
  'gif',
  'avif',
  'bmp',
  'svg',
  'jfif',
]);

export const RAW_OR_UNSUPPORTED_EXTENSIONS = new Set([
  'raw',
  'cr2',
  'cr3',
  'nef',
  'nrw',
  'arw',
  'srf',
  'sr2',
  'dng',
  'orf',
  'rw2',
  'pef',
  'raf',
  'heic',
  'heif',
  'tif',
  'tiff',
]);

interface DirectoryPickerOptions {
  mode?: 'read' | 'readwrite';
  id?: string;
}

interface ExtendedDirectoryHandle extends FileSystemDirectoryHandle {
  queryPermission?(desc: { mode: 'read' | 'readwrite' }): Promise<PermissionState>;
  requestPermission?(desc: { mode: 'read' | 'readwrite' }): Promise<PermissionState>;
}

interface ExtendedWindow extends Window {
  showDirectoryPicker?: (options?: DirectoryPickerOptions) => Promise<ExtendedDirectoryHandle>;
}

export interface DiscoveredFile {
  file: File;
  relativePath: string;
  folder: string;
  extension: string;
  supported: boolean;
}

export function getExtension(filename: string): string {
  const idx = filename.lastIndexOf('.');
  if (idx === -1 || idx === filename.length - 1) return '';
  return filename.slice(idx + 1).toLowerCase();
}

export function isImageFile(file: File): { isImage: boolean; supported: boolean; extension: string } {
  const extension = getExtension(file.name);
  if (SUPPORTED_EXTENSIONS.has(extension)) {
    return { isImage: true, supported: true, extension };
  }
  if (RAW_OR_UNSUPPORTED_EXTENSIONS.has(extension)) {
    return { isImage: true, supported: false, extension };
  }
  if (file.type.startsWith('image/')) {
    const supported = !file.type.includes('heic') && !file.type.includes('heif') && !file.type.includes('tiff');
    return { isImage: true, supported, extension: extension || file.type.split('/')[1] || 'img' };
  }
  return { isImage: false, supported: false, extension };
}

function getFolderLabel(relativePath: string): string {
  const parts = relativePath.split('/').filter(Boolean);
  if (parts.length <= 1) return 'Root';
  return parts.slice(0, -1).join('/');
}

export function supportsDirectoryPicker(): boolean {
  if (typeof window === 'undefined') return false;
  return typeof (window as ExtendedWindow).showDirectoryPicker === 'function';
}

export function isLikelyIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export async function pickDirectoryHandle(): Promise<{
  handle?: FileSystemDirectoryHandle;
  fallbackNeeded: boolean;
  cancelled: boolean;
  canWrite: boolean;
}> {
  const extWin = window as ExtendedWindow;
  if (typeof extWin.showDirectoryPicker !== 'function') {
    return { fallbackNeeded: true, cancelled: false, canWrite: false };
  }

  try {
    // Source folder is strictly read-only so originals can never be modified or deleted.
    const handle = await extWin.showDirectoryPicker({ mode: 'read' });
    return { handle, fallbackNeeded: false, cancelled: false, canWrite: false };
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'AbortError') {
      return { fallbackNeeded: false, cancelled: true, canWrite: false };
    }
    // SecurityError occurs inside cross-origin iframes (like embedded previews).
    return { fallbackNeeded: true, cancelled: false, canWrite: false };
  }
}

export async function pickOutputDirectoryHandle(): Promise<{
  handle?: FileSystemDirectoryHandle;
  fallbackNeeded: boolean;
  cancelled: boolean;
}> {
  const extWin = window as ExtendedWindow;
  if (typeof extWin.showDirectoryPicker !== 'function') {
    return { fallbackNeeded: true, cancelled: false };
  }

  try {
    const handle = await extWin.showDirectoryPicker({ mode: 'readwrite' });
    return { handle, fallbackNeeded: false, cancelled: false };
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'AbortError') {
      return { fallbackNeeded: false, cancelled: true };
    }
    return { fallbackNeeded: true, cancelled: false };
  }
}

export async function isSameDirectoryHandle(
  a?: FileSystemDirectoryHandle,
  b?: FileSystemDirectoryHandle
): Promise<boolean> {
  if (!a || !b) return false;
  try {
    return await a.isSameEntry(b);
  } catch {
    return false;
  }
}

export async function ensureWritePermission(handle: FileSystemDirectoryHandle): Promise<boolean> {
  const ext = handle as ExtendedDirectoryHandle;
  try {
    if (typeof ext.queryPermission === 'function') {
      const current = await ext.queryPermission({ mode: 'readwrite' });
      if (current === 'granted') return true;
    }
    if (typeof ext.requestPermission === 'function') {
      const granted = await ext.requestPermission({ mode: 'readwrite' });
      return granted === 'granted';
    }
    return true;
  } catch {
    return false;
  }
}

export async function scanDirectoryHandle(
  rootHandle: FileSystemDirectoryHandle,
  prefix = ''
): Promise<DiscoveredFile[]> {
  const results: DiscoveredFile[] = [];
  const extHandle = rootHandle as ExtendedDirectoryHandle;

  for await (const entry of extHandle.values()) {
    // Skip hidden/system directories and our own export folders
    if (
      entry.name.startsWith('.') ||
      entry.name === '_lighttable_exports' ||
      entry.name.startsWith('Lighttable_Vysledek_') ||
      entry.name.startsWith('Lighttable_Result_')
    ) {
      continue;
    }
    const relPath = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.kind === 'directory') {
      const nested = await scanDirectoryHandle(entry as FileSystemDirectoryHandle, relPath);
      results.push(...nested);
    } else if (entry.kind === 'file') {
      const file = await (entry as FileSystemFileHandle).getFile();
      const check = isImageFile(file);
      if (check.isImage) {
        results.push({
          file,
          relativePath: relPath,
          folder: getFolderLabel(relPath),
          extension: check.extension,
          supported: check.supported,
        });
      }
    }
  }

  return results;
}

export function normalizeFileList(fileList: FileList | File[]): {
  folderName: string;
  files: DiscoveredFile[];
} {
  const arr = Array.from(fileList);
  const files: DiscoveredFile[] = [];
  let rootName = 'Selected photos';

  for (const file of arr) {
    const check = isImageFile(file);
    if (!check.isImage) continue;

    const rawRel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    const parts = rawRel.split('/').filter(Boolean);
    if (parts.length > 1 && rootName === 'Selected photos') {
      rootName = parts[0];
    }
    const strippedRel = parts.length > 1 ? parts.slice(1).join('/') : parts[0];

    files.push({
      file,
      relativePath: strippedRel,
      folder: getFolderLabel(strippedRel),
      extension: check.extension,
      supported: check.supported,
    });
  }

  return { folderName: rootName, files };
}

interface WebkitFileSystemEntry {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  fullPath: string;
  file?: (success: (file: File) => void, err?: (e: Error) => void) => void;
  createReader?: () => {
    readEntries: (
      success: (entries: WebkitFileSystemEntry[]) => void,
      err?: (e: Error) => void
    ) => void;
  };
}

async function readEntryRecursively(
  entry: WebkitFileSystemEntry,
  prefix = ''
): Promise<DiscoveredFile[]> {
  if (
    entry.name.startsWith('.') ||
    entry.name === '_lighttable_exports' ||
    entry.name.startsWith('Lighttable_Vysledek_') ||
    entry.name.startsWith('Lighttable_Result_')
  ) {
    return [];
  }

  if (entry.isFile && entry.file) {
    const file = await new Promise<File>((resolve, reject) => {
      entry.file!(resolve, reject);
    });
    const check = isImageFile(file);
    if (!check.isImage) return [];
    const relPath = prefix ? `${prefix}/${entry.name}` : entry.name;
    return [
      {
        file,
        relativePath: relPath,
        folder: getFolderLabel(relPath),
        extension: check.extension,
        supported: check.supported,
      },
    ];
  }

  if (entry.isDirectory && entry.createReader) {
    const reader = entry.createReader();
    const allEntries: WebkitFileSystemEntry[] = [];

    while (true) {
      const batch = await new Promise<WebkitFileSystemEntry[]>((resolve, reject) => {
        reader.readEntries(resolve, reject);
      });
      if (!batch.length) break;
      allEntries.push(...batch);
    }

    const nestedResults: DiscoveredFile[] = [];
    for (const child of allEntries) {
      const nextPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
      const items = await readEntryRecursively(child, nextPrefix);
      nestedResults.push(...items);
    }
    return nestedResults;
  }

  return [];
}

export async function extractDroppedFiles(dataTransfer: DataTransfer): Promise<{
  folderName: string;
  files: DiscoveredFile[];
}> {
  const items = Array.from(dataTransfer.items || []);
  const entries: WebkitFileSystemEntry[] = [];
  let folderName = 'Dropped photos';

  for (const item of items) {
    const withEntry = item as DataTransferItem & {
      webkitGetAsEntry?: () => WebkitFileSystemEntry | null;
    };
    if (typeof withEntry.webkitGetAsEntry === 'function') {
      const entry = withEntry.webkitGetAsEntry();
      if (entry) entries.push(entry);
    }
  }

  if (entries.length === 0) {
    return normalizeFileList(dataTransfer.files);
  }

  const collected: DiscoveredFile[] = [];
  if (entries.length === 1 && entries[0].isDirectory) {
    folderName = entries[0].name;
    const reader = entries[0].createReader?.();
    if (reader) {
      const children: WebkitFileSystemEntry[] = [];
      while (true) {
        const batch = await new Promise<WebkitFileSystemEntry[]>((resolve, reject) => {
          reader.readEntries(resolve, reject);
        });
        if (!batch.length) break;
        children.push(...batch);
      }
      for (const child of children) {
        collected.push(...(await readEntryRecursively(child, '')));
      }
    }
  } else {
    for (const entry of entries) {
      if (entry.isDirectory && folderName === 'Dropped photos') {
        folderName = entry.name;
      }
      collected.push(...(await readEntryRecursively(entry, '')));
    }
  }

  return { folderName, files: collected };
}

export function buildPhotoId(relativePath: string, size: number, lastModified: number): string {
  return `${relativePath}::${size}::${lastModified}`;
}

export function createInitialPhotoItem(
  discovered: DiscoveredFile,
  isNew: boolean,
  saved?: SavedCullingState
): PhotoItem {
  const id = buildPhotoId(discovered.relativePath, discovered.file.size, discovered.file.lastModified);
  return {
    id,
    file: discovered.file,
    name: discovered.file.name,
    relativePath: discovered.relativePath,
    folder: discovered.folder,
    extension: discovered.extension,
    mimeType: discovered.file.type || `image/${discovered.extension}`,
    size: discovered.file.size,
    lastModified: discovered.file.lastModified,
    supported: discovered.supported,
    status: saved?.statuses[id] ?? 'unreviewed',
    rotation: saved?.rotations[id] ?? 0,
    isNew,
    analyzed: false,
  };
}

function hashStringHex(input: string): string {
  // Two independent 32-bit FNV-1a passes -> compact 16-hex-char identifier without storing names
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `${part1}${part2}`;
}

export function buildFolderFingerprint(name: string, files: DiscoveredFile[]): string {
  const sample = files
    .slice(0, 8)
    .map((f) => `${f.relativePath}:${f.file.size}`)
    .join('|');
  const digest = hashStringHex(`${name}::${files.length}::${sample}`);
  return `lighttable_cull_${digest}`;
}

export function loadSavedCullingState(fingerprint: string): SavedCullingState {
  try {
    const raw = localStorage.getItem(fingerprint);
    if (!raw) return { statuses: {}, rotations: {} };
    const parsed = JSON.parse(raw) as Partial<SavedCullingState>;
    return {
      statuses: parsed.statuses ?? {},
      rotations: parsed.rotations ?? {},
    };
  } catch {
    return { statuses: {}, rotations: {} };
  }
}

export function saveCullingState(fingerprint: string, items: PhotoItem[]): void {
  try {
    const statuses: SavedCullingState['statuses'] = {};
    const rotations: SavedCullingState['rotations'] = {};
    for (const item of items) {
      if (item.status !== 'unreviewed') statuses[item.id] = item.status;
      if (item.rotation !== 0) rotations[item.id] = item.rotation;
    }
    localStorage.setItem(fingerprint, JSON.stringify({ statuses, rotations }));
  } catch {
    // Ignore storage quota issues
  }
}

export function clearAllSavedCullingStates(): void {
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key && key.startsWith('lighttable_cull_')) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage access issues
  }
}
