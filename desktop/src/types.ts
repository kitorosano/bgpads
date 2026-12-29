import type { TonalPadKey } from '@bgpads/shared';

export type Language = 'es' | 'en';

export type Theme = 'light' | 'dark';

export interface WindowState {
  width: number;
  height: number;
  x: number;
  y: number;
  maximized: boolean;
}

export interface TonalPadBankValidation {
  path: string;
  availableKeys: TonalPadKey[];
  missingKeys: TonalPadKey[];
}

export interface WifiConnectionOption {
  ip: string;
  interfaceName: string;
  ipUrl: string;
  mdnsUrl: string;
}

export interface TailscaleConnectionOption {
  ip: string;
  interfaceName: string;
  ipUrl: string;
}

export interface RemoteConnectionOptions {
  port: number;
  hostname: string;
  wifi: WifiConnectionOption | null;
  tailscale: TailscaleConnectionOption | null;
}

export interface PersistedRelayConfig {
  enabled: boolean;
  relayUrl: string;
  remoteAppUrl: string;
  desktopAuthToken: string;
}

export interface RelayConfigUpdate {
  enabled: boolean;
  relayUrl: string;
  remoteAppUrl: string;
  desktopAuthToken?: string;
}

export type RelayConnectionState =
  | 'disabled'
  | 'connecting'
  | 'authenticating'
  | 'connected'
  | 'reconnecting'
  | 'error';

export interface RelayStatusSnapshot {
  enabled: boolean;
  relayUrl: string;
  remoteAppUrl: string;
  hasDesktopAuthToken: boolean;
  connectionState: RelayConnectionState;
  desktopId: string | null;
  pairingCode: string | null;
  pairingExpiresAt: number | null;
  pairingPending: boolean;
  lastError: string | null;
}
