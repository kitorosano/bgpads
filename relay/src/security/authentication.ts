import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import {
  RELAY_PAIRING_CODE_ALPHABET,
  RELAY_PAIRING_CODE_LENGTH
} from '@bgpads/shared';

const digest = (value: string): Buffer => createHash('sha256').update(value, 'utf8').digest();

/**
 * Constant-time string comparison using fixed-size SHA-256 digests so lengths never leak.
 */
export const safeCompare = (a: string, b: string): boolean =>
  timingSafeEqual(digest(a), digest(b));

/**
 * Verifies desktop auth token when configured. If no token is configured, access is open.
 */
export const verifyDesktopToken = (
  provided: string | undefined,
  expected: string | undefined
): boolean => {
  if (!expected) {
    return true;
  }
  if (!provided) {
    return false;
  }
  return safeCompare(provided, expected);
};

export const generateDesktopId = (): string => `d_${randomBytes(16).toString('base64url')}`;

export const generateConnectionId = (): string => `c_${randomBytes(12).toString('base64url')}`;

export const generateSessionId = (): string => `s_${randomBytes(16).toString('base64url')}`;

export const generateSessionToken = (): string => randomBytes(32).toString('base64url');

export const generatePairingCode = (): string => {
  const alphabetLength = RELAY_PAIRING_CODE_ALPHABET.length;
  let code = '';
  for (let i = 0; i < RELAY_PAIRING_CODE_LENGTH; i += 1) {
    code += RELAY_PAIRING_CODE_ALPHABET[randomInt(0, alphabetLength)];
  }
  return code;
};
