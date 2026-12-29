import type { RemoteClientInfo, RemoteSecurityConfig } from '@bgpads/shared';
import { useI18n } from '@renderer/hooks/useI18n';
import { QRCodeSVG } from 'qrcode.react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RemoteConnectionOptions } from '../../../types';
import './RemoteConnectionPage.css';

type DevicePlatform = 'ios' | 'android';
type NetworkMode = 'wifi' | 'tailscale';
type CopiedTarget = 'primary' | 'secondary' | 'pin' | null;
type ParsedDeviceKind = 'mobile' | 'tablet' | 'desktop' | 'unknown';

interface ParsedClientDevice {
  label: string;
  kind: ParsedDeviceKind;
}

const parseClientDevice = (userAgent: string, fallbackLabel: string): ParsedClientDevice => {
  const ua = userAgent.trim();
  if (!ua || ua.toLowerCase() === 'unknown') {
    return { label: fallbackLabel, kind: 'unknown' };
  }

  let platform: string | null = null;
  let kind: ParsedDeviceKind = 'unknown';

  if (/iPhone/i.test(ua)) {
    platform = 'iPhone';
    kind = 'mobile';
  } else if (/iPad/i.test(ua)) {
    platform = 'iPad';
    kind = 'tablet';
  } else if (/Android/i.test(ua)) {
    const isMobile = /Mobile/i.test(ua);
    platform = isMobile ? 'Android' : 'Android Tablet';
    kind = isMobile ? 'mobile' : 'tablet';
  } else if (/Macintosh|Mac OS X/i.test(ua)) {
    platform = 'macOS';
    kind = 'desktop';
  } else if (/Windows/i.test(ua)) {
    platform = 'Windows';
    kind = 'desktop';
  } else if (/Linux/i.test(ua)) {
    platform = 'Linux';
    kind = 'desktop';
  }

  let browser: string | null = null;
  if (/Edg(?:A|iOS)?\//i.test(ua)) {
    browser = 'Edge';
  } else if (/OPR\/|Opera/i.test(ua)) {
    browser = 'Opera';
  } else if (/SamsungBrowser\//i.test(ua)) {
    browser = 'Samsung Internet';
  } else if (/CriOS\/|Chrome\//i.test(ua)) {
    browser = 'Chrome';
  } else if (/FxiOS\/|Firefox\//i.test(ua)) {
    browser = 'Firefox';
  } else if (/Safari\//i.test(ua)) {
    browser = 'Safari';
  }

  if (platform && browser) {
    return { label: `${platform} · ${browser}`, kind };
  }

  if (platform) {
    return { label: platform, kind };
  }

  if (browser) {
    return { label: browser, kind };
  }

  return { label: fallbackLabel, kind: 'unknown' };
};

const formatConnectedTime = (connectedAt: number): string => {
  if (!Number.isFinite(connectedAt)) return '';
  try {
    return new Intl.DateTimeFormat(undefined, {
      hour: '2-digit',
      minute: '2-digit'
    }).format(new Date(connectedAt));
  } catch {
    return '';
  }
};

const STORAGE_DEVICE_KEY = 'bgpads.remote.device';
const STORAGE_NETWORK_KEY = 'bgpads.remote.network';

const readStoredDevice = (): DevicePlatform => {
  try {
    const stored = window.localStorage.getItem(STORAGE_DEVICE_KEY);
    if (stored === 'ios' || stored === 'android') return stored;
  } catch {
    // Ignore storage read errors in restricted environments
  }
  return 'ios';
};

const readStoredNetwork = (): NetworkMode | null => {
  try {
    const stored = window.localStorage.getItem(STORAGE_NETWORK_KEY);
    if (stored === 'wifi' || stored === 'tailscale') return stored;
  } catch {
    // Ignore storage read errors in restricted environments
  }
  return null;
};

const copyTextToClipboard = async (text: string): Promise<boolean> => {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back to execCommand below
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand('copy');
    document.body.removeChild(textarea);
    return copied;
  } catch {
    return false;
  }
};

export const RemoteConnectionPage = () => {
  const { t } = useI18n();
  const initialStoredNetwork = useRef<NetworkMode | null>(readStoredNetwork());

  const [options, setOptions] = useState<RemoteConnectionOptions | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const [device, setDevice] = useState<DevicePlatform>(readStoredDevice);
  const [network, setNetwork] = useState<NetworkMode>(initialStoredNetwork.current ?? 'wifi');
  const [useFallbackUrl, setUseFallbackUrl] = useState(false);
  const [copiedTarget, setCopiedTarget] = useState<CopiedTarget>(null);

  const [security, setSecurity] = useState<RemoteSecurityConfig | null>(null);
  const [isSavingSecurity, setIsSavingSecurity] = useState(false);
  const [isRegeneratingPin, setIsRegeneratingPin] = useState(false);

  const [clients, setClients] = useState<RemoteClientInfo[]>([]);
  const [disconnectingIds, setDisconnectingIds] = useState<Record<string, boolean>>({});

  const copyTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadConnectionOptions = useCallback(async (isInitial = false) => {
    if (!isInitial) {
      setIsRefreshing(true);
    }

    try {
      const nextOptions = await window.api.getRemoteConnectionOptions();
      setOptions(nextOptions);

      // If no preference was saved and only Tailscale is available, default to Tailscale.
      if (
        isInitial &&
        initialStoredNetwork.current === null &&
        !nextOptions.wifi &&
        nextOptions.tailscale
      ) {
        setNetwork('tailscale');
      }
    } catch (error) {
      console.error('Failed to load remote connection options:', error);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadConnectionOptions(true);
  }, [loadConnectionOptions]);

  useEffect(() => {
    let isMounted = true;

    const loadSecurityAndClients = async () => {
      try {
        const [initialSecurity, initialClients] = await Promise.all([
          window.api.getRemoteSecurity(),
          window.api.getRemoteClients()
        ]);
        if (!isMounted) return;
        setSecurity(initialSecurity);
        setClients(initialClients);
      } catch (error) {
        console.error('Failed to load remote security or clients:', error);
      }
    };

    void loadSecurityAndClients();

    const unsubscribeClients = window.api.onRemoteClientsChanged((nextClients) => {
      if (isMounted) {
        setClients(nextClients);
      }
    });

    return () => {
      isMounted = false;
      unsubscribeClients();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (copyTimeoutRef.current) {
        clearTimeout(copyTimeoutRef.current);
      }
    };
  }, []);

  const handleSelectDevice = (nextDevice: DevicePlatform) => {
    setDevice(nextDevice);
    setUseFallbackUrl(false);
    setCopiedTarget(null);
    try {
      window.localStorage.setItem(STORAGE_DEVICE_KEY, nextDevice);
    } catch {
      // Ignore storage write errors
    }
  };

  const handleSelectNetwork = (nextNetwork: NetworkMode) => {
    setNetwork(nextNetwork);
    setUseFallbackUrl(false);
    setCopiedTarget(null);
    try {
      window.localStorage.setItem(STORAGE_NETWORK_KEY, nextNetwork);
    } catch {
      // Ignore storage write errors
    }
  };

  const handleCopy = async (text: string, target: Exclude<CopiedTarget, null>) => {
    const copied = await copyTextToClipboard(text);
    if (!copied) return;

    setCopiedTarget(target);
    if (copyTimeoutRef.current) {
      clearTimeout(copyTimeoutRef.current);
    }
    copyTimeoutRef.current = setTimeout(() => {
      setCopiedTarget(null);
    }, 2000);
  };

  const handleToggleRequirePin = async () => {
    if (!security || isSavingSecurity) return;

    setIsSavingSecurity(true);
    try {
      const nextRequirePin = !security.requirePin;
      const saved = await window.api.setRemoteSecurity({
        requirePin: nextRequirePin,
        pin: security.pin
      });
      setSecurity(saved);
      if (!saved.requirePin && copiedTarget === 'pin') {
        setCopiedTarget(null);
      }
    } catch (error) {
      console.error('Failed to update LAN PIN security setting:', error);
    } finally {
      setIsSavingSecurity(false);
    }
  };

  const handleRegeneratePin = async () => {
    if (!security || isSavingSecurity) return;

    setIsSavingSecurity(true);
    setIsRegeneratingPin(true);
    try {
      const saved = await window.api.setRemoteSecurity({
        requirePin: true,
        pin: ''
      });
      setSecurity(saved);
      if (copiedTarget === 'pin') {
        setCopiedTarget(null);
      }
    } catch (error) {
      console.error('Failed to regenerate LAN PIN:', error);
    } finally {
      setIsSavingSecurity(false);
      setIsRegeneratingPin(false);
    }
  };

  const handleDisconnectClient = async (clientId: string) => {
    if (disconnectingIds[clientId]) return;

    setDisconnectingIds((prev) => ({ ...prev, [clientId]: true }));
    try {
      await window.api.disconnectRemoteClient(clientId);
    } catch (error) {
      console.error('Failed to disconnect remote client:', error);
    } finally {
      setDisconnectingIds((prev) => {
        const next = { ...prev };
        delete next[clientId];
        return next;
      });
    }
  };

  const resolvedView = useMemo(() => {
    if (!options) return null;

    if (network === 'wifi') {
      const wifi = options.wifi;
      if (!wifi) {
        return {
          available: false as const,
          warningTitle: t('remoteWifiUnavailableTitle'),
          warningBody: t('remoteWifiUnavailableBody')
        };
      }

      const prefersMdns = device === 'ios';
      const showingMdns = prefersMdns ? !useFallbackUrl : useFallbackUrl;
      const primaryUrl = showingMdns ? wifi.mdnsUrl : wifi.ipUrl;
      const secondaryUrl = showingMdns ? wifi.ipUrl : wifi.mdnsUrl;
      const toggleLabel = showingMdns ? t('remoteUseDirectIp') : t('remoteUseMdns');

      const hint =
        device === 'ios'
          ? useFallbackUrl
            ? t('remoteHintIosWifiFallback')
            : t('remoteHintIosWifi')
          : useFallbackUrl
            ? t('remoteHintAndroidWifiFallback')
            : t('remoteHintAndroidWifi');

      return {
        available: true as const,
        primaryUrl,
        secondaryUrl,
        toggleLabel,
        hint,
        interfaceBadge: `${wifi.interfaceName} · ${wifi.ip}:${options.port}`
      };
    }

    const tailscale = options.tailscale;
    if (!tailscale) {
      return {
        available: false as const,
        warningTitle: t('remoteTailscaleUnavailableTitle'),
        warningBody: t('remoteTailscaleUnavailableBody')
      };
    }

    return {
      available: true as const,
      primaryUrl: tailscale.ipUrl,
      secondaryUrl: null,
      toggleLabel: null,
      hint: t('remoteHintTailscale'),
      interfaceBadge: `${tailscale.interfaceName} · ${tailscale.ip}:${options.port}`
    };
  }, [device, network, options, t, useFallbackUrl]);

  const wifiAvailable = Boolean(options?.wifi);
  const tailscaleAvailable = Boolean(options?.tailscale);

  return (
    <div className="remote-page">
      <div className="remote-page__inner">
        <header className="remote-page__header">
          <div className="remote-page__heading-group">
            <h1 className="remote-page__title">{t('remoteTitle')}</h1>
            <p className="remote-page__subtitle">{t('remoteSubtitle')}</p>
          </div>

          <button
            type="button"
            className="remote-page__btn remote-page__btn--ghost"
            onClick={() => loadConnectionOptions(false)}
            disabled={isLoading || isRefreshing}
          >
            <svg
              className={`remote-page__refresh-icon${
                isRefreshing ? ' remote-page__refresh-icon--spinning' : ''
              }`}
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M21 12a9 9 0 1 1-2.64-6.36" />
              <polyline points="21 3 21 9 15 9" />
            </svg>
            <span>{isRefreshing ? t('remoteRefreshing') : t('remoteRefresh')}</span>
          </button>
        </header>

        <section className="remote-page__controls-panel" aria-label={t('remoteTitle')}>
          <div className="remote-page__control-group">
            <span className="remote-page__label" id="remote-device-label">
              {t('remoteDeviceLabel')}
            </span>
            <div
              className="remote-page__segmented"
              role="group"
              aria-labelledby="remote-device-label"
            >
              <button
                type="button"
                className={`remote-page__segment${
                  device === 'ios' ? ' remote-page__segment--active' : ''
                }`}
                aria-pressed={device === 'ios'}
                onClick={() => handleSelectDevice('ios')}
              >
                <span className="remote-page__segment-row">
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <rect x="6" y="2" width="12" height="20" rx="2.5" />
                    <line x1="10" y1="5" x2="14" y2="5" />
                  </svg>
                  <span>{t('remoteDeviceIos')}</span>
                </span>
              </button>

              <button
                type="button"
                className={`remote-page__segment${
                  device === 'android' ? ' remote-page__segment--active' : ''
                }`}
                aria-pressed={device === 'android'}
                onClick={() => handleSelectDevice('android')}
              >
                <span className="remote-page__segment-row">
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <rect x="5" y="2" width="14" height="20" rx="2" />
                    <circle cx="12" cy="18" r="1" />
                  </svg>
                  <span>{t('remoteDeviceAndroid')}</span>
                </span>
              </button>
            </div>
          </div>

          <div className="remote-page__control-group">
            <span className="remote-page__label" id="remote-network-label">
              {t('remoteNetworkLabel')}
            </span>
            <div
              className="remote-page__segmented"
              role="group"
              aria-labelledby="remote-network-label"
            >
              <button
                type="button"
                className={`remote-page__segment${
                  network === 'wifi' ? ' remote-page__segment--active' : ''
                }`}
                aria-pressed={network === 'wifi'}
                onClick={() => handleSelectNetwork('wifi')}
              >
                <span className="remote-page__segment-row">
                  <span>{t('remoteNetworkWifi')}</span>
                </span>
                <span
                  className={`remote-page__segment-status ${
                    wifiAvailable
                      ? 'remote-page__segment-status--available'
                      : 'remote-page__segment-status--unavailable'
                  }`}
                >
                  <span
                    className={`remote-page__status-dot ${
                      wifiAvailable
                        ? 'remote-page__status-dot--available'
                        : 'remote-page__status-dot--unavailable'
                    }`}
                  />
                  <span>
                    {wifiAvailable ? t('remoteStatusAvailable') : t('remoteStatusUnavailable')}
                  </span>
                </span>
              </button>

              <button
                type="button"
                className={`remote-page__segment${
                  network === 'tailscale' ? ' remote-page__segment--active' : ''
                }`}
                aria-pressed={network === 'tailscale'}
                onClick={() => handleSelectNetwork('tailscale')}
              >
                <span className="remote-page__segment-row">
                  <span>{t('remoteNetworkTailscale')}</span>
                </span>
                <span
                  className={`remote-page__segment-status ${
                    tailscaleAvailable
                      ? 'remote-page__segment-status--available'
                      : 'remote-page__segment-status--unavailable'
                  }`}
                >
                  <span
                    className={`remote-page__status-dot ${
                      tailscaleAvailable
                        ? 'remote-page__status-dot--available'
                        : 'remote-page__status-dot--unavailable'
                    }`}
                  />
                  <span>
                    {tailscaleAvailable ? t('remoteStatusAvailable') : t('remoteStatusUnavailable')}
                  </span>
                </span>
              </button>
            </div>
          </div>
        </section>

        <section className="remote-page__card" aria-live="polite">
          {isLoading || !resolvedView ? (
            <div className="remote-page__loading">{t('remoteLoadingNetwork')}</div>
          ) : resolvedView.available ? (
            <div className="remote-page__connection-grid">
              <div className="remote-page__qr-column">
                <div className="remote-page__qr-bezel">
                  <div className="remote-page__qr-canvas">
                    <QRCodeSVG
                      value={resolvedView.primaryUrl}
                      size={184}
                      level="M"
                      bgColor="#ffffff"
                      fgColor="#0e0e0e"
                    />
                  </div>
                </div>
                <p className="remote-page__qr-caption">{t('remoteScanQr')}</p>
              </div>

              <div className="remote-page__details">
                <div className="remote-page__meta-row">
                  <span className="remote-page__label">{t('remotePrimaryUrl')}</span>
                  <span className="remote-page__interface-badge">
                    <span className="remote-page__status-dot remote-page__status-dot--available" />
                    <span>{resolvedView.interfaceBadge}</span>
                  </span>
                </div>

                <button
                  type="button"
                  className="remote-page__url-box"
                  onClick={() => handleCopy(resolvedView.primaryUrl, 'primary')}
                  title={t('remoteCopyUrl')}
                >
                  <span className="remote-page__url-text">{resolvedView.primaryUrl}</span>
                  <span
                    className={`remote-page__url-action-tag${
                      copiedTarget === 'primary' ? ' remote-page__url-action-tag--copied' : ''
                    }`}
                  >
                    {copiedTarget === 'primary' ? t('remoteCopied') : t('remoteCopy')}
                  </span>
                </button>

                <div className="remote-page__actions">
                  <button
                    type="button"
                    className="remote-page__btn remote-page__btn--primary"
                    onClick={() => handleCopy(resolvedView.primaryUrl, 'primary')}
                  >
                    {copiedTarget === 'primary' ? (
                      <>
                        <svg
                          width="15"
                          height="15"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <polyline points="20 6 9 17 4 12" />
                        </svg>
                        <span>{t('remoteCopied')}</span>
                      </>
                    ) : (
                      <>
                        <svg
                          width="15"
                          height="15"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <rect x="9" y="9" width="13" height="13" rx="2" />
                          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                        </svg>
                        <span>{t('remoteCopyUrl')}</span>
                      </>
                    )}
                  </button>

                  {resolvedView.toggleLabel && (
                    <button
                      type="button"
                      className="remote-page__btn remote-page__btn--ghost"
                      onClick={() => {
                        setUseFallbackUrl((prev) => !prev);
                        setCopiedTarget(null);
                      }}
                    >
                      {resolvedView.toggleLabel}
                    </button>
                  )}
                </div>

                <p className="remote-page__hint">{resolvedView.hint}</p>

                {resolvedView.secondaryUrl && (
                  <div className="remote-page__secondary-panel">
                    <div className="remote-page__secondary-header">
                      <span className="remote-page__label">{t('remoteSecondaryUrl')}</span>
                    </div>
                    <div className="remote-page__secondary-row">
                      <span className="remote-page__secondary-url">
                        {resolvedView.secondaryUrl}
                      </span>
                      <div className="remote-page__secondary-actions">
                        <button
                          type="button"
                          className="remote-page__btn remote-page__btn--ghost remote-page__btn--compact"
                          onClick={() => handleCopy(resolvedView.secondaryUrl!, 'secondary')}
                        >
                          {copiedTarget === 'secondary' ? t('remoteCopied') : t('remoteCopy')}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="remote-page__warning" role="alert">
              <div className="remote-page__warning-badge">
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                  <line x1="12" y1="9" x2="12" y2="13" />
                  <line x1="12" y1="17" x2="12.01" y2="17" />
                </svg>
                <span>{resolvedView.warningTitle}</span>
              </div>
              <p className="remote-page__warning-body">{resolvedView.warningBody}</p>
              <button
                type="button"
                className="remote-page__btn remote-page__btn--ghost"
                onClick={() => loadConnectionOptions(false)}
                disabled={isRefreshing}
              >
                {isRefreshing ? t('remoteRefreshing') : t('remoteRefresh')}
              </button>
            </div>
          )}
        </section>

        <section className="remote-page__card" aria-labelledby="remote-security-heading">
          <div className="remote-page__section-header">
            <div className="remote-page__section-heading-group">
              <h2 className="remote-page__section-title" id="remote-security-heading">
                {t('remoteSecurityTitle')}
              </h2>
              <p className="remote-page__section-subtitle">{t('remoteSecuritySubtitle')}</p>
            </div>

            <div className="remote-page__security-toggle">
              <span
                className={`remote-page__security-pill ${
                  security?.requirePin
                    ? 'remote-page__security-pill--enabled'
                    : 'remote-page__security-pill--disabled'
                }`}
              >
                <span
                  className={`remote-page__status-dot ${
                    security?.requirePin ? 'remote-page__status-dot--available' : ''
                  }`}
                />
                <span>
                  {security?.requirePin ? t('remoteSecurityEnabled') : t('remoteSecurityDisabled')}
                </span>
              </span>

              <button
                type="button"
                role="switch"
                aria-checked={Boolean(security?.requirePin)}
                aria-label={t('remoteSecurityRequirePin')}
                className={`hw-switch ${security?.requirePin ? 'active' : ''}`}
                disabled={!security || isSavingSecurity}
                onClick={() => void handleToggleRequirePin()}
              >
                <span className="hw-switch-thumb" />
              </button>
            </div>
          </div>

          {security?.requirePin && (
            <div className="remote-page__security-body">
              <div className="remote-page__pin-panel">
                <span className="remote-page__label">{t('remoteSecurityPinLabel')}</span>

                <div className="remote-page__pin-row">
                  <div className="remote-page__pin-well">
                    <span className="remote-page__pin-code">{security.pin}</span>
                  </div>

                  <div className="remote-page__pin-actions">
                    <button
                      type="button"
                      className="remote-page__btn remote-page__btn--primary"
                      onClick={() => void handleCopy(security.pin, 'pin')}
                      disabled={isSavingSecurity}
                    >
                      {copiedTarget === 'pin' ? (
                        <>
                          <svg
                            width="15"
                            height="15"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                          >
                            <polyline points="20 6 9 17 4 12" />
                          </svg>
                          <span>{t('remoteCopied')}</span>
                        </>
                      ) : (
                        <>
                          <svg
                            width="15"
                            height="15"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                          >
                            <rect x="9" y="9" width="13" height="13" rx="2" />
                            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                          </svg>
                          <span>{t('remoteSecurityCopyPin')}</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      className="remote-page__btn remote-page__btn--ghost"
                      onClick={() => void handleRegeneratePin()}
                      disabled={isSavingSecurity}
                    >
                      <svg
                        className={`remote-page__refresh-icon${
                          isRegeneratingPin ? ' remote-page__refresh-icon--spinning' : ''
                        }`}
                        width="15"
                        height="15"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                        <polyline points="21 3 21 9 15 9" />
                      </svg>
                      <span>
                        {isRegeneratingPin
                          ? t('remoteSecurityRegenerating')
                          : t('remoteSecurityRegeneratePin')}
                      </span>
                    </button>
                  </div>
                </div>
              </div>

              <p className="remote-page__hint">{t('remoteSecurityPinHint')}</p>
            </div>
          )}
        </section>

        <section
          className="remote-page__card"
          aria-labelledby="remote-clients-heading"
          aria-live="polite"
        >
          <div className="remote-page__section-header">
            <div className="remote-page__section-heading-group">
              <h2 className="remote-page__section-title" id="remote-clients-heading">
                {t('remoteClientsTitle')}
              </h2>
              <p className="remote-page__section-subtitle">{t('remoteClientsSubtitle')}</p>
            </div>

            <span
              className={`remote-page__count-badge${
                clients.length > 0 ? ' remote-page__count-badge--active' : ''
              }`}
            >
              <span
                className={`remote-page__status-dot${
                  clients.length > 0 ? ' remote-page__status-dot--available' : ''
                }`}
              />
              <span>{clients.length}</span>
            </span>
          </div>

          {clients.length === 0 ? (
            <div className="remote-page__clients-empty">
              <div className="remote-page__clients-empty-icon" aria-hidden="true">
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect x="6" y="2" width="12" height="20" rx="2.5" />
                  <line x1="10" y1="5" x2="14" y2="5" />
                  <circle cx="12" cy="18" r="0.8" />
                </svg>
              </div>
              <p className="remote-page__clients-empty-title">{t('remoteClientsEmptyTitle')}</p>
              <p className="remote-page__clients-empty-body">{t('remoteClientsEmptyBody')}</p>
            </div>
          ) : (
            <ul className="remote-page__clients-list">
              {clients.map((client) => {
                const parsed = parseClientDevice(client.userAgent, t('remoteClientUnknownDevice'));
                const connectedTime = formatConnectedTime(client.connectedAt);
                const isDisconnecting = Boolean(disconnectingIds[client.id]);

                return (
                  <li key={client.id} className="remote-page__client-row">
                    <div className="remote-page__client-icon" aria-hidden="true">
                      {parsed.kind === 'mobile' && (
                        <svg
                          width="17"
                          height="17"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <rect x="6" y="2" width="12" height="20" rx="2.5" />
                          <line x1="10" y1="5" x2="14" y2="5" />
                        </svg>
                      )}
                      {parsed.kind === 'tablet' && (
                        <svg
                          width="17"
                          height="17"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <rect x="4" y="2" width="16" height="20" rx="2" />
                          <circle cx="12" cy="18" r="1" />
                        </svg>
                      )}
                      {parsed.kind === 'desktop' && (
                        <svg
                          width="17"
                          height="17"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <rect x="2" y="3" width="20" height="14" rx="2" />
                          <line x1="8" y1="21" x2="16" y2="21" />
                          <line x1="12" y1="17" x2="12" y2="21" />
                        </svg>
                      )}
                      {parsed.kind === 'unknown' && (
                        <svg
                          width="17"
                          height="17"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <circle cx="12" cy="12" r="10" />
                          <line x1="2" y1="12" x2="22" y2="12" />
                          <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
                        </svg>
                      )}
                    </div>

                    <div className="remote-page__client-info">
                      <div className="remote-page__client-top">
                        <span className="remote-page__client-name">{parsed.label}</span>
                        <span
                          className={`remote-page__auth-badge ${
                            client.authenticated
                              ? 'remote-page__auth-badge--authenticated'
                              : 'remote-page__auth-badge--pending'
                          }`}
                        >
                          <span
                            className={`remote-page__status-dot ${
                              client.authenticated
                                ? 'remote-page__status-dot--available'
                                : 'remote-page__status-dot--unavailable'
                            }`}
                          />
                          <span>
                            {client.authenticated
                              ? t('remoteClientAuthenticated')
                              : t('remoteClientPendingPin')}
                          </span>
                        </span>
                      </div>

                      <div className="remote-page__client-meta">
                        <span className="remote-page__client-ip">{client.address}</span>
                        {connectedTime && (
                          <>
                            <span className="remote-page__client-sep" aria-hidden="true">
                              ·
                            </span>
                            <span className="remote-page__client-time">{connectedTime}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      className="remote-page__btn remote-page__btn--danger remote-page__btn--compact"
                      onClick={() => void handleDisconnectClient(client.id)}
                      disabled={isDisconnecting}
                      aria-label={`${t('remoteClientDisconnect')} ${parsed.label} (${client.address})`}
                    >
                      <svg
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M18.36 6.64a9 9 0 1 1-12.73 0" />
                        <line x1="12" y1="2" x2="12" y2="12" />
                      </svg>
                      <span>
                        {isDisconnecting
                          ? t('remoteClientDisconnecting')
                          : t('remoteClientDisconnect')}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
};
