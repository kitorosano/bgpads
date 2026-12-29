import type {
  RemoteAuthResult,
  RemoteCommandRequest,
  RemoteCommandResponse,
  RemoteState
} from '@bgpads/shared';
import type { ConnectionStatus } from '../types';

export interface RemoteTransportError {
  code: string;
  message: string;
}

export interface RemoteTransportCallbacks {
  onStatusChange: (status: ConnectionStatus) => void;
  onState: (state: RemoteState) => void;
  onCommandResponse: (response: RemoteCommandResponse) => void;
  onAuthChallenge: () => void;
  onAuthResult: (result: RemoteAuthResult) => void;
  onAuthPendingChange?: (pending: boolean) => void;
  onDisconnectedByHost: () => void;
  onTransportError: (error: RemoteTransportError) => void;
  onReconnectAttempt: (attempt: number) => void;
  onConnected: (target: string) => void;
  onDesktopStatusChange?: (online: boolean) => void;
  onSessionRevoked?: (reason?: string) => void;
  onPairingError?: (error: RemoteTransportError) => void;
}

export interface RemoteTransport {
  connect(target: string): void;
  disconnect(): void;
  sendCommand(request: RemoteCommandRequest): boolean;
  submitPin?(pin: string): boolean;
  submitPairingCode?(code: string): boolean;
}
