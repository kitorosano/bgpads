import { AppConfigContextValue } from '@renderer/context/AppConfigContext';
import { useCallback } from 'react';
import { AudioTrack, RemoteCommandExecutionResult } from '../types';
import type { AudioPlayResult } from './useAudioPlayer';

interface Props {
  tracks: AudioTrack[];
  play: (track: AudioTrack) => Promise<AudioPlayResult>;
  stop: () => void;
  updateConfig: (updates: Partial<AppConfigContextValue>) => void | Promise<void>;
}

export const usePlaybackActions = ({ tracks, play, stop, updateConfig }: Props) => {
  const applyTrackConfig = useCallback(
    (track: AudioTrack) => {
      updateConfig({
        bpm: track.bpm,
        timeSignature: track.timeSignature,
        metronomeColor: track.color
      });
    },
    [updateConfig]
  );

  const playTrack = useCallback(
    async (trackId: string): Promise<RemoteCommandExecutionResult> => {
      const track = tracks.find((track) => track.id === trackId);
      if (!track) {
        return {
          success: false,
          code: 'TRACK_NOT_FOUND',
          message: 'Track not found'
        };
      }

      const result = await play(track);

      if (!result.ok) {
        return {
          success: false,
          code: 'PLAYBACK_FAILED',
          message:
            result.error instanceof Error && result.error.message.trim()
              ? result.error.message
              : 'Failed to play audio track'
        };
      }

      if (result.status === 'superseded') {
        return {
          success: false,
          code: 'PLAYBACK_SUPERSEDED',
          message: 'Playback request was superseded by a newer operation'
        };
      }

      if (result.status === 'played') {
        applyTrackConfig(track);
      }

      return { success: true };
    },
    [tracks, applyTrackConfig, play]
  );

  const stopPlayback = useCallback(() => {
    stop();
  }, [stop]);

  return {
    playTrack,
    stopPlayback,
    applyTrackConfig
  };
};
