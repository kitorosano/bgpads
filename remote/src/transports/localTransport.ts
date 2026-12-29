import {
  parseRemoteAuthChallenge,
  parseRemoteAuthResult,
  parseRemoteCommandResponse,
  parseRemoteState,
  REMOTE_CONTROL_PORT,
  REMOTE_DISCONNECT_BY_HOST_CODE,
  serializeRemoteAuthRequest,
  serializeRemoteCommandRequest,
  type RemoteCommandRequest
} from '@bgpads/shared';
import {
  CONNECTION_TIMEOUT_MS,
  PIN_SESSION_STORAGE_PREFIX,
  RECONNECT_BACKOFF_MULTIPLIER,
  RECONNECT_INITIAL_DELAY_MS,
  RECONNECT_MAX_DELAY_MS
} from '../constants';
import type { RemoteTransport, RemoteTransportCallbacks } from './types';

const getPinStorageKey = (host: string): string => `${PIN_SESSION_STORAGE_PREFIX}${host}`;

const readSessionPin = (host: string): string | null => {
  try {
    return sessionStorage.getItem(getPinStorageKey(host));
  } catch {
    return null;
  }
};

const writeSessionPin = (host: string, pin: string): void => {
  try {
    sessionStorage.setItem(getPinStorageKey(host), pin);
  } catch {
    // Ignore storage access errors in restricted browsing contexts.
  }
};

const clearSessionPin = (host: string): void => {
  try {
    sessionStorage.removeItem(getPinStorageKey(host));
  } catch {
    // Ignore storage access errors in restricted browsing contexts.
  }
};

export class LocalTransport implements RemoteTransport {
  private readonly callbacks: RemoteTransportCallbacks;
  private socket: WebSocket | null = null;
  private host: string | null = null;
  private reconnectTimer: number | null = null;
  private connectionTimeout: number | null = null;
  private reconnectAttempt = 0;
  private pendingPin: string | null = null;
  private autoSubmitFailedHost: string | null = null;

  constructor(callbacks: RemoteTransportCallbacks) {
    this.callbacks = callbacks;
  }

  connect(target: string): void {
    const normalizedHost = target.trim();
    if (!normalizedHost) return;

    const isSameHost = this.host === normalizedHost;
    const hasActiveConnection =
      this.socket !== null &&
      (this.socket.readyState === WebSocket.CONNECTING ||
        this.socket.readyState === WebSocket.OPEN);

    // No reiniciar una conexión activa al mismo servidor.
    if (isSameHost && hasActiveConnection) return;

    this.clearReconnectTimer();
    this.closeCurrentSocket('CONNECTION_CLOSED', 'Reconnecting to another host.');

    this.reconnectAttempt = 0;
    this.callbacks.onReconnectAttempt(0);
    this.autoSubmitFailedHost = null;

    this.host = normalizedHost;
    this.openConnection(normalizedHost, false);
  }

  disconnect(): void {
    // Cancelamos cualquier reconexión programada.
    this.clearReconnectTimer();

    // Invalidamos el destino para impedir nuevas reconexiones.
    this.host = null;

    // Cerramos la conexión sin esperar eventos posteriores.
    this.closeCurrentSocket('DISCONNECTED', 'Disconnected from BGPads Desktop.');

    // Reiniciamos el contador de intentos de reconexión.
    this.reconnectAttempt = 0;
    this.callbacks.onReconnectAttempt(0);
    this.autoSubmitFailedHost = null;
    this.pendingPin = null;
    this.callbacks.onAuthPendingChange?.(false);

    this.callbacks.onStatusChange('disconnected');
  }

  sendCommand(request: RemoteCommandRequest): boolean {
    const socket = this.socket;
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      return false;
    }

    try {
      socket.send(serializeRemoteCommandRequest(request));
      return true;
    } catch {
      return false;
    }
  }

  submitPin(pin: string): boolean {
    const normalizedPin = pin.trim();
    if (!normalizedPin) return false;

    const socket = this.socket;
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      return false;
    }

    this.pendingPin = normalizedPin;

    try {
      socket.send(
        serializeRemoteAuthRequest({
          type: 'auth.pin',
          pin: normalizedPin
        })
      );
      return true;
    } catch {
      this.pendingPin = null;
      return false;
    }
  }

  private openConnection(host: string, reconnecting: boolean): void {
    this.clearReconnectTimer();
    this.callbacks.onStatusChange(reconnecting ? 'reconnecting' : 'connecting');

    const socket = new WebSocket(`ws://${host}:${REMOTE_CONTROL_PORT}`);
    this.socket = socket;

    this.connectionTimeout = window.setTimeout(() => {
      if (this.socket !== socket) return;

      this.connectionTimeout = null;

      if (socket.readyState === WebSocket.CONNECTING) {
        console.warn('[Remote] Connection timeout:', host);

        // Cerramos el intento. onclose gestionará la reconexión.
        socket.close();
      }
    }, CONNECTION_TIMEOUT_MS);

    socket.onopen = () => {
      if (this.socket !== socket) return;

      this.clearConnectionTimeout();

      this.reconnectAttempt = 0;
      this.callbacks.onReconnectAttempt(0);
      this.callbacks.onConnected(host);
      this.callbacks.onStatusChange('connected');
    };

    socket.onmessage = (event) => {
      if (this.socket !== socket) return;

      if (typeof event.data !== 'string') {
        console.warn('[Remote] Unexpected message format');
        return;
      }

      const authChallenge = parseRemoteAuthChallenge(event.data);
      if (authChallenge) {
        this.pendingPin = null;
        this.callbacks.onAuthChallenge();

        const currentHost = this.host;
        if (currentHost && this.autoSubmitFailedHost !== currentHost) {
          const cachedPin = readSessionPin(currentHost);
          if (cachedPin && socket.readyState === WebSocket.OPEN) {
            this.pendingPin = cachedPin;
            this.callbacks.onAuthPendingChange?.(true);
            try {
              socket.send(
                serializeRemoteAuthRequest({
                  type: 'auth.pin',
                  pin: cachedPin
                })
              );
            } catch {
              this.pendingPin = null;
              this.callbacks.onAuthPendingChange?.(false);
            }
          }
        }
        return;
      }

      const authResult = parseRemoteAuthResult(event.data);
      if (authResult) {
        const currentHost = this.host;

        if (authResult.success) {
          if (currentHost && this.pendingPin) {
            writeSessionPin(currentHost, this.pendingPin);
          }
          this.autoSubmitFailedHost = null;
          this.pendingPin = null;
        } else {
          if (currentHost) {
            clearSessionPin(currentHost);
            this.autoSubmitFailedHost = currentHost;
          }
          this.pendingPin = null;
        }

        this.callbacks.onAuthResult(authResult);
        return;
      }

      const commandResponse = parseRemoteCommandResponse(event.data);
      if (commandResponse) {
        this.callbacks.onCommandResponse(commandResponse);
        return;
      }

      const state = parseRemoteState(event.data);
      if (!state) {
        console.warn('[Remote] Invalid message received');
        return;
      }

      this.callbacks.onState(state);
    };

    socket.onerror = () => {
      if (this.socket !== socket) return;

      this.callbacks.onTransportError({
        code: 'CONNECTION_CLOSED',
        message: 'Connection error occurred.'
      });
      // onclose handles reconnection.
    };

    socket.onclose = (event) => {
      if (this.socket !== socket) return;

      this.clearConnectionTimeout();
      this.socket = null;

      if (event.code === REMOTE_DISCONNECT_BY_HOST_CODE) {
        this.clearReconnectTimer();
        this.host = null;
        this.reconnectAttempt = 0;
        this.callbacks.onReconnectAttempt(0);
        this.pendingPin = null;
        this.callbacks.onAuthPendingChange?.(false);
        this.callbacks.onTransportError({
          code: 'DISCONNECTED_BY_HOST',
          message: 'Disconnected by BGPads Desktop.'
        });
        this.callbacks.onDisconnectedByHost();
        this.callbacks.onStatusChange('disconnected');
        return;
      }

      this.callbacks.onTransportError({
        code: 'CONNECTION_CLOSED',
        message: 'Connection to desktop was closed.'
      });

      if (this.pendingPin !== null) {
        this.pendingPin = null;
        this.callbacks.onAuthPendingChange?.(false);
      }

      this.callbacks.onStatusChange('reconnecting');

      const delay = this.getReconnectDelay();
      console.log(
        `[Remote] Reconnecting in ${delay}ms (attempt ${this.reconnectAttempt})`
      );

      this.reconnectTimer = window.setTimeout(() => {
        this.reconnectTimer = null;

        const currentHost = this.host;
        if (!currentHost) return;

        this.openConnection(currentHost, true);
      }, delay);
    };
  }

  private getReconnectDelay(): number {
    const attempt = this.reconnectAttempt;
    const delay = Math.min(
      RECONNECT_INITIAL_DELAY_MS * RECONNECT_BACKOFF_MULTIPLIER ** attempt,
      RECONNECT_MAX_DELAY_MS
    );

    this.reconnectAttempt = attempt + 1;
    this.callbacks.onReconnectAttempt(this.reconnectAttempt);

    return delay;
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private clearConnectionTimeout(): void {
    if (this.connectionTimeout !== null) {
      window.clearTimeout(this.connectionTimeout);
      this.connectionTimeout = null;
    }
  }

  private closeCurrentSocket(code: string, message: string): void {
    this.clearConnectionTimeout();

    const socket = this.socket;
    this.socket = null;
    if (!socket) return;

    this.callbacks.onTransportError({ code, message });

    socket.onopen = null;
    socket.onmessage = null;
    socket.onerror = null;
    socket.onclose = null;

    if (socket.readyState === WebSocket.CONNECTING || socket.readyState === WebSocket.OPEN) {
      socket.close();
    }
  }
}
