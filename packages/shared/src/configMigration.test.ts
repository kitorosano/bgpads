import { describe, expect, it } from 'vitest';
import {
  CONFIG_SCHEMA_VERSION,
  migrateLegacyConfigSchema,
  normalizeTrack
} from './configMigration.js';

describe('normalizeTrack', () => {
  it('should convert legacy file field to source and remove file property', () => {
    const result = normalizeTrack(
      {
        id: 't1',
        file: '/music/ambient.mp3',
        name: 'Ambient Pad',
        keybinding: '1',
        color: '#a855f7',
        volume: 0.8
      },
      { bpm: 120, timeSignature: '6/8' }
    );

    expect(result).toEqual({
      id: 't1',
      source: { type: 'file', path: '/music/ambient.mp3' },
      name: 'Ambient Pad',
      keybinding: '1',
      keybindingMode: 'custom',
      color: '#a855f7',
      volume: 0.8,
      bpm: 120,
      timeSignature: '6/8',
      loop: false
    });
    expect('file' in (result as object)).toBe(false);
  });

  it('should derive basename without audio extension for Windows and POSIX paths', () => {
    const winTrack = normalizeTrack(
      { id: 'w1', file: 'C:\\music\\pad.mp3' },
      { generateId: () => 'unused' }
    );
    const posixTrack = normalizeTrack(
      { id: 'p1', file: '/music/pad.wav' },
      { generateId: () => 'unused' }
    );
    const upperExtTrack = normalizeTrack({ id: 'u1', file: 'D:\\pads\\Warm Drone.FLAC' });
    const dotOnlyTrack = normalizeTrack({ id: 'd1', file: '/music/.mp3' });

    expect(winTrack?.name).toBe('pad');
    expect(posixTrack?.name).toBe('pad');
    expect(upperExtTrack?.name).toBe('Warm Drone');
    expect(dotOnlyTrack?.name).toBe('/music/.mp3');
  });

  it('should preserve valid v3 tonal and file tracks', () => {
    const tonal = normalizeTrack({
      id: 'tonal-c',
      source: { type: 'tonal', key: 'C#' },
      name: 'Pad C#',
      keybinding: '2',
      keybindingMode: 'auto',
      color: '#06b6d4',
      volume: 1.2,
      bpm: 88,
      timeSignature: '3/4',
      loop: true
    });

    expect(tonal).toEqual({
      id: 'tonal-c',
      source: { type: 'tonal', key: 'C#' },
      name: 'Pad C#',
      keybinding: '2',
      keybindingMode: 'auto',
      color: '#06b6d4',
      volume: 1.2,
      bpm: 88,
      timeSignature: '3/4',
      loop: true
    });
  });

  it('should fall back safely on corrupt or missing optional fields', () => {
    let counter = 0;
    const result = normalizeTrack(
      {
        id: '   ',
        source: { type: 'tonal', key: 'G' },
        name: '',
        keybinding: '   ',
        keybindingMode: 'invalid',
        color: 'not-a-hex',
        volume: 99,
        bpm: -5,
        timeSignature: '99/3',
        loop: 'yes'
      },
      {
        bpm: 75,
        timeSignature: '5/4',
        fallbackColor: '#123456',
        generateId: () => `gen-${++counter}`
      }
    );

    expect(result).toEqual({
      id: 'gen-1',
      source: { type: 'tonal', key: 'G' },
      name: 'G',
      keybinding: null,
      keybindingMode: 'auto',
      color: '#123456',
      volume: 1,
      bpm: 75,
      timeSignature: '5/4',
      loop: false
    });
  });

  it('should return null for invalid entries without valid source or legacy file', () => {
    expect(normalizeTrack(null)).toBeNull();
    expect(normalizeTrack('invalid')).toBeNull();
    expect(normalizeTrack([])).toBeNull();
    expect(normalizeTrack({ id: 'x', name: 'No source' })).toBeNull();
    expect(normalizeTrack({ id: 'x', file: '   ' })).toBeNull();
    expect(normalizeTrack({ id: 'x', source: { type: 'tonal', key: 'H' } })).toBeNull();
    expect(normalizeTrack({ id: 'x', source: { type: 'file', path: '' } })).toBeNull();
  });
});

describe('migrateLegacyConfigSchema', () => {
  it('should migrate a full v1.2.0 config to v3 and preserve root properties', () => {
    const legacyConfig: Record<string, unknown> = {
      bpm: 128,
      timeSignature: '6/8',
      autoAssignShortcuts: true,
      theme: 'light',
      language: 'es',
      tonalPadBankPath: 'C:\\pads\\bank',
      metronomeVolume: 0.7,
      beatAccentLevels: [3, 1, 1, 2, 1, 1],
      windowState: { width: 420, height: 500, x: 100, y: 50 },
      remoteSecurity: { requirePin: true, pin: '4321' },
      tracks: [
        {
          id: 'track-1',
          file: 'C:\\music\\intro.mp3',
          keybinding: '1',
          color: '#ef4444',
          volume: 0.9
        },
        {
          id: 'track-2',
          file: '/music/outro.wav',
          name: 'Outro',
          keybinding: null,
          color: '#3b82f6',
          volume: 1
        },
        {
          id: 'broken-track',
          name: 'Should be dropped'
        }
      ]
    };

    const firstPass = migrateLegacyConfigSchema(legacyConfig);

    expect(firstPass.migrated).toBe(true);
    expect(firstPass.config.configVersion).toBe(CONFIG_SCHEMA_VERSION);
    expect(firstPass.config.autoAssignPositionBasedShortcuts).toBe(true);
    expect('autoAssignShortcuts' in firstPass.config).toBe(false);
    expect(firstPass.config.windowState).toEqual({ width: 420, height: 500, x: 100, y: 50 });
    expect(firstPass.config.remoteSecurity).toEqual({ requirePin: true, pin: '4321' });
    expect(firstPass.config.theme).toBe('light');
    expect(firstPass.config.language).toBe('es');
    expect(firstPass.config.tonalPadBankPath).toBe('C:\\pads\\bank');
    expect(firstPass.config.metronomeVolume).toBe(0.7);
    expect(firstPass.config.beatAccentLevels).toEqual([3, 1, 1, 2, 1, 1]);

    expect(firstPass.config.tracks).toEqual([
      {
        id: 'track-1',
        source: { type: 'file', path: 'C:\\music\\intro.mp3' },
        name: 'intro',
        keybinding: '1',
        keybindingMode: 'custom',
        color: '#ef4444',
        volume: 0.9,
        bpm: 128,
        timeSignature: '6/8',
        loop: false
      },
      {
        id: 'track-2',
        source: { type: 'file', path: '/music/outro.wav' },
        name: 'Outro',
        keybinding: null,
        keybindingMode: 'auto',
        color: '#3b82f6',
        volume: 1,
        bpm: 128,
        timeSignature: '6/8',
        loop: false
      }
    ]);

    // Strict idempotency check
    const secondPass = migrateLegacyConfigSchema(firstPass.config);
    expect(secondPass.migrated).toBe(false);
    expect(secondPass.config).toEqual(firstPass.config);
  });

  it('should keep already v3 config untouched and return migrated: false', () => {
    const v3Config: Record<string, unknown> = {
      configVersion: CONFIG_SCHEMA_VERSION,
      bpm: 95,
      timeSignature: '4/4',
      autoAssignPositionBasedShortcuts: false,
      tracks: [
        {
          id: 't-tonal',
          source: { type: 'tonal', key: 'D' },
          name: 'D Drone',
          keybinding: '1',
          keybindingMode: 'auto',
          color: '#22c55e',
          volume: 1,
          bpm: 95,
          timeSignature: '4/4',
          loop: true
        },
        {
          id: 't-file',
          source: { type: 'file', path: '/audio/loop.ogg' },
          name: 'Loop',
          keybinding: null,
          keybindingMode: 'custom',
          color: '#eab308',
          volume: 0.75,
          bpm: 110,
          timeSignature: '3/4',
          loop: false
        }
      ]
    };

    const result = migrateLegacyConfigSchema(v3Config);

    expect(result.migrated).toBe(false);
    expect(result.config).toEqual(v3Config);
  });

  it('should migrate legacy autoAssignShortcuts even if configVersion is already 3', () => {
    const config: Record<string, unknown> = {
      configVersion: CONFIG_SCHEMA_VERSION,
      autoAssignShortcuts: true,
      tracks: []
    };

    const result = migrateLegacyConfigSchema(config);

    expect(result.migrated).toBe(true);
    expect(result.config.autoAssignPositionBasedShortcuts).toBe(true);
    expect('autoAssignShortcuts' in result.config).toBe(false);

    const secondPass = migrateLegacyConfigSchema(result.config);
    expect(secondPass.migrated).toBe(false);
  });

  it('should remove non-boolean legacy autoAssignShortcuts idempotently', () => {
    const config: Record<string, unknown> = {
      configVersion: CONFIG_SCHEMA_VERSION,
      autoAssignShortcuts: 'invalid',
      tracks: []
    };

    const first = migrateLegacyConfigSchema(config);
    expect(first.migrated).toBe(true);
    expect('autoAssignShortcuts' in first.config).toBe(false);
    expect(first.config.autoAssignPositionBasedShortcuts).toBeUndefined();

    const second = migrateLegacyConfigSchema(first.config);
    expect(second.migrated).toBe(false);
  });

  it('should preserve existing autoAssignPositionBasedShortcuts when both keys exist during migration', () => {
    const config: Record<string, unknown> = {
      configVersion: 2,
      autoAssignShortcuts: true,
      autoAssignPositionBasedShortcuts: false,
      tracks: []
    };

    const result = migrateLegacyConfigSchema(config);

    expect(result.migrated).toBe(true);
    expect(result.config.autoAssignPositionBasedShortcuts).toBe(false);
    expect('autoAssignShortcuts' in result.config).toBe(false);
  });
});
