import {
  BPM_STEP_INCREMENT,
  MAX_BPM,
  MAX_TRACK_VOLUME,
  MIN_BPM,
  MIN_TRACK_VOLUME,
  TRACK_VOLUME_STEP_INCREMENT,
  type RemoteTrack
} from '@bgpads/shared';
import { useRef, useState } from 'react';
import { useI18n } from '../hooks/useI18n';
import type { RemoteCommandResult } from '../types';
import { getCommandErrorMessage } from '../utils/commandErrors';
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
  const [bpm, setBpm] = useState(track.bpm);
  const [pendingAction, setPendingAction] = useState<PendingAction>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isSubmittingRef = useRef(false);

  const isPending = pendingAction !== null;
  const isFormValid =
    Boolean(name.trim()) && Number.isInteger(bpm) && bpm >= MIN_BPM && bpm <= MAX_BPM;

  const handleClose = () => {
    if (isPending) return;
    onClose();
  };

  const handleSave = async () => {
    if (disabled || isSubmittingRef.current || !isFormValid) return;

    isSubmittingRef.current = true;
    setPendingAction('save');
    setErrorMessage(null);

    const result = await onSave({
      name: name.trim(),
      color,
      volume,
      bpm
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
        <header className="pad-editor__header">
          <h2 id="pad-editor-title">{t('editPad')}</h2>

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
          <label>
            {t('padName')}
            <input
              type="text"
              value={name}
              disabled={isPending}
              onChange={(event) => {
                setName(event.target.value);
                if (errorMessage) setErrorMessage(null);
              }}
            />
          </label>

          <label>
            {t('padColor')}
            <input
              type="color"
              value={color}
              disabled={isPending}
              onChange={(event) => {
                setColor(event.target.value);
                if (errorMessage) setErrorMessage(null);
              }}
            />
          </label>

          <label>
            {t('padVolume')} ({Math.round(volume * 100)}%)
            <input
              type="range"
              min={MIN_TRACK_VOLUME}
              max={MAX_TRACK_VOLUME}
              step={TRACK_VOLUME_STEP_INCREMENT}
              value={volume}
              disabled={isPending}
              onChange={(event) => {
                setVolume(Number(event.target.value));
                if (errorMessage) setErrorMessage(null);
              }}
            />
          </label>

          <label>
            {t('bpm')}
            <input
              type="number"
              inputMode="decimal"
              min={MIN_BPM}
              max={MAX_BPM}
              step={BPM_STEP_INCREMENT}
              value={bpm}
              disabled={isPending}
              onChange={(event) => {
                setBpm(Number(event.target.value));
                if (errorMessage) setErrorMessage(null);
              }}
            />
          </label>

          {errorMessage && (
            <p className="pad-editor__error" role="alert">
              {errorMessage}
            </p>
          )}

          <button
            type="button"
            className="pad-editor__save"
            disabled={disabled || isPending || !isFormValid}
            aria-busy={pendingAction === 'save'}
            onClick={() => void handleSave()}
          >
            {pendingAction === 'save' && <span className="pad-editor__spinner" aria-hidden="true" />}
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
      </section>
    </div>
  );
}
