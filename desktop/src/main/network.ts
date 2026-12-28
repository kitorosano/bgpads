import { networkInterfaces } from 'os';

export interface NetworkAddress {
  name: string;
  address: string;
}

const parseIpv4Octets = (address: string): [number, number, number, number] | null => {
  const parts = address.split('.');
  if (parts.length !== 4) return null;

  const octets = parts.map((part) => {
    if (!/^\d+$/.test(part)) return Number.NaN;
    return Number(part);
  });

  if (octets.some((octet) => Number.isNaN(octet) || octet < 0 || octet > 255)) {
    return null;
  }

  return octets as [number, number, number, number];
};

export const getLanAddresses = (): NetworkAddress[] => {
  const interfaces = networkInterfaces();
  const addresses: NetworkAddress[] = [];

  for (const [name, networkInterface] of Object.entries(interfaces)) {
    if (!networkInterface) continue;

    for (const info of networkInterface) {
      if (info.family !== 'IPv4' || info.internal) continue;

      addresses.push({
        name,
        address: info.address
      });
    }
  }

  return addresses;
};

/**
 * RFC 6598 Carrier-Grade NAT range (100.64.0.0/10), used by Tailscale.
 * Must check IP range in addition to interface name because macOS uses `utun*`.
 */
export const isTailscaleAddress = (address: string): boolean => {
  const octets = parseIpv4Octets(address);
  if (!octets) return false;

  const [a, b] = octets;
  return a === 100 && b >= 64 && b <= 127;
};

export const isPrivateLanAddress = (address: string): boolean => {
  if (isTailscaleAddress(address)) return false;

  const octets = parseIpv4Octets(address);
  if (!octets) return false;

  const [a, b] = octets;
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
};

const isTailscaleInterfaceName = (name: string): boolean => {
  return /tailscale/i.test(name) || /(?:^|[\s_-])ts\d*(?:$|[\s_-])/i.test(name);
};

const isMacOsTunnelInterface = (name: string): boolean => {
  return /^utun\d*$/i.test(name);
};

const isNonTailscaleVirtualInterface = (name: string): boolean => {
  const normalized = name.toLowerCase();

  return (
    normalized.includes('wsl') ||
    normalized.includes('vethernet') ||
    normalized.includes('virtualbox') ||
    normalized.includes('vbox') ||
    normalized.includes('vmware') ||
    normalized.includes('hyper-v') ||
    normalized.includes('docker') ||
    normalized.includes('npcap') ||
    normalized.includes('loopback') ||
    normalized.startsWith('br-') ||
    normalized.startsWith('veth')
  );
};

const isVirtualLanExcludedInterface = (name: string): boolean => {
  const normalized = name.toLowerCase();

  return (
    isNonTailscaleVirtualInterface(name) ||
    isTailscaleInterfaceName(name) ||
    isMacOsTunnelInterface(name) ||
    normalized.includes('zerotier') ||
    normalized.includes('hamachi') ||
    normalized.includes('wireguard') ||
    normalized.includes('nordlynx') ||
    /^wg\d*$/i.test(name)
  );
};

const getLanInterfacePriority = (name: string): number => {
  const normalized = name.toLowerCase();

  if (
    normalized.includes('wi-fi') ||
    normalized.includes('wifi') ||
    normalized.includes('wlan') ||
    normalized.includes('wireless') ||
    normalized.includes('airport') ||
    /^wlp/i.test(name) ||
    normalized === 'en0'
  ) {
    return 3;
  }

  if (
    normalized.includes('ethernet') ||
    /^eth\d*$/i.test(name) ||
    /^enp/i.test(name) ||
    /^eno/i.test(name) ||
    /^en\d+$/i.test(name)
  ) {
    return 2;
  }

  return 1;
};

const getTailscaleInterfacePriority = (name: string): number => {
  if (isTailscaleInterfaceName(name)) return 3;
  if (isMacOsTunnelInterface(name)) return 2;
  return 1;
};

export const getPreferredLanAddress = (): NetworkAddress | null => {
  const candidates = getLanAddresses().filter(
    ({ name, address }) => isPrivateLanAddress(address) && !isVirtualLanExcludedInterface(name)
  );

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => getLanInterfacePriority(b.name) - getLanInterfacePriority(a.name));
  return candidates[0];
};

export const getPreferredTailscaleAddress = (): NetworkAddress | null => {
  const candidates = getLanAddresses().filter(
    ({ name, address }) => isTailscaleAddress(address) && !isNonTailscaleVirtualInterface(name)
  );

  if (candidates.length === 0) return null;

  candidates.sort(
    (a, b) => getTailscaleInterfacePriority(b.name) - getTailscaleInterfacePriority(a.name)
  );
  return candidates[0];
};
