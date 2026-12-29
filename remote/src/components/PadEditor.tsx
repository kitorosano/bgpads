import {
  BPM_STEP_INCREMENT,
  MAX_BPM,
  MAX_TRACK_VOLUME,
  MIN_BPM,
  MIN_TRACK_VOLUME,
  TRACK_VOLUME_STEP_INCREMENT,
  clampBpm,
  isValidBpm,
  isValidColor,
  type RemoteTrack
} from '@bgpads/shared';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { PAD_COLOR_PRESETS } from '../constants';
import { useI18n } from '../hooks/useI18n';
import type { RemoteCommandResult } from '../types';
import { getCommandErrorMessage } from '../utils/commandErrors';
import { triggerHapticFeedback } from '../utils/haptics';
import './PadEditor.css';

interface Props {
  track: RemoteTrack;
  isActive: boolean;
  disabled: boolean;
  onClose: () => void;
  onSave: (changes: Omit<RemoteTrack, 'id'>) => Promise<RemoteCommandResult>;
  onDelete: () => Promise<RemoteCommandResult>;
}

type PendingAction = 'save' | 'delete' | null;

export function PadEditor({ track, isActive, disabled, onClose, onSave, onDelete }: Props) {
  const { t } = useI18n();

  const [name, setName] = useState(track.name);
  const [color, setColor] = useState(track.color);
  const [volume, setVolume] = useState(track.volume);
  const [bpmInput, setBpmInput] = useState(String(track.bpm));
  const [pendingAction, setPendingAction] = useState<PendingAction>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isSubmittingRef = useRef(false);

  const isPending = pendingAction !== null;
  const parsedBpm = bpmInput.trim() === '' ? Number.NaN : Number(bpmInput);
  const isFormValid = Boolean(name.trim()) && isValidColor(color) && isValidBpm(parsedBpm);

  const normalizedColor = color.toLowerCase();
  const isPresetColor = PAD_COLOR_PRESETS.some(
    (preset) => preset.toLowerCase() === normalizedColor
  );
  const volumePercent = Math.round(volume * 100);
  const sliderProgress =
    ((volume - MIN_TRACK_VOLUME) / (MAX_TRACK_VOLUME - MIN_TRACK_VOLUME)) * 100;

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isSubmittingRef.current) {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const clearError = () => {
    if (errorMessage) setErrorMessage(null);
  };

  const handleClose = () => {
    if (isPending) return;
    onClose();
  };

  const handleStepBpm = (delta: number) => {
    if (isPending) return;

    triggerHapticFeedback();
    const baseBpm = Number.isFinite(parsedBpm) ? parsedBpm : track.bpm;
    const nextBpm = clampBpm(baseBpm + delta);
    setBpmInput(String(nextBpm));
    clearError();
  };

  const handleBpmBlur = () => {
    if (bpmInput.trim() === '' || !Number.isFinite(parsedBpm)) return;
    setBpmInput(String(clampBpm(parsedBpm)));
  };

  const handleSave = async () => {
    if (disabled || isSubmittingRef.current || !isFormValid) return;

    triggerHapticFeedback();
    isSubmittingRef.current = true;
    setPendingAction('save');
    setErrorMessage(null);

    const result = await onSave({
      name: name.trim(),
      color,
      volume,
      bpm: clampBpm(parsedBpm),
      ...(track.timeSignature !== undefined ? { timeSignature: track.timeSignature } : {})
    });

    isSubmittingRef.current = false;

    if (!result.ok) {
      setPendingAction(null);
      setErrorMessage(getCommandErrorMessage(result, t));
    }
  };

  const handleDelete = async () => {
    if (disabled || isActive || isSubmittingRef.current) return;

    const confirmed = window.confirm(t('confirmDeletePad').replace('{name}', track.name));
    if (!confirmed) return;

    triggerHapticFeedback();
    isSubmittingRef.current = true;
    setPendingAction('delete');
    setErrorMessage(null);

    const result = await onDelete();

    isSubmittingRef.current = false;

    if (!result.ok) {
      setPendingAction(null);
      setErrorMessage(getCommandErrorMessage(result, t));
    }
  };

  return (
    <div className="pad-editor__overlay" onClick={handleClose}>
      <section
        className="pad-editor"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pad-editor-title"
        aria-busy={isPending}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="pad-editor__handle" aria-hidden="true" />

        <header className="pad-editor__header">
          <div className="pad-editor__title-group">
            <span
              className="pad-editor__color-dot"
              style={{ backgroundColor: color }}
              aria-hidden="true"
            />
            <h2 id="pad-editor-title">{t('editPad')}</h2>
          </div>

          <button
            type="button"
            className="pad-editor__close"
            onClick={handleClose}
            disabled={isPending}
            aria-label={t('close')}
          >
            ×
          </button>
        </header>

        <div className="pad-editor__content">
          <div className="pad-editor__field">
            <label htmlFor="pad-editor-name" className="pad-editor__label">
              {t('padName')}
            </label>
            <input
              id="pad-editor-name"
              type="text"
              className="pad-editor__input"
              value={name}
              disabled={isPending}
              onChange={(event) => {
                setName(event.target.value);
                clearError();
              }}
            />
          </div>

          <div className="pad-editor__field">
            <span className="pad-editor__label">{t('padColor')}</span>
            <div className="pad-editor__swatches" role="group" aria-label={t('padColor')}>
              {PAD_COLOR_PRESETS.map((preset) => {
                const isSelected = preset.toLowerCase() === normalizedColor;
                return (
                  <button
                    key={preset}
                    type="button"
                    className={`pad-editor__swatch ${
                      isSelected ? 'pad-editor__swatch--active' : ''
                    }`}
                    style={{ '--swatch-color': preset } as CSSProperties}
                    disabled={isPending}
                    aria-label={t('selectColor').replace('{color}', preset)}
                    aria-pressed={isSelected}
                    onClick={() => {
                      triggerHapticFeedback();
                      setColor(preset);
                      clearError();
                    }}
                  />
                );
              })}

              <label
                className={`pad-editor__custom-color ${
                  !isPresetColor ? 'pad-editor__custom-color--active' : ''
                } ${isPending ? 'pad-editor__custom-color--disabled' : ''}`}
                title={t('customColor')}
              >
                <input
                  type="color"
                  className="pad-editor__color-input"
                  value={isValidColor(color) ? color : PAD_COLOR_PRESETS[0]}
                  disabled={isPending}
                  aria-label={t('customColor')}
                  onChange={(event) => {
                    setColor(event.target.value);
                    clearError();
                  }}
                />
              </label>
            </div>
          </div>

          <div className="pad-editor__field">
            <div className="pad-editor__field-header">
              <label htmlFor="pad-editor-volume" className="pad-editor__label">
                {t('padVolume')}
              </label>
              <span className="pad-editor__value">{volumePercent}%</span>
            </div>
            <div className="pad-editor__slider-wrap">
              <input
                id="pad-editor-volume"
                type="range"
                className="pad-editor__slider"
                min={MIN_TRACK_VOLUME}
                max={MAX_TRACK_VOLUME}
                step={TRACK_VOLUME_STEP_INCREMENT}
                value={volume}
                disabled={isPending}
                style={{ '--slider-progress': `${sliderProgress}%` } as CSSProperties}
                onChange={(event) => {
                  setVolume(Number(event.target.value));
                  clearError();
                }}
              />
            </div>
          </div>

          <div className="pad-editor__field">
            <div className="pad-editor__field-header">
              <label htmlFor="pad-editor-bpm" className="pad-editor__label">
                {t('bpm')}
              </label>
              <span className="pad-editor__range-hint">
                {MIN_BPM}–{MAX_BPM}
              </span>
            </div>
            <div className="pad-editor__stepper">
              <button
                type="button"
                className="pad-editor__stepper-btn"
                disabled={isPending || (Number.isFinite(parsedBpm) && parsedBpm <= MIN_BPM)}
                aria-label={t('decreaseBpm')}
                onClick={() => handleStepBpm(-BPM_STEP_INCREMENT)}
              >
                −
              </button>
              <input
                id="pad-editor-bpm"
                type="number"
                inputMode="decimal"
                className="pad-editor__input pad-editor__bpm-input"
                min={MIN_BPM}
                max={MAX_BPM}
                step={BPM_STEP_INCREMENT}
                value={bpmInput}
                disabled={isPending}
                onBlur={handleBpmBlur}
                onChange={(event) => {
                  setBpmInput(event.target.value);
                  clearError();
                }}
              />
              <button
                type="button"
                className="pad-editor__stepper-btn"
                disabled={isPending || (Number.isFinite(parsedBpm) && parsedBpm >= MAX_BPM)}
                aria-label={t('increaseBpm')}
                onClick={() => handleStepBpm(BPM_STEP_INCREMENT)}
              >
                +
              </button>
            </div>
          </div>

          {errorMessage && (
            <p className="pad-editor__error" role="alert">
              {errorMessage}
            </p>
          )}

          <div className="pad-editor__actions">
            <button
              type="button"
              className="pad-editor__save"
              disabled={disabled || isPending || !isFormValid}
              aria-busy={pendingAction === 'save'}
              onClick={() => void handleSave()}
            >
              {pendingAction === 'save' && (
                <span className="pad-editor__spinner" aria-hidden="true" />
              )}
              {pendingAction === 'save' ? t('savingChanges') : t('saveChanges')}
            </button>

            <button
              type="button"
              className="pad-editor__delete"
              disabled={disabled || isActive || isPending}
              aria-busy={pendingAction === 'delete'}
              onClick={() => void handleDelete()}
            >
              {pendingAction === 'delete' && (
                <span className="pad-editor__spinner" aria-hidden="true" />
              )}
              {pendingAction === 'delete' ? t('deletingPad') : t('deletePad')}
            </button>

            {isActive && <p className="pad-editor__delete-hint">{t('deleteActivePadHint')}</p>}
          </div>
        </div>
      </section>
    </div>
  );
}
