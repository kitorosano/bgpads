import type {
  RemoteCommandRequest,
  RemoteCommandResponse,
  RemoteState
} from './remote.js';
import {
  isRemoteCommandRequest,
  isRemoteCommandResponse,
  isRemoteState
} from './remoteValidation.js';
import { isValidNumber, isValidObject, isValidText } from './validation.js';

export const RELAY_DEFAULT_URL = 'wss://relay.kebu.dev';
export const RELAY_DEFAULT_REMOTE_APP_URL = 'https://bgpads.kebu.dev';
export const RELAY_PAIRING_CODE_TTL_MS = 120_000;
export const RELAY_MAX_PAYLOAD_BYTES = 65_536;
export const RELAY_HEARTBEAT_INTERVAL_MS = 25_000;
export const RELAY_HEARTBEAT_TIMEOUT_MS = 10_000;
export const RELAY_PAIRING_CODE_LENGTH = 6;
export const RELAY_PAIRING_CODE_ALPHABET = '0123456789';

export const formatRelayPairingCode = (code: string): string =>
  code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code;

export const RELAY_CLOSE_CODES = {
  SESSION_REVOKED: 4001,
  AUTH_FAILED: 4002,
  DESKTOP_DISCONNECTED: 4003,
  RATE_LIMITED: 4004,
  PROTOCOL_ERROR: 4005,
  SERVER_RESTARTING: 4006
} as const;

export type RelayCloseCode = (typeof RELAY_CLOSE_CODES)[keyof typeof RELAY_CLOSE_CODES];

export interface RelayErrorPayload {
  code: string;
  message: string;
}

export interface RelayPingMessage {
  type: 'relay.ping';
  ts: number;
}

export interface RelayPongMessage {
  type: 'relay.pong';
  ts: number;
}

export interface RelayErrorMessage {
  type: 'relay.error';
  error: RelayErrorPayload;
}

export interface RelayPairErrorMessage {
  type: 'relay.pair.error';
  error: RelayErrorPayload;
}

// Desktop -> Relay
export interface RelayDesktopAuthMessage {
  type: 'relay.desktop.auth';
  token?: string;
  desktopName?: string;
  version?: string;
}

export interface RelayPairRequestMessage {
  type: 'relay.pair.request';
}

export interface RelaySessionRevokeMessage {
  type: 'relay.session.revoke';
  sessionId: string;
}

export interface RelayDesktopStateMessage {
  type: 'relay.state';
  state: RemoteState;
  sessionId?: string;
}

export interface RelayDesktopCommandResponseMessage {
  type: 'relay.command.response';
  sessionId: string;
  response: RemoteCommandResponse;
}

export type RelayDesktopToRelayMessage =
  | RelayDesktopAuthMessage
  | RelayPairRequestMessage
  | RelaySessionRevokeMessage
  | RelayDesktopStateMessage
  | RelayDesktopCommandResponseMessage
  | RelayPingMessage
  | RelayPongMessage;

// Relay -> Desktop
export interface RelayDesktopAuthOkMessage {
  type: 'relay.desktop.auth.ok';
  desktopId: string;
}

export interface RelayDesktopAuthErrorMessage {
  type: 'relay.desktop.auth.error';
  error: RelayErrorPayload;
}

export interface RelayPairCodeMessage {
  type: 'relay.pair.code';
  code: string;
  expiresAt: number;
}

export interface RelaySessionConnectedMessage {
  type: 'relay.session.connected';
  sessionId: string;
  userAgent: string;
  connectedAt: number;
}

export interface RelaySessionDisconnectedMessage {
  type: 'relay.session.disconnected';
  sessionId: string;
  reason?: string;
}

export interface RelayDesktopCommandRequestMessage {
  type: 'relay.command.request';
  sessionId: string;
  request: RemoteCommandRequest;
}

export type RelayToDesktopMessage =
  | RelayDesktopAuthOkMessage
  | RelayDesktopAuthErrorMessage
  | RelayPairCodeMessage
  | RelayPairErrorMessage
  | RelaySessionConnectedMessage
  | RelaySessionDisconnectedMessage
  | RelayDesktopCommandRequestMessage
  | RelayErrorMessage
  | RelayPingMessage
  | RelayPongMessage;

// Mobile -> Relay
export interface RelayPairClaimMessage {
  type: 'relay.pair.claim';
  code: string;
}

export interface RelaySessionResumeMessage {
  type: 'relay.session.resume';
  sessionId: string;
  sessionToken: string;
}

export interface RelayMobileCommandRequestMessage {
  type: 'relay.command.request';
  request: RemoteCommandRequest;
}

export type RelayMobileToRelayMessage =
  | RelayPairClaimMessage
  | RelaySessionResumeMessage
  | RelayMobileCommandRequestMessage
  | RelayPingMessage
  | RelayPongMessage;

// Relay -> Mobile
export interface RelayPairOkMessage {
  type: 'relay.pair.ok';
  sessionId: string;
  sessionToken: string;
  desktopName?: string;
}

export interface RelaySessionResumedMessage {
  type: 'relay.session.resumed';
  sessionId: string;
  desktopName?: string;
}

export interface RelaySessionRevokedMessage {
  type: 'relay.session.revoked';
  reason?: string;
}

export interface RelayDesktopStatusMessage {
  type: 'relay.desktop.status';
  online: boolean;
}

export interface RelayMobileStateMessage {
  type: 'relay.state';
  state: RemoteState;
}

export interface RelayMobileCommandResponseMessage {
  type: 'relay.command.response';
  response: RemoteCommandResponse;
}

export type RelayToMobileMessage =
  | RelayPairOkMessage
  | RelayPairErrorMessage
  | RelaySessionResumedMessage
  | RelaySessionRevokedMessage
  | RelayDesktopStatusMessage
  | RelayMobileStateMessage
  | RelayMobileCommandResponseMessage
  | RelayErrorMessage
  | RelayPingMessage
  | RelayPongMessage;

const PAIRING_CODE_REGEX = new RegExp(
  `^[${RELAY_PAIRING_CODE_ALPHABET}]{${RELAY_PAIRING_CODE_LENGTH}}$`
);

const hasOnlyKeys = (obj: Record<string, unknown>, allowedKeys: readonly string[]): boolean => {
  const allowed = new Set(allowedKeys);
  return Object.keys(obj).every((key) => allowed.has(key));
};

const isOptionalText = (value: unknown): value is string | undefined =>
  value === undefined || isValidText(value);

const isValidTimestamp = (value: unknown): value is number =>
  isValidNumber(value) && value >= 0;

export const getUtf8ByteLength = (value: string): number => {
  let bytes = 0;

  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);

    if (code <= 0x7f) {
      bytes += 1;
    } else if (code <= 0x7ff) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < value.length ? value.charCodeAt(i + 1) : 0;
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4;
        i += 1;
      } else {
        bytes += 3;
      }
    } else {
      bytes += 3;
    }
  }

  return bytes;
};

export const isWithinRelayPayloadLimit = (data: string): boolean => {
  if (data.length > RELAY_MAX_PAYLOAD_BYTES) return false;
  if (data.length * 4 <= RELAY_MAX_PAYLOAD_BYTES) return true;
  return getUtf8ByteLength(data) <= RELAY_MAX_PAYLOAD_BYTES;
};

export const isValidRelayPairingCode = (value: unknown): value is string =>
  typeof value === 'string' && PAIRING_CODE_REGEX.test(value);

export const isRelayErrorPayload = (value: unknown): value is RelayErrorPayload => {
  if (!isValidObject(value)) return false;

  return (
    hasOnlyKeys(value, ['code', 'message']) &&
    isValidText(value.code) &&
    isValidText(value.message)
  );
};

const isRelayPingOrPong = (
  value: Record<string, unknown>,
  expectedType: 'relay.ping' | 'relay.pong'
): boolean =>
  value.type === expectedType &&
  hasOnlyKeys(value, ['type', 'ts']) &&
  isValidTimestamp(value.ts);

const isRelayErrorEnvelope = (
  value: Record<string, unknown>,
  expectedType: 'relay.error' | 'relay.pair.error' | 'relay.desktop.auth.error'
): boolean =>
  value.type === expectedType &&
  hasOnlyKeys(value, ['type', 'error']) &&
  isRelayErrorPayload(value.error);

export const isRelayDesktopToRelayMessage = (
  value: unknown
): value is RelayDesktopToRelayMessage => {
  if (!isValidObject(value)) return false;

  switch (value.type) {
    case 'relay.desktop.auth':
      return (
        hasOnlyKeys(value, ['type', 'token', 'desktopName', 'version']) &&
        isOptionalText(value.token) &&
        isOptionalText(value.desktopName) &&
        isOptionalText(value.version)
      );

    case 'relay.pair.request':
      return hasOnlyKeys(value, ['type']);

    case 'relay.session.revoke':
      return hasOnlyKeys(value, ['type', 'sessionId']) && isValidText(value.sessionId);

    case 'relay.state':
      return (
        hasOnlyKeys(value, ['type', 'state', 'sessionId']) &&
        isRemoteState(value.state) &&
        isOptionalText(value.sessionId)
      );

    case 'relay.command.response':
      return (
        hasOnlyKeys(value, ['type', 'sessionId', 'response']) &&
        isValidText(value.sessionId) &&
        isRemoteCommandResponse(value.response)
      );

    case 'relay.ping':
      return isRelayPingOrPong(value, 'relay.ping');

    case 'relay.pong':
      return isRelayPingOrPong(value, 'relay.pong');

    default:
      return false;
  }
};

export const isRelayToDesktopMessage = (value: unknown): value is RelayToDesktopMessage => {
  if (!isValidObject(value)) return false;

  switch (value.type) {
    case 'relay.desktop.auth.ok':
      return hasOnlyKeys(value, ['type', 'desktopId']) && isValidText(value.desktopId);

    case 'relay.desktop.auth.error':
      return isRelayErrorEnvelope(value, 'relay.desktop.auth.error');

    case 'relay.pair.code':
      return (
        hasOnlyKeys(value, ['type', 'code', 'expiresAt']) &&
        isValidRelayPairingCode(value.code) &&
        isValidTimestamp(value.expiresAt)
      );

    case 'relay.pair.error':
      return isRelayErrorEnvelope(value, 'relay.pair.error');

    case 'relay.session.connected':
      return (
        hasOnlyKeys(value, ['type', 'sessionId', 'userAgent', 'connectedAt']) &&
        isValidText(value.sessionId) &&
        isValidText(value.userAgent) &&
        isValidTimestamp(value.connectedAt)
      );

    case 'relay.session.disconnected':
      return (
        hasOnlyKeys(value, ['type', 'sessionId', 'reason']) &&
        isValidText(value.sessionId) &&
        isOptionalText(value.reason)
      );

    case 'relay.command.request':
      return (
        hasOnlyKeys(value, ['type', 'sessionId', 'request']) &&
        isValidText(value.sessionId) &&
        isRemoteCommandRequest(value.request)
      );

    case 'relay.error':
      return isRelayErrorEnvelope(value, 'relay.error');

    case 'relay.ping':
      return isRelayPingOrPong(value, 'relay.ping');

    case 'relay.pong':
      return isRelayPingOrPong(value, 'relay.pong');

    default:
      return false;
  }
};

export const isRelayMobileToRelayMessage = (
  value: unknown
): value is RelayMobileToRelayMessage => {
  if (!isValidObject(value)) return false;

  switch (value.type) {
    case 'relay.pair.claim':
      return hasOnlyKeys(value, ['type', 'code']) && isValidRelayPairingCode(value.code);

    case 'relay.session.resume':
      return (
        hasOnlyKeys(value, ['type', 'sessionId', 'sessionToken']) &&
        isValidText(value.sessionId) &&
        isValidText(value.sessionToken)
      );

    case 'relay.command.request':
      return hasOnlyKeys(value, ['type', 'request']) && isRemoteCommandRequest(value.request);

    case 'relay.ping':
      return isRelayPingOrPong(value, 'relay.ping');

    case 'relay.pong':
      return isRelayPingOrPong(value, 'relay.pong');

    default:
      return false;
  }
};

export const isRelayToMobileMessage = (value: unknown): value is RelayToMobileMessage => {
  if (!isValidObject(value)) return false;

  switch (value.type) {
    case 'relay.pair.ok':
      return (
        hasOnlyKeys(value, ['type', 'sessionId', 'sessionToken', 'desktopName']) &&
        isValidText(value.sessionId) &&
        isValidText(value.sessionToken) &&
        isOptionalText(value.desktopName)
      );

    case 'relay.pair.error':
      return isRelayErrorEnvelope(value, 'relay.pair.error');

    case 'relay.session.resumed':
      return (
        hasOnlyKeys(value, ['type', 'sessionId', 'desktopName']) &&
        isValidText(value.sessionId) &&
        isOptionalText(value.desktopName)
      );

    case 'relay.session.revoked':
      return hasOnlyKeys(value, ['type', 'reason']) && isOptionalText(value.reason);

    case 'relay.desktop.status':
      return hasOnlyKeys(value, ['type', 'online']) && typeof value.online === 'boolean';

    case 'relay.state':
      return hasOnlyKeys(value, ['type', 'state']) && isRemoteState(value.state);

    case 'relay.command.response':
      return (
        hasOnlyKeys(value, ['type', 'response']) && isRemoteCommandResponse(value.response)
      );

    case 'relay.error':
      return isRelayErrorEnvelope(value, 'relay.error');

    case 'relay.ping':
      return isRelayPingOrPong(value, 'relay.ping');

    case 'relay.pong':
      return isRelayPingOrPong(value, 'relay.pong');

    default:
      return false;
  }
};

const parseJsonWithinLimit = (data: string): unknown | null => {
  if (typeof data !== 'string' || !isWithinRelayPayloadLimit(data)) {
    return null;
  }

  try {
    return JSON.parse(data) as unknown;
  } catch {
    return null;
  }
};

export const parseRelayDesktopToRelayMessage = (
  data: string
): RelayDesktopToRelayMessage | null => {
  const value = parseJsonWithinLimit(data);
  return isRelayDesktopToRelayMessage(value) ? value : null;
};

export const parseRelayToDesktopMessage = (data: string): RelayToDesktopMessage | null => {
  const value = parseJsonWithinLimit(data);
  return isRelayToDesktopMessage(value) ? value : null;
};

export const parseRelayMobileToRelayMessage = (
  data: string
): RelayMobileToRelayMessage | null => {
  const value = parseJsonWithinLimit(data);
  return isRelayMobileToRelayMessage(value) ? value : null;
};

export const parseRelayToMobileMessage = (data: string): RelayToMobileMessage | null => {
  const value = parseJsonWithinLimit(data);
  return isRelayToMobileMessage(value) ? value : null;
};

export const serializeRelayDesktopToRelayMessage = (
  message: RelayDesktopToRelayMessage
): string => JSON.stringify(message);

export const serializeRelayToDesktopMessage = (message: RelayToDesktopMessage): string =>
  JSON.stringify(message);

export const serializeRelayMobileToRelayMessage = (
  message: RelayMobileToRelayMessage
): string => JSON.stringify(message);

export const serializeRelayToMobileMessage = (message: RelayToMobileMessage): string =>
  JSON.stringify(message);
