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
  activeColor?: string;
  disabled: boolean;
  sendCommand: SendRemoteCommand;
  onCommandError: (message: string) => void;
}

export function MetronomeFab({
  isPlaying,
  currentBeat,
  beatAccents,
  activeColor,
  disabled,
  sendCommand,
  onCommandError
}: Props) {
  const { t } = useI18n();
  const [isPending, setIsPending] = useState(false);
  const isPendingRef = useRef(false);

  const isAccentedBeat = isPlaying && beatAccents.includes(currentBeat);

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
          className={`metronome-fab__pulse ${
            isAccentedBeat ? 'metronome-fab__pulse--accented' : ''
          }`}
          aria-hidden="true"
        />
      )}
      <MetronomeIcon className="metronome-fab__icon" />
    </button>
  );
}
