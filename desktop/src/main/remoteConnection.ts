import { REMOTE_CONTROL_PORT } from '@bgpads/shared';
import { hostname } from 'os';
import type { RemoteConnectionOptions } from '../types';
import { getPreferredLanAddress, getPreferredTailscaleAddress } from './network';

const getMdnsHostname = (): string => {
  const cleanHost = hostname()
    .trim()
    .replace(/\.local\.?$/i, '');
  return `${cleanHost}.local`;
};

const buildHttpUrl = (host: string, port: number): string => {
  return `http://${host}:${port}`;
};

export const getRemoteConnectionOptions = (): RemoteConnectionOptions => {
  const mdnsHostname = getMdnsHostname();
  const lanAddress = getPreferredLanAddress();
  const tailscaleAddress = getPreferredTailscaleAddress();

  return {
    port: REMOTE_CONTROL_PORT,
    hostname: mdnsHostname,
    wifi: lanAddress
      ? {
          ip: lanAddress.address,
          interfaceName: lanAddress.name,
          ipUrl: buildHttpUrl(lanAddress.address, REMOTE_CONTROL_PORT),
          mdnsUrl: buildHttpUrl(mdnsHostname, REMOTE_CONTROL_PORT)
        }
      : null,
    tailscale: tailscaleAddress
      ? {
          ip: tailscaleAddress.address,
          interfaceName: tailscaleAddress.name,
          ipUrl: buildHttpUrl(tailscaleAddress.address, REMOTE_CONTROL_PORT)
        }
      : null
  };
};
