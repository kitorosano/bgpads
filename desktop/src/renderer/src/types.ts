import {
  BeatAccentLevel,
  MetronomePulseMode,
  MetronomeSubdivision,
  TonalPadKey
} from '@bgpads/shared';
import { Language, Theme } from 'src/types';

export type FileSource = { type: 'file'; path: string };
export type TonalSource = { type: 'tonal'; key: TonalPadKey };
export type AudioSource = FileSource | TonalSource;

export interface AudioTrack {
  id: string;
  source: AudioSource;
  name: string;
  keybinding: string | null;
  keybindingMode: 'auto' | 'custom';
  color: string;
  volume: number;
  bpm: number;
  timeSignature: string;
  loop?: boolean;
}

export interface AppConfig {
  theme: Theme;
  language: Language;

  fadeOutDuration: number;
  tonalPadBankPath?: string;
  autoAssignPositionBasedShortcuts?: boolean;
  tracks: AudioTrack[];
  tracksOutputDeviceId?: string;
  tracksOutputDeviceLabel?: string;

  bpm: number;
  timeSignature: string;
  metronomeColor: string;
  metronomeVolume: number;
  metronomeShortcut: string | null;

  metronomeFrequency?: number;
  metronomeDecay?: number;
  metronomeHarmonicCount?: number;

  beatAccents?: number[]; // derived legacy indices of accented beats (level >= 2)
  beatAccentLevels?: BeatAccentLevel[];
  metronomeSubdivision?: MetronomeSubdivision;
  metronomePulseMode?: MetronomePulseMode;
  metronomeGrouping?: number[];
  metronomeAccentFrequency?: number;
  metronomeAccentDecay?: number;
  metronomeAccentHarmonicCount?: number;
  metronomeOutputDeviceId?: string;
  metronomeOutputDeviceLabel?: string;
}

export interface Point {
  x: number;
  y: number;
}

export interface ContextMenuState {
  trackId: string;
  position: Point;
  index: number;
}

export interface Dimensions {
  width: number;
  height: number;
}

export type RemoteCommandExecutionResult =
  | { success: true }
  | {
      success: false;
      code: string;
      message: string;
    };
