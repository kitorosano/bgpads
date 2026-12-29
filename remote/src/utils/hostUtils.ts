export type MobilePlatform = 'ios' | 'android';
export type HostInputMode = 'mdns' | 'ip';

export type HostValidationErrorKey =
  | 'errorInvalidHost'
  | 'errorInvalidIp'
  | 'errorInvalidMdns';

export type NormalizeHostResult =
  | { ok: true; host: string }
  | { ok: false; errorKey: HostValidationErrorKey };

const PROTOCOL_PREFIX_RE = /^(?:https?|wss?):\/\//i;
const PATH_QUERY_HASH_RE = /[/?#].*$/;
const TRAILING_PORT_RE = /:\d+$/;
const TRAILING_DOTS_RE = /\.+$/;
const WHITESPACE_RE = /\s/;
const HOSTNAME_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const IPV4_RE =
  /^(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;

const stripHostDecorations = (raw: string): string => {
  return raw
    .trim()
    .replace(PROTOCOL_PREFIX_RE, '')
    .replace(PATH_QUERY_HASH_RE, '')
    .replace(TRAILING_PORT_RE, '')
    .replace(TRAILING_DOTS_RE, '');
};

const hasValidLabels = (labels: string[]): boolean => {
  return labels.length > 0 && labels.every((label) => HOSTNAME_LABEL_RE.test(label));
};

export const detectMobilePlatform = (): MobilePlatform => {
  if (typeof navigator === 'undefined') return 'android';

  const userAgent = navigator.userAgent ?? '';
  if (/iPhone|iPad|iPod/i.test(userAgent)) {
    return 'ios';
  }

  if (/Macintosh/i.test(userAgent) && navigator.maxTouchPoints > 1) {
    return 'ios';
  }

  return 'android';
};

export const getRecommendedHostMode = (platform: MobilePlatform): HostInputMode => {
  return platform === 'ios' ? 'mdns' : 'ip';
};

export const inferHostModeFromValue = (host: string): HostInputMode | null => {
  const cleaned = stripHostDecorations(host).toLowerCase();
  if (!cleaned) return null;

  if (IPV4_RE.test(cleaned) || cleaned.endsWith('.ts.net')) {
    return 'ip';
  }

  if (cleaned.endsWith('.local')) {
    return 'mdns';
  }

  return null;
};

export const normalizeManualHost = (raw: string, mode: HostInputMode): NormalizeHostResult => {
  const cleaned = stripHostDecorations(raw);
  if (!cleaned || WHITESPACE_RE.test(cleaned)) {
    return { ok: false, errorKey: 'errorInvalidHost' };
  }

  const lower = cleaned.toLowerCase();

  if (mode === 'mdns') {
    let candidate = lower;
    if (!candidate.includes('.')) {
      candidate = `${candidate}.local`;
    } else if (!candidate.endsWith('.local')) {
      return { ok: false, errorKey: 'errorInvalidMdns' };
    }

    const baseName = candidate.slice(0, -'.local'.length);
    if (!baseName || candidate.length > 253) {
      return { ok: false, errorKey: 'errorInvalidMdns' };
    }

    const labels = baseName.split('.');
    if (!hasValidLabels(labels)) {
      return { ok: false, errorKey: 'errorInvalidMdns' };
    }

    return { ok: true, host: candidate };
  }

  if (IPV4_RE.test(lower)) {
    return { ok: true, host: lower };
  }

  if (lower.endsWith('.ts.net')) {
    const baseName = lower.slice(0, -'.ts.net'.length);
    if (baseName && lower.length <= 253 && hasValidLabels(baseName.split('.'))) {
      return { ok: true, host: lower };
    }
  }

  return { ok: false, errorKey: 'errorInvalidIp' };
};
