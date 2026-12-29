export const LAST_HOST_STORAGE_KEY = 'bgpads.remote.lastHost';
export const LAST_RELAY_URL_STORAGE_KEY = 'bgpads.remote.lastRelayUrl';
export const TRANSPORT_MODE_STORAGE_KEY = 'bgpads.remote.transportMode';
export const ONBOARDING_DISMISSED_STORAGE_KEY = 'bgpads.remote.onboardingDismissed';
export const PLATFORM_STORAGE_KEY = 'bgpads.remote.platform';
export const HOST_MODE_STORAGE_KEY = 'bgpads.remote.hostMode';
export const PIN_SESSION_STORAGE_PREFIX = 'bgpads.remote.pin:';
export const AUTH_PIN_MAX_LENGTH = 6;

export const RECONNECT_INITIAL_DELAY_MS = 1000;
export const RECONNECT_MAX_DELAY_MS = 30000;
export const RECONNECT_BACKOFF_MULTIPLIER = 2;
export const RECONNECT_WARNING_ATTEMPT_THRESHOLD = 2;
export const CONNECTION_TIMEOUT_MS = 5000; // TODO: Maybe 10s instead of 5s, but 5s is probably enough for most cases
export const COMMAND_TIMEOUT_MS = 10000;
export const ERROR_FEEDBACK_DURATION_MS = 4000;

export const PAD_HAPTIC_FEEDBACK_DURATION_MS = 20;

export const PAD_COLOR_PRESETS = [
  '#a855f7',
  '#06b6d4',
  '#eab308',
  '#f43f5e',
  '#22c55e',
  '#3b82f6',
  '#f97316',
  '#ec4899'
] as const;
