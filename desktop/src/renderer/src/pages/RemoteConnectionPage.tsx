import { useI18n } from '@renderer/hooks/useI18n';
import { QRCodeSVG } from 'qrcode.react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RemoteConnectionOptions } from '../../../types';
import './RemoteConnectionPage.css';

type DevicePlatform = 'ios' | 'android';
type NetworkMode = 'wifi' | 'tailscale';
type CopiedTarget = 'primary' | 'secondary' | null;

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

  const handleCopy = async (url: string, target: Exclude<CopiedTarget, null>) => {
    const copied = await copyTextToClipboard(url);
    if (!copied) return;

    setCopiedTarget(target);
    if (copyTimeoutRef.current) {
      clearTimeout(copyTimeoutRef.current);
    }
    copyTimeoutRef.current = setTimeout(() => {
      setCopiedTarget(null);
    }, 2000);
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
      </div>
    </div>
  );
};
