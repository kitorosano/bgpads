import { useEffect, useRef } from 'react';
import { useI18n } from '../hooks/useI18n';
import './DisconnectConfirmDialog.css';

interface Props {
  onCancel: () => void;
  onConfirm: () => void;
}

export function DisconnectConfirmDialog({ onCancel, onConfirm }: Props) {
  const { t } = useI18n();
  const cancelButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    cancelButtonRef.current?.focus();
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCancel();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onCancel]);

  return (
    <div className="disconnect-dialog__overlay" onClick={onCancel}>
      <section
        className="disconnect-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="disconnect-confirm-title"
        aria-describedby="disconnect-confirm-message"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="disconnect-dialog__header">
          <span className="disconnect-dialog__icon" aria-hidden="true">
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 2v10" />
              <path d="M18.4 6.6a9 9 0 1 1-12.77.04" />
            </svg>
          </span>
          <h2 id="disconnect-confirm-title">{t('disconnectConfirmTitle')}</h2>
        </div>

        <p id="disconnect-confirm-message" className="disconnect-dialog__message">
          {t('disconnectConfirmMessage')}
        </p>

        <div className="disconnect-dialog__actions">
          <button
            ref={cancelButtonRef}
            type="button"
            className="disconnect-dialog__btn disconnect-dialog__btn--cancel"
            onClick={onCancel}
          >
            {t('cancel')}
          </button>

          <button
            type="button"
            className="disconnect-dialog__btn disconnect-dialog__btn--danger"
            onClick={onConfirm}
          >
            {t('disconnect')}
          </button>
        </div>
      </section>
    </div>
  );
}
