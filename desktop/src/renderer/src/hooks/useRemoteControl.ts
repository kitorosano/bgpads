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
import { playbackProgressStore } from '@renderer/audio/playbackProgressStore';
import type { AudioTrack, RemoteCommandExecutionResult } from '@renderer/types';
import { useEffect, useRef, useState } from 'react';

type RemoteCommandHandlerResult =
  RemoteCommandExecutionResult | Promise<RemoteCommandExecutionResult>;

interface Props {
  isReady: boolean;

  tracks: AudioTrack[];
  playingTrackId: string | null;
  loadingTrackIds: string[];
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

interface NonProgressSnapshot {
  tracks: AudioTrack[];
  playingTrackId: string | null;
  loadingTrackIds: string[];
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
  duration: number;
}

const PROGRESS_SYNC_INTERVAL_MS = 100;

const shallowArrayEqual = <T>(a: T[], b: T[]): boolean => {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
};

const areSnapshotsEqual = (
  prev: NonProgressSnapshot | null,
  next: NonProgressSnapshot
): boolean => {
  if (!prev) return false;
  return (
    prev.tracks === next.tracks &&
    prev.playingTrackId === next.playingTrackId &&
    shallowArrayEqual(prev.loadingTrackIds, next.loadingTrackIds) &&
    shallowArrayEqual(prev.availableTonalKeys, next.availableTonalKeys) &&
    prev.fadingOutTrackId === next.fadingOutTrackId &&
    prev.fadeOutDuration === next.fadeOutDuration &&
    prev.fadeOutStartedAt === next.fadeOutStartedAt &&
    prev.bpm === next.bpm &&
    prev.metronomePlaying === next.metronomePlaying &&
    prev.metronomeVolume === next.metronomeVolume &&
    prev.currentBeat === next.currentBeat &&
    prev.timeSignature === next.timeSignature &&
    shallowArrayEqual(prev.beatAccents, next.beatAccents) &&
    shallowArrayEqual(prev.beatAccentLevels, next.beatAccentLevels) &&
    prev.metronomeSubdivision === next.metronomeSubdivision &&
    prev.metronomePulseMode === next.metronomePulseMode &&
    shallowArrayEqual(prev.metronomeGrouping, next.metronomeGrouping) &&
    prev.duration === next.duration
  );
};

export const useRemoteControl = ({
  isReady,
  tracks,
  playingTrackId,
  loadingTrackIds,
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
  const [hasAuthenticatedClients, setHasAuthenticatedClients] = useState(false);
  const hasAuthenticatedClientsRef = useRef(false);

  const lastPublishedSnapshotRef = useRef<NonProgressSnapshot | null>(null);
  const cachedTracksSourceRef = useRef<AudioTrack[] | null>(null);
  const cachedRemoteTracksRef = useRef<RemoteTrack[]>([]);

  const latestPropsRef = useRef<NonProgressSnapshot>({
    tracks,
    playingTrackId,
    loadingTrackIds,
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

  latestPropsRef.current = {
    tracks,
    playingTrackId,
    loadingTrackIds,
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
  };

  const buildRemoteState = (): RemoteState => {
    const snap = latestPropsRef.current;

    if (cachedTracksSourceRef.current !== snap.tracks) {
      cachedTracksSourceRef.current = snap.tracks;
      cachedRemoteTracksRef.current = snap.tracks.map((track) => ({
        id: track.id,
        name: track.name,
        color: track.color,
        volume: track.volume,
        bpm: track.bpm,
        timeSignature: track.timeSignature
      }));
    }

    const progressSnapshot = playbackProgressStore.getSnapshot();
    const isActiveTrack =
      snap.playingTrackId !== null && progressSnapshot.playingTrackId === snap.playingTrackId;

    return {
      tracks: cachedRemoteTracksRef.current,
      playingTrackId: snap.playingTrackId,
      loadingTrackIds: snap.loadingTrackIds,
      availableTonalKeys: snap.availableTonalKeys,
      fadingOutTrackId: snap.fadingOutTrackId,
      fadeOutDuration: snap.fadeOutDuration,
      fadeOutStartedAt: snap.fadeOutStartedAt,
      bpm: snap.bpm,
      metronomePlaying: snap.metronomePlaying,
      metronomeVolume: snap.metronomeVolume,
      currentBeat: snap.currentBeat,
      timeSignature: snap.timeSignature,
      beatAccents: snap.beatAccents,
      beatAccentLevels: snap.beatAccentLevels,
      metronomeSubdivision: snap.metronomeSubdivision,
      metronomePulseMode: snap.metronomePulseMode,
      metronomeGrouping: snap.metronomeGrouping,
      playbackProgress: isActiveTrack ? progressSnapshot.progress : 0,
      currentTime: isActiveTrack ? progressSnapshot.currentTime : 0,
      duration: isActiveTrack ? progressSnapshot.duration : snap.duration
    };
  };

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
    let active = true;

    const applyClients = (clients: { authenticated: boolean }[]) => {
      const nextHasAuth = clients.some((client) => client.authenticated);
      const wasHasAuth = hasAuthenticatedClientsRef.current;

      hasAuthenticatedClientsRef.current = nextHasAuth;
      setHasAuthenticatedClients(nextHasAuth);

      // Immediately push a full state snapshot on 0 -> 1+ authenticated clients transition.
      if (!wasHasAuth && nextHasAuth) {
        lastPublishedSnapshotRef.current = { ...latestPropsRef.current };
        window.api.updateRemoteState(buildRemoteState());
      } else if (!nextHasAuth) {
        lastPublishedSnapshotRef.current = null;
      }
    };

    void window.api
      .getRemoteClients()
      .then((clients) => {
        if (active) {
          applyClients(clients);
        }
      })
      .catch((error) => {
        console.warn('[RemoteControl] Failed to fetch initial clients:', error);
      });

    const unsubscribeClients = window.api.onRemoteClientsChanged((clients) => {
      applyClients(clients);
    });

    return () => {
      active = false;
      unsubscribeClients();
    };
  }, []);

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

  // Push non-progress state changes immediately when at least one authenticated client is connected.
  useEffect(() => {
    if (!hasAuthenticatedClients) return;

    const currentSnapshot: NonProgressSnapshot = {
      tracks,
      playingTrackId,
      loadingTrackIds,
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
    };

    if (areSnapshotsEqual(lastPublishedSnapshotRef.current, currentSnapshot)) {
      return;
    }

    lastPublishedSnapshotRef.current = currentSnapshot;
    window.api.updateRemoteState(buildRemoteState());
  }, [
    hasAuthenticatedClients,
    tracks,
    playingTrackId,
    loadingTrackIds,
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
  ]);

  // Run the 100 ms progress push timer ONLY while a track is playing AND an authenticated client exists.
  useEffect(() => {
    if (!hasAuthenticatedClients || playingTrackId === null) {
      return;
    }

    const intervalId = setInterval(() => {
      if (!hasAuthenticatedClientsRef.current) return;
      window.api.updateRemoteState(buildRemoteState());
    }, PROGRESS_SYNC_INTERVAL_MS);

    return () => {
      clearInterval(intervalId);
    };
  }, [hasAuthenticatedClients, playingTrackId]);
};
