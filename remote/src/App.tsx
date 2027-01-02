import type { RemoteTrack, TonalPadKey } from '@bgpads/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import './App.css';
import { ConnectionScreen } from './components/ConnectionScreen';
import { DisconnectConfirmDialog } from './components/DisconnectConfirmDialog';
import { MetronomeControlSheet } from './components/MetronomeControlSheet';
import { MetronomeFab } from './components/MetronomeFab';
import { PadEditor } from './components/PadEditor';
import { PadGrid } from './components/PadGrid';
import { PlaybackHeader } from './components/PlaybackHeader';
import { TonalPadPicker } from './components/TonalPadPicker';
import { ERROR_FEEDBACK_DURATION_MS } from './constants';
import { useI18n } from './hooks/useI18n';
import { useRemoteConnection } from './hooks/useRemoteConnection';
import { useScreenWakeLock } from './hooks/useScreenWakeLock';
import type { RemoteCommandResult } from './types';

function App() {
  const { t } = useI18n();
  const {
    mode,
    setMode,
    isHttpsContext,
    relayUrl,
    setRelayUrl,
    initialPairingCode,
    desktopOnline,
    relayError,
    status,
    remoteState,
    lastHost,
    activeHost,
    reconnectAttempt,
    authRequired,
    authPending,
    authError,
    disconnectedByHost,
    connect,
    connectRelay,
    disconnect,
    submitPin,
    sendCommand
  } = useRemoteConnection();
  useScreenWakeLock(
    status === 'connected' && !authRequired && remoteState !== null && desktopOnline
  );

  const [isEditMode, setIsEditMode] = useState(false);
  const [selectedTrackId, setSelectedTrackId] = useState<string | null>(null);
  const [isTonalPickerOpen, setIsTonalPickerOpen] = useState(false);
  const [isMetronomeSheetOpen, setIsMetronomeSheetOpen] = useState(false);
  const [isDisconnectDialogOpen, setIsDisconnectDialogOpen] = useState(false);
  const [commandError, setCommandError] = useState<string | null>(null);
  const errorTimerRef = useRef<number | null>(null);

  const dismissCommandError = useCallback(() => {
    if (errorTimerRef.current !== null) {
      window.clearTimeout(errorTimerRef.current);
      errorTimerRef.current = null;
    }

    setCommandError(null);
  }, []);

  const showCommandError = useCallback((message: string) => {
    if (errorTimerRef.current !== null) {
      window.clearTimeout(errorTimerRef.current);
    }

    setCommandError(message);
    errorTimerRef.current = window.setTimeout(() => {
      errorTimerRef.current = null;
      setCommandError(null);
    }, ERROR_FEEDBACK_DURATION_MS);
  }, []);

  useEffect(() => {
    return () => {
      if (errorTimerRef.current !== null) {
        window.clearTimeout(errorTimerRef.current);
      }
    };
  }, []);

  if (!remoteState || authRequired) {
    return (
      <ConnectionScreen
        mode={mode}
        setMode={setMode}
        isHttpsContext={isHttpsContext}
        relayUrl={relayUrl}
        setRelayUrl={setRelayUrl}
        initialPairingCode={initialPairingCode}
        relayError={relayError}
        status={status}
        lastHost={lastHost}
        activeHost={activeHost}
        reconnectAttempt={reconnectAttempt}
        authRequired={authRequired}
        authPending={authPending}
        authError={authError}
        disconnectedByHost={disconnectedByHost}
        connect={connect}
        connectRelay={connectRelay}
        disconnect={disconnect}
        submitPin={submitPin}
      />
    );
  }

  const isDesktopOffline = mode === 'relay' && !desktopOnline;
  const controlsDisabled = status !== 'connected' || isDesktopOffline;

  const handleToggleEditMode = () => {
    setIsEditMode((previous) => !previous);
    setSelectedTrackId(null);
    setIsTonalPickerOpen(false);
    setIsMetronomeSheetOpen(false);
    dismissCommandError();
  };

  const handleConfirmDisconnect = () => {
    setIsEditMode(false);
    setSelectedTrackId(null);
    setIsTonalPickerOpen(false);
    setIsMetronomeSheetOpen(false);
    setIsDisconnectDialogOpen(false);
    dismissCommandError();
    disconnect();
  };

  const handleOnSave = async (
    trackId: string,
    changes: Omit<RemoteTrack, 'id'>
  ): Promise<RemoteCommandResult> => {
    const result = await sendCommand({
      type: 'track.update',
      trackId,
      changes
    });

    if (result.ok) {
      setSelectedTrackId((current) => (current === trackId ? null : current));
    }

    return result;
  };

  const handleOnDelete = async (trackId: string): Promise<RemoteCommandResult> => {
    const result = await sendCommand({
      type: 'track.delete',
      trackId
    });

    if (result.ok) {
      setSelectedTrackId((current) => (current === trackId ? null : current));
    }

    return result;
  };

  const handleAddTonalPad = async (key: TonalPadKey): Promise<RemoteCommandResult> => {
    if (status !== 'connected') {
      return {
        ok: false,
        code: 'DISCONNECTED',
        message: t('errorDisconnected')
      };
    }

    if (isDesktopOffline) {
      return {
        ok: false,
        code: 'DESKTOP_OFFLINE',
        message: t('errorDesktopOffline')
      };
    }

    if (!remoteState.availableTonalKeys.includes(key)) {
      return {
        ok: false,
        code: 'TONAL_KEY_UNAVAILABLE',
        message: t('errorTonalKeyUnavailable')
      };
    }

    const result = await sendCommand({
      type: 'track.addTonal',
      key
    });

    if (result.ok) {
      setIsTonalPickerOpen(false);
    }

    return result;
  };

  const selectedTrack = remoteState.tracks.find((track) => track.id === selectedTrackId) ?? null;
  const activeTrack =
    remoteState.tracks.find((track) => track.id === remoteState.playingTrackId) ?? null;
  const metronomeColor = activeTrack?.color;

  return (
    <main className="app app--playback">
      <PlaybackHeader
        isEditMode={isEditMode}
        bpm={remoteState.bpm}
        metronomePlaying={remoteState.metronomePlaying}
        currentBeat={remoteState.currentBeat}
        timeSignature={remoteState.timeSignature}
        beatAccents={remoteState.beatAccents}
        beatAccentLevels={remoteState.beatAccentLevels}
        metronomeGrouping={remoteState.metronomeGrouping}
        metronomeSubdivision={remoteState.metronomeSubdivision}
        metronomePulseMode={remoteState.metronomePulseMode}
        metronomeColor={metronomeColor}
        status={status}
        onToggleEditMode={handleToggleEditMode}
        onOpenMetronomeSheet={() => setIsMetronomeSheetOpen(true)}
        onRequestDisconnect={() => setIsDisconnectDialogOpen(true)}
      />

      {isDesktopOffline && (
        <div className="app__status-banner" role="status">
          <span>{t('relayDesktopOfflineBanner')}</span>
        </div>
      )}

      {commandError && (
        <div className="app__error-banner" role="alert">
          <span className="app__error-banner-text">{commandError}</span>
          <button
            type="button"
            className="app__error-banner-dismiss"
            onClick={dismissCommandError}
            aria-label={t('dismissError')}
          >
            ×
          </button>
        </div>
      )}

      <div className="app__playback-body">
        <PadGrid
          isEditMode={isEditMode}
          disabled={controlsDisabled}
          tracks={remoteState.tracks}
          loadingTrackIds={remoteState.loadingTrackIds ?? []}
          playingTrackId={remoteState.playingTrackId}
          fadingOutTrackId={remoteState.fadingOutTrackId}
          fadeOutDuration={remoteState.fadeOutDuration}
          fadeOutStartedAt={remoteState.fadeOutStartedAt}
          currentTime={remoteState.currentTime}
          duration={remoteState.duration}
          sendCommand={sendCommand}
          onCommandError={showCommandError}
          onSelectTrack={setSelectedTrackId}
        />

        <div className="app__action-rail">
          {!isEditMode ? (
            <MetronomeFab
              isPlaying={remoteState.metronomePlaying}
              currentBeat={remoteState.currentBeat}
              beatAccents={remoteState.beatAccents}
              beatAccentLevels={remoteState.beatAccentLevels}
              activeColor={metronomeColor}
              disabled={controlsDisabled}
              sendCommand={sendCommand}
              onCommandError={showCommandError}
            />
          ) : (
            <button
              type="button"
              className="app__add-tonal"
              disabled={controlsDisabled}
              onClick={() => setIsTonalPickerOpen(true)}
            >
              <span aria-hidden="true">+</span>
              {t('addTonalPad')}
            </button>
          )}
        </div>
      </div>

      {!isEditMode && isMetronomeSheetOpen && (
        <MetronomeControlSheet
          bpm={remoteState.bpm}
          metronomePlaying={remoteState.metronomePlaying}
          metronomeVolume={remoteState.metronomeVolume}
          currentBeat={remoteState.currentBeat}
          timeSignature={remoteState.timeSignature}
          beatAccents={remoteState.beatAccents}
          beatAccentLevels={remoteState.beatAccentLevels}
          metronomeSubdivision={remoteState.metronomeSubdivision}
          metronomePulseMode={remoteState.metronomePulseMode}
          metronomeGrouping={remoteState.metronomeGrouping}
          activeTrack={activeTrack}
          disabled={controlsDisabled}
          sendCommand={sendCommand}
          onClose={() => setIsMetronomeSheetOpen(false)}
        />
      )}

      {isEditMode && selectedTrack && (
        <PadEditor
          key={selectedTrack.id}
          track={selectedTrack}
          isActive={
            selectedTrack.id === remoteState.playingTrackId ||
            selectedTrack.id === remoteState.fadingOutTrackId
          }
          disabled={controlsDisabled}
          onClose={() => setSelectedTrackId(null)}
          onSave={(changes) => handleOnSave(selectedTrack.id, changes)}
          onDelete={() => handleOnDelete(selectedTrack.id)}
        />
      )}

      {isEditMode && isTonalPickerOpen && (
        <TonalPadPicker
          availableKeys={remoteState.availableTonalKeys}
          disabled={controlsDisabled}
          onSelect={handleAddTonalPad}
          onClose={() => setIsTonalPickerOpen(false)}
        />
      )}

      {isDisconnectDialogOpen && (
        <DisconnectConfirmDialog
          onCancel={() => setIsDisconnectDialogOpen(false)}
          onConfirm={handleConfirmDisconnect}
        />
      )}
    </main>
  );
}

export default App;
