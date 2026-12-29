import {
  isValidRelayPairingCode,
  parseRelayToMobileMessage,
  RELAY_CLOSE_CODES,
  serializeRelayMobileToRelayMessage,
  type RemoteCommandRequest
} from '@bgpads/shared';
import {
  CONNECTION_TIMEOUT_MS,
  RECONNECT_BACKOFF_MULTIPLIER,
  RECONNECT_INITIAL_DELAY_MS,
  RECONNECT_MAX_DELAY_MS
} from '../constants';
import { normalizePairingCode, normalizeRelayUrl } from '../utils/relayUtils';
import type { RemoteTransport, RemoteTransportCallbacks, RemoteTransportError } from './types';

const FATAL_RELAY_ERROR_CODES = new Set([
  'SESSION_REVOKED',
  'SESSION_EXPIRED',
  'SESSION_NOT_FOUND',
  'INVALID_SESSION',
  'AUTH_FAILED',
  'PAIRING_CODE_EXPIRED',
  'PAIRING_CODE_INVALID',
  'PAIRING_CODE_USED',
  'INVALID_PAIRING_CODE'
]);

const RECONNECT_JITTER_MS = 400;

export class RelayTransport implements RemoteTransport {
  private readonly callbacks: RemoteTransportCallbacks;
  private socket: WebSocket | null = null;
  private relayUrl: string | null = null;
  private sessionId: string | null = null;
  private sessionToken: string | null = null;
  private pendingPairingCode: string | null = null;
  private reconnectTimer: number | null = null;
  private connectionTimeout: number | null = null;
  private reconnectAttempt = 0;
  private stopReconnecting = false;

  constructor(callbacks: RemoteTransportCallbacks) {
    this.callbacks = callbacks;
  }

  connect(target: string): void {
    const normalized = normalizeRelayUrl(target);
    if (!normalized.ok) {
      const code =
        normalized.errorKey === 'errorRelayRequiresWss'
          ? 'RELAY_REQUIRES_WSS'
          : 'INVALID_RELAY_URL';
      const message =
        code === 'RELAY_REQUIRES_WSS'
          ? 'Relay server URL must use wss://.'
          : 'Invalid relay server URL.';
      this.callbacks.onTransportError({ code, message });
      this.callbacks.onStatusChange('disconnected');
      return;
    }

    const nextUrl = normalized.url;
    const isSameUrl = this.relayUrl === nextUrl;
    const hasActiveSocket =
      this.socket !== null &&
      (this.socket.readyState === WebSocket.CONNECTING ||
        this.socket.readyState === WebSocket.OPEN);

    if (isSameUrl && hasActiveSocket) return;

    this.clearReconnectTimer();
    this.closeCurrentSocket(null);

    if (!isSameUrl) {
      this.clearSession();
    }

    this.stopReconnecting = false;
    this.reconnectAttempt = 0;
    this.callbacks.onReconnectAttempt(0);
    this.relayUrl = nextUrl;

    this.openConnection(nextUrl, false);
  }

  submitPairingCode(code: string): boolean {
    const normalized = normalizePairingCode(code);
    if (!isValidRelayPairingCode(normalized)) {
      this.pendingPairingCode = null;
      this.callbacks.onPairingError?.({
        code: 'INVALID_PAIRING_CODE',
        message: 'Pairing code must be 8 valid characters.'
      });
      return false;
    }

    const socket = this.socket;
    if (socket && socket.readyState === WebSocket.OPEN) {
      this.pendingPairingCode = null;
      return this.sendPairClaim(socket, normalized);
    }

    this.pendingPairingCode = normalized;
    return socket !== null && socket.readyState === WebSocket.CONNECTING;
  }

  disconnect(): void {
    this.stopReconnecting = true;
    this.clearReconnectTimer();
    this.relayUrl = null;
    this.pendingPairingCode = null;
    this.clearSession();

    this.closeCurrentSocket({
      code: 'DISCONNECTED',
      message: 'Disconnected from relay server.'
    });

    this.reconnectAttempt = 0;
    this.callbacks.onReconnectAttempt(0);
    this.callbacks.onStatusChange('disconnected');
  }

  sendCommand(request: RemoteCommandRequest): boolean {
    const socket = this.socket;
    if (!socket || socket.readyState !== WebSocket.OPEN || !this.sessionId) {
      return false;
    }

    try {
      socket.send(
        serializeRelayMobileToRelayMessage({
          type: 'relay.command.request',
          request
        })
      );
      return true;
    } catch {
      return false;
    }
  }

  private openConnection(relayUrl: string, reconnecting: boolean): void {
    this.clearReconnectTimer();
    this.callbacks.onStatusChange(reconnecting ? 'reconnecting' : 'connecting');

    let socket: WebSocket;
    try {
      socket = new WebSocket(relayUrl);
    } catch {
      this.stopReconnecting = true;
      this.callbacks.onTransportError({
        code: 'INVALID_RELAY_URL',
        message: 'Could not open relay WebSocket connection.'
      });
      this.callbacks.onStatusChange('disconnected');
      return;
    }

    this.socket = socket;

    this.connectionTimeout = window.setTimeout(() => {
      if (this.socket !== socket) return;

      this.connectionTimeout = null;
      if (socket.readyState === WebSocket.CONNECTING) {
        console.warn('[Remote/Relay] Connection timeout');
        socket.close();
      }
    }, CONNECTION_TIMEOUT_MS);

    socket.onopen = () => {
      if (this.socket !== socket) return;

      this.clearConnectionTimeout();
      this.reconnectAttempt = 0;
      this.callbacks.onReconnectAttempt(0);

      if (this.sessionId && this.sessionToken) {
        this.sendSessionResume(socket, this.sessionId, this.sessionToken);
        return;
      }

      if (this.pendingPairingCode) {
        const code = this.pendingPairingCode;
        this.pendingPairingCode = null;
        this.sendPairClaim(socket, code);
      }
    };

    socket.onmessage = (event) => {
      if (this.socket !== socket) return;

      if (typeof event.data !== 'string') {
        console.warn('[Remote/Relay] Unexpected message format');
        return;
      }

      const message = parseRelayToMobileMessage(event.data);
      if (!message) {
        console.warn('[Remote/Relay] Invalid message received');
        return;
      }

      switch (message.type) {
        case 'relay.ping':
          this.sendPong(socket, message.ts);
          break;

        case 'relay.pong':
          break;

        case 'relay.pair.ok':
          this.sessionId = message.sessionId;
          this.sessionToken = message.sessionToken;
          this.pendingPairingCode = null;
          this.callbacks.onDesktopStatusChange?.(true);
          this.callbacks.onConnected(message.desktopName || relayUrl);
          this.callbacks.onStatusChange('connected');
          break;

        case 'relay.pair.error':
          this.stopReconnecting = true;
          this.pendingPairingCode = null;
          this.clearSession();
          this.callbacks.onPairingError?.(message.error);
          this.callbacks.onTransportError(message.error);
          this.closeCurrentSocket(null);
          this.callbacks.onStatusChange('disconnected');
          break;

        case 'relay.session.resumed':
          this.reconnectAttempt = 0;
          this.callbacks.onReconnectAttempt(0);
          this.callbacks.onConnected(message.desktopName || relayUrl);
          this.callbacks.onStatusChange('connected');
          break;

        case 'relay.session.revoked':
          this.stopReconnecting = true;
          this.pendingPairingCode = null;
          this.clearSession();
          this.callbacks.onTransportError({
            code: 'SESSION_REVOKED',
            message: message.reason ?? 'Session revoked by desktop.'
          });
          this.callbacks.onSessionRevoked?.(message.reason);
          this.callbacks.onDisconnectedByHost();
          this.closeCurrentSocket(null);
          this.callbacks.onStatusChange('disconnected');
          break;

        case 'relay.desktop.status':
          this.callbacks.onDesktopStatusChange?.(message.online);
          break;

        case 'relay.state':
          this.callbacks.onState(message.state);
          break;

        case 'relay.command.response':
          this.callbacks.onCommandResponse(message.response);
          break;

        case 'relay.error':
          this.callbacks.onTransportError(message.error);
          if (FATAL_RELAY_ERROR_CODES.has(message.error.code)) {
            this.stopReconnecting = true;
            this.pendingPairingCode = null;
            this.clearSession();
            this.callbacks.onPairingError?.(message.error);
            this.closeCurrentSocket(null);
            this.callbacks.onStatusChange('disconnected');
          }
          break;
      }
    };

    socket.onerror = () => {
      if (this.socket !== socket) return;

      this.callbacks.onTransportError({
        code: 'CONNECTION_CLOSED',
        message: 'Relay connection error occurred.'
      });
    };

    socket.onclose = (event) => {
      if (this.socket !== socket) return;

      this.clearConnectionTimeout();
      this.socket = null;

      if (this.stopReconnecting || !this.relayUrl) {
        return;
      }

      if (event.code === RELAY_CLOSE_CODES.SESSION_REVOKED) {
        this.stopReconnecting = true;
        this.pendingPairingCode = null;
        this.clearSession();
        this.callbacks.onTransportError({
          code: 'SESSION_REVOKED',
          message: 'Session revoked by desktop.'
        });
        this.callbacks.onSessionRevoked?.();
        this.callbacks.onDisconnectedByHost();
        this.callbacks.onStatusChange('disconnected');
        return;
      }

      if (event.code === RELAY_CLOSE_CODES.AUTH_FAILED) {
        this.stopReconnecting = true;
        this.pendingPairingCode = null;
        this.clearSession();
        const error: RemoteTransportError = {
          code: 'AUTH_FAILED',
          message: 'Relay authentication failed.'
        };
        this.callbacks.onPairingError?.(error);
        this.callbacks.onTransportError(error);
        this.callbacks.onStatusChange('disconnected');
        return;
      }

      if (event.code === RELAY_CLOSE_CODES.PROTOCOL_ERROR) {
        this.stopReconnecting = true;
        this.pendingPairingCode = null;
        this.clearSession();
        this.callbacks.onTransportError({
          code: 'PROTOCOL_ERROR',
          message: 'Relay protocol error.'
        });
        this.callbacks.onStatusChange('disconnected');
        return;
      }

      const isRateLimitedClose = event.code === RELAY_CLOSE_CODES.RATE_LIMITED;
      if (isRateLimitedClose) {
        const error: RemoteTransportError = {
          code: 'RATE_LIMITED',
          message: 'Rate limit exceeded.'
        };
        this.callbacks.onTransportError(error);
        if (!this.sessionId || !this.sessionToken) {
          this.stopReconnecting = true;
          this.pendingPairingCode = null;
          this.callbacks.onPairingError?.(error);
          this.callbacks.onStatusChange('disconnected');
          return;
        }
      }

      if (!this.sessionId || !this.sessionToken) {
        this.stopReconnecting = true;
        this.pendingPairingCode = null;
        const error: RemoteTransportError = {
          code: 'CONNECTION_CLOSED',
          message: 'Could not connect to relay server.'
        };
        this.callbacks.onPairingError?.(error);
        this.callbacks.onTransportError(error);
        this.callbacks.onStatusChange('disconnected');
        return;
      }

      if (!isRateLimitedClose) {
        this.callbacks.onTransportError({
          code: 'CONNECTION_CLOSED',
          message: 'Connection to relay server was closed.'
        });
      }
      this.callbacks.onStatusChange('reconnecting');

      const delay = this.getReconnectDelay();
      console.log(
        `[Remote/Relay] Reconnecting in ${delay}ms (attempt ${this.reconnectAttempt})`
      );

      this.reconnectTimer = window.setTimeout(() => {
        this.reconnectTimer = null;

        const currentUrl = this.relayUrl;
        if (!currentUrl || this.stopReconnecting || !this.sessionId || !this.sessionToken) {
          return;
        }

        this.openConnection(currentUrl, true);
      }, delay);
    };
  }

  private sendPairClaim(socket: WebSocket, code: string): boolean {
    try {
      socket.send(
        serializeRelayMobileToRelayMessage({
          type: 'relay.pair.claim',
          code
        })
      );
      return true;
    } catch {
      this.callbacks.onPairingError?.({
        code: 'SEND_FAILED',
        message: 'Failed to send pairing code.'
      });
      return false;
    }
  }

  private sendSessionResume(socket: WebSocket, sessionId: string, sessionToken: string): void {
    try {
      socket.send(
        serializeRelayMobileToRelayMessage({
          type: 'relay.session.resume',
          sessionId,
          sessionToken
        })
      );
    } catch {
      socket.close();
    }
  }

  private sendPong(socket: WebSocket, ts: number): void {
    if (socket.readyState !== WebSocket.OPEN) return;

    try {
      socket.send(
        serializeRelayMobileToRelayMessage({
          type: 'relay.pong',
          ts
        })
      );
    } catch {
      // Ignore transient send failure; close handler will manage reconnection.
    }
  }

  private clearSession(): void {
    this.sessionId = null;
    this.sessionToken = null;
  }

  private getReconnectDelay(): number {
    const attempt = this.reconnectAttempt;
    const baseDelay = Math.min(
      RECONNECT_INITIAL_DELAY_MS * RECONNECT_BACKOFF_MULTIPLIER ** attempt,
      RECONNECT_MAX_DELAY_MS
    );
    const jitter = Math.floor(Math.random() * RECONNECT_JITTER_MS);

    this.reconnectAttempt = attempt + 1;
    this.callbacks.onReconnectAttempt(this.reconnectAttempt);

    return baseDelay + jitter;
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

  private closeCurrentSocket(error: RemoteTransportError | null): void {
    this.clearConnectionTimeout();

    const socket = this.socket;
    this.socket = null;
    if (!socket) return;

    if (error) {
      this.callbacks.onTransportError(error);
    }

    socket.onopen = null;
    socket.onmessage = null;
    socket.onerror = null;
    socket.onclose = null;

    if (socket.readyState === WebSocket.CONNECTING || socket.readyState === WebSocket.OPEN) {
      socket.close();
    }
  }
}
