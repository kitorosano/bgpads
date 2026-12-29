import {
  isValidRelayPairingCode,
  RELAY_DEFAULT_REMOTE_APP_URL,
  RELAY_DEFAULT_URL,
  RELAY_PAIRING_CODE_LENGTH
} from '@bgpads/shared';

export { RELAY_DEFAULT_REMOTE_APP_URL, RELAY_DEFAULT_URL };

export type TransportMode = 'local' | 'relay';

export type RelayUrlValidationErrorKey = 'errorInvalidRelayUrl' | 'errorRelayRequiresWss';

export type NormalizeRelayUrlResult =
  | { ok: true; url: string }
  | { ok: false; errorKey: RelayUrlValidationErrorKey };

export interface InitialRelayParams {
  pairCode: string | null;
  relayUrl: string | null;
  hadRelayParams: boolean;
}

const IPV4_HOSTNAME_RE = /^(?:\d{1,3}\.){3}\d{1,3}$/;

let cachedInitialParams: InitialRelayParams | null = null;
let urlParamsCleared = false;

export const getDefaultRelayUrl = (): string => {
  const configured = import.meta.env.VITE_RELAY_URL;
  const trimmed = typeof configured === 'string' ? configured.trim() : '';
  return trimmed || RELAY_DEFAULT_URL;
};

export const isLanPageHost = (hostname: string): boolean => {
  return (
    hostname.endsWith('.local') ||
    hostname.endsWith('.ts.net') ||
    IPV4_HOSTNAME_RE.test(hostname)
  );
};

export const isLocalDevHost = (hostname: string): boolean => {
  return hostname === 'localhost' || hostname === '127.0.0.1';
};

export const isHttpsNonLocalContext = (): boolean => {
  if (typeof window === 'undefined') return false;
  if (window.location.protocol !== 'https:') return false;

  const hostname = window.location.hostname;
  return !isLanPageHost(hostname) && !isLocalDevHost(hostname);
};

export const normalizePairingCode = (raw: string): string => {
  return raw.replace(/\D/g, '').slice(0, RELAY_PAIRING_CODE_LENGTH);
};

export const normalizeRelayUrl = (raw: string): NormalizeRelayUrlResult => {
  const trimmed = raw.trim();
  if (!trimmed || /\s/.test(trimmed)) {
    return { ok: false, errorKey: 'errorInvalidRelayUrl' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, errorKey: 'errorInvalidRelayUrl' };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, errorKey: 'errorInvalidRelayUrl' };
  }

  if (parsed.protocol === 'wss:') {
    if (!parsed.hostname) {
      return { ok: false, errorKey: 'errorInvalidRelayUrl' };
    }
  } else if (parsed.protocol === 'ws:') {
    if (!isLocalDevHost(parsed.hostname)) {
      return { ok: false, errorKey: 'errorRelayRequiresWss' };
    }
  } else {
    return { ok: false, errorKey: 'errorInvalidRelayUrl' };
  }

  const normalized = parsed.toString();
  if (parsed.pathname === '/' && !parsed.search && !parsed.hash && normalized.endsWith('/')) {
    return { ok: true, url: normalized.slice(0, -1) };
  }

  return { ok: true, url: normalized };
};

export const readInitialRelayParams = (): InitialRelayParams => {
  if (cachedInitialParams) {
    return cachedInitialParams;
  }

  if (typeof window === 'undefined') {
    cachedInitialParams = { pairCode: null, relayUrl: null, hadRelayParams: false };
    return cachedInitialParams;
  }

  const params = new URLSearchParams(window.location.search);
  const rawPair = params.get('pair');
  const rawRelay = params.get('relay');
  const hadRelayParams = rawPair !== null || rawRelay !== null;

  let pairCode: string | null = null;
  if (rawPair !== null) {
    const normalizedCode = normalizePairingCode(rawPair);
    if (isValidRelayPairingCode(normalizedCode)) {
      pairCode = normalizedCode;
    }
  }

  let relayUrl: string | null = null;
  if (rawRelay !== null) {
    const normalizedUrl = normalizeRelayUrl(rawRelay);
    if (normalizedUrl.ok) {
      relayUrl = normalizedUrl.url;
    }
  }

  cachedInitialParams = { pairCode, relayUrl, hadRelayParams };
  return cachedInitialParams;
};

export const clearRelayUrlParams = (): void => {
  if (urlParamsCleared || typeof window === 'undefined') return;
  urlParamsCleared = true;

  const url = new URL(window.location.href);
  const hadPair = url.searchParams.has('pair');
  const hadRelay = url.searchParams.has('relay');
  if (!hadPair && !hadRelay) return;

  url.searchParams.delete('pair');
  url.searchParams.delete('relay');

  const cleaned = `${url.pathname}${url.search}${url.hash}`;
  window.history.replaceState(null, '', cleaned);
};
