import { useRef, useState } from 'react';
import { useI18n } from '../hooks/useI18n';
import type { TranslationKey } from '../i18n';
import type { ConnectionStatus, SendRemoteCommand } from '../types';
import { getCommandErrorMessage } from '../utils/commandErrors';
import { triggerHapticFeedback } from '../utils/haptics';
import { EditIcon } from './icons/EditIcon';
import MetronomeIcon from './icons/MetronomeIcon';
import { MetronomeBeatIndicator } from './MetronomeBeatIndicator';
import './PlaybackHeader.css';

interface Props {
  isEditMode: boolean;
  bpm: number;
  metronomePlaying: boolean;
  currentBeat: number;
  timeSignature: string;
  beatAccents: number[];
  metronomeColor?: string;
  status: ConnectionStatus;
  sendCommand: SendRemoteCommand;
  onCommandError: (message: string) => void;
  onToggleEditMode: () => void;
}

export function PlaybackHeader({
  isEditMode,
  bpm,
  metronomePlaying,
  currentBeat,
  timeSignature,
  beatAccents,
  metronomeColor,
  status,
  sendCommand,
  onCommandError,
  onToggleEditMode
}: Props) {
  const { t } = useI18n();
  const [isMetronomePending, setIsMetronomePending] = useState(false);
  const isMetronomePendingRef = useRef(false);

  const statusKey: Record<ConnectionStatus, TranslationKey> = {
    disconnected: 'statusDisconnected',
    connecting: 'statusConnecting',
    connected: 'statusConnected',
    reconnecting: 'statusReconnecting',
    disconnecting: 'statusDisconnecting'
  };

  const handleOnClick = async () => {
    if (status !== 'connected' || isMetronomePendingRef.current) return;

    triggerHapticFeedback();
    isMetronomePendingRef.current = true;
    setIsMetronomePending(true);

    const result = await sendCommand({ type: 'metronome.toggle' });

    isMetronomePendingRef.current = false;
    setIsMetronomePending(false);

    if (!result.ok) {
      onCommandError(getCommandErrorMessage(result, t));
    }
  };

  return (
    <header className="playback-header">
      <div className="playback-header__brand">
        <strong>{t('appBrand')}</strong>
        <span
          className={`playback-header__connection playback-header__connection--${status}`}
          title={t(statusKey[status])}
          aria-label={`${t('connectionStatus')}: ${t(statusKey[status])}`}
        >
          <span className="playback-header__connection-indicator" />
        </span>
        {status === 'reconnecting' && (
          <span className="playback-header__reconnecting" role="status">
            {t('statusReconnecting')}…
          </span>
        )}
      </div>

      <div className="playback-header__tempo">
        <MetronomeBeatIndicator
          isPlaying={metronomePlaying}
          currentBeat={currentBeat}
          timeSignature={timeSignature}
          beatAccents={beatAccents}
          activeColor={metronomeColor}
        />

        <div className="playback-header__bpm">
          <strong>{bpm}</strong>
          <span>{t('bpm')}</span>
        </div>

        <button
          type="button"
          className={`playback-header__metronome ${
            metronomePlaying ? 'playback-header__metronome--active' : ''
          } ${isMetronomePending ? 'playback-header__metronome--pending' : ''}`}
          onClick={() => void handleOnClick()}
          aria-label={metronomePlaying ? t('stopMetronome') : t('startMetronome')}
          aria-pressed={metronomePlaying}
          aria-busy={isMetronomePending}
          disabled={status !== 'connected' || isMetronomePending}
        >
          <MetronomeIcon />
        </button>
      </div>

      <button
        type="button"
        className={`playback-header__edit ${isEditMode ? 'playback-header__edit--active' : ''}`}
        onClick={onToggleEditMode}
        disabled={status !== 'connected' && !isEditMode}
        aria-label={isEditMode ? t('finishEditing') : t('editPads')}
        title={isEditMode ? t('finishEditing') : t('editPads')}
        aria-pressed={isEditMode}
      >
        <EditIcon />
      </button>
    </header>
  );
}
