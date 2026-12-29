import {
  isValidGrouping,
  METRONOME_MAX_NUMERATOR,
  METRONOME_MIN_NUMERATOR,
  METRONOME_VALID_DENOMINATORS,
  MetronomeDenominator,
  parseTimeSignature,
  QUICK_TIME_SIGNATURES
} from '@bgpads/shared';
import { useI18n } from '@renderer/hooks/useI18n';
import { areGroupingsEqual, formatGroupingLabel } from '@renderer/utils/metronomeUiUtils';
import { useEffect, useMemo, useState } from 'react';

interface CustomTimeSignatureInputProps {
  value: string;
  onChange: (val: string) => void;
  grouping?: number[];
  onGroupingChange?: (grouping: number[]) => void;
  showAllGroupingPresets?: boolean;
}

const clampNumerator = (raw: string, fallback: number): number => {
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(METRONOME_MIN_NUMERATOR, Math.min(METRONOME_MAX_NUMERATOR, parsed));
};

export const CustomTimeSignatureInput = ({
  value,
  onChange,
  grouping,
  onGroupingChange,
  showAllGroupingPresets = false
}: CustomTimeSignatureInputProps) => {
  const { t } = useI18n();
  const parsedMeter = useMemo(() => parseTimeSignature(value), [value]);
  const [localNum, setLocalNum] = useState(parsedMeter.numerator.toString());

  useEffect(() => {
    setLocalNum(parsedMeter.numerator.toString());
  }, [parsedMeter.numerator]);

  const commitNumerator = (targetDenominator: MetronomeDenominator = parsedMeter.denominator) => {
    const clampedNum = clampNumerator(localNum, parsedMeter.numerator);
    setLocalNum(clampedNum.toString());
    const nextSignature = `${clampedNum}/${targetDenominator}`;
    if (nextSignature !== parsedMeter.timeSignature) {
      onChange(nextSignature);
    }
  };

  const handleDenominatorSelect = (denominator: MetronomeDenominator) => {
    const clampedNum = clampNumerator(localNum, parsedMeter.numerator);
    setLocalNum(clampedNum.toString());
    onChange(`${clampedNum}/${denominator}`);
  };

  const isCustomActive = !(QUICK_TIME_SIGNATURES as readonly string[]).includes(
    parsedMeter.timeSignature
  );

  const shouldShowGroupingChips =
    parsedMeter.groupingPresets.length > 1 &&
    (showAllGroupingPresets || parsedMeter.meterType === 'odd' || parsedMeter.numerator >= 5);

  const activeGrouping =
    grouping && isValidGrouping(grouping, parsedMeter.numerator)
      ? grouping
      : parsedMeter.defaultGrouping;

  return (
    <div className="custom-time-sig-wrapper">
      <div className={`custom-time-sig ${isCustomActive ? 'active' : ''}`}>
        <input
          type="number"
          min={METRONOME_MIN_NUMERATOR}
          max={METRONOME_MAX_NUMERATOR}
          inputMode="numeric"
          value={localNum}
          onChange={(e) => setLocalNum(e.target.value)}
          onBlur={() => commitNumerator()}
          className="time-sig-input num"
          aria-label={t('timeSignature')}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
        />
        <span className="time-sig-slash">/</span>
        <div className="time-sig-den-group" role="group" aria-label={t('timeSignature')}>
          {METRONOME_VALID_DENOMINATORS.map((den) => (
            <button
              key={den}
              type="button"
              className={`time-sig-den-btn ${parsedMeter.denominator === den ? 'active' : ''}`}
              aria-pressed={parsedMeter.denominator === den}
              onClick={() => handleDenominatorSelect(den)}
            >
              {den}
            </button>
          ))}
        </div>
      </div>

      {shouldShowGroupingChips && (
        <div className="grouping-chips" role="group" aria-label={t('grouping')}>
          <span className="grouping-chips-label">{t('grouping')}</span>
          <div className="grouping-chips-row">
            {parsedMeter.groupingPresets.map((preset) => {
              const label = formatGroupingLabel(preset);
              const isSelected = areGroupingsEqual(activeGrouping, preset);
              return (
                <button
                  key={label}
                  type="button"
                  className={`grouping-chip ${isSelected ? 'active' : ''}`}
                  aria-pressed={isSelected}
                  disabled={!onGroupingChange}
                  onClick={() => onGroupingChange?.([...preset])}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
