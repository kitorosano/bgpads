import { BrowserWindow, dialog, type OpenDialogOptions } from 'electron';
import * as fs from 'fs';
import * as path from 'path';

export const AUDIO_EXTENSIONS = ['mp3', 'wav', 'ogg', 'flac', 'm4a'] as const;

const AUDIO_EXTENSIONS_SET = new Set<string>(AUDIO_EXTENSIONS.map((ext) => `.${ext}`));
const MAX_SCAN_DEPTH = 6;
const MAX_SCANNED_FILES = 15000;

export interface MissingFileSearchEntry {
  trackId: string;
  originalPath: string;
}

export interface MissingFileSearchResult {
  directory: string;
  matches: Record<string, string>;
}

const getNormalizedSegments = (filePath: string): string[] =>
  filePath.trim().replace(/\\/g, '/').split('/').filter(Boolean);

const extractBasename = (filePath: string): string => {
  const segments = getNormalizedSegments(filePath);
  return segments[segments.length - 1] ?? '';
};

const extractParentFolderName = (filePath: string): string | null => {
  const segments = getNormalizedSegments(filePath);
  return segments.length >= 2 ? segments[segments.length - 2].toLowerCase() : null;
};

const resolveSafeDefaultPath = async (defaultPath?: string): Promise<string | undefined> => {
  if (!defaultPath || !defaultPath.trim()) return undefined;

  try {
    await fs.promises.access(defaultPath, fs.constants.R_OK);
    return defaultPath;
  } catch {
    const parentDir = path.dirname(defaultPath);
    if (!parentDir || parentDir === defaultPath) return undefined;

    try {
      const stat = await fs.promises.stat(parentDir);
      return stat.isDirectory() ? parentDir : undefined;
    } catch {
      return undefined;
    }
  }
};

export const checkFilesExist = async (paths: string[]): Promise<Record<string, boolean>> => {
  const uniquePaths = Array.from(new Set(paths.filter((p) => typeof p === 'string' && p.trim())));
  const result: Record<string, boolean> = {};

  await Promise.all(
    uniquePaths.map(async (filePath) => {
      try {
        await fs.promises.access(filePath, fs.constants.R_OK);
        result[filePath] = true;
      } catch {
        result[filePath] = false;
      }
    })
  );

  return result;
};

export const selectReplacementAudioFile = async (
  win: BrowserWindow | null,
  defaultPath?: string
): Promise<string | null> => {
  const safeDefaultPath = await resolveSafeDefaultPath(defaultPath);
  const options: OpenDialogOptions = {
    properties: ['openFile'],
    filters: [{ name: 'Audio', extensions: [...AUDIO_EXTENSIONS] }],
    ...(safeDefaultPath ? { defaultPath: safeDefaultPath } : {})
  };

  const { canceled, filePaths } =
    win && !win.isDestroyed()
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options);

  if (canceled || filePaths.length === 0) {
    return null;
  }

  return filePaths[0];
};

const buildAudioFileIndex = async (rootDirectory: string): Promise<Map<string, string[]>> => {
  const index = new Map<string, string[]>();
  const queue: Array<{ dir: string; depth: number }> = [{ dir: rootDirectory, depth: 0 }];
  let scannedFiles = 0;

  while (queue.length > 0 && scannedFiles < MAX_SCANNED_FILES) {
    const current = queue.shift()!;
    let entries: fs.Dirent[];

    try {
      entries = await fs.promises.readdir(current.dir, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (scannedFiles >= MAX_SCANNED_FILES) break;

      if (entry.isDirectory()) {
        if (current.depth >= MAX_SCAN_DEPTH) continue;
        if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;

        queue.push({
          dir: path.join(current.dir, entry.name),
          depth: current.depth + 1
        });
        continue;
      }

      if (!entry.isFile()) continue;

      scannedFiles += 1;

      const ext = path.extname(entry.name).toLowerCase();
      if (!AUDIO_EXTENSIONS_SET.has(ext)) continue;

      const key = entry.name.toLowerCase();
      const fullPath = path.join(current.dir, entry.name);
      const existing = index.get(key);

      if (existing) {
        existing.push(fullPath);
      } else {
        index.set(key, [fullPath]);
      }
    }
  }

  return index;
};

const selectBestCandidate = (candidates: string[], originalPath: string): string => {
  if (candidates.length === 1) {
    return candidates[0];
  }

  const expectedParent = extractParentFolderName(originalPath);
  const matchingParent = expectedParent
    ? candidates.filter(
        (candidate) => path.basename(path.dirname(candidate)).toLowerCase() === expectedParent
      )
    : [];

  const pool = matchingParent.length > 0 ? matchingParent : candidates;

  return [...pool].sort((a, b) => {
    if (a.length !== b.length) return a.length - b.length;
    return a.localeCompare(b);
  })[0];
};

export const searchMissingFilesInDirectory = async (
  win: BrowserWindow | null,
  entries: MissingFileSearchEntry[]
): Promise<MissingFileSearchResult | null> => {
  const options: OpenDialogOptions = {
    properties: ['openDirectory']
  };

  const { canceled, filePaths } =
    win && !win.isDestroyed()
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options);

  if (canceled || filePaths.length === 0) {
    return null;
  }

  const directory = filePaths[0];
  const index = await buildAudioFileIndex(directory);
  const matches: Record<string, string> = {};

  for (const entry of entries) {
    const basename = extractBasename(entry.originalPath).toLowerCase();
    if (!basename) continue;

    const candidates = index.get(basename);
    if (!candidates || candidates.length === 0) continue;

    matches[entry.trackId] = selectBestCandidate(candidates, entry.originalPath);
  }

  return { directory, matches };
};
