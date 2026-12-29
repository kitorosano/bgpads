import { DEFAULT_BPM, DEFAULT_TRACK_VOLUME } from './audio.js';
import {
  DEFAULT_TIME_SIGNATURE,
  isValidTimeSignature,
  parseTimeSignature
} from './metronome.js';
import type { TonalPadKey } from './tonalPad.js';
import {
  isValidBpm,
  isValidColor,
  isValidObject,
  isValidText,
  isValidTonalKey,
  isValidVolume
} from './validation.js';

export const CONFIG_SCHEMA_VERSION = 3;

export type TrackSource =
  | { type: 'file'; path: string }
  | { type: 'tonal'; key: TonalPadKey };

export interface NormalizedTrack {
  id: string;
  source: TrackSource;
  name: string;
  keybinding: string | null;
  keybindingMode: 'auto' | 'custom';
  color: string;
  volume: number;
  bpm: number;
  timeSignature: string;
  loop: boolean;
}

export interface NormalizeTrackDefaults {
  bpm?: number;
  timeSignature?: string;
  fallbackColor?: string;
  generateId?: () => string;
}

export interface LegacyConfigMigrationResult {
  config: Record<string, unknown>;
  migrated: boolean;
}

const DEFAULT_FALLBACK_COLOR = '#666666';
const AUDIO_EXTENSION_PATTERN = /\.(mp3|wav|ogg|flac|m4a)$/i;

const getFileBasename = (filePath: string): string => {
  const normalized = filePath.trim().replace(/\\/g, '/');
  const segments = normalized.split('/');
  const fileName = segments[segments.length - 1] ?? '';
  return fileName.replace(AUDIO_EXTENSION_PATTERN, '').trim();
};

const defaultGenerateId = (): string => {
  const cryptoApi = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
    return cryptoApi.randomUUID();
  }
  return `track-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
};

const resolveValidSource = (value: unknown): TrackSource | null => {
  if (!isValidObject(value)) {
    return null;
  }

  if (value.type === 'file' && isValidText(value.path)) {
    return { type: 'file', path: value.path };
  }

  if (value.type === 'tonal' && isValidTonalKey(value.key)) {
    return { type: 'tonal', key: value.key as TonalPadKey };
  }

  return null;
};

const doesTrackNeedNormalization = (raw: unknown): boolean => {
  if (!isValidObject(raw)) return true;
  if ('file' in raw) return true;
  if (!resolveValidSource(raw.source)) return true;
  if (!isValidText(raw.id)) return true;
  if (!isValidText(raw.name)) return true;
  if (raw.keybinding !== null && !isValidText(raw.keybinding)) return true;
  if (raw.keybindingMode !== 'auto' && raw.keybindingMode !== 'custom') return true;
  if (!isValidColor(raw.color)) return true;
  if (!isValidVolume(raw.volume)) return true;
  if (!isValidBpm(raw.bpm)) return true;
  if (!isValidTimeSignature(raw.timeSignature)) return true;
  if (parseTimeSignature(raw.timeSignature).timeSignature !== raw.timeSignature) return true;
  if (typeof raw.loop !== 'boolean') return true;

  return false;
};

export const normalizeTrack = (
  raw: unknown,
  defaults: NormalizeTrackDefaults = {}
): NormalizedTrack | null => {
  if (!isValidObject(raw)) {
    return null;
  }

  const existingSource = resolveValidSource(raw.source);
  const source: TrackSource | null =
    existingSource ?? (isValidText(raw.file) ? { type: 'file', path: raw.file } : null);

  if (!source) {
    return null;
  }

  const keybinding = isValidText(raw.keybinding) ? raw.keybinding : null;
  const keybindingMode: 'auto' | 'custom' =
    raw.keybindingMode === 'auto' || raw.keybindingMode === 'custom'
      ? raw.keybindingMode
      : keybinding !== null
        ? 'custom'
        : 'auto';

  const bpm = isValidBpm(raw.bpm)
    ? raw.bpm
    : isValidBpm(defaults.bpm)
      ? defaults.bpm
      : DEFAULT_BPM;

  const timeSignature = isValidTimeSignature(raw.timeSignature)
    ? parseTimeSignature(raw.timeSignature).timeSignature
    : isValidTimeSignature(defaults.timeSignature)
      ? parseTimeSignature(defaults.timeSignature).timeSignature
      : DEFAULT_TIME_SIGNATURE;

  const loop = typeof raw.loop === 'boolean' ? raw.loop : false;
  const id = isValidText(raw.id)
    ? raw.id
    : defaults.generateId
      ? defaults.generateId()
      : defaultGenerateId();

  const fallbackName =
    source.type === 'file' ? getFileBasename(source.path) || source.path : source.key;
  const name = isValidText(raw.name) ? raw.name : fallbackName;

  const color = isValidColor(raw.color)
    ? raw.color
    : isValidColor(defaults.fallbackColor)
      ? defaults.fallbackColor
      : DEFAULT_FALLBACK_COLOR;

  const volume = isValidVolume(raw.volume) ? raw.volume : DEFAULT_TRACK_VOLUME;

  return {
    id,
    source,
    name,
    keybinding,
    keybindingMode,
    color,
    volume,
    bpm,
    timeSignature,
    loop
  };
};

export const migrateLegacyConfigSchema = (
  rawConfig: Record<string, unknown>,
  options: { generateId?: () => string } = {}
): LegacyConfigMigrationResult => {
  const hasLegacyShortcutKey =
    'autoAssignShortcuts' in rawConfig &&
    rawConfig.autoAssignPositionBasedShortcuts === undefined;
  const hasTracksArray = Array.isArray(rawConfig.tracks);
  const tracksNeedNormalization = hasTracksArray
    ? (rawConfig.tracks as unknown[]).some(doesTrackNeedNormalization)
    : false;
  const needsVersionUpdate = rawConfig.configVersion !== CONFIG_SCHEMA_VERSION;

  const migrated = needsVersionUpdate || hasLegacyShortcutKey || tracksNeedNormalization;

  if (!migrated) {
    return {
      config: { ...rawConfig },
      migrated: false
    };
  }

  const nextConfig: Record<string, unknown> = { ...rawConfig };

  if (hasTracksArray) {
    const defaults: NormalizeTrackDefaults = {
      bpm: isValidBpm(rawConfig.bpm) ? rawConfig.bpm : undefined,
      timeSignature: isValidTimeSignature(rawConfig.timeSignature)
        ? parseTimeSignature(rawConfig.timeSignature).timeSignature
        : undefined,
      generateId: options.generateId
    };

    const normalizedTracks: NormalizedTrack[] = [];
    for (const track of rawConfig.tracks as unknown[]) {
      const normalized = normalizeTrack(track, defaults);
      if (normalized) {
        normalizedTracks.push(normalized);
      }
    }

    nextConfig.tracks = normalizedTracks;
  }

  if (hasLegacyShortcutKey && typeof rawConfig.autoAssignShortcuts === 'boolean') {
    nextConfig.autoAssignPositionBasedShortcuts = rawConfig.autoAssignShortcuts;
  }

  if ('autoAssignShortcuts' in nextConfig) {
    delete nextConfig.autoAssignShortcuts;
  }

  nextConfig.configVersion = CONFIG_SCHEMA_VERSION;

  return {
    config: nextConfig,
    migrated: true
  };
};
