import {
  RELAY_HEARTBEAT_INTERVAL_MS,
  RELAY_HEARTBEAT_TIMEOUT_MS,
  RELAY_MAX_PAYLOAD_BYTES,
  RELAY_PAIRING_CODE_TTL_MS
} from '@bgpads/shared';

export interface RelayLogger {
  info(event: string, meta?: Record<string, string | number | boolean | undefined>): void;
  warn(event: string, meta?: Record<string, string | number | boolean | undefined>): void;
  error(event: string, meta?: Record<string, string | number | boolean | undefined>): void;
}

export interface RelayConfig {
  port: number;
  host: string;
  desktopAuthToken?: string;
  allowedOrigins?: string[];
  maxPayloadBytes: number;
  heartbeatIntervalMs: number;
  heartbeatTimeoutMs: number;
  pairingCodeTtlMs: number;
  pairingMaxAttempts: number;
  pairingGlobalMaxAttempts: number;
  maxMessagesPerSec: number;
  maxMessageBurst: number;
  maxPairAttemptsPerMin: number;
  sessionOfflineTtlMs: number;
  cleanupIntervalMs: number;
  trustProxy?: boolean;
  logger?: RelayLogger;
}

const parsePositiveInt = (
  raw: string | undefined,
  fallback: number,
  name: string,
  allowZero = false
): number => {
  if (raw === undefined || raw.trim() === '') {
    return fallback;
  }
  const parsed = Number(raw);
  const min = allowZero ? 0 : 1;
  if (!Number.isInteger(parsed) || parsed < min) {
    throw new Error(`Invalid environment variable ${name}: expected integer >= ${min}`);
  }
  return parsed;
};

const parseAllowedOrigins = (raw: string | undefined): string[] | undefined => {
  if (raw === undefined || raw.trim() === '') {
    return undefined;
  }
  const origins = raw
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
  return origins.length > 0 ? origins : undefined;
};

export const loadRelayConfig = (env: NodeJS.ProcessEnv = process.env): RelayConfig => {
  const port = parsePositiveInt(env.PORT, 3000, 'PORT', true);
  if (port > 65_535) {
    throw new Error('Invalid environment variable PORT: expected integer <= 65535');
  }

  const host = env.HOST?.trim() || '0.0.0.0';
  const rawToken = env.RELAY_DESKTOP_AUTH_TOKEN?.trim();
  const desktopAuthToken = rawToken && rawToken.length > 0 ? rawToken : undefined;
  const allowedOrigins = parseAllowedOrigins(env.RELAY_ALLOWED_ORIGINS);
  const maxPayloadBytes = parsePositiveInt(
    env.RELAY_MAX_PAYLOAD_BYTES,
    RELAY_MAX_PAYLOAD_BYTES,
    'RELAY_MAX_PAYLOAD_BYTES'
  );
  const heartbeatIntervalMs = parsePositiveInt(
    env.RELAY_HEARTBEAT_INTERVAL_MS,
    RELAY_HEARTBEAT_INTERVAL_MS,
    'RELAY_HEARTBEAT_INTERVAL_MS'
  );
  const heartbeatTimeoutMs = parsePositiveInt(
    env.RELAY_HEARTBEAT_TIMEOUT_MS,
    RELAY_HEARTBEAT_TIMEOUT_MS,
    'RELAY_HEARTBEAT_TIMEOUT_MS'
  );
  const pairingCodeTtlMs = parsePositiveInt(
    env.RELAY_PAIRING_CODE_TTL_MS,
    RELAY_PAIRING_CODE_TTL_MS,
    'RELAY_PAIRING_CODE_TTL_MS'
  );
  const pairingMaxAttempts = parsePositiveInt(
    env.RELAY_PAIRING_MAX_ATTEMPTS,
    5,
    'RELAY_PAIRING_MAX_ATTEMPTS'
  );
  const pairingGlobalMaxAttempts = parsePositiveInt(
    env.RELAY_PAIRING_GLOBAL_MAX_ATTEMPTS,
    25,
    'RELAY_PAIRING_GLOBAL_MAX_ATTEMPTS'
  );
  const maxMessagesPerSec = parsePositiveInt(
    env.RELAY_MAX_MESSAGES_PER_SEC,
    30,
    'RELAY_MAX_MESSAGES_PER_SEC'
  );
  const maxMessageBurst = parsePositiveInt(
    env.RELAY_MAX_MESSAGE_BURST,
    Math.max(maxMessagesPerSec * 2, 20),
    'RELAY_MAX_MESSAGE_BURST'
  );
  const maxPairAttemptsPerMin = parsePositiveInt(
    env.RELAY_MAX_PAIR_ATTEMPTS_PER_MIN,
    10,
    'RELAY_MAX_PAIR_ATTEMPTS_PER_MIN'
  );
  const sessionOfflineTtlMs = parsePositiveInt(
    env.RELAY_SESSION_OFFLINE_TTL_MS,
    5 * 60_000,
    'RELAY_SESSION_OFFLINE_TTL_MS'
  );
  const cleanupIntervalMs = parsePositiveInt(
    env.RELAY_CLEANUP_INTERVAL_MS,
    30_000,
    'RELAY_CLEANUP_INTERVAL_MS'
  );
  const trustProxy = env.RELAY_TRUST_PROXY?.trim().toLowerCase() === 'true';

  return {
    port,
    host,
    desktopAuthToken,
    allowedOrigins,
    maxPayloadBytes,
    heartbeatIntervalMs,
    heartbeatTimeoutMs,
    pairingCodeTtlMs,
    pairingMaxAttempts,
    pairingGlobalMaxAttempts,
    maxMessagesPerSec,
    maxMessageBurst,
    maxPairAttemptsPerMin,
    sessionOfflineTtlMs,
    cleanupIntervalMs,
    trustProxy
  };
};
