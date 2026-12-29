import {
  buildAccentLevelsFromGroups,
  buildDottedOnlyAccentLevels,
  getSecondsPerBeatSlot,
  getSecondsPerTick,
  METRONOME_PULSE_MODES,
  METRONOME_SUBDIVISIONS,
  MetronomePulseMode,
  MetronomeSubdivision,
  parseTimeSignature,
  resolveBpmUnit
} from '@bgpads/shared';
import { CustomTimeSignatureInput } from '@renderer/components/CustomTimeSignatureInput';
import { useAppConfig } from '@renderer/hooks/useAppConfig';
import { useI18n } from '@renderer/hooks/useI18n';
import { getPulseNoteGlyph, getSubdivisionGlyph } from '@renderer/utils/metronomeUiUtils';
import { useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_METRONOME_TIME_SIGNATURES,
  DEFAULT_METRONOME_VOLUME,
  MAX_METRONOME_VOLUME,
  METRONOME_VOLUME_STEP_INCREMENT,
  MIN_METRONOME_VOLUME,
  SHORTCUT_KEYS_TO_IGNORE
} from '../../../constants';

const formatRate = (value: number): string => {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? rounded.toString() : rounded.toFixed(1);
};

interface MetronomeSettingsSectionProps {
  onShortcutRecordingChange?: (isRecording: boolean) => void;
}

export const MetronomeSettingsSection = ({
  onShortcutRecordingChange
}: MetronomeSettingsSectionProps) => {
  const { t } = useI18n();
  const {
    bpm,
    timeSignature,
    setTimeSignature,
    metronomeShortcut,
    setMetronomeShortcut,
    metronomeFrequency,
    setMetronomeFrequency,
    metronomeDecay,
    setMetronomeDecay,
    metronomeHarmonicCount,
    setMetronomeHarmonicCount,
    metronomeVolume,
    setMetronomeVolume,
    metronomeSubdivision,
    setMetronomeSubdivision,
    metronomePulseMode,
    setMetronomePulseMode,
    metronomeGrouping,
    setMetronomeGrouping,
    setBeatAccentLevels,
    metronomeAccentFrequency,
    setMetronomeAccentFrequency,
    metronomeAccentDecay,
    setMetronomeAccentDecay,
    metronomeAccentHarmonicCount,
    setMetronomeAccentHarmonicCount
  } = useAppConfig();

  const [isRecordingShortcut, setIsRecordingShortcut] = useState(false);

  useEffect(() => {
    onShortcutRecordingChange?.(isRecordingShortcut);
  }, [isRecordingShortcut, onShortcutRecordingChange]);

  useEffect(() => {
    return () => {
      onShortcutRecordingChange?.(false);
    };
  }, [onShortcutRecordingChange]);

  useEffect(() => {
    if (!isRecordingShortcut) return;

    const handler = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();

      if (e.key === 'Escape') {
        setIsRecordingShortcut(false);
        return;
      }

      const key = e.key.toUpperCase();
      if (SHORTCUT_KEYS_TO_IGNORE.includes(key)) return;
      setMetronomeShortcut(key);
      setIsRecordingShortcut(false);
    };

    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [isRecordingShortcut, setMetronomeShortcut]);

  const parsedMeter = useMemo(() => parseTimeSignature(timeSignature), [timeSignature]);
  const resolvedUnit = resolveBpmUnit(parsedMeter.meterType, metronomePulseMode);
  const pulseGlyph = getPulseNoteGlyph(parsedMeter.denominator, resolvedUnit);
  const slotGlyph = getPulseNoteGlyph(parsedMeter.denominator, 'beat');

  const beatSlotClicksPerMin =
    60 / getSecondsPerBeatSlot(bpm, parsedMeter.meterType, metronomePulseMode);
  const tickRatePerMin =
    60 / getSecondsPerTick(bpm, parsedMeter.meterType, metronomePulseMode, metronomeSubdivision);

  const getSubdivisionLabel = (subdivision: MetronomeSubdivision): string => {
    switch (subdivision) {
      case 1:
        return t('subdivisionOff');
      case 2:
        return t('subdivisionDuple');
      case 3:
        return t('subdivisionTriplet');
      case 4:
        return t('subdivisionQuadruple');
    }
  };

  const getPulseModeLabel = (mode: MetronomePulseMode): string => {
    switch (mode) {
      case 'auto':
        return t('pulseModeAuto');
      case 'beat':
        return t('pulseModeBeat');
      case 'dotted':
        return t('pulseModeDotted');
    }
  };

  const handleResetAccents = () => {
    setBeatAccentLevels(buildAccentLevelsFromGroups(metronomeGrouping));
  };

  const handleDottedOnlyAccents = () => {
    setBeatAccentLevels(buildDottedOnlyAccentLevels(metronomeGrouping));
  };

  return (
    <div className="metronome-settings-stack">
      <section className="settings-section-card">
        <div className="control-group">
          <div className="flex-between">
            <label>{t('volume')}</label>
            <span className="metronome-value-readout">
              {Math.round((metronomeVolume ?? DEFAULT_METRONOME_VOLUME) * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={MIN_METRONOME_VOLUME}
            max={MAX_METRONOME_VOLUME}
            step={METRONOME_VOLUME_STEP_INCREMENT}
            value={metronomeVolume ?? DEFAULT_METRONOME_VOLUME}
            onChange={(e) => setMetronomeVolume(parseFloat(e.target.value))}
          />
        </div>

        <div className="control-group">
          <div className="flex-between">
            <label>{t('metronomeShortcut')}</label>
            {metronomeShortcut ? (
              <span className="key-tag">{metronomeShortcut}</span>
            ) : (
              <span className="placeholder-text">{t('none')}</span>
            )}
          </div>
          <div className="shortcut-buttons">
            <button
              type="button"
              className={`hw-btn flex-1 ${
                isRecordingShortcut ? 'hw-btn--primary' : 'hw-btn--ghost'
              }`}
              onClick={() => setIsRecordingShortcut((prev) => !prev)}
            >
              {isRecordingShortcut ? t('recordingShortcut') : t('recordShortcut')}
            </button>
            {metronomeShortcut && (
              <button
                type="button"
                className="hw-btn hw-btn--danger"
                onClick={() => setMetronomeShortcut(null)}
              >
                {t('clearShortcut')}
              </button>
            )}
          </div>
        </div>
      </section>

      <section className="settings-section-card">
        <h3 className="settings-section-title">{t('rhythmSettings')}</h3>

        <div className="control-group">
          <label>{t('timeSignature')}</label>
          <div className="time-sig-presets">
            {DEFAULT_METRONOME_TIME_SIGNATURES.map((ts) => (
              <button
                key={ts}
                type="button"
                className={`time-sig-btn ${parsedMeter.timeSignature === ts ? 'active' : ''}`}
                aria-pressed={parsedMeter.timeSignature === ts}
                onClick={() => setTimeSignature(ts)}
              >
                {ts}
              </button>
            ))}
          </div>
          <CustomTimeSignatureInput
            value={parsedMeter.timeSignature}
            onChange={setTimeSignature}
            grouping={metronomeGrouping}
            onGroupingChange={setMetronomeGrouping}
            showAllGroupingPresets
          />
        </div>

        <div className="control-group">
          <label>{t('subdivision')}</label>
          <div className="metronome-segmented-group" role="group" aria-label={t('subdivision')}>
            {METRONOME_SUBDIVISIONS.map((sub) => (
              <button
                key={sub}
                type="button"
                className={`metronome-segmented-btn ${
                  metronomeSubdivision === sub ? 'active' : ''
                }`}
                aria-pressed={metronomeSubdivision === sub}
                onClick={() => setMetronomeSubdivision(sub)}
              >
                <span className="metronome-segmented-glyph">
                  {getSubdivisionGlyph(parsedMeter.denominator, sub)}
                </span>
                <span className="metronome-segmented-label">{getSubdivisionLabel(sub)}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="control-group">
          <label>{t('pulseMode')}</label>
          <div className="metronome-segmented-group" role="group" aria-label={t('pulseMode')}>
            {METRONOME_PULSE_MODES.map((mode) => (
              <button
                key={mode}
                type="button"
                className={`metronome-segmented-btn ${metronomePulseMode === mode ? 'active' : ''}`}
                aria-pressed={metronomePulseMode === mode}
                onClick={() => setMetronomePulseMode(mode)}
              >
                <span className="metronome-segmented-label">{getPulseModeLabel(mode)}</span>
              </button>
            ))}
          </div>

          <div className="metronome-click-rate-readout">
            <span className="metronome-click-rate-label">{t('effectiveClickRate')}</span>
            <span className="metronome-click-rate-value">
              {pulseGlyph} = {formatRate(bpm)} BPM · {slotGlyph} ={' '}
              {formatRate(beatSlotClicksPerMin)} {t('clicksPerMin')}
              {metronomeSubdivision > 1
                ? ` · ${formatRate(tickRatePerMin)} ${t('ticksPerMin')}`
                : ''}
            </span>
          </div>

          {metronomePulseMode === 'dotted' && parsedMeter.meterType !== 'compound' && (
            <p className="metronome-helper-hint">{t('pulseModeDottedHint')}</p>
          )}
        </div>

        <div className="control-group">
          <label>{t('accentPattern')}</label>
          <div className="metronome-accent-actions">
            <button type="button" className="hw-btn hw-btn--ghost" onClick={handleResetAccents}>
              {t('resetAccents')}
            </button>
            {parsedMeter.meterType === 'compound' && (
              <button
                type="button"
                className="hw-btn hw-btn--ghost"
                onClick={handleDottedOnlyAccents}
              >
                {t('dottedOnlyAccents')}
              </button>
            )}
          </div>
        </div>
      </section>

      <section className="settings-section-card">
        <h3 className="settings-section-title">{t('soundCustomization')}</h3>

        <div className="control-group">
          <div className="flex-between">
            <label>{t('frequency')}</label>
            <span className="metronome-value-readout">{metronomeFrequency} Hz</span>
          </div>
          <input
            type="range"
            min="200"
            max="2000"
            step="50"
            value={metronomeFrequency}
            onChange={(e) => setMetronomeFrequency(parseInt(e.target.value, 10))}
          />
        </div>

        <div className="control-group">
          <div className="flex-between">
            <label>{t('decay')}</label>
            <span className="metronome-value-readout">{metronomeDecay?.toFixed(2)} s</span>
          </div>
          <input
            type="range"
            min="0.01"
            max="0.5"
            step="0.01"
            value={metronomeDecay}
            onChange={(e) => setMetronomeDecay(parseFloat(e.target.value))}
          />
        </div>

        <div className="control-group">
          <div className="flex-between">
            <label>{t('harmonics')}</label>
            <span className="metronome-value-readout">{metronomeHarmonicCount}</span>
          </div>
          <input
            type="range"
            min="1"
            max="50"
            step="1"
            value={metronomeHarmonicCount}
            onChange={(e) => setMetronomeHarmonicCount(parseInt(e.target.value, 10))}
          />
        </div>
      </section>

      <section className="settings-section-card">
        <h3 className="settings-section-title">{t('accentSoundCustomization')}</h3>

        <div className="control-group">
          <div className="flex-between">
            <label>{t('frequency')}</label>
            <span className="metronome-value-readout">{metronomeAccentFrequency} Hz</span>
          </div>
          <input
            type="range"
            min="200"
            max="2000"
            step="50"
            value={metronomeAccentFrequency}
            onChange={(e) => setMetronomeAccentFrequency(parseInt(e.target.value, 10))}
          />
        </div>

        <div className="control-group">
          <div className="flex-between">
            <label>{t('decay')}</label>
            <span className="metronome-value-readout">{metronomeAccentDecay?.toFixed(2)} s</span>
          </div>
          <input
            type="range"
            min="0.01"
            max="0.5"
            step="0.01"
            value={metronomeAccentDecay}
            onChange={(e) => setMetronomeAccentDecay(parseFloat(e.target.value))}
          />
        </div>

        <div className="control-group">
          <div className="flex-between">
            <label>{t('harmonics')}</label>
            <span className="metronome-value-readout">{metronomeAccentHarmonicCount}</span>
          </div>
          <input
            type="range"
            min="1"
            max="50"
            step="1"
            value={metronomeAccentHarmonicCount}
            onChange={(e) => setMetronomeAccentHarmonicCount(parseInt(e.target.value, 10))}
          />
        </div>
      </section>
    </div>
  );
};

export const MetronomeSettingsPage = () => {
  const { t } = useI18n();

  return (
    <div className="settings-page">
      <h1 className="settings-page-title">{t('metronomeSettings')}</h1>
      <MetronomeSettingsSection />
    </div>
  );
};
