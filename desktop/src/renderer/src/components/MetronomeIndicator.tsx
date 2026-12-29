import {
  BeatAccentLevel,
  DEFAULT_METRONOME_PULSE_MODE,
  DEFAULT_METRONOME_SUBDIVISION,
  DEFAULT_TIME_SIGNATURE,
  MetronomePulseMode,
  MetronomeSubdivision,
  parseTimeSignature,
  resolveBpmUnit,
  resolveMetronomeGrouping
} from '@bgpads/shared';
import { useI18n } from '@renderer/hooks/useI18n';
import {
  getPulseNoteGlyph,
  getSubdivisionGlyph,
  groupBeatIndices
} from '@renderer/utils/metronomeUiUtils';
import type { CSSProperties } from 'react';
import { useMemo } from 'react';

interface MetronomeIndicatorProps {
  isPlaying: boolean;
  currentBeat: number;
  activeColor?: string;
  timeSignature?: string;
  beatAccentLevels?: BeatAccentLevel[];
  grouping?: number[];
  subdivision?: MetronomeSubdivision;
  pulseMode?: MetronomePulseMode;
  onCycleAccent?: (beatIndex: number) => void;
}

const LED_STEPS = [1, 2, 3] as const;

export const MetronomeIndicator = ({
  isPlaying,
  currentBeat,
  activeColor,
  timeSignature = DEFAULT_TIME_SIGNATURE,
  beatAccentLevels,
  grouping,
  subdivision = DEFAULT_METRONOME_SUBDIVISION,
  pulseMode = DEFAULT_METRONOME_PULSE_MODE,
  onCycleAccent
}: MetronomeIndicatorProps) => {
  const { t } = useI18n();

  const parsedMeter = useMemo(() => parseTimeSignature(timeSignature), [timeSignature]);
  const effectiveGrouping = useMemo(
    () => resolveMetronomeGrouping(grouping, parsedMeter.timeSignature),
    [grouping, parsedMeter.timeSignature]
  );
  const beatGroups = useMemo(
    () => groupBeatIndices(parsedMeter.numerator, effectiveGrouping),
    [parsedMeter.numerator, effectiveGrouping]
  );

  const effectiveLevels =
    beatAccentLevels && beatAccentLevels.length === parsedMeter.numerator
      ? beatAccentLevels
      : parsedMeter.defaultAccentLevels;

  const resolvedUnit = resolveBpmUnit(parsedMeter.meterType, pulseMode);
  const pulseGlyph = getPulseNoteGlyph(parsedMeter.denominator, resolvedUnit);
  const subdivisionGlyph = getSubdivisionGlyph(parsedMeter.denominator, subdivision);

  const showMeterBadge =
    parsedMeter.timeSignature !== DEFAULT_TIME_SIGNATURE ||
    subdivision !== DEFAULT_METRONOME_SUBDIVISION ||
    resolvedUnit === 'dotted' ||
    pulseMode !== DEFAULT_METRONOME_PULSE_MODE;

  const color = activeColor || 'var(--primary)';

  const getLevelLabel = (level: BeatAccentLevel): string => {
    switch (level) {
      case 0:
        return t('beatLevelMute');
      case 1:
        return t('beatLevelNormal');
      case 2:
        return t('beatLevelSecondary');
      case 3:
        return t('beatLevelPrimary');
    }
  };

  return (
    <div className="metronome-indicator" style={{ '--metronome-color': color } as CSSProperties}>
      <div className="metronome-indicator-groups">
        {beatGroups.map((groupIndices, groupIdx) => (
          <div key={groupIdx} className="metronome-indicator-group">
            {groupIndices.map((beatIndex) => {
              const level: BeatAccentLevel = effectiveLevels[beatIndex] ?? 1;
              const isActive = isPlaying && currentBeat === beatIndex;
              const label = `${t('beatLabel')} ${beatIndex + 1} - ${getLevelLabel(level)}`;

              return (
                <button
                  key={beatIndex}
                  type="button"
                  className={`metronome-beat-slot level-${level} ${isActive ? 'active' : ''}`}
                  onClick={() => onCycleAccent?.(beatIndex)}
                  aria-label={label}
                  title={label}
                >
                  {LED_STEPS.map((step) => (
                    <span
                      key={step}
                      className={`metronome-led-step ${level >= step ? 'lit' : ''}`}
                    />
                  ))}
                </button>
              );
            })}
          </div>
        ))}
      </div>

      {showMeterBadge && (
        <div className="metronome-meter-badge" aria-live="polite">
          <span>{parsedMeter.timeSignature}</span>
          <span className="metronome-meter-badge-sep">·</span>
          <span>{pulseGlyph}</span>
          {subdivision > 1 && (
            <>
              <span className="metronome-meter-badge-sep">·</span>
              <span>
                {subdivisionGlyph} {subdivision}×
              </span>
            </>
          )}
        </div>
      )}
    </div>
  );
};
