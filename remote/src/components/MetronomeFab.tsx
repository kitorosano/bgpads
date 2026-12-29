import type { BeatAccentLevel } from '@bgpads/shared';
import { useRef, useState, type CSSProperties } from 'react';
import { useI18n } from '../hooks/useI18n';
import type { SendRemoteCommand } from '../types';
import { getCommandErrorMessage } from '../utils/commandErrors';
import { triggerHapticFeedback } from '../utils/haptics';
import MetronomeIcon from './icons/MetronomeIcon';
import './MetronomeFab.css';

interface Props {
  isPlaying: boolean;
  currentBeat: number;
  beatAccents: number[];
  beatAccentLevels: BeatAccentLevel[];
  activeColor?: string;
  disabled: boolean;
  sendCommand: SendRemoteCommand;
  onCommandError: (message: string) => void;
}

export function MetronomeFab({
  isPlaying,
  currentBeat,
  beatAccents,
  beatAccentLevels,
  activeColor,
  disabled,
  sendCommand,
  onCommandError
}: Props) {
  const { t } = useI18n();
  const [isPending, setIsPending] = useState(false);
  const isPendingRef = useRef(false);

  const activeBeatLevel: BeatAccentLevel = isPlaying
    ? (beatAccentLevels[currentBeat] ?? (beatAccents.includes(currentBeat) ? 3 : 1))
    : 0;

  const handleToggle = async () => {
    if (disabled || isPendingRef.current) return;

    triggerHapticFeedback();
    isPendingRef.current = true;
    setIsPending(true);

    const result = await sendCommand({ type: 'metronome.toggle' });

    isPendingRef.current = false;
    setIsPending(false);

    if (!result.ok) {
      onCommandError(getCommandErrorMessage(result, t));
    }
  };

  return (
    <button
      type="button"
      className={`metronome-fab ${isPlaying ? 'metronome-fab--active' : ''} ${
        isPending ? 'metronome-fab--pending' : ''
      }`}
      style={
        activeColor ? ({ '--metronome-accent': activeColor } as CSSProperties) : undefined
      }
      onClick={() => void handleToggle()}
      disabled={disabled || isPending}
      aria-label={isPlaying ? t('stopMetronome') : t('startMetronome')}
      aria-pressed={isPlaying}
      aria-busy={isPending}
    >
      {isPlaying && (
        <span
          key={currentBeat}
          className={`metronome-fab__pulse metronome-fab__pulse--level-${activeBeatLevel}`}
          aria-hidden="true"
        />
      )}
      <MetronomeIcon className="metronome-fab__icon" />
    </button>
  );
}
