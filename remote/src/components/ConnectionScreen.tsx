import { useState, type FormEvent } from 'react';
import { useI18n } from '../hooks/useI18n';
import type { TranslationKey } from '../i18n';
import type { ConnectionStatus } from '../types';
import './ConnectionScreen.css';

interface Props {
  status: ConnectionStatus;
  lastHost: string;
  connect: (host: string) => void;
  disconnect: () => void;
}

export function ConnectionScreen({ status, lastHost, connect, disconnect }: Props) {
  const { t } = useI18n();

  const [host, setHost] = useState(lastHost);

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

        <form className="connection__form" onSubmit={handleSubmit}>
          <input
            type="text"
            className="connection__input"
            value={host}
            onChange={(event) => setHost(event.target.value)}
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
      </section>
    </main>
  );
}
