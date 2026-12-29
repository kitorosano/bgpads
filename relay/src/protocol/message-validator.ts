import {
  parseRelayDesktopToRelayMessage,
  parseRelayMobileToRelayMessage,
  type RelayDesktopToRelayMessage,
  type RelayMobileToRelayMessage
} from '@bgpads/shared';

export const validateDesktopMessage = (raw: string): RelayDesktopToRelayMessage | null =>
  parseRelayDesktopToRelayMessage(raw);

export const validateMobileMessage = (raw: string): RelayMobileToRelayMessage | null =>
  parseRelayMobileToRelayMessage(raw);

/**
 * Validates HTTP Origin header when RELAY_ALLOWED_ORIGINS is configured.
 * Connections without an Origin header (e.g., Electron/Node desktop clients) are allowed.
 */
export const isAllowedOrigin = (
  origin: string | undefined,
  allowedOrigins: readonly string[] | undefined
): boolean => {
  if (!allowedOrigins || allowedOrigins.length === 0) {
    return true;
  }
  if (!origin) {
    return true;
  }
  return allowedOrigins.includes(origin);
};
