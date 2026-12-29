import {
  DEFAULT_METRONOME_VOLUME,
  MAX_BPM,
  MAX_METRONOME_VOLUME,
  MAX_TRACK_VOLUME,
  METRONOME_MAX_NUMERATOR,
  METRONOME_MIN_NUMERATOR,
  METRONOME_PULSE_MODES,
  METRONOME_SUBDIVISIONS,
  METRONOME_VALID_DENOMINATORS,
  MIN_BPM,
  MIN_METRONOME_VOLUME,
  MIN_TRACK_VOLUME,
  buildAccentLevelsFromGroups,
  buildDottedOnlyAccentLevels,
  clampBpm,
  nextAccentLevel,
  parseTimeSignature,
  resolveBeatAccentLevels,
  resolveBpmUnit,
  resolveMetronomeGrouping,
  type BeatAccentLevel,
  type MetronomeDenominator,
  type MetronomePulseMode,
  type MetronomeSubdivision,
  type RemoteCommand,
  type RemoteTrack
} from '@bgpads/shared';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useI18n } from '../hooks/useI18n';
import type { TranslationKey } from '../i18n';
import type { SendRemoteCommand } from '../types';
import { getCommandErrorMessage } from '../utils/commandErrors';
import { triggerHapticFeedback } from '../utils/haptics';
import MetronomeIcon from './icons/MetronomeIcon';
import './MetronomeControlSheet.css';

interface Props {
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
  activeTrack: RemoteTrack | null;
  disabled: boolean;
  sendCommand: SendRemoteCommand;
  onClose: () => void;
}

const SHEET_TIME_SIGNATURE_PRESETS = [
  '2/4',
  '3/4',
  '4/4',
  '6/8',
  '9/8',
  '12/8',
  '5/8',
  '7/8'
] as const;

const VOLUME_THROTTLE_MS = 70;
const TAP_TEMPO_RESET_MS = 2000;
const TAP_TEMPO_MAX_SAMPLES = 6;
const BPM_STEP_DELTAS = [-5, -1, 1, 5] as const;

const roundVolume = (value: number, min: number, max: number): number => {
  const clamped = Math.max(min, Math.min(max, value));
  return Math.round(clamped * 100) / 100;
};

const buildBeatGroups = (grouping: readonly number[]): number[][] => {
  const groups: number[][] = [];
  let offset = 0;

  for (const size of grouping) {
    const group: number[] = [];
    for (let i = 0; i < size; i += 1) {
      group.push(offset + i);
    }
    groups.push(group);
    offset += size;
  }

  return groups;
};

const getSubdivisionGlyph = (
  denominator: MetronomeDenominator,
  subdivision: MetronomeSubdivision
): string => {
  if (denominator === 2) {
    const map: Record<MetronomeSubdivision, string> = { 1: '1/2', 2: '♩', 3: '3', 4: '♫' };
    return map[subdivision];
  }
  if (denominator === 4) {
    const map: Record<MetronomeSubdivision, string> = { 1: '♩', 2: '♫', 3: '3', 4: '♬' };
    return map[subdivision];
  }
  if (denominator === 8) {
    const map: Record<MetronomeSubdivision, string> = { 1: '♪', 2: '♬', 3: '3', 4: '1/32' };
    return map[subdivision];
  }
  const map: Record<MetronomeSubdivision, string> = { 1: '♬', 2: '1/32', 3: '3', 4: '1/64' };
  return map[subdivision];
};

const ACCENT_LEVEL_LABEL_KEY: Record<BeatAccentLevel, TranslationKey> = {
  0: 'accentLevelMute',
  1: 'accentLevelNormal',
  2: 'accentLevelSecondary',
  3: 'accentLevelPrimary'
};

interface ThrottledSliderState {
  isDragging: boolean;
  lastSentAt: number;
  lastSentValue: number | null;
  pendingValue: number | null;
  timerId: number | null;
  inFlightCount: number;
}

const createSliderState = (): ThrottledSliderState => ({
  isDragging: false,
  lastSentAt: 0,
  lastSentValue: null,
  pendingValue: null,
  timerId: null,
  inFlightCount: 0
});

export function MetronomeControlSheet({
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
  activeTrack,
  disabled,
  sendCommand,
  onClose
}: Props) {
  const { t } = useI18n();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isTogglingMetronome, setIsTogglingMetronome] = useState(false);

  // Optimistic BPM state while rapid stepper/tap commands are in flight
  const [optimisticBpm, setOptimisticBpm] = useState<number | null>(null);
  const latestBpmRef = useRef(bpm);
  const bpmRequestSeqRef = useRef(0);
  const bpmSettleTimerRef = useRef<number | null>(null);

  // Tap Tempo state
  const tapTimestampsRef = useRef<number[]>([]);
  const tapResetTimerRef = useRef<number | null>(null);
  const [tapCount, setTapCount] = useState(0);

  // Optimistic live volume states
  const [localTrackVolume, setLocalTrackVolume] = useState<{
    trackId: string;
    volume: number;
  } | null>(null);
  const [localMetronomeVolume, setLocalMetronomeVolume] = useState<number | null>(null);
  const trackSliderRef = useRef<ThrottledSliderState>(createSliderState());
  const metronomeSliderRef = useRef<ThrottledSliderState>(createSliderState());
  const trackSettleTimerRef = useRef<number | null>(null);
  const metronomeSettleTimerRef = useRef<number | null>(null);
  const lastNonZeroMetronomeVolumeRef = useRef(
    metronomeVolume > 0 ? metronomeVolume : DEFAULT_METRONOME_VOLUME
  );
  const activeTrackIdRef = useRef<string | null>(activeTrack?.id ?? null);

  useEffect(() => {
    latestBpmRef.current = bpm;
  }, [bpm]);

  useEffect(() => {
    if (metronomeVolume > 0) {
      lastNonZeroMetronomeVolumeRef.current = metronomeVolume;
    }
  }, [metronomeVolume]);

  // Reset track slider timers/refs whenever active pad changes
  useEffect(() => {
    const nextTrackId = activeTrack?.id ?? null;
    if (activeTrackIdRef.current !== nextTrackId) {
      activeTrackIdRef.current = nextTrackId;
      const state = trackSliderRef.current;
      if (state.timerId !== null) {
        window.clearTimeout(state.timerId);
        state.timerId = null;
      }
      if (trackSettleTimerRef.current !== null) {
        window.clearTimeout(trackSettleTimerRef.current);
        trackSettleTimerRef.current = null;
      }
      state.isDragging = false;
      state.pendingValue = null;
      state.lastSentValue = null;
    }
  }, [activeTrack?.id]);

  // Keyboard Escape close
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  // Cleanup timers on unmount
  useEffect(() => {
    const trackState = trackSliderRef.current;
    const metronomeState = metronomeSliderRef.current;

    return () => {
      if (trackState.timerId !== null) {
        window.clearTimeout(trackState.timerId);
        trackState.timerId = null;
      }
      if (metronomeState.timerId !== null) {
        window.clearTimeout(metronomeState.timerId);
        metronomeState.timerId = null;
      }
      if (trackSettleTimerRef.current !== null) {
        window.clearTimeout(trackSettleTimerRef.current);
        trackSettleTimerRef.current = null;
      }
      if (metronomeSettleTimerRef.current !== null) {
        window.clearTimeout(metronomeSettleTimerRef.current);
        metronomeSettleTimerRef.current = null;
      }
      if (bpmSettleTimerRef.current !== null) {
        window.clearTimeout(bpmSettleTimerRef.current);
        bpmSettleTimerRef.current = null;
      }
      if (tapResetTimerRef.current !== null) {
        window.clearTimeout(tapResetTimerRef.current);
        tapResetTimerRef.current = null;
      }
    };
  }, []);

  const dispatchCommand = useCallback(
    async (command: RemoteCommand): Promise<boolean> => {
      if (disabled) return false;

      const result = await sendCommand(command);
      if (!result.ok) {
        setErrorMessage(getCommandErrorMessage(result, t));
        return false;
      }

      setErrorMessage(null);
      return true;
    },
    [disabled, sendCommand, t]
  );

  // --- Live Active Pad Volume ---
  const sendTrackVolumeNow = useCallback(
    (trackId: string, volume: number) => {
      const state = trackSliderRef.current;
      if (trackSettleTimerRef.current !== null) {
        window.clearTimeout(trackSettleTimerRef.current);
        trackSettleTimerRef.current = null;
      }

      state.lastSentAt = performance.now();
      state.lastSentValue = volume;
      state.pendingValue = null;
      state.inFlightCount += 1;

      void dispatchCommand({ type: 'track.setVolume', trackId, volume }).then((ok) => {
        state.inFlightCount = Math.max(0, state.inFlightCount - 1);
        if (
          activeTrackIdRef.current !== trackId ||
          state.isDragging ||
          state.timerId !== null ||
          state.inFlightCount > 0
        ) {
          return;
        }

        if (!ok) {
          setLocalTrackVolume(null);
          return;
        }

        trackSettleTimerRef.current = window.setTimeout(() => {
          trackSettleTimerRef.current = null;
          if (!state.isDragging && state.timerId === null && state.inFlightCount === 0) {
            setLocalTrackVolume(null);
          }
        }, 180);
      });
    },
    [dispatchCommand]
  );

  const handleTrackVolumePointerDown = () => {
    if (disabled || !activeTrack) return;
    if (trackSettleTimerRef.current !== null) {
      window.clearTimeout(trackSettleTimerRef.current);
      trackSettleTimerRef.current = null;
    }
    trackSliderRef.current.isDragging = true;
  };

  const handleTrackVolumeChange = (rawValue: number) => {
    if (disabled || !activeTrack) return;

    const trackId = activeTrack.id;
    const volume = roundVolume(rawValue, MIN_TRACK_VOLUME, MAX_TRACK_VOLUME);
    const state = trackSliderRef.current;

    if (trackSettleTimerRef.current !== null) {
      window.clearTimeout(trackSettleTimerRef.current);
      trackSettleTimerRef.current = null;
    }

    setLocalTrackVolume({ trackId, volume });
    state.pendingValue = volume;

    const elapsed = performance.now() - state.lastSentAt;
    if (elapsed >= VOLUME_THROTTLE_MS) {
      if (state.timerId !== null) {
        window.clearTimeout(state.timerId);
        state.timerId = null;
      }
      sendTrackVolumeNow(trackId, volume);
      return;
    }

    if (state.timerId === null) {
      state.timerId = window.setTimeout(() => {
        state.timerId = null;
        if (activeTrackIdRef.current !== trackId || state.pendingValue === null) return;
        sendTrackVolumeNow(trackId, state.pendingValue);
      }, VOLUME_THROTTLE_MS - elapsed);
    }
  };

  const flushTrackVolume = () => {
    const state = trackSliderRef.current;
    state.isDragging = false;

    if (state.timerId !== null) {
      window.clearTimeout(state.timerId);
      state.timerId = null;
    }

    const trackId = activeTrackIdRef.current;
    if (
      !disabled &&
      trackId &&
      state.pendingValue !== null &&
      state.pendingValue !== state.lastSentValue
    ) {
      sendTrackVolumeNow(trackId, state.pendingValue);
      return;
    }

    state.pendingValue = null;
    if (state.inFlightCount === 0) {
      trackSettleTimerRef.current = window.setTimeout(() => {
        trackSettleTimerRef.current = null;
        if (!state.isDragging && state.timerId === null && state.inFlightCount === 0) {
          setLocalTrackVolume(null);
        }
      }, 180);
    }
  };

  // --- Live Metronome Volume + 1-Tap Mute ---
  const sendMetronomeVolumeNow = useCallback(
    (volume: number) => {
      const state = metronomeSliderRef.current;
      if (metronomeSettleTimerRef.current !== null) {
        window.clearTimeout(metronomeSettleTimerRef.current);
        metronomeSettleTimerRef.current = null;
      }

      state.lastSentAt = performance.now();
      state.lastSentValue = volume;
      state.pendingValue = null;
      state.inFlightCount += 1;

      void dispatchCommand({ type: 'metronome.setVolume', volume }).then((ok) => {
        state.inFlightCount = Math.max(0, state.inFlightCount - 1);
        if (state.isDragging || state.timerId !== null || state.inFlightCount > 0) {
          return;
        }

        if (!ok) {
          setLocalMetronomeVolume(null);
          return;
        }

        metronomeSettleTimerRef.current = window.setTimeout(() => {
          metronomeSettleTimerRef.current = null;
          if (!state.isDragging && state.timerId === null && state.inFlightCount === 0) {
            setLocalMetronomeVolume(null);
          }
        }, 180);
      });
    },
    [dispatchCommand]
  );

  const handleMetronomeVolumePointerDown = () => {
    if (disabled) return;
    if (metronomeSettleTimerRef.current !== null) {
      window.clearTimeout(metronomeSettleTimerRef.current);
      metronomeSettleTimerRef.current = null;
    }
    metronomeSliderRef.current.isDragging = true;
  };

  const handleMetronomeVolumeChange = (rawValue: number) => {
    if (disabled) return;

    const volume = roundVolume(rawValue, MIN_METRONOME_VOLUME, MAX_METRONOME_VOLUME);
    if (volume > 0) {
      lastNonZeroMetronomeVolumeRef.current = volume;
    }

    if (metronomeSettleTimerRef.current !== null) {
      window.clearTimeout(metronomeSettleTimerRef.current);
      metronomeSettleTimerRef.current = null;
    }

    const state = metronomeSliderRef.current;
    setLocalMetronomeVolume(volume);
    state.pendingValue = volume;

    const elapsed = performance.now() - state.lastSentAt;
    if (elapsed >= VOLUME_THROTTLE_MS) {
      if (state.timerId !== null) {
        window.clearTimeout(state.timerId);
        state.timerId = null;
      }
      sendMetronomeVolumeNow(volume);
      return;
    }

    if (state.timerId === null) {
      state.timerId = window.setTimeout(() => {
        state.timerId = null;
        if (state.pendingValue === null) return;
        sendMetronomeVolumeNow(state.pendingValue);
      }, VOLUME_THROTTLE_MS - elapsed);
    }
  };

  const flushMetronomeVolume = () => {
    const state = metronomeSliderRef.current;
    state.isDragging = false;

    if (state.timerId !== null) {
      window.clearTimeout(state.timerId);
      state.timerId = null;
    }

    if (
      !disabled &&
      state.pendingValue !== null &&
      state.pendingValue !== state.lastSentValue
    ) {
      sendMetronomeVolumeNow(state.pendingValue);
      return;
    }

    state.pendingValue = null;
    if (state.inFlightCount === 0) {
      metronomeSettleTimerRef.current = window.setTimeout(() => {
        metronomeSettleTimerRef.current = null;
        if (!state.isDragging && state.timerId === null && state.inFlightCount === 0) {
          setLocalMetronomeVolume(null);
        }
      }, 180);
    }
  };

  const displayMetronomeVolume = localMetronomeVolume ?? metronomeVolume;
  const isMetronomeMuted = displayMetronomeVolume <= 0.001;

  const handleToggleMetronomeMute = () => {
    if (disabled) return;
    triggerHapticFeedback();

    const state = metronomeSliderRef.current;
    if (state.timerId !== null) {
      window.clearTimeout(state.timerId);
      state.timerId = null;
    }
    state.isDragging = false;
    state.pendingValue = null;

    if (!isMetronomeMuted) {
      lastNonZeroMetronomeVolumeRef.current = displayMetronomeVolume;
      setLocalMetronomeVolume(0);
      sendMetronomeVolumeNow(0);
    } else {
      const restored = roundVolume(
        lastNonZeroMetronomeVolumeRef.current > 0
          ? lastNonZeroMetronomeVolumeRef.current
          : DEFAULT_METRONOME_VOLUME,
        MIN_METRONOME_VOLUME,
        MAX_METRONOME_VOLUME
      );
      setLocalMetronomeVolume(restored);
      sendMetronomeVolumeNow(restored);
    }
  };

  // --- Metronome Play/Stop Toggle ---
  const handleToggleMetronome = async () => {
    if (disabled || isTogglingMetronome) return;
    triggerHapticFeedback();
    setIsTogglingMetronome(true);
    await dispatchCommand({ type: 'metronome.toggle' });
    setIsTogglingMetronome(false);
  };

  // --- Tempo Controls ---
  const displayBpm = optimisticBpm ?? bpm;

  const commitBpm = useCallback(
    (targetBpm: number) => {
      if (disabled) return;
      if (bpmSettleTimerRef.current !== null) {
        window.clearTimeout(bpmSettleTimerRef.current);
        bpmSettleTimerRef.current = null;
      }

      const clamped = clampBpm(targetBpm);
      latestBpmRef.current = clamped;
      setOptimisticBpm(clamped);

      const seq = bpmRequestSeqRef.current + 1;
      bpmRequestSeqRef.current = seq;

      void dispatchCommand({ type: 'metronome.setBpm', bpm: clamped }).then((ok) => {
        if (bpmRequestSeqRef.current !== seq) return;

        if (!ok) {
          setOptimisticBpm(null);
          return;
        }

        bpmSettleTimerRef.current = window.setTimeout(() => {
          bpmSettleTimerRef.current = null;
          if (bpmRequestSeqRef.current === seq) {
            setOptimisticBpm(null);
          }
        }, 180);
      });
    },
    [disabled, dispatchCommand]
  );

  const handleStepBpm = (delta: number) => {
    if (disabled) return;
    triggerHapticFeedback();
    const base = optimisticBpm ?? latestBpmRef.current;
    commitBpm(base + delta);
  };

  const handleTapTempo = () => {
    if (disabled) return;
    triggerHapticFeedback();

    const now = performance.now();
    const previousTaps = tapTimestampsRef.current;
    const lastTap = previousTaps[previousTaps.length - 1];

    const nextTaps =
      lastTap !== undefined && now - lastTap <= TAP_TEMPO_RESET_MS
        ? [...previousTaps, now].slice(-TAP_TEMPO_MAX_SAMPLES)
        : [now];

    tapTimestampsRef.current = nextTaps;
    setTapCount(nextTaps.length);

    if (tapResetTimerRef.current !== null) {
      window.clearTimeout(tapResetTimerRef.current);
    }
    tapResetTimerRef.current = window.setTimeout(() => {
      tapResetTimerRef.current = null;
      tapTimestampsRef.current = [];
      setTapCount(0);
    }, TAP_TEMPO_RESET_MS);

    if (nextTaps.length >= 2) {
      const avgIntervalMs = (nextTaps[nextTaps.length - 1] - nextTaps[0]) / (nextTaps.length - 1);
      if (avgIntervalMs > 0) {
        const estimatedBpm = Math.round(60000 / avgIntervalMs);
        commitBpm(estimatedBpm);
      }
    }
  };

  // --- Meter, Grouping, Pulse Mode, Accents, Subdivision ---
  const parsedMeter = useMemo(() => parseTimeSignature(timeSignature), [timeSignature]);
  const resolvedLevels = useMemo(
    () => resolveBeatAccentLevels(beatAccentLevels, beatAccents, parsedMeter.timeSignature),
    [beatAccentLevels, beatAccents, parsedMeter.timeSignature]
  );
  const resolvedGrouping = useMemo(
    () => resolveMetronomeGrouping(metronomeGrouping, parsedMeter.timeSignature),
    [metronomeGrouping, parsedMeter.timeSignature]
  );
  const beatGroups = useMemo(() => buildBeatGroups(resolvedGrouping), [resolvedGrouping]);
  const resolvedBpmUnit = resolveBpmUnit(parsedMeter.meterType, metronomePulseMode);

  const showOddGroupingChips =
    parsedMeter.meterType === 'odd' && parsedMeter.groupingPresets.length > 1;
  const showCompoundControls = parsedMeter.meterType === 'compound';

  const handleSelectTimeSignature = (nextTimeSignature: string, grouping?: number[]) => {
    if (disabled) return;
    triggerHapticFeedback();
    void dispatchCommand({
      type: 'metronome.setTimeSignature',
      timeSignature: nextTimeSignature,
      ...(grouping ? { grouping } : {})
    });
  };

  const handleStepNumerator = (delta: number) => {
    const nextNumerator = Math.max(
      METRONOME_MIN_NUMERATOR,
      Math.min(METRONOME_MAX_NUMERATOR, parsedMeter.numerator + delta)
    );
    if (nextNumerator === parsedMeter.numerator) return;
    handleSelectTimeSignature(`${nextNumerator}/${parsedMeter.denominator}`);
  };

  const handleSelectDenominator = (denominator: MetronomeDenominator) => {
    if (denominator === parsedMeter.denominator) return;
    handleSelectTimeSignature(`${parsedMeter.numerator}/${denominator}`);
  };

  const handleSelectPulseMode = (pulseMode: MetronomePulseMode) => {
    if (disabled || pulseMode === metronomePulseMode) return;
    triggerHapticFeedback();
    void dispatchCommand({ type: 'metronome.setPulseMode', pulseMode });
  };

  const handleCycleBeatAccent = (beatIndex: number) => {
    if (disabled) return;
    triggerHapticFeedback();

    const nextLevels = [...resolvedLevels];
    nextLevels[beatIndex] = nextAccentLevel(resolvedLevels[beatIndex] ?? 1);
    void dispatchCommand({
      type: 'metronome.setBeatAccentLevels',
      beatAccentLevels: nextLevels
    });
  };

  const handleResetAccents = () => {
    if (disabled) return;
    triggerHapticFeedback();
    void dispatchCommand({
      type: 'metronome.setBeatAccentLevels',
      beatAccentLevels: buildAccentLevelsFromGroups(resolvedGrouping)
    });
  };

  const handleDottedOnlyAccents = () => {
    if (disabled || !showCompoundControls) return;
    triggerHapticFeedback();
    void dispatchCommand({
      type: 'metronome.setBeatAccentLevels',
      beatAccentLevels: buildDottedOnlyAccentLevels(resolvedGrouping)
    });
  };

  const handleSelectSubdivision = (subdivision: MetronomeSubdivision) => {
    if (disabled || subdivision === metronomeSubdivision) return;
    triggerHapticFeedback();
    void dispatchCommand({ type: 'metronome.setSubdivision', subdivision });
  };

  // Slider display metrics
  const displayTrackVolume = activeTrack
    ? localTrackVolume?.trackId === activeTrack.id
      ? localTrackVolume.volume
      : activeTrack.volume
    : 0;
  const trackVolumePercent = Math.round(displayTrackVolume * 100);
  const trackSliderProgress = activeTrack
    ? ((displayTrackVolume - MIN_TRACK_VOLUME) / (MAX_TRACK_VOLUME - MIN_TRACK_VOLUME)) * 100
    : 0;

  const metronomeVolumePercent = Math.round(displayMetronomeVolume * 100);
  const metronomeSliderProgress =
    ((displayMetronomeVolume - MIN_METRONOME_VOLUME) /
      (MAX_METRONOME_VOLUME - MIN_METRONOME_VOLUME)) *
    100;

  const currentGroupingKey = resolvedGrouping.join('+');

  return (
    <div className="metronome-sheet__overlay" onClick={onClose}>
      <section
        className="metronome-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="metronome-sheet-title"
        style={
          activeTrack?.color
            ? ({ '--metronome-color': activeTrack.color } as CSSProperties)
            : undefined
        }
        onClick={(event) => event.stopPropagation()}
      >
        <div className="metronome-sheet__handle" aria-hidden="true" />

        <header className="metronome-sheet__header">
          <div className="metronome-sheet__title-group">
            <h2 id="metronome-sheet-title">{t('metronomeControlsTitle')}</h2>
          </div>

          <div className="metronome-sheet__header-actions">
            <button
              type="button"
              className={`metronome-sheet__play-toggle ${
                metronomePlaying ? 'metronome-sheet__play-toggle--active' : ''
              }`}
              onClick={() => void handleToggleMetronome()}
              disabled={disabled || isTogglingMetronome}
              aria-label={metronomePlaying ? t('stopMetronome') : t('startMetronome')}
              aria-pressed={metronomePlaying}
            >
              <MetronomeIcon className="metronome-sheet__play-icon" />
            </button>

            <button
              type="button"
              className="metronome-sheet__close"
              onClick={onClose}
              aria-label={t('close')}
            >
              ×
            </button>
          </div>
        </header>

        {errorMessage && (
          <div className="metronome-sheet__error" role="alert">
            <span>{errorMessage}</span>
            <button
              type="button"
              className="metronome-sheet__error-dismiss"
              onClick={() => setErrorMessage(null)}
              aria-label={t('dismissError')}
            >
              ×
            </button>
          </div>
        )}

        <div className="metronome-sheet__content">
          {/* 1. Live Volumes */}
          <div className="metronome-sheet__card">
            <span className="metronome-sheet__section-label">{t('liveVolumes')}</span>

            <div className="metronome-sheet__volume-block">
              <div className="metronome-sheet__field-header">
                <label htmlFor="live-pad-volume" className="metronome-sheet__sub-label">
                  {activeTrack ? (
                    <span className="metronome-sheet__pad-label">
                      <span
                        className="metronome-sheet__pad-dot"
                        style={{ backgroundColor: activeTrack.color }}
                        aria-hidden="true"
                      />
                      <span className="metronome-sheet__pad-name">{activeTrack.name}</span>
                    </span>
                  ) : (
                    <span className="metronome-sheet__pad-empty">
                      {t('activePadVolume')} · {t('noActivePad')}
                    </span>
                  )}
                </label>
                <span
                  className={`metronome-sheet__value ${
                    !activeTrack ? 'metronome-sheet__value--muted' : ''
                  }`}
                >
                  {activeTrack ? `${trackVolumePercent}%` : '—'}
                </span>
              </div>

              <div className="metronome-sheet__slider-wrap">
                <input
                  id="live-pad-volume"
                  type="range"
                  className="metronome-sheet__slider"
                  min={MIN_TRACK_VOLUME}
                  max={MAX_TRACK_VOLUME}
                  step={0.01}
                  value={displayTrackVolume}
                  disabled={disabled || !activeTrack}
                  style={{ '--slider-progress': `${trackSliderProgress}%` } as CSSProperties}
                  onPointerDown={handleTrackVolumePointerDown}
                  onPointerUp={flushTrackVolume}
                  onPointerCancel={flushTrackVolume}
                  onBlur={flushTrackVolume}
                  onChange={(event) => handleTrackVolumeChange(Number(event.target.value))}
                />
              </div>
            </div>

            <div className="metronome-sheet__volume-block">
              <div className="metronome-sheet__field-header">
                <label htmlFor="live-metronome-volume" className="metronome-sheet__sub-label">
                  {t('metronomeVolume')}
                </label>
                <span className="metronome-sheet__value">{metronomeVolumePercent}%</span>
              </div>

              <div className="metronome-sheet__metronome-vol-row">
                <button
                  type="button"
                  className={`metronome-sheet__mute-btn ${
                    isMetronomeMuted ? 'metronome-sheet__mute-btn--muted' : ''
                  }`}
                  onClick={handleToggleMetronomeMute}
                  disabled={disabled}
                  aria-label={isMetronomeMuted ? t('unmuteMetronome') : t('muteMetronome')}
                  aria-pressed={isMetronomeMuted}
                >
                  {isMetronomeMuted ? (
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        d="M11 5 6 9H3v6h3l5 4V5Z"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinejoin="round"
                      />
                      <path
                        d="m16 9 5 6m0-6-5 6"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                      />
                    </svg>
                  ) : (
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        d="M11 5 6 9H3v6h3l5 4V5Z"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinejoin="round"
                      />
                      <path
                        d="M15.5 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                      />
                    </svg>
                  )}
                </button>

                <div className="metronome-sheet__slider-wrap">
                  <input
                    id="live-metronome-volume"
                    type="range"
                    className="metronome-sheet__slider"
                    min={MIN_METRONOME_VOLUME}
                    max={MAX_METRONOME_VOLUME}
                    step={0.01}
                    value={displayMetronomeVolume}
                    disabled={disabled}
                    style={
                      { '--slider-progress': `${metronomeSliderProgress}%` } as CSSProperties
                    }
                    onPointerDown={handleMetronomeVolumePointerDown}
                    onPointerUp={flushMetronomeVolume}
                    onPointerCancel={flushMetronomeVolume}
                    onBlur={flushMetronomeVolume}
                    onChange={(event) => handleMetronomeVolumeChange(Number(event.target.value))}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* 2. Tempo */}
          <div className="metronome-sheet__card">
            <div className="metronome-sheet__field-header">
              <span className="metronome-sheet__section-label">{t('tempo')}</span>
              <span className="metronome-sheet__range-hint">
                {resolvedBpmUnit === 'dotted' ? '♩. · ' : ''}
                {MIN_BPM}–{MAX_BPM} {t('bpm')}
              </span>
            </div>

            <div className="metronome-sheet__tempo-hero">
              <strong className="metronome-sheet__bpm-readout">{displayBpm}</strong>
              <span className="metronome-sheet__bpm-unit">
                {resolvedBpmUnit === 'dotted' ? `♩. ${t('bpm')}` : t('bpm')}
              </span>
            </div>

            <div className="metronome-sheet__bpm-steppers">
              {BPM_STEP_DELTAS.map((delta) => {
                const isAtBound =
                  delta < 0 ? displayBpm <= MIN_BPM : displayBpm >= MAX_BPM;
                const label = delta > 0 ? `+${delta}` : String(delta);

                return (
                  <button
                    key={delta}
                    type="button"
                    className="metronome-sheet__step-btn"
                    disabled={disabled || isAtBound}
                    onClick={() => handleStepBpm(delta)}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              className={`metronome-sheet__tap-btn ${
                tapCount > 0 ? 'metronome-sheet__tap-btn--active' : ''
              }`}
              disabled={disabled}
              onClick={handleTapTempo}
            >
              <span>{t('tapTempo')}</span>
              {tapCount > 0 && (
                <span className="metronome-sheet__tap-count" aria-hidden="true">
                  ×{tapCount}
                </span>
              )}
            </button>
          </div>

          {/* 3. Meter & Feel */}
          <div className="metronome-sheet__card">
            <span className="metronome-sheet__section-label">{t('meterAndFeel')}</span>

            <div className="metronome-sheet__presets" role="group" aria-label={t('meterAndFeel')}>
              {SHEET_TIME_SIGNATURE_PRESETS.map((preset) => {
                const isSelected = parsedMeter.timeSignature === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    className={`metronome-sheet__chip ${
                      isSelected ? 'metronome-sheet__chip--active' : ''
                    }`}
                    disabled={disabled}
                    aria-pressed={isSelected}
                    onClick={() => handleSelectTimeSignature(preset)}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>

            <div className="metronome-sheet__custom-meter">
              <span className="metronome-sheet__sub-label">{t('customMeter')}</span>
              <div className="metronome-sheet__custom-controls">
                <div className="metronome-sheet__num-stepper">
                  <button
                    type="button"
                    className="metronome-sheet__mini-step"
                    disabled={disabled || parsedMeter.numerator <= METRONOME_MIN_NUMERATOR}
                    aria-label={t('decreaseNumerator')}
                    onClick={() => handleStepNumerator(-1)}
                  >
                    −
                  </button>
                  <span className="metronome-sheet__num-value">{parsedMeter.numerator}</span>
                  <button
                    type="button"
                    className="metronome-sheet__mini-step"
                    disabled={disabled || parsedMeter.numerator >= METRONOME_MAX_NUMERATOR}
                    aria-label={t('increaseNumerator')}
                    onClick={() => handleStepNumerator(1)}
                  >
                    +
                  </button>
                </div>

                <span className="metronome-sheet__slash" aria-hidden="true">
                  /
                </span>

                <div className="metronome-sheet__denom-group" role="group">
                  {METRONOME_VALID_DENOMINATORS.map((denom) => {
                    const isSelected = parsedMeter.denominator === denom;
                    return (
                      <button
                        key={denom}
                        type="button"
                        className={`metronome-sheet__denom-btn ${
                          isSelected ? 'metronome-sheet__denom-btn--active' : ''
                        }`}
                        disabled={disabled}
                        aria-pressed={isSelected}
                        onClick={() => handleSelectDenominator(denom)}
                      >
                        {denom}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {showOddGroupingChips && (
              <div className="metronome-sheet__subsection">
                <span className="metronome-sheet__sub-label">{t('grouping')}</span>
                <div className="metronome-sheet__grouping-chips" role="group">
                  {parsedMeter.groupingPresets.map((preset) => {
                    const label = preset.join('+');
                    const isSelected = currentGroupingKey === label;
                    return (
                      <button
                        key={label}
                        type="button"
                        className={`metronome-sheet__chip ${
                          isSelected ? 'metronome-sheet__chip--active' : ''
                        }`}
                        disabled={disabled}
                        aria-pressed={isSelected}
                        onClick={() =>
                          handleSelectTimeSignature(parsedMeter.timeSignature, preset)
                        }
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {showCompoundControls && (
              <div className="metronome-sheet__subsection">
                <div className="metronome-sheet__field-header">
                  <span className="metronome-sheet__sub-label">{t('pulseMode')}</span>
                  <span className="metronome-sheet__value">
                    {resolvedBpmUnit === 'dotted' ? '♩.' : '♪'}
                  </span>
                </div>
                <div className="metronome-sheet__segmented metronome-sheet__segmented--3">
                  {METRONOME_PULSE_MODES.map((mode) => {
                    const isSelected = metronomePulseMode === mode;
                    const labelKey: Record<MetronomePulseMode, TranslationKey> = {
                      auto: 'pulseModeAuto',
                      beat: 'pulseModeBeat',
                      dotted: 'pulseModeDotted'
                    };

                    return (
                      <button
                        key={mode}
                        type="button"
                        className={`metronome-sheet__seg-btn ${
                          isSelected ? 'metronome-sheet__seg-btn--active' : ''
                        }`}
                        disabled={disabled}
                        aria-pressed={isSelected}
                        onClick={() => handleSelectPulseMode(mode)}
                      >
                        {t(labelKey[mode])}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* 4. Accent Sequencer */}
          <div className="metronome-sheet__card">
            <div className="metronome-sheet__field-header">
              <span className="metronome-sheet__section-label">{t('accentSequencer')}</span>
              <div className="metronome-sheet__accent-actions">
                {showCompoundControls && (
                  <button
                    type="button"
                    className="metronome-sheet__action-chip"
                    disabled={disabled}
                    onClick={handleDottedOnlyAccents}
                  >
                    {t('dottedOnlyAccents')}
                  </button>
                )}
                <button
                  type="button"
                  className="metronome-sheet__action-chip"
                  disabled={disabled}
                  onClick={handleResetAccents}
                >
                  {t('resetAccents')}
                </button>
              </div>
            </div>

            <div className="metronome-sheet__sequencer" role="group" aria-label={t('accentSequencer')}>
              {beatGroups.map((group, groupIndex) => (
                <div key={groupIndex} className="metronome-sheet__seq-group">
                  {group.map((beatIndex) => {
                    const level = resolvedLevels[beatIndex] ?? 1;
                    const isActive = metronomePlaying && currentBeat === beatIndex;
                    const ariaLabel = t('beatAccentLabel')
                      .replace('{beat}', String(beatIndex + 1))
                      .replace('{level}', t(ACCENT_LEVEL_LABEL_KEY[level]));

                    return (
                      <button
                        key={beatIndex}
                        type="button"
                        className={`metronome-sheet__beat-btn metronome-sheet__beat-btn--level-${level} ${
                          isActive ? 'metronome-sheet__beat-btn--active' : ''
                        }`}
                        disabled={disabled}
                        aria-label={ariaLabel}
                        onClick={() => handleCycleBeatAccent(beatIndex)}
                      >
                        <span className="metronome-sheet__led-stack" aria-hidden="true">
                          <span
                            className={`metronome-sheet__led-seg ${
                              level >= 3 ? 'metronome-sheet__led-seg--lit' : ''
                            }`}
                          />
                          <span
                            className={`metronome-sheet__led-seg ${
                              level >= 2 ? 'metronome-sheet__led-seg--lit' : ''
                            }`}
                          />
                          <span
                            className={`metronome-sheet__led-seg ${
                              level >= 1 ? 'metronome-sheet__led-seg--lit' : ''
                            }`}
                          />
                        </span>
                        <span className="metronome-sheet__beat-num">{beatIndex + 1}</span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>

          {/* 5. Subdivision */}
          <div className="metronome-sheet__card">
            <span className="metronome-sheet__section-label">{t('subdivision')}</span>
            <div
              className="metronome-sheet__segmented metronome-sheet__segmented--4"
              role="group"
              aria-label={t('subdivision')}
            >
              {METRONOME_SUBDIVISIONS.map((sub) => {
                const isSelected = metronomeSubdivision === sub;
                const glyph = getSubdivisionGlyph(parsedMeter.denominator, sub);

                return (
                  <button
                    key={sub}
                    type="button"
                    className={`metronome-sheet__seg-btn metronome-sheet__seg-btn--sub ${
                      isSelected ? 'metronome-sheet__seg-btn--active' : ''
                    }`}
                    disabled={disabled}
                    aria-pressed={isSelected}
                    onClick={() => handleSelectSubdivision(sub)}
                  >
                    <strong>{sub}x</strong>
                    <span>{glyph}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
