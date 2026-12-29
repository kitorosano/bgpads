import { TonalPadKey } from '@bgpads/shared';
import * as fs from 'fs';
import * as path from 'path';
import { TonalPadBankValidation } from '../types';

const TONAL_PAD_FILES: Record<TonalPadKey, string> = {
  C: 'C.mp3',
  'C#': 'Db.mp3',
  D: 'D.mp3',
  'D#': 'Eb.mp3',
  E: 'E.mp3',
  F: 'F.mp3',
  'F#': 'Gb.mp3',
  G: 'G.mp3',
  'G#': 'Ab.mp3',
  A: 'A.mp3',
  'A#': 'Bb.mp3',
  B: 'B.mp3'
};

const ALL_TONAL_KEYS = Object.keys(TONAL_PAD_FILES) as TonalPadKey[];
const WATCH_DEBOUNCE_MS = 300;

let activeWatcher: fs.FSWatcher | null = null;
let watchDebounceTimer: ReturnType<typeof setTimeout> | null = null;
let watchedDirectory: string | null = null;

const createEmptyValidation = (directoryPath: string): TonalPadBankValidation => ({
  path: directoryPath,
  availableKeys: [],
  missingKeys: [...ALL_TONAL_KEYS]
});

export const validateTonalPadBank = async (
  directoryPath: string
): Promise<TonalPadBankValidation> => {
  const availableKeys: TonalPadKey[] = [];
  const missingKeys: TonalPadKey[] = [];

  await Promise.all(
    Object.entries(TONAL_PAD_FILES).map(async ([key, fileName]) => {
      const filePath = path.join(directoryPath, fileName);
      try {
        await fs.promises.access(filePath, fs.constants.R_OK);
        availableKeys.push(key as TonalPadKey);
      } catch {
        missingKeys.push(key as TonalPadKey);
      }
    })
  );

  // Keep deterministic key order matching TONAL_PAD_FILES.
  const availableSet = new Set(availableKeys);
  return {
    path: directoryPath,
    availableKeys: ALL_TONAL_KEYS.filter((key) => availableSet.has(key)),
    missingKeys: ALL_TONAL_KEYS.filter((key) => !availableSet.has(key))
  };
};

export const resolveTonalPadPath = (directoryPath: string, key: string): string => {
  const fileName = TONAL_PAD_FILES[key];

  if (!fileName) {
    throw new Error(`Unknown tonal pad key: ${key}`);
  }

  const filePath = path.join(directoryPath, fileName);

  if (!fs.existsSync(filePath)) {
    throw new Error(`Tonal pad file not found: ${fileName}`);
  }

  return filePath;
};

export const stopWatchingTonalPadBank = (): void => {
  if (watchDebounceTimer !== null) {
    clearTimeout(watchDebounceTimer);
    watchDebounceTimer = null;
  }

  if (activeWatcher) {
    try {
      activeWatcher.close();
    } catch {
      // Watcher may already be closed.
    }
    activeWatcher = null;
  }

  watchedDirectory = null;
};

export const watchTonalPadBank = (
  directoryPath: string,
  onChange: (validation: TonalPadBankValidation) => void
): void => {
  stopWatchingTonalPadBank();

  if (!directoryPath) return;

  watchedDirectory = directoryPath;

  const emitValidation = async (): Promise<void> => {
    if (watchedDirectory !== directoryPath) return;

    try {
      const validation = await validateTonalPadBank(directoryPath);
      if (watchedDirectory === directoryPath) {
        onChange(validation);
      }
    } catch (error) {
      console.warn('[TonalPadBank] Watch validation failed:', error);
      if (watchedDirectory === directoryPath) {
        onChange(createEmptyValidation(directoryPath));
      }
    }
  };

  const scheduleValidation = (): void => {
    if (watchDebounceTimer !== null) {
      clearTimeout(watchDebounceTimer);
    }

    watchDebounceTimer = setTimeout(() => {
      watchDebounceTimer = null;
      void emitValidation();
    }, WATCH_DEBOUNCE_MS);
  };

  try {
    const watcher = fs.watch(directoryPath, { persistent: false }, () => {
      scheduleValidation();
    });

    watcher.on('error', (error) => {
      console.warn('[TonalPadBank] Watcher error:', error);
      if (activeWatcher === watcher) {
        stopWatchingTonalPadBank();
        onChange(createEmptyValidation(directoryPath));
      }
    });

    activeWatcher = watcher;
  } catch (error) {
    console.warn('[TonalPadBank] Failed to watch directory:', error);
    stopWatchingTonalPadBank();
    onChange(createEmptyValidation(directoryPath));
  }
};
