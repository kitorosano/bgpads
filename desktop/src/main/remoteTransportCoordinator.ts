import type { RemoteClientInfo, RemoteSecurityConfig, RemoteState } from '@bgpads/shared';
import type { PersistedRelayConfig, RelayStatusSnapshot } from '../types';

export interface LocalRemoteTransport {
  updateState: (state: RemoteState) => void;
  getConnectedClients: () => RemoteClientInfo[];
  disconnectClient: (clientId: string) => boolean;
  setSecurityConfig: (config: RemoteSecurityConfig) => void;
  close: () => void;
}

export interface RelayRemoteTransport {
  updateState: (state: RemoteState) => void;
  getConnectedClients: () => RemoteClientInfo[];
  disconnectClient: (clientId: string) => boolean;
  requestPairingCode: () => boolean;
  updateConfig: (config: PersistedRelayConfig) => void;
  getStatus: () => RelayStatusSnapshot;
  close: () => void;
}

interface RemoteTransportCoordinatorOptions {
  localServer: LocalRemoteTransport;
  relayClient: RelayRemoteTransport;
  onClientsChange?: (clients: RemoteClientInfo[]) => void;
}

export const createRemoteTransportCoordinator = ({
  localServer,
  relayClient,
  onClientsChange
}: RemoteTransportCoordinatorOptions) => {
  const getConnectedClients = (): RemoteClientInfo[] => [
    ...localServer.getConnectedClients(),
    ...relayClient.getConnectedClients()
  ];

  const notifyClientsChange = (): void => {
    if (!onClientsChange) return;
    try {
      onClientsChange(getConnectedClients());
    } catch (error) {
      console.error('[RemoteCoordinator] onClientsChange callback failed:', error);
    }
  };

  const updateState = (state: RemoteState): void => {
    localServer.updateState(state);
    relayClient.updateState(state);
  };

  const disconnectClient = (clientId: string): boolean => {
    if (localServer.disconnectClient(clientId)) {
      return true;
    }
    return relayClient.disconnectClient(clientId);
  };

  const setSecurityConfig = (config: RemoteSecurityConfig): void => {
    localServer.setSecurityConfig(config);
  };

  const getRelayStatus = (): RelayStatusSnapshot => relayClient.getStatus();

  const updateRelayConfig = (config: PersistedRelayConfig): void => {
    relayClient.updateConfig(config);
  };

  const requestRelayPairingCode = (): boolean => relayClient.requestPairingCode();

  const close = (): void => {
    relayClient.close();
    localServer.close();
  };

  return {
    getConnectedClients,
    notifyClientsChange,
    updateState,
    disconnectClient,
    setSecurityConfig,
    getRelayStatus,
    updateRelayConfig,
    requestRelayPairingCode,
    close
  };
};
