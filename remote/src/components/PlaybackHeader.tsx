import {
  parseTimeSignature,
  resolveBpmUnit,
  type BeatAccentLevel,
  type MetronomePulseMode,
  type MetronomeSubdivision
} from '@bgpads/shared';
import { useI18n } from '../hooks/useI18n';
import type { TranslationKey } from '../i18n';
import type { ConnectionStatus } from '../types';
import { triggerHapticFeedback } from '../utils/haptics';
import { EditIcon } from './icons/EditIcon';
import { MetronomeBeatIndicator } from './MetronomeBeatIndicator';
import './PlaybackHeader.css';

interface Props {
  isEditMode: boolean;
  bpm: number;
  metronomePlaying: boolean;
  currentBeat: number;
  timeSignature: string;
  beatAccents: number[];
  beatAccentLevels: BeatAccentLevel[];
  metronomeGrouping: number[];
  metronomeSubdivision: MetronomeSubdivision;
  metronomePulseMode: MetronomePulseMode;
  metronomeColor?: string;
  status: ConnectionStatus;
  onToggleEditMode: () => void;
  onOpenMetronomeSheet: () => void;
  onRequestDisconnect: () => void;
}

export function PlaybackHeader({
  isEditMode,
  bpm,
  metronomePlaying,
  currentBeat,
  timeSignature,
  beatAccents,
  beatAccentLevels,
  metronomeGrouping,
  metronomeSubdivision,
  metronomePulseMode,
  metronomeColor,
  status,
  onToggleEditMode,
  onOpenMetronomeSheet,
  onRequestDisconnect
}: Props) {
  const { t } = useI18n();

  const statusKey: Record<ConnectionStatus, TranslationKey> = {
    disconnected: 'statusDisconnected',
    connecting: 'statusConnecting',
    connected: 'statusConnected',
    reconnecting: 'statusReconnecting',
    disconnecting: 'statusDisconnecting'
  };

  const parsedMeter = parseTimeSignature(timeSignature);
  const resolvedBpmUnit = resolveBpmUnit(parsedMeter.meterType, metronomePulseMode);
  const showDottedBadge = resolvedBpmUnit === 'dotted';
  const showSubdivisionBadge = metronomeSubdivision > 1;

  const handleOpenMetronomeSheet = () => {
    if (isEditMode) return;
    triggerHapticFeedback();
    onOpenMetronomeSheet();
  };

  return (
    <header className="playback-header">
      <div className="playback-header__brand">
        <button
          type="button"
          className="playback-header__disconnect"
          onClick={onRequestDisconnect}
          aria-label={t('disconnectRemote')}
          title={t('disconnectRemote')}
        >
          <svg
            width="17"
            height="17"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 2v10" />
            <path d="M18.4 6.6a9 9 0 1 1-12.77.04" />
          </svg>
        </button>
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

      <button
        type="button"
        className="playback-header__tempo"
        onClick={handleOpenMetronomeSheet}
        disabled={isEditMode}
        aria-label={t('openMetronomeControls')}
        aria-haspopup="dialog"
      >
        <MetronomeBeatIndicator
          isPlaying={metronomePlaying}
          currentBeat={currentBeat}
          timeSignature={parsedMeter.timeSignature}
          beatAccents={beatAccents}
          beatAccentLevels={beatAccentLevels}
          metronomeGrouping={metronomeGrouping}
          activeColor={metronomeColor}
        />

        <div className="playback-header__meta">
          <div className="playback-header__bpm">
            <strong>{bpm}</strong>
            <span>{t('bpm')}</span>
          </div>

          <span className="playback-header__pill playback-header__pill--meter">
            {parsedMeter.timeSignature}
            {showDottedBadge && (
              <span className="playback-header__dotted" aria-hidden="true">
                · ♩.
              </span>
            )}
          </span>

          {showSubdivisionBadge && (
            <span className="playback-header__pill playback-header__pill--subdivision">
              {metronomeSubdivision}x
            </span>
          )}
        </div>
      </button>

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
