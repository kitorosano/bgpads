import type { RelayLogger } from './config.js';

const REDACTED_KEYS = new Set([
  'token',
  'desktopauthtoken',
  'sessiontoken',
  'code',
  'pairingcode',
  'authorization',
  'credential',
  'secret'
]);

const sanitizeMeta = (
  meta?: Record<string, string | number | boolean | undefined>
): Record<string, string | number | boolean> | undefined => {
  if (!meta) return undefined;
  const clean: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(meta)) {
    if (value === undefined) continue;
    if (REDACTED_KEYS.has(key.toLowerCase())) {
      clean[key] = '[REDACTED]';
    } else {
      clean[key] = value;
    }
  }
  return Object.keys(clean).length > 0 ? clean : undefined;
};

const writeLog = (
  level: 'info' | 'warn' | 'error',
  event: string,
  meta?: Record<string, string | number | boolean | undefined>
): void => {
  const entry = {
    ts: new Date().toISOString(),
    level,
    event,
    ...(sanitizeMeta(meta) ?? {})
  };
  const line = JSON.stringify(entry);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
};

export const createConsoleLogger = (): RelayLogger => ({
  info: (event, meta) => writeLog('info', event, meta),
  warn: (event, meta) => writeLog('warn', event, meta),
  error: (event, meta) => writeLog('error', event, meta)
});
