import type {
  BeatAccentLevel,
  MetronomePulseMode,
  MetronomeSubdivision
} from './metronome.js';
import type { TonalPadKey } from './tonalPad.js';

export const REMOTE_CONTROL_PORT = 17891;
export const REMOTE_DISCONNECT_BY_HOST_CODE = 4001;

export type RemoteTransportType = 'local' | 'relay';

export interface RemoteClientInfo {
  id: string;
  address: string;
  userAgent: string;
  connectedAt: number;
  authenticated: boolean;
  transport?: RemoteTransportType;
}

export interface RemoteSecurityConfig {
  requirePin: boolean;
  pin: string;
}

export interface RemoteAuthChallenge {
  type: 'auth.required';
}

export interface RemoteAuthRequest {
  type: 'auth.pin';
  pin: string;
}

export type RemoteAuthResult =
  | {
      type: 'auth.result';
      success: true;
    }
  | {
      type: 'auth.result';
      success: false;
      error: {
        code: string;
        message: string;
      };
    };

export interface RemoteTrack {
  id: string;
  name: string;
  color: string;
  volume: number;
  bpm: number;
  timeSignature?: string;
}

export interface RemoteState {
  tracks: RemoteTrack[];
  playingTrackId: string | null;
  loadingTrackIds?: string[];
  availableTonalKeys: TonalPadKey[];

  fadingOutTrackId: string | null;
  fadeOutDuration: number;
  fadeOutStartedAt: number | null;

  bpm: number;
  metronomePlaying: boolean;
  metronomeVolume: number;
  currentBeat: number;
  timeSignature: string;
  beatAccents: number[];
  beatAccentLevels: BeatAccentLevel[];
  metronomeSubdivision: MetronomeSubdivision;
  metronomePulseMode: MetronomePulseMode;
  metronomeGrouping: number[];

  playbackProgress: number;
  currentTime: number;
  duration: number;
}

export type RemoteCommand =
  | {
      type: 'metronome.toggle';
    }
  | {
      type: 'metronome.setBpm';
      bpm: number;
    }
  | {
      type: 'metronome.setTimeSignature';
      timeSignature: string;
      grouping?: number[];
    }
  | {
      type: 'metronome.setBeatAccentLevels';
      beatAccentLevels: BeatAccentLevel[];
    }
  | {
      type: 'metronome.setSubdivision';
      subdivision: MetronomeSubdivision;
    }
  | {
      type: 'metronome.setPulseMode';
      pulseMode: MetronomePulseMode;
    }
  | {
      type: 'metronome.setVolume';
      volume: number;
    }
  | {
      type: 'track.play';
      trackId: string;
    }
  | {
      type: 'track.stop';
    }
  | {
      type: 'track.update';
      trackId: string;
      changes: Omit<RemoteTrack, 'id'>;
    }
  | {
      type: 'track.setVolume';
      trackId: string;
      volume: number;
    }
  | {
      type: 'track.reorder';
      sourceTrackId: string;
      targetTrackId: string;
    }
  | {
      type: 'track.delete';
      trackId: string;
    }
  | {
      type: 'track.addTonal';
      key: TonalPadKey;
    };

export interface RemoteCommandRequest {
  type: 'command.request';
  requestId: string;
  command: RemoteCommand;
}

export type RemoteCommandResponse =
  | {
      type: 'command.response';
      requestId: string;
      success: true;
    }
  | {
      type: 'command.response';
      requestId: string;
      success: false;
      error: {
        code: string;
        message: string;
      };
    };
