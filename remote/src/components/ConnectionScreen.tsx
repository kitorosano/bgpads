import {
  formatRelayPairingCode,
  isValidRelayPairingCode,
  RELAY_DEFAULT_REMOTE_APP_URL,
  RELAY_PAIRING_CODE_LENGTH,
  REMOTE_CONTROL_PORT
} from '@bgpads/shared';
import { useState, type FormEvent } from 'react';
import {
  AUTH_PIN_MAX_LENGTH,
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
  type HostValidationErrorKey,
  type MobilePlatform
} from '../utils/hostUtils';
import { normalizePairingCode, normalizeRelayUrl, type TransportMode } from '../utils/relayUtils';
import './ConnectionScreen.css';

interface Props {
  mode: TransportMode;
  setMode: (mode: TransportMode) => void;
  isHttpsContext: boolean;
  relayUrl: string;
  setRelayUrl: (url: string) => void;
  initialPairingCode: string;
  relayError: string | null;
  status: ConnectionStatus;
  lastHost: string;
  activeHost: string | null;
  reconnectAttempt: number;
  authRequired: boolean;
  authPending: boolean;
  authError: string | null;
  disconnectedByHost: boolean;
  connect: (host: string) => void;
  connectRelay: (relayUrl: string, pairingCode: string) => void;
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
  mode,
  relayUrl,
  initialPairingCode,
  relayError,
  status,
  lastHost,
  activeHost,
  reconnectAttempt,
  authRequired,
  authPending,
  authError,
  disconnectedByHost,
  connect,
  connectRelay,
  disconnect,
  submitPin
}: Props) {
  const { t } = useI18n();

  const [hostDraft, setHostDraft] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<HostValidationErrorKey | null>(null);
  const [pairingCode, setPairingCode] = useState<string>(() =>
    normalizePairingCode(initialPairingCode)
  );
  const [pairingCodeError, setPairingCodeError] = useState<boolean>(false);
  const [isLocalSwitchOpen, setIsLocalSwitchOpen] = useState<boolean>(false);
  const [localRedirectHost, setLocalRedirectHost] = useState<string>(lastHost);
  const [localRedirectError, setLocalRedirectError] = useState<HostValidationErrorKey | null>(null);

  const [isOnboardingOpen, setIsOnboardingOpen] = useState<boolean>(() => {
    const dismissed = readStorage(ONBOARDING_DISMISSED_STORAGE_KEY) === '1';
    if (mode === 'relay') {
      return !initialPairingCode && !dismissed;
    }
    return !lastHost && !dismissed;
  });
  const [platform, setPlatform] = useState<MobilePlatform>(() => {
    return parseStoredPlatform(readStorage(PLATFORM_STORAGE_KEY)) ?? detectMobilePlatform();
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

  const hintKey: TranslationKey = platform === 'ios' ? 'hintIosMdns' : 'hintAndroidIp';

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
    setPlatform(nextPlatform);
    setValidationError(null);
    writeStorage(PLATFORM_STORAGE_KEY, nextPlatform);
  };

  const handleLocalSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (hasActiveConnection || !host.trim()) return;

    const inferredMode = inferHostModeFromValue(host) ?? getRecommendedHostMode(platform);
    const normalized = normalizeManualHost(host, inferredMode);
    if (!normalized.ok) {
      setValidationError(normalized.errorKey);
      return;
    }

    setValidationError(null);
    setHostDraft(normalized.host);
    connect(normalized.host);
  };

  const handleRelaySubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (hasActiveConnection) return;

    const normalizedUrl = normalizeRelayUrl(relayUrl);
    if (!normalizedUrl.ok) {
      return;
    }

    const normalizedCode = normalizePairingCode(pairingCode);
    if (!isValidRelayPairingCode(normalizedCode)) {
      setPairingCodeError(true);
      return;
    }

    setPairingCodeError(false);
    setPairingCode(normalizedCode);
    connectRelay(normalizedUrl.url, normalizedCode);
  };

  const handleOpenLocalRedirect = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const raw = localRedirectHost.trim();
    if (!raw) return;

    const inferredMode = inferHostModeFromValue(raw) ?? getRecommendedHostMode(platform);
    const normalized = normalizeManualHost(raw, inferredMode);
    if (!normalized.ok) {
      setLocalRedirectError(normalized.errorKey);
      return;
    }

    setLocalRedirectError(null);
    window.location.href = `http://${normalized.host}:${REMOTE_CONTROL_PORT}`;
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
                <span>{mode === 'relay' ? t('relayOnboardingStep1') : t('onboardingStep1')}</span>
              </li>
              <li className="connection__step">
                <span className="connection__step-num" aria-hidden="true">
                  2
                </span>
                <span>{mode === 'relay' ? t('relayOnboardingStep2') : t('onboardingStep2')}</span>
              </li>
              <li className="connection__step">
                <span className="connection__step-num" aria-hidden="true">
                  3
                </span>
                <span>{mode === 'relay' ? t('relayOnboardingStep3') : t('onboardingStep3')}</span>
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

        {disconnectedByHost && !authRequired && !relayError && (
          <div className="connection__notice" role="status">
            {t('disconnectedByHostNotice')}
          </div>
        )}

        {showReconnectWarning && (
          <div className="connection__alert connection__reconnect-alert" role="alert">
            <strong className="connection__reconnect-title">
              {mode === 'relay'
                ? t('relayReconnectWarningTitle')
                : t('reconnectWarningTitle').replace('{host}', reconnectHostLabel)}
            </strong>
            <p className="connection__reconnect-body">
              {(mode === 'relay' ? t('relayReconnectWarningBody') : t('reconnectWarningBody')).replace(
                '{attempt}',
                String(reconnectAttempt)
              )}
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
        ) : mode === 'local' ? (
          <div className="connection__mode-wrapper">
            <form className="connection__form" onSubmit={handleLocalSubmit} noValidate>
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

              <div className="connection__field">
                <label className="connection__label" htmlFor="remote-host-input">
                  {t('localHostInputLabel')}
                </label>

                <div className="connection__input-row">
                  <input
                    id="remote-host-input"
                    type="text"
                    inputMode={platform === 'android' ? 'decimal' : 'text'}
                    className={`connection__input ${validationError ? 'connection__input--invalid' : ''}`}
                    value={host}
                    onChange={(event) => {
                      setHostDraft(event.target.value);
                      if (validationError) setValidationError(null);
                    }}
                    disabled={hasActiveConnection}
                    placeholder={
                      platform === 'android' ? t('hostPlaceholderIp') : t('hostPlaceholderMdns')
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

                <p id="remote-host-hint" className="connection__hint">
                  {t(hintKey)}
                </p>

                {validationError && (
                  <p id="remote-host-error" className="connection__alert" role="alert">
                    {t(validationError)}
                  </p>
                )}
              </div>
            </form>

            {!hasActiveConnection && (
              <div className="connection__switch-footer">
                <a className="connection__switch-link" href={RELAY_DEFAULT_REMOTE_APP_URL}>
                  {t('switchToInternetLink')}
                </a>
              </div>
            )}
          </div>
        ) : (
          <div className="connection__mode-wrapper">
            <form className="connection__form" onSubmit={handleRelaySubmit} noValidate>
              <p id="relay-form-hint" className="connection__hint">
                {t('relayHint')}
              </p>

              <div className="connection__field">
                <label className="connection__label" htmlFor="relay-pairing-code-input">
                  {t('relayPairingCodeLabel')}
                </label>
                <input
                  id="relay-pairing-code-input"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9 ]*"
                  autoComplete="one-time-code"
                  maxLength={RELAY_PAIRING_CODE_LENGTH + 1}
                  className={`connection__input connection__code-input ${pairingCodeError ? 'connection__input--invalid' : ''}`}
                  value={formatRelayPairingCode(pairingCode)}
                  onChange={(event) => {
                    const normalized = normalizePairingCode(event.target.value);
                    setPairingCode(normalized);
                    if (pairingCodeError) setPairingCodeError(false);
                  }}
                  disabled={hasActiveConnection}
                  placeholder={t('relayPairingCodePlaceholder')}
                  aria-invalid={pairingCodeError}
                  aria-describedby={pairingCodeError ? 'relay-code-error' : 'relay-form-hint'}
                />
                {pairingCodeError && (
                  <p id="relay-code-error" className="connection__alert" role="alert">
                    {t('errorInvalidPairingCode')}
                  </p>
                )}
              </div>

              {relayError && (
                <div className="connection__alert" role="alert">
                  {relayError}
                </div>
              )}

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
                  disabled={pairingCode.length !== RELAY_PAIRING_CODE_LENGTH}
                >
                  {t('relayPairAction')}
                </button>
              )}
            </form>

            {!hasActiveConnection && (
              <div className="connection__switch-footer">
                <button
                  type="button"
                  className="connection__switch-link"
                  onClick={() => {
                    setIsLocalSwitchOpen((prev) => !prev);
                    setLocalRedirectError(null);
                  }}
                >
                  {t('switchToLocalLink')}
                </button>

                {isLocalSwitchOpen && (
                  <form
                    className="connection__switch-form"
                    onSubmit={handleOpenLocalRedirect}
                    noValidate
                  >
                    <p className="connection__switch-note">{t('switchToLocalPwaNote')}</p>
                    <div className="connection__input-row">
                      <input
                        type="text"
                        className={`connection__input ${localRedirectError ? 'connection__input--invalid' : ''}`}
                        value={localRedirectHost}
                        onChange={(event) => {
                          setLocalRedirectHost(event.target.value);
                          if (localRedirectError) setLocalRedirectError(null);
                        }}
                        placeholder={
                          platform === 'android' ? t('hostPlaceholderIp') : t('hostPlaceholderMdns')
                        }
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                      />
                      <button
                        type="submit"
                        className="connection__btn connection__btn--secondary"
                        disabled={!localRedirectHost.trim()}
                      >
                        {t('switchToLocalOpen')}
                      </button>
                    </div>
                    {localRedirectError && (
                      <p className="connection__alert" role="alert">
                        {t(localRedirectError)}
                      </p>
                    )}
                  </form>
                )}
              </div>
            )}
          </div>
        )}
      </section>
    </main>
  );
}
