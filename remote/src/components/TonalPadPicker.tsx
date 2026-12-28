import { TONAL_PAD_KEYS, type TonalPadKey } from '@bgpads/shared';
import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../hooks/useI18n';
import type { RemoteCommandResult } from '../types';
import { getCommandErrorMessage } from '../utils/commandErrors';
import { triggerHapticFeedback } from '../utils/haptics';
import './TonalPadPicker.css';

interface Props {
  availableKeys: TonalPadKey[];
  disabled: boolean;
  onSelect: (key: TonalPadKey) => Promise<RemoteCommandResult>;
  onClose: () => void;
}

export function TonalPadPicker({ availableKeys, disabled, onSelect, onClose }: Props) {
  const { t } = useI18n();

  const [pendingKey, setPendingKey] = useState<TonalPadKey | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const isSubmittingRef = useRef(false);

  const isPending = pendingKey !== null;

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isSubmittingRef.current) {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handleClose = () => {
    if (isPending) return;
    onClose();
  };

  const handleSelect = async (key: TonalPadKey) => {
    if (disabled || isSubmittingRef.current || !availableKeys.includes(key)) return;

    triggerHapticFeedback();
    isSubmittingRef.current = true;
    setPendingKey(key);
    setErrorMessage(null);

    const result = await onSelect(key);

    isSubmittingRef.current = false;

    if (!result.ok) {
      setPendingKey(null);
      setErrorMessage(getCommandErrorMessage(result, t));
    }
  };

  return (
    <div className="tonal-picker__overlay" onClick={handleClose}>
      <section
        className="tonal-picker"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tonal-picker-title"
        aria-busy={isPending}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="tonal-picker__handle" aria-hidden="true" />

        <header className="tonal-picker__header">
          <h2 id="tonal-picker-title">{t('addTonalPad')}</h2>
          <button
            type="button"
            className="tonal-picker__close"
            onClick={handleClose}
            disabled={isPending}
            aria-label={t('close')}
          >
            ×
          </button>
        </header>

        {availableKeys.length === 0 && (
          <p className="tonal-picker__empty">{t('noAvailableTonalKeys')}</p>
        )}

        {errorMessage && (
          <p className="tonal-picker__error" role="alert">
            {errorMessage}
          </p>
        )}

        {isPending && (
          <p className="tonal-picker__status" role="status">
            {t('addingTonalPad')}
          </p>
        )}

        <div className="tonal-picker__grid">
          {TONAL_PAD_KEYS.map((key) => {
            const isAvailable = availableKeys.includes(key);
            const isKeyPending = pendingKey === key;

            return (
              <button
                key={key}
                type="button"
                className={`tonal-picker__key ${
                  isKeyPending ? 'tonal-picker__key--pending' : ''
                }`}
                disabled={disabled || isPending || !isAvailable}
                aria-busy={isKeyPending}
                onClick={() => void handleSelect(key)}
              >
                {isKeyPending ? (
                  <span className="tonal-picker__spinner" aria-hidden="true" />
                ) : (
                  key
                )}
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
