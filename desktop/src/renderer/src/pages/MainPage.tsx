import {
  BeatAccentLevel,
  buildAccentLevelsFromGroups,
  clampBpm,
  deriveLegacyBeatAccents,
  isValidBeatAccentLevels,
  isValidBpm,
  isValidColor,
  isValidGrouping,
  isValidMetronomeVolume,
  isValidPulseMode,
  isValidSubdivision,
  isValidText,
  isValidTimeSignature,
  isValidVolume,
  MetronomePulseMode,
  MetronomeSubdivision,
  nextAccentLevel,
  parseTimeSignature,
  RemoteTrack,
  TonalPadKey,
  tryParseTimeSignature
} from '@bgpads/shared';
import { AddPadFab } from '@renderer/components/AddPadFab';
import { Loading } from '@renderer/components/Loading';
import { MissingFilesModal } from '@renderer/components/MissingFilesModal';
import { useMissingFiles } from '@renderer/hooks/useMissingFiles';
import { usePlaybackActions } from '@renderer/hooks/usePlaybackActions';
import { useRemoteControl } from '@renderer/hooks/useRemoteControl';
import { useTonalPadBank } from '@renderer/hooks/useTonalPadBank';
import { useTrackDragAndDrop } from '@renderer/hooks/useTrackDragAndDrop';
import { useTrackPreloader } from '@renderer/hooks/useTrackPreloader';
import { useTrackShortcuts } from '@renderer/hooks/useTrackShortcuts';
import { useTracksMenu } from '@renderer/hooks/useTracksMenu';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AudioButton } from '../components/AudioButton';
import { ContextMenu } from '../components/ContextMenu';
import { MetronomeIndicator } from '../components/MetronomeIndicator';
import type { LivePlaybackStatus } from '../components/SubpageShell';
import { useAppConfig } from '../hooks/useAppConfig';
import { useAudioPlayer } from '../hooks/useAudioPlayer';
import { useMetronome } from '../hooks/useMetronome';
import { useTracks } from '../hooks/useTracks';
import { AudioTrack, ContextMenuState, RemoteCommandExecutionResult } from '../types';

interface MainPageProps {
  isActiveView?: boolean;
  onOpenPadSettings?: () => void;
  onPlaybackStatusChange?: (status: LivePlaybackStatus) => void;
}

export const MainPage = ({
  isActiveView = true,
  onOpenPadSettings,
  onPlaybackStatusChange
}: MainPageProps) => {
  const {
    tracksOutputDeviceId,
    tracksOutputDeviceLabel,
    tonalPadBankPath,
    autoAssignPositionBasedShortcuts,
    fadeOutDuration: configFadeOut,
    isLoading,
    bpm,
    metronomeShortcut,
    updateConfig,
    timeSignature,
    metronomeColor,
    metronomeVolume,
    beatAccents,
    beatAccentLevels,
    metronomeSubdivision,
    metronomePulseMode,
    metronomeGrouping,
    setBeatAccentLevels
  } = useAppConfig();

  const activeTonalBankPathRef = useRef(tonalPadBankPath);
  activeTonalBankPathRef.current = tonalPadBankPath;

  const latestTimeSignatureRef = useRef(timeSignature);
  latestTimeSignatureRef.current = timeSignature;

  const { validation: tonalBankValidation, isValidating: isTonalBankValidating } =
    useTonalPadBank();

  const availableTonalKeys = useMemo<TonalPadKey[]>(
    () =>
      !isLoading &&
      !isTonalBankValidating &&
      tonalBankValidation !== null &&
      tonalBankValidation.path === tonalPadBankPath
        ? tonalBankValidation.availableKeys
        : [],
    [isLoading, isTonalBankValidating, tonalBankValidation, tonalPadBankPath]
  );

  const {
    tracks,
    setTracks,
    addTracks,
    addTonalTrack,
    reorderTracks,
    moveTrackToEnd,
    updateTrack,
    changeTrackFile,
    updateTrackShortcut,
    removeTrack,
    clearTracks
  } = useTracks();

  const {
    play,
    stop,
    isPlaying,
    preload,
    retain,
    release,
    releaseUnreferenced,
    setFadeOutDuration,
    loadingTrackIds,
    setVolume,
    setLoop,
    duration,
    fadingOutTrackId,
    fadeOutDuration,
    fadeOutStartedAt
  } = useAudioPlayer({ tracksOutputDeviceId, tracksOutputDeviceLabel, tonalPadBankPath });

  const { playTrack, stopPlayback, applyTrackConfig } = usePlaybackActions({
    tracks,
    play,
    stop,
    updateConfig
  });

  const {
    missingTrackIds,
    modalState,
    isSearching,
    checkImportedTracks,
    replaceItem,
    toggleRemoveItem,
    searchInFolder,
    confirmModal,
    dismissModal,
    openModalForTrack,
    markTrackRelocated
  } = useMissingFiles({
    tracks,
    setTracks,
    isLoading,
    bpm,
    timeSignature,
    tonalPadBankPath,
    autoAssignPositionBasedShortcuts,
    playingTrackId: isPlaying,
    fadingOutTrackId
  });

  const unavailableTonalTrackIds = useMemo<Set<string>>(() => {
    if (isLoading) return new Set();

    const unavailable = new Set<string>();
    for (const track of tracks) {
      if (track.source.type !== 'tonal') continue;

      if (!tonalPadBankPath) {
        unavailable.add(track.id);
      } else if (
        !isTonalBankValidating &&
        tonalBankValidation !== null &&
        tonalBankValidation.path === tonalPadBankPath &&
        !tonalBankValidation.availableKeys.includes(track.source.key)
      ) {
        unavailable.add(track.id);
      }
    }

    return unavailable;
  }, [isLoading, tracks, tonalPadBankPath, isTonalBankValidating, tonalBankValidation]);

  const unavailableTrackIds = useMemo(
    () => new Set([...missingTrackIds, ...unavailableTonalTrackIds]),
    [missingTrackIds, unavailableTonalTrackIds]
  );

  const getMissingReason = useCallback(
    (trackId: string): 'file' | 'tonal' | null => {
      if (unavailableTonalTrackIds.has(trackId)) return 'tonal';
      if (missingTrackIds.has(trackId)) return 'file';
      return null;
    },
    [unavailableTonalTrackIds, missingTrackIds]
  );

  const loadingTrackIdsList = useMemo(() => Array.from(loadingTrackIds).sort(), [loadingTrackIds]);

  useTrackPreloader({
    tracks,
    preload,
    retain,
    release,
    releaseUnreferenced,
    tonalPadBankPath,
    missingTrackIds: unavailableTrackIds
  });

  const parsedMeter = useMemo(() => parseTimeSignature(timeSignature), [timeSignature]);
  const [currentBeat, setCurrentBeat] = useState(0);
  const safeCurrentBeat = currentBeat % parsedMeter.numerator;

  const onBeat = useCallback((beat: number) => {
    setCurrentBeat(beat);
  }, []);
  const metronome = useMetronome(bpm, timeSignature, onBeat);

  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [isRecordingShortcut, setIsRecordingShortcut] = useState(false);

  const handleRemoteToggleMetronome = useCallback((): RemoteCommandExecutionResult => {
    metronome.toggle();
    return { success: true };
  }, [metronome]);

  const handleRemoteSetMetronomeBpm = useCallback(
    (nextBpm: number): RemoteCommandExecutionResult => {
      if (!isValidBpm(nextBpm)) {
        return {
          success: false,
          code: 'INVALID_BPM',
          message: 'Invalid BPM value'
        };
      }

      void updateConfig({ bpm: clampBpm(nextBpm) });
      return { success: true };
    },
    [updateConfig]
  );

  const handleRemoteSetMetronomeTimeSignature = useCallback(
    (nextTimeSignature: string, grouping?: number[]): RemoteCommandExecutionResult => {
      const parsed = tryParseTimeSignature(nextTimeSignature);
      if (!parsed) {
        return {
          success: false,
          code: 'INVALID_TIME_SIGNATURE',
          message: 'Invalid time signature'
        };
      }

      if (grouping !== undefined && !isValidGrouping(grouping, parsed.numerator)) {
        return {
          success: false,
          code: 'INVALID_GROUPING',
          message: 'Invalid beat grouping for time signature'
        };
      }

      const nextGrouping = grouping ? [...grouping] : [...parsed.defaultGrouping];
      const nextAccentLevels = buildAccentLevelsFromGroups(nextGrouping);

      latestTimeSignatureRef.current = parsed.timeSignature;

      void updateConfig({
        timeSignature: parsed.timeSignature,
        metronomeGrouping: nextGrouping,
        beatAccentLevels: nextAccentLevels,
        beatAccents: deriveLegacyBeatAccents(nextAccentLevels)
      });

      return { success: true };
    },
    [updateConfig]
  );

  const handleRemoteSetBeatAccentLevels = useCallback(
    (nextAccentLevels: BeatAccentLevel[]): RemoteCommandExecutionResult => {
      const currentMeter = parseTimeSignature(latestTimeSignatureRef.current);
      if (!isValidBeatAccentLevels(nextAccentLevels, currentMeter.numerator)) {
        return {
          success: false,
          code: 'INVALID_BEAT_ACCENTS',
          message: 'Beat accent levels must match the current time signature'
        };
      }

      const levelsCopy = [...nextAccentLevels];
      void updateConfig({
        beatAccentLevels: levelsCopy,
        beatAccents: deriveLegacyBeatAccents(levelsCopy)
      });

      return { success: true };
    },
    [updateConfig]
  );

  const handleRemoteSetMetronomeSubdivision = useCallback(
    (subdivision: MetronomeSubdivision): RemoteCommandExecutionResult => {
      if (!isValidSubdivision(subdivision)) {
        return {
          success: false,
          code: 'INVALID_SUBDIVISION',
          message: 'Invalid metronome subdivision'
        };
      }

      void updateConfig({ metronomeSubdivision: subdivision });
      return { success: true };
    },
    [updateConfig]
  );

  const handleRemoteSetMetronomePulseMode = useCallback(
    (pulseMode: MetronomePulseMode): RemoteCommandExecutionResult => {
      if (!isValidPulseMode(pulseMode)) {
        return {
          success: false,
          code: 'INVALID_PULSE_MODE',
          message: 'Invalid metronome pulse mode'
        };
      }

      void updateConfig({ metronomePulseMode: pulseMode });
      return { success: true };
    },
    [updateConfig]
  );

  const handleRemoteSetMetronomeVolume = useCallback(
    (volume: number): RemoteCommandExecutionResult => {
      if (!isValidMetronomeVolume(volume)) {
        return {
          success: false,
          code: 'INVALID_VOLUME',
          message: 'Invalid metronome volume'
        };
      }

      void updateConfig({ metronomeVolume: volume });
      return { success: true };
    },
    [updateConfig]
  );

  const handleRemotePlayTrack = useCallback(
    (trackId: string): RemoteCommandExecutionResult | Promise<RemoteCommandExecutionResult> => {
      if (unavailableTonalTrackIds.has(trackId)) {
        const track = tracks.find((item) => item.id === trackId);
        if (!tonalPadBankPath) {
          return {
            success: false,
            code: 'TONAL_BANK_NOT_CONFIGURED',
            message: 'Tonal pad bank is not configured'
          };
        }

        const key = track?.source.type === 'tonal' ? track.source.key : '';
        return {
          success: false,
          code: 'TONAL_KEY_UNAVAILABLE',
          message: `Tonal pad key ${key} is not available in the current bank`
        };
      }

      return playTrack(trackId);
    },
    [unavailableTonalTrackIds, tracks, tonalPadBankPath, playTrack]
  );

  const handleRemoteStopPlayback = useCallback((): RemoteCommandExecutionResult => {
    stopPlayback();
    return { success: true };
  }, [stopPlayback]);

  const handleRemoteUpdateTrack = useCallback(
    (trackId: string, changes: Omit<RemoteTrack, 'id'>): RemoteCommandExecutionResult => {
      const track = tracks.find((item) => item.id === trackId);
      if (!track) {
        return {
          success: false,
          code: 'TRACK_NOT_FOUND',
          message: 'Track not found'
        };
      }

      const name = changes.name.trim();

      if (
        !isValidText(name) ||
        !isValidColor(changes.color) ||
        !isValidVolume(changes.volume) ||
        !isValidBpm(changes.bpm) ||
        (changes.timeSignature !== undefined && !isValidTimeSignature(changes.timeSignature))
      ) {
        return {
          success: false,
          code: 'INVALID_TRACK_CHANGES',
          message: 'Invalid track properties'
        };
      }

      const updatedTrack: AudioTrack = {
        ...track,
        name,
        color: changes.color,
        volume: changes.volume,
        bpm: changes.bpm,
        timeSignature:
          changes.timeSignature !== undefined
            ? parseTimeSignature(changes.timeSignature).timeSignature
            : track.timeSignature
      };

      updateTrack(updatedTrack);

      if (isPlaying === trackId) {
        applyTrackConfig(updatedTrack);
        setVolume(updatedTrack.volume);
      }

      return { success: true };
    },
    [tracks, updateTrack, isPlaying, applyTrackConfig, setVolume]
  );

  const handleRemoteSetTrackVolume = useCallback(
    (trackId: string, volume: number): RemoteCommandExecutionResult => {
      const track = tracks.find((item) => item.id === trackId);
      if (!track) {
        return {
          success: false,
          code: 'TRACK_NOT_FOUND',
          message: 'Track not found'
        };
      }

      if (!isValidVolume(volume)) {
        return {
          success: false,
          code: 'INVALID_VOLUME',
          message: 'Invalid track volume'
        };
      }

      updateTrack({
        ...track,
        volume
      });

      if (isPlaying === trackId) {
        setVolume(volume);
      }

      return { success: true };
    },
    [tracks, updateTrack, isPlaying, setVolume]
  );

  const handleRemoteReorderTracks = useCallback(
    (sourceTrackId: string, targetTrackId: string): RemoteCommandExecutionResult => {
      if (sourceTrackId === targetTrackId) {
        return {
          success: false,
          code: 'INVALID_REORDER',
          message: 'Source and target track must be different'
        };
      }

      const hasSource = tracks.some((track) => track.id === sourceTrackId);
      const hasTarget = tracks.some((track) => track.id === targetTrackId);

      if (!hasSource || !hasTarget) {
        return {
          success: false,
          code: 'TRACK_NOT_FOUND',
          message: 'One or more tracks were not found'
        };
      }

      reorderTracks(sourceTrackId, targetTrackId);
      return { success: true };
    },
    [tracks, reorderTracks]
  );

  const handleRemoteDeleteTrack = useCallback(
    (trackId: string): RemoteCommandExecutionResult => {
      if (!tracks.some((track) => track.id === trackId)) {
        return {
          success: false,
          code: 'TRACK_NOT_FOUND',
          message: 'Track not found'
        };
      }

      if (trackId === isPlaying || trackId === fadingOutTrackId) {
        return {
          success: false,
          code: 'TRACK_ACTIVE',
          message: 'Cannot delete a track that is currently playing or fading out'
        };
      }

      removeTrack(trackId);
      return { success: true };
    },
    [tracks, isPlaying, fadingOutTrackId, removeTrack]
  );

  const handleRemoteAddTonalTrack = useCallback(
    async (key: TonalPadKey): Promise<RemoteCommandExecutionResult> => {
      const bankPath = activeTonalBankPathRef.current;
      if (!bankPath) {
        return {
          success: false,
          code: 'TONAL_BANK_NOT_CONFIGURED',
          message: 'Tonal pad bank is not configured'
        };
      }

      try {
        const validation = await window.api.validateTonalPadBank(bankPath);

        // El banco cambió mientras se realizaba la validación.
        if (activeTonalBankPathRef.current !== bankPath) {
          return {
            success: false,
            code: 'TONAL_BANK_CHANGED',
            message: 'Tonal pad bank changed during validation'
          };
        }

        if (!validation.availableKeys.includes(key)) {
          return {
            success: false,
            code: 'TONAL_KEY_UNAVAILABLE',
            message: `Tonal pad key ${key} is not available in the current bank`
          };
        }

        addTonalTrack(key);
        return { success: true };
      } catch (error) {
        console.error('[RemoteControl] Failed to validate tonal pad bank:', error);
        return {
          success: false,
          code: 'TONAL_BANK_VALIDATION_FAILED',
          message: 'Failed to validate tonal pad bank'
        };
      }
    },
    [addTonalTrack]
  );

  useRemoteControl({
    isReady: !isLoading,

    tracks,
    playingTrackId: isPlaying,
    loadingTrackIds: loadingTrackIdsList,
    availableTonalKeys,

    fadingOutTrackId,
    fadeOutDuration,
    fadeOutStartedAt,

    bpm,
    metronomePlaying: metronome.isPlaying,
    metronomeVolume,
    currentBeat: safeCurrentBeat,
    timeSignature,
    beatAccents,
    beatAccentLevels,
    metronomeSubdivision,
    metronomePulseMode,
    metronomeGrouping,

    duration,

    toggleMetronome: handleRemoteToggleMetronome,
    setMetronomeBpm: handleRemoteSetMetronomeBpm,
    setMetronomeTimeSignature: handleRemoteSetMetronomeTimeSignature,
    setMetronomeBeatAccentLevels: handleRemoteSetBeatAccentLevels,
    setMetronomeSubdivision: handleRemoteSetMetronomeSubdivision,
    setMetronomePulseMode: handleRemoteSetMetronomePulseMode,
    setMetronomeVolume: handleRemoteSetMetronomeVolume,
    playTrack: handleRemotePlayTrack,
    stopPlayback: handleRemoteStopPlayback,
    updateRemoteTrack: handleRemoteUpdateTrack,
    setRemoteTrackVolume: handleRemoteSetTrackVolume,
    reorderRemoteTracks: handleRemoteReorderTracks,
    deleteRemoteTrack: handleRemoteDeleteTrack,
    addRemoteTonalTrack: handleRemoteAddTonalTrack
  });

  useEffect(() => {
    setFadeOutDuration(configFadeOut);
  }, [configFadeOut, setFadeOutDuration]);

  const handleAddFiles = useCallback(async () => {
    const filePaths = await window.api.openFileDialog();
    if (!filePaths || filePaths.length === 0) return;

    addTracks(filePaths);
  }, [addTracks]);

  const handleClearTracks = useCallback(() => {
    const protectedTrackIds = new Set<string>();

    if (isPlaying) {
      protectedTrackIds.add(isPlaying);
    }

    if (fadingOutTrackId) {
      protectedTrackIds.add(fadingOutTrackId);
    }

    clearTracks(protectedTrackIds);
  }, [isPlaying, fadingOutTrackId, clearTracks]);

  const handlePlayOrRelocate = useCallback(
    (trackId: string) => {
      if (unavailableTonalTrackIds.has(trackId)) {
        const index = tracks.findIndex((track) => track.id === trackId);
        if (index === -1) return;

        const safeTrackId =
          typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
            ? CSS.escape(trackId)
            : trackId;
        const padEl = document.querySelector(`[data-track-id="${safeTrackId}"]`);
        const rect = padEl?.getBoundingClientRect();
        const position = rect
          ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
          : { x: window.innerWidth / 2, y: window.innerHeight / 2 };

        setContextMenu({
          trackId,
          index,
          position
        });
        return;
      }

      if (missingTrackIds.has(trackId)) {
        openModalForTrack(trackId);
        return;
      }

      playTrack(trackId);
    },
    [unavailableTonalTrackIds, tracks, missingTrackIds, openModalForTrack, playTrack]
  );

  useTracksMenu({
    tracks,
    onImportTracks: checkImportedTracks,
    onAddFiles: handleAddFiles,
    onClearTracks: handleClearTracks
  });

  const {
    draggedTrackId,
    dragOverTrackId,
    handleDragEnd,
    handleDragStart,
    handleDragEnter,
    handleDragOver,
    handleDragLeave,
    handleDrop,
    handleDragOverGrid,
    handleDropInGrid
  } = useTrackDragAndDrop({
    reorderTracks,
    moveTrackToEnd
  });

  const handleUpdateTrack = (updatedTrack: AudioTrack) => {
    updateTrack(updatedTrack);

    if (isPlaying !== updatedTrack.id) return;

    applyTrackConfig(updatedTrack);
    setVolume(updatedTrack.volume);
    setLoop(Boolean(updatedTrack.loop));
  };

  const handleRemoveTrack = (id: string) => {
    removeTrack(id);
    setContextMenu(null);
  };

  useTrackShortcuts({
    tracks,
    metronomeShortcut,
    onTrackShortcut: (track) => handlePlayOrRelocate(track.id),
    onMetronomeShortcut: metronome.toggle,
    enabled: isActiveView && !isRecordingShortcut && modalState === null
  });

  useEffect(() => {
    if (!isActiveView) {
      setContextMenu(null);
    }
  }, [isActiveView]);

  const handleCycleAccent = useCallback(
    (beatIndex: number) => {
      if (beatIndex < 0 || beatIndex >= beatAccentLevels.length) return;
      const nextLevels = [...beatAccentLevels];
      nextLevels[beatIndex] = nextAccentLevel(nextLevels[beatIndex]);
      setBeatAccentLevels(nextLevels);
    },
    [beatAccentLevels, setBeatAccentLevels]
  );

  const handleContextMenu = useCallback(
    (trackId: string, index: number, event: React.MouseEvent) => {
      event.preventDefault();

      setContextMenu({
        trackId,
        index,
        position: { x: event.clientX, y: event.clientY }
      });
    },
    []
  );

  const handleChangeFile = async (trackId: string) => {
    const filePaths = await window.api.openFileDialog();
    if (!filePaths || filePaths.length === 0) return;

    changeTrackFile(trackId, filePaths[0]);
    markTrackRelocated(trackId, filePaths[0]);

    setContextMenu(null);
  };

  const activeTrack = tracks.find((t) => t.id === isPlaying);
  const playingTrackName = activeTrack?.name ?? null;
  const playingTrackColor = activeTrack?.color ?? null;

  useEffect(() => {
    onPlaybackStatusChange?.({
      playingTrackName,
      playingTrackColor,
      metronomePlaying: metronome.isPlaying,
      bpm
    });
  }, [onPlaybackStatusChange, playingTrackName, playingTrackColor, metronome.isPlaying, bpm]);

  if (isLoading) return <Loading />;

  const fallbackTrack = tracks[0];
  const activeMetronomeColor = metronomeColor || activeTrack?.color || fallbackTrack?.color;
  const contextMenuTrack = contextMenu ? tracks.find((t) => t.id === contextMenu.trackId) : null;
  const contextMenuMissingReason = contextMenu ? getMissingReason(contextMenu.trackId) : null;

  return (
    <div className="app-container">
      <div className="metronome-bar">
        <MetronomeIndicator
          isPlaying={metronome.isPlaying}
          currentBeat={safeCurrentBeat}
          activeColor={activeMetronomeColor}
          timeSignature={timeSignature}
          beatAccentLevels={beatAccentLevels}
          grouping={metronomeGrouping}
          subdivision={metronomeSubdivision}
          pulseMode={metronomePulseMode}
          onCycleAccent={handleCycleAccent}
        />
      </div>

      <AddPadFab onAddFiles={handleAddFiles} onOpenPadSettings={onOpenPadSettings} />

      <main className="grid-container" onDragOver={handleDragOverGrid} onDrop={handleDropInGrid}>
        {tracks.map((track, index) => {
          const missingReason = getMissingReason(track.id);
          return (
            <AudioButton
              key={track.id}
              track={track}
              index={index}
              isPlaying={isPlaying === track.id}
              isLoading={loadingTrackIds.has(track.id)}
              isFadingOut={fadingOutTrackId === track.id}
              isMissing={missingReason !== null}
              missingReason={missingReason}
              fadeOutDuration={configFadeOut}
              draggable
              isDragging={draggedTrackId === track.id}
              isDragOver={dragOverTrackId === track.id}
              onDragStart={handleDragStart}
              onDragEnd={handleDragEnd}
              onDragEnter={handleDragEnter}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onPlay={handlePlayOrRelocate}
              onOpenContextMenu={handleContextMenu}
            />
          );
        })}
      </main>

      {contextMenu && contextMenuTrack && (
        <ContextMenu
          track={contextMenuTrack}
          index={contextMenu.index}
          position={contextMenu.position}
          isPlaying={isPlaying === contextMenu.trackId}
          isFadingOut={fadingOutTrackId === contextMenu.trackId}
          isMissing={contextMenuMissingReason !== null}
          missingReason={contextMenuMissingReason}
          onOpenPadSettings={onOpenPadSettings}
          onUpdate={handleUpdateTrack}
          onClose={() => setContextMenu(null)}
          onRemove={() => handleRemoveTrack(contextMenu.trackId)}
          onChangeFile={() => handleChangeFile(contextMenu.trackId)}
          onStop={stopPlayback}
          onShortcutRecordingChange={setIsRecordingShortcut}
          onShortcutChange={(key) => updateTrackShortcut(contextMenu.trackId, key)}
        />
      )}

      {modalState && (
        <MissingFilesModal
          mode={modalState.mode}
          items={modalState.items}
          hasTonalWithoutBank={modalState.hasTonalWithoutBank}
          lastSearchSummary={modalState.lastSearchSummary}
          isSearching={isSearching}
          focusedTrackId={modalState.focusedTrackId}
          onReplaceItem={replaceItem}
          onToggleRemoveItem={toggleRemoveItem}
          onSearchInFolder={searchInFolder}
          onOpenPadSettings={onOpenPadSettings}
          onConfirm={confirmModal}
          onDismiss={dismissModal}
        />
      )}
    </div>
  );
};
