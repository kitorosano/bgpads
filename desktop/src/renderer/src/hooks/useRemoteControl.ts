import type {
  BeatAccentLevel,
  MetronomePulseMode,
  MetronomeSubdivision,
  RemoteCommand,
  RemoteCommandRequest,
  RemoteCommandResponse,
  RemoteState,
  RemoteTrack,
  TonalPadKey
} from '@bgpads/shared';
import type { AudioTrack, RemoteCommandExecutionResult } from '@renderer/types';
import { useEffect, useRef } from 'react';

type RemoteCommandHandlerResult =
  RemoteCommandExecutionResult | Promise<RemoteCommandExecutionResult>;

interface Props {
  isReady: boolean;

  tracks: AudioTrack[];
  playingTrackId: string | null;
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

  toggleMetronome: () => RemoteCommandHandlerResult;
  setMetronomeBpm: (bpm: number) => RemoteCommandHandlerResult;
  setMetronomeTimeSignature: (
    timeSignature: string,
    grouping?: number[]
  ) => RemoteCommandHandlerResult;
  setMetronomeBeatAccentLevels: (beatAccentLevels: BeatAccentLevel[]) => RemoteCommandHandlerResult;
  setMetronomeSubdivision: (subdivision: MetronomeSubdivision) => RemoteCommandHandlerResult;
  setMetronomePulseMode: (pulseMode: MetronomePulseMode) => RemoteCommandHandlerResult;
  setMetronomeVolume: (volume: number) => RemoteCommandHandlerResult;
  playTrack: (trackId: string) => RemoteCommandHandlerResult;
  stopPlayback: () => RemoteCommandHandlerResult;
  updateRemoteTrack: (
    trackId: string,
    changes: Omit<RemoteTrack, 'id'>
  ) => RemoteCommandHandlerResult;
  setRemoteTrackVolume: (trackId: string, volume: number) => RemoteCommandHandlerResult;
  reorderRemoteTracks: (sourceTrackId: string, targetTrackId: string) => RemoteCommandHandlerResult;
  deleteRemoteTrack: (trackId: string) => RemoteCommandHandlerResult;
  addRemoteTonalTrack: (key: TonalPadKey) => RemoteCommandHandlerResult;
}

export const useRemoteControl = ({
  isReady,
  tracks,
  playingTrackId,
  availableTonalKeys,
  fadingOutTrackId,
  fadeOutDuration,
  fadeOutStartedAt,
  bpm,
  metronomePlaying,
  metronomeVolume,
  currentBeat,
  timeSignature,
  beatAccents,
  beatAccentLevels,
  metronomeSubdivision,
  metronomePulseMode,
  metronomeGrouping,
  playbackProgress,
  currentTime,
  duration,
  toggleMetronome,
  setMetronomeBpm,
  setMetronomeTimeSignature,
  setMetronomeBeatAccentLevels,
  setMetronomeSubdivision,
  setMetronomePulseMode,
  setMetronomeVolume,
  playTrack,
  stopPlayback,
  updateRemoteTrack,
  setRemoteTrackVolume,
  reorderRemoteTracks,
  deleteRemoteTrack,
  addRemoteTonalTrack
}: Props) => {
  const PROGRESS_SYNC_INTERVAL_MS = 100;

  const lastSyncRef = useRef(0);
  const pendingSyncRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestStateRef = useRef<RemoteState | null>(null);
  const lastImmediateSignatureRef = useRef<string | null>(null);

  const commandHandlersRef = useRef({
    isReady,
    toggleMetronome,
    setMetronomeBpm,
    setMetronomeTimeSignature,
    setMetronomeBeatAccentLevels,
    setMetronomeSubdivision,
    setMetronomePulseMode,
    setMetronomeVolume,
    playTrack,
    stopPlayback,
    updateRemoteTrack,
    setRemoteTrackVolume,
    reorderRemoteTracks,
    deleteRemoteTrack,
    addRemoteTonalTrack
  });

  commandHandlersRef.current = {
    isReady,
    toggleMetronome,
    setMetronomeBpm,
    setMetronomeTimeSignature,
    setMetronomeBeatAccentLevels,
    setMetronomeSubdivision,
    setMetronomePulseMode,
    setMetronomeVolume,
    playTrack,
    stopPlayback,
    updateRemoteTrack,
    setRemoteTrackVolume,
    reorderRemoteTracks,
    deleteRemoteTrack,
    addRemoteTonalTrack
  };

  useEffect(() => {
    const executeCommand = async (
      command: RemoteCommand
    ): Promise<RemoteCommandExecutionResult> => {
      const handlers = commandHandlersRef.current;

      if (!handlers.isReady) {
        return {
          success: false,
          code: 'DESKTOP_NOT_READY',
          message: 'Desktop application is still loading'
        };
      }

      switch (command.type) {
        case 'metronome.toggle':
          return await handlers.toggleMetronome();

        case 'metronome.setBpm':
          return await handlers.setMetronomeBpm(command.bpm);

        case 'metronome.setTimeSignature':
          return await handlers.setMetronomeTimeSignature(command.timeSignature, command.grouping);

        case 'metronome.setBeatAccentLevels':
          return await handlers.setMetronomeBeatAccentLevels(command.beatAccentLevels);

        case 'metronome.setSubdivision':
          return await handlers.setMetronomeSubdivision(command.subdivision);

        case 'metronome.setPulseMode':
          return await handlers.setMetronomePulseMode(command.pulseMode);

        case 'metronome.setVolume':
          return await handlers.setMetronomeVolume(command.volume);

        case 'track.play':
          return await handlers.playTrack(command.trackId);

        case 'track.stop':
          return await handlers.stopPlayback();

        case 'track.update':
          return await handlers.updateRemoteTrack(command.trackId, command.changes);

        case 'track.setVolume':
          return await handlers.setRemoteTrackVolume(command.trackId, command.volume);

        case 'track.reorder':
          return await handlers.reorderRemoteTracks(command.sourceTrackId, command.targetTrackId);

        case 'track.delete':
          return await handlers.deleteRemoteTrack(command.trackId);

        case 'track.addTonal':
          return await handlers.addRemoteTonalTrack(command.key);
      }
    };

    const handleCommandRequest = async (request: RemoteCommandRequest) => {
      let response: RemoteCommandResponse;

      try {
        const result = await executeCommand(request.command);

        if (result.success) {
          response = {
            type: 'command.response',
            requestId: request.requestId,
            success: true
          };
        } else {
          response = {
            type: 'command.response',
            requestId: request.requestId,
            success: false,
            error: {
              code: result.code,
              message: result.message
            }
          };
        }
      } catch (error) {
        console.error('[RemoteControl] Failed to execute command request:', error);

        response = {
          type: 'command.response',
          requestId: request.requestId,
          success: false,
          error: {
            code: 'COMMAND_FAILED',
            message:
              error instanceof Error && error.message.trim()
                ? error.message
                : 'Failed to execute remote command'
          }
        };
      }

      window.api.sendRemoteCommandResponse(response);
    };

    const unsubscribeRequest = window.api.onRemoteCommandRequest((request) => {
      void handleCommandRequest(request);
    });

    return () => {
      unsubscribeRequest();
    };
  }, []);

  useEffect(() => {
    const state: RemoteState = {
      tracks: tracks.map((track) => ({
        id: track.id,
        name: track.name,
        color: track.color,
        volume: track.volume,
        bpm: track.bpm,
        timeSignature: track.timeSignature
      })),
      playingTrackId,
      availableTonalKeys,
      fadingOutTrackId,
      fadeOutDuration,
      fadeOutStartedAt,
      bpm,
      metronomePlaying,
      metronomeVolume,
      currentBeat,
      timeSignature,
      beatAccents,
      beatAccentLevels,
      metronomeSubdivision,
      metronomePulseMode,
      metronomeGrouping,
      playbackProgress,
      currentTime,
      duration
    };

    latestStateRef.current = state;

    const immediateSignature = JSON.stringify({
      tracks: state.tracks,
      playingTrackId,
      availableTonalKeys,
      fadingOutTrackId,
      fadeOutDuration,
      fadeOutStartedAt,
      bpm,
      metronomePlaying,
      metronomeVolume,
      currentBeat,
      timeSignature,
      beatAccents,
      beatAccentLevels,
      metronomeSubdivision,
      metronomePulseMode,
      metronomeGrouping,
      duration
    });

    const publishState = () => {
      if (pendingSyncRef.current !== null) {
        clearTimeout(pendingSyncRef.current);
        pendingSyncRef.current = null;
      }

      const latestState = latestStateRef.current;
      if (!latestState) return;

      window.api.updateRemoteState(latestState);
      lastSyncRef.current = performance.now();
    };

    // Los cambios importantes se publican inmediatamente.
    if (lastImmediateSignatureRef.current !== immediateSignature) {
      lastImmediateSignatureRef.current = immediateSignature;
      publishState();
      return;
    }

    const elapsed = performance.now() - lastSyncRef.current;

    // El progreso se publica como máximo cada 100 ms.
    if (elapsed >= PROGRESS_SYNC_INTERVAL_MS) {
      publishState();
      return;
    }

    // Conservamos una publicación pendiente con el estado más reciente.
    if (pendingSyncRef.current === null) {
      pendingSyncRef.current = setTimeout(publishState, PROGRESS_SYNC_INTERVAL_MS - elapsed);
    }
  }, [
    tracks,
    playingTrackId,
    availableTonalKeys,
    fadingOutTrackId,
    fadeOutDuration,
    fadeOutStartedAt,
    bpm,
    metronomePlaying,
    metronomeVolume,
    currentBeat,
    timeSignature,
    beatAccents,
    beatAccentLevels,
    metronomeSubdivision,
    metronomePulseMode,
    metronomeGrouping,
    playbackProgress,
    currentTime,
    duration
  ]);

  useEffect(() => {
    return () => {
      if (pendingSyncRef.current !== null) {
        clearTimeout(pendingSyncRef.current);
        pendingSyncRef.current = null;
      }
    };
  }, []);
};
