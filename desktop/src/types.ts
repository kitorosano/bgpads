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
