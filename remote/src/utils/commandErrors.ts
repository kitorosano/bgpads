import type { TranslationKey } from '../i18n';

const ERROR_CODE_TO_TRANSLATION: Record<string, TranslationKey> = {
  DISCONNECTED: 'errorDisconnected',
  CONNECTION_CLOSED: 'errorConnectionClosed',
  COMMAND_TIMEOUT: 'errorCommandTimeout',
  SEND_FAILED: 'errorSendFailed',
  DESKTOP_NOT_READY: 'errorDesktopNotReady',
  INVALID_COMMAND: 'errorInvalidCommand',
  DUPLICATE_REQUEST_ID: 'errorDuplicateRequest',
  TRACK_NOT_FOUND: 'errorTrackNotFound',
  PLAYBACK_FAILED: 'errorPlaybackFailed',
  PLAYBACK_SUPERSEDED: 'errorPlaybackSuperseded',
  INVALID_TRACK_CHANGES: 'errorInvalidTrackChanges',
  INVALID_REORDER: 'errorInvalidReorder',
  TRACK_ACTIVE: 'errorTrackActive',
  TONAL_BANK_NOT_CONFIGURED: 'errorTonalBankNotConfigured',
  TONAL_BANK_CHANGED: 'errorTonalBankChanged',
  TONAL_KEY_UNAVAILABLE: 'errorTonalKeyUnavailable',
  TONAL_BANK_VALIDATION_FAILED: 'errorTonalBankValidationFailed',
  INVALID_BPM: 'errorInvalidBpm',
  INVALID_TIME_SIGNATURE: 'errorInvalidTimeSignature',
  INVALID_GROUPING: 'errorInvalidGrouping',
  INVALID_BEAT_ACCENTS: 'errorInvalidBeatAccents',
  INVALID_SUBDIVISION: 'errorInvalidSubdivision',
  INVALID_PULSE_MODE: 'errorInvalidPulseMode',
  INVALID_VOLUME: 'errorInvalidVolume',
  UNAUTHORIZED: 'errorUnauthorized',
  INVALID_PIN: 'errorInvalidPin',
  TOO_MANY_ATTEMPTS: 'errorTooManyAttempts',
  DISCONNECTED_BY_HOST: 'errorDisconnectedByHost',
  INVALID_RELAY_URL: 'errorInvalidRelayUrl',
  RELAY_REQUIRES_WSS: 'errorRelayRequiresWss',
  INVALID_PAIRING_CODE: 'errorInvalidPairingCode',
  PAIRING_CODE_EXPIRED: 'errorPairingCodeExpired',
  PAIRING_CODE_INVALID: 'errorPairingCodeInvalid',
  PAIRING_CODE_USED: 'errorPairingCodeUsed',
  PAIRING_RATE_LIMITED: 'errorRateLimited',
  RATE_LIMITED: 'errorRateLimited',
  DESKTOP_OFFLINE: 'errorDesktopOffline',
  DESKTOP_DISCONNECTED: 'errorDesktopOffline',
  SESSION_REVOKED: 'errorSessionRevoked',
  SESSION_NOT_FOUND: 'errorSessionRevoked',
  SESSION_EXPIRED: 'errorSessionRevoked',
  INVALID_SESSION: 'errorSessionRevoked',
  AUTH_FAILED: 'errorRelayAuthFailed',
  PROTOCOL_ERROR: 'errorInvalidCommand',
  COMMAND_FAILED: 'errorCommandFailed'
};

export function getCommandErrorMessage(
  error: { code: string; message: string },
  t: (key: TranslationKey) => string
): string {
  const translationKey = ERROR_CODE_TO_TRANSLATION[error.code];
  if (translationKey) {
    return t(translationKey);
  }

  const trimmedMessage = error.message.trim();
  return trimmedMessage.length > 0 ? trimmedMessage : t('errorUnknown');
}
