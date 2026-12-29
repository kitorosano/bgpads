import { REMOTE_CONTROL_PORT } from '@bgpads/shared';
import { useState, type FormEvent } from 'react';
import {
  AUTH_PIN_MAX_LENGTH,
  HOST_MODE_STORAGE_KEY,
  ONBOARDING_DISMISSED_STORAGE_KEY,
  PLATFORM_STORAGE_KEY,
  RECONNECT_WARNING_ATTEMPT_THRESHOLD
} from '../constants';
import { useI18n } from '../hooks/useI18n';
import type { TranslationKey } from '../i18n';
import type { ConnectionStatus } from '../types';
import {
  detectMobilePlatform,
  getRecommendedHostMode,
  inferHostModeFromValue,
  normalizeManualHost,
  type HostInputMode,
  type HostValidationErrorKey,
  type MobilePlatform
} from '../utils/hostUtils';
import './ConnectionScreen.css';

interface Props {
  status: ConnectionStatus;
  lastHost: string;
  activeHost: string | null;
  reconnectAttempt: number;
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

const readStorage = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

const writeStorage = (key: string, value: string): void => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage access errors in restricted browsing contexts.
  }
};

const parseStoredPlatform = (value: string | null): MobilePlatform | null => {
  return value === 'ios' || value === 'android' ? value : null;
};

const parseStoredHostMode = (value: string | null): HostInputMode | null => {
  return value === 'mdns' || value === 'ip' ? value : null;
};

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
  activeHost,
  reconnectAttempt,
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
  const [validationError, setValidationError] = useState<HostValidationErrorKey | null>(null);
  const [isOnboardingOpen, setIsOnboardingOpen] = useState<boolean>(() => {
    const dismissed = readStorage(ONBOARDING_DISMISSED_STORAGE_KEY) === '1';
    return !lastHost && !dismissed;
  });
  const [platform, setPlatform] = useState<MobilePlatform>(() => {
    return parseStoredPlatform(readStorage(PLATFORM_STORAGE_KEY)) ?? detectMobilePlatform();
  });
  const [hostMode, setHostMode] = useState<HostInputMode>(() => {
    const storedMode = parseStoredHostMode(readStorage(HOST_MODE_STORAGE_KEY));
    if (storedMode) return storedMode;

    const inferredMode = inferHostModeFromValue(lastHost);
    if (inferredMode) return inferredMode;

    const initialPlatform =
      parseStoredPlatform(readStorage(PLATFORM_STORAGE_KEY)) ?? detectMobilePlatform();
    return getRecommendedHostMode(initialPlatform);
  });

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

  const hintKey: TranslationKey =
    platform === 'ios'
      ? hostMode === 'mdns'
        ? 'hintIosMdns'
        : 'hintIosIp'
      : hostMode === 'ip'
        ? 'hintAndroidIp'
        : 'hintAndroidMdns';

  const previewResult = host.trim() ? normalizeManualHost(host, hostMode) : null;
  const targetPreview = previewResult?.ok
    ? `ws://${previewResult.host}:${REMOTE_CONTROL_PORT}`
    : null;

  const showReconnectWarning =
    !authRequired &&
    status === 'reconnecting' &&
    reconnectAttempt >= RECONNECT_WARNING_ATTEMPT_THRESHOLD;
  const reconnectHostLabel = activeHost || lastHost;

  const handleDismissOnboarding = () => {
    writeStorage(ONBOARDING_DISMISSED_STORAGE_KEY, '1');
    setIsOnboardingOpen(false);
  };

  const handleSelectPlatform = (nextPlatform: MobilePlatform) => {
    if (hasActiveConnection) return;
    const recommendedMode = getRecommendedHostMode(nextPlatform);
    setPlatform(nextPlatform);
    setHostMode(recommendedMode);
    setValidationError(null);
    writeStorage(PLATFORM_STORAGE_KEY, nextPlatform);
    writeStorage(HOST_MODE_STORAGE_KEY, recommendedMode);
  };

  const handleSelectHostMode = (nextMode: HostInputMode) => {
    if (hasActiveConnection) return;
    setHostMode(nextMode);
    setValidationError(null);
    writeStorage(HOST_MODE_STORAGE_KEY, nextMode);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (hasActiveConnection || !host.trim()) return;

    const normalized = normalizeManualHost(host, hostMode);
    if (!normalized.ok) {
      setValidationError(normalized.errorKey);
      return;
    }

    setValidationError(null);
    setHostDraft(normalized.host);
    connect(normalized.host);
  };

  return (
    <main className="app app--connection">
      <section className="connection">
        <header className="connection__header">
          <h1>{t('appTitle')}</h1>
          <p>{t('appSubtitle')}</p>
        </header>

        <div className="connection__status-row">
          <div className={`connection__status connection__status--${status}`} role="status">
            <span className="connection__status-indicator" aria-hidden="true" />
            <span>{t(statusKey[status])}</span>
          </div>

          {!authRequired && !isOnboardingOpen && (
            <button
              type="button"
              className="connection__guide-toggle"
              onClick={() => setIsOnboardingOpen(true)}
            >
              {t('onboardingShowToggle')}
            </button>
          )}
        </div>

        {!authRequired && isOnboardingOpen && (
          <section className="connection__onboarding" aria-labelledby="connection-onboarding-title">
            <div className="connection__onboarding-header">
              <h2 id="connection-onboarding-title">{t('onboardingTitle')}</h2>
            </div>

            <ol className="connection__steps">
              <li className="connection__step">
                <span className="connection__step-num" aria-hidden="true">
                  1
                </span>
                <span>{t('onboardingStep1')}</span>
              </li>
              <li className="connection__step">
                <span className="connection__step-num" aria-hidden="true">
                  2
                </span>
                <span>{t('onboardingStep2')}</span>
              </li>
              <li className="connection__step">
                <span className="connection__step-num" aria-hidden="true">
                  3
                </span>
                <span>{t('onboardingStep3')}</span>
              </li>
            </ol>

            <button
              type="button"
              className="connection__btn connection__btn--secondary connection__onboarding-dismiss"
              onClick={handleDismissOnboarding}
            >
              {t('onboardingDismiss')}
            </button>
          </section>
        )}

        {disconnectedByHost && !authRequired && (
          <div className="connection__notice" role="status">
            {t('disconnectedByHostNotice')}
          </div>
        )}

        {showReconnectWarning && (
          <div className="connection__alert connection__reconnect-alert" role="alert">
            <strong className="connection__reconnect-title">
              {t('reconnectWarningTitle').replace('{host}', reconnectHostLabel)}
            </strong>
            <p className="connection__reconnect-body">
              {t('reconnectWarningBody').replace('{attempt}', String(reconnectAttempt))}
            </p>
            <button
              type="button"
              className="connection__btn connection__btn--ghost connection__reconnect-action"
              onClick={disconnect}
            >
              {t('reconnectEditAddress')}
            </button>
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
          <form className="connection__form" onSubmit={handleSubmit} noValidate>
            <div className="connection__control-group">
              <span className="connection__label">{t('platformLabel')}</span>
              <div
                className="connection__segmented"
                role="group"
                aria-label={t('platformLabel')}
              >
                <button
                  type="button"
                  className={`connection__seg-btn ${platform === 'ios' ? 'connection__seg-btn--active' : ''}`}
                  aria-pressed={platform === 'ios'}
                  disabled={hasActiveConnection}
                  onClick={() => handleSelectPlatform('ios')}
                >
                  {t('platformIos')}
                </button>
                <button
                  type="button"
                  className={`connection__seg-btn ${platform === 'android' ? 'connection__seg-btn--active' : ''}`}
                  aria-pressed={platform === 'android'}
                  disabled={hasActiveConnection}
                  onClick={() => handleSelectPlatform('android')}
                >
                  {t('platformAndroid')}
                </button>
              </div>
            </div>

            <div className="connection__control-group">
              <span className="connection__label">{t('connectionModeLabel')}</span>
              <div
                className="connection__segmented"
                role="group"
                aria-label={t('connectionModeLabel')}
              >
                <button
                  type="button"
                  className={`connection__seg-btn ${hostMode === 'mdns' ? 'connection__seg-btn--active' : ''}`}
                  aria-pressed={hostMode === 'mdns'}
                  disabled={hasActiveConnection}
                  onClick={() => handleSelectHostMode('mdns')}
                >
                  {t('hostModeMdns')}
                </button>
                <button
                  type="button"
                  className={`connection__seg-btn ${hostMode === 'ip' ? 'connection__seg-btn--active' : ''}`}
                  aria-pressed={hostMode === 'ip'}
                  disabled={hasActiveConnection}
                  onClick={() => handleSelectHostMode('ip')}
                >
                  {t('hostModeIp')}
                </button>
              </div>
            </div>

            <p id="remote-host-hint" className="connection__hint">
              {t(hintKey)}
            </p>

            <div className="connection__field">
              <label className="connection__label" htmlFor="remote-host-input">
                {hostMode === 'ip' ? t('hostInputLabelIp') : t('hostInputLabelMdns')}
              </label>

              <div className="connection__input-row">
                <input
                  id="remote-host-input"
                  type="text"
                  inputMode={hostMode === 'ip' ? 'decimal' : 'text'}
                  className={`connection__input ${validationError ? 'connection__input--invalid' : ''}`}
                  value={host}
                  onChange={(event) => {
                    setHostDraft(event.target.value);
                    if (validationError) setValidationError(null);
                  }}
                  disabled={hasActiveConnection}
                  placeholder={
                    hostMode === 'ip' ? t('hostPlaceholderIp') : t('hostPlaceholderMdns')
                  }
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  aria-invalid={validationError !== null}
                  aria-describedby={validationError ? 'remote-host-error' : 'remote-host-hint'}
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
              </div>

              {targetPreview && !validationError && (
                <p className="connection__preview">
                  <span>{t('targetPreviewLabel')}:</span>{' '}
                  <code>{targetPreview}</code>
                </p>
              )}

              {validationError && (
                <p id="remote-host-error" className="connection__alert" role="alert">
                  {t(validationError)}
                </p>
              )}
            </div>
          </form>
        )}
      </section>
    </main>
  );
}
