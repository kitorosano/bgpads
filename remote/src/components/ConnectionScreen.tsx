import { useState, type FormEvent } from 'react';
import { AUTH_PIN_MAX_LENGTH } from '../constants';
import { useI18n } from '../hooks/useI18n';
import type { TranslationKey } from '../i18n';
import type { ConnectionStatus } from '../types';
import './ConnectionScreen.css';

interface Props {
  status: ConnectionStatus;
  lastHost: string;
  authRequired: boolean;
  authPending: boolean;
  authError: string | null;
  disconnectedByHost: boolean;
  connect: (host: string) => void;
  disconnect: () => void;
  submitPin: (pin: string) => void;
}

interface PinEntryCardProps {
  status: ConnectionStatus;
  authPending: boolean;
  authError: string | null;
  submitPin: (pin: string) => void;
  disconnect: () => void;
}

function PinEntryCard({
  status,
  authPending,
  authError,
  submitPin,
  disconnect
}: PinEntryCardProps) {
  const { t } = useI18n();
  const [pin, setPin] = useState('');

  const handlePinSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (authPending || status !== 'connected' || !pin.trim()) return;
    submitPin(pin);
  };

  return (
    <div className="connection__pin-card">
      <div className="connection__pin-header">
        <span className="connection__pin-icon" aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
            <rect
              x="4"
              y="11"
              width="16"
              height="10"
              rx="2"
              stroke="currentColor"
              strokeWidth="2"
            />
            <path
              d="M8 11V7a4 4 0 1 1 8 0v4"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
        </span>
        <div className="connection__pin-titles">
          <h2>{t('pinRequiredTitle')}</h2>
          <p>{t('pinRequiredDescription')}</p>
        </div>
      </div>

      <form className="connection__pin-form" onSubmit={handlePinSubmit}>
        <label className="connection__pin-label" htmlFor="remote-pin-input">
          {t('pinInputLabel')}
        </label>

        <input
          id="remote-pin-input"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]*"
          maxLength={AUTH_PIN_MAX_LENGTH}
          className="connection__input connection__pin-input"
          value={pin}
          onChange={(event) => {
            const digitsOnly = event.target.value.replace(/\D/g, '').slice(0, AUTH_PIN_MAX_LENGTH);
            setPin(digitsOnly);
          }}
          disabled={authPending || status !== 'connected'}
          placeholder={t('pinPlaceholder')}
          aria-label={t('pinInputLabel')}
          autoFocus
        />

        {authError && (
          <div className="connection__alert" role="alert">
            {authError}
          </div>
        )}

        <div className="connection__pin-actions">
          <button
            type="submit"
            className="connection__btn connection__btn--primary"
            disabled={authPending || status !== 'connected' || !pin.trim()}
          >
            {authPending ? t('unlocking') : t('unlock')}
          </button>

          <button
            type="button"
            className="connection__btn connection__btn--ghost"
            onClick={disconnect}
            disabled={status === 'disconnecting'}
          >
            {status === 'disconnecting' ? t('disconnecting') : t('disconnect')}
          </button>
        </div>
      </form>
    </div>
  );
}

export function ConnectionScreen({
  status,
  lastHost,
  authRequired,
  authPending,
  authError,
  disconnectedByHost,
  connect,
  disconnect,
  submitPin
}: Props) {
  const { t } = useI18n();

  const [hostDraft, setHostDraft] = useState<string | null>(null);
  const host = hostDraft ?? lastHost;

  const hasActiveConnection =
    status === 'connecting' ||
    status === 'connected' ||
    status === 'reconnecting' ||
    status === 'disconnecting';

  const statusKey: Record<ConnectionStatus, TranslationKey> = {
    disconnected: 'statusDisconnected',
    connecting: 'statusConnecting',
    connected: 'statusConnected',
    reconnecting: 'statusReconnecting',
    disconnecting: 'statusDisconnecting'
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (hasActiveConnection || !host.trim()) return;
    connect(host);
  };

  return (
    <main className="app app--connection">
      <section className="connection">
        <header className="connection__header">
          <h1>{t('appTitle')}</h1>
          <p>{t('appSubtitle')}</p>
        </header>

        <div className={`connection__status connection__status--${status}`} role="status">
          <span className="connection__status-indicator" aria-hidden="true" />
          <span>{t(statusKey[status])}</span>
        </div>

        {disconnectedByHost && !authRequired && (
          <div className="connection__notice" role="status">
            {t('disconnectedByHostNotice')}
          </div>
        )}

        {authRequired ? (
          <PinEntryCard
            status={status}
            authPending={authPending}
            authError={authError}
            submitPin={submitPin}
            disconnect={disconnect}
          />
        ) : (
          <form className="connection__form" onSubmit={handleSubmit}>
            <input
              type="text"
              className="connection__input"
              value={host}
              onChange={(event) => setHostDraft(event.target.value)}
              disabled={hasActiveConnection}
              placeholder={t('desktopIpPlaceholder')}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
            />

            {hasActiveConnection ? (
              <button
                type="button"
                className="connection__btn connection__btn--ghost"
                onClick={disconnect}
                disabled={status === 'disconnecting'}
              >
                {status === 'disconnecting' ? t('disconnecting') : t('disconnect')}
              </button>
            ) : (
              <button
                type="submit"
                className="connection__btn connection__btn--primary"
                disabled={!host.trim()}
              >
                {t('connect')}
              </button>
            )}
          </form>
        )}
      </section>
    </main>
  );
}
