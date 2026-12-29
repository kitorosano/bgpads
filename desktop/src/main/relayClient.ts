import {
  isWithinRelayPayloadLimit,
  parseRelayToDesktopMessage,
  RELAY_CLOSE_CODES,
  RELAY_HEARTBEAT_INTERVAL_MS,
  RELAY_HEARTBEAT_TIMEOUT_MS,
  RELAY_MAX_PAYLOAD_BYTES,
  serializeRelayDesktopToRelayMessage,
  type RelayDesktopToRelayMessage,
  type RelayToDesktopMessage,
  type RemoteClientInfo,
  type RemoteCommandRequest,
  type RemoteCommandResponse,
  type RemoteState
} from '@bgpads/shared';
import { app } from 'electron';
import { hostname } from 'os';
import WebSocket, { type RawData } from 'ws';
import type {
  PersistedRelayConfig,
  RelayConnectionState,
  RelayStatusSnapshot
} from '../types';

const MAX_USER_AGENT_LENGTH = 200;
const MAX_DESKTOP_NAME_LENGTH = 100;
const WAN_PROGRESS_THROTTLE_MS = 250;
const RELAY_IDLE_TIMEOUT_MS = 5 * 60_000;
const RECONNECT_BASE_DELAY_MS = 1_000;
const RECONNECT_MAX_DELAY_MS = 30_000;
const MAX_TIMEOUT_MS = 2_147_483_647;
const LOCALHOST_HOSTNAMES = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
// eslint-disable-next-line no-control-regex
const CONTROL_CHAR_REGEX = /[\x00-\x1f\x7f]/;

const sanitizeText = (raw: string, maxLength: number): string =>
  raw
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x1f\x7f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);

const sanitizeUserAgent = (raw: string): string => sanitizeText(raw, MAX_USER_AGENT_LENGTH) || 'Unknown';

const getDesktopName = (): string => sanitizeText(hostname(), MAX_DESKTOP_NAME_LENGTH) || 'BGPads Desktop';

const isLocalhost = (host: string): boolean => LOCALHOST_HOSTNAMES.has(host.toLowerCase());

export const isAllowedRelayUrl = (raw: string): boolean => {
  const trimmed = raw.trim();
  if (!trimmed || CONTROL_CHAR_REGEX.test(trimmed)) return false;

  try {
    const parsed = new URL(trimmed);
    if (parsed.username || parsed.password) return false;
    if (parsed.protocol === 'wss:') return true;
    if (parsed.protocol === 'ws:' && isLocalhost(parsed.hostname)) return true;
    return false;
  } catch {
    return false;
  }
};

export const isAllowedRemoteAppUrl = (raw: string): boolean => {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (CONTROL_CHAR_REGEX.test(trimmed)) return false;

  try {
    const parsed = new URL(trimmed);
    if (parsed.username || parsed.password) return false;
    if (parsed.protocol === 'https:') return true;
    if (parsed.protocol === 'http:' && isLocalhost(parsed.hostname)) return true;
    return false;
  } catch {
    return false;
  }
};

const getDiscreteStateKey = (state: RemoteState): string =>
  JSON.stringify({
    tracks: state.tracks,
    playingTrackId: state.playingTrackId,
    loadingTrackIds: state.loadingTrackIds ?? [],
    availableTonalKeys: state.availableTonalKeys,
    fadingOutTrackId: state.fadingOutTrackId,
    fadeOutDuration: state.fadeOutDuration,
    fadeOutStartedAt: state.fadeOutStartedAt,
    bpm: state.bpm,
    metronomePlaying: state.metronomePlaying,
    metronomeVolume: state.metronomeVolume,
    currentBeat: state.currentBeat,
    timeSignature: state.timeSignature,
    beatAccents: state.beatAccents,
    beatAccentLevels: state.beatAccentLevels,
    metronomeSubdivision: state.metronomeSubdivision,
    metronomePulseMode: state.metronomePulseMode,
    metronomeGrouping: state.metronomeGrouping
  });

const rawDataToString = (data: RawData): string => {
  if (typeof data === 'string') return data;
  if (Buffer.isBuffer(data)) return data.toString('utf8');
  if (Array.isArray(data)) return Buffer.concat(data).toString('utf8');
  return Buffer.from(data).toString('utf8');
};

export interface RelayClientOptions {
  initialConfig: PersistedRelayConfig;
  idleTimeoutMs?: number;
  onCommandRequest: (
    request: RemoteCommandRequest,
    sessionId: string
  ) => Promise<RemoteCommandResponse>;
  onClientsChange?: (clients: RemoteClientInfo[]) => void;
  onStatusChange?: (status: RelayStatusSnapshot) => void;
  onAutoDisabled?: () => void;
}

export const createRelayClient = ({
  initialConfig,
  idleTimeoutMs = RELAY_IDLE_TIMEOUT_MS,
  onCommandRequest,
  onClientsChange,
  onStatusChange,
  onAutoDisabled
}: RelayClientOptions) => {
  let config: PersistedRelayConfig = {
    enabled: Boolean(initialConfig.enabled),
    relayUrl: initialConfig.relayUrl.trim(),
    remoteAppUrl: initialConfig.remoteAppUrl.trim(),
    desktopAuthToken: initialConfig.desktopAuthToken.trim()
  };

  let socket: WebSocket | null = null;
  let connectionGeneration = 0;
  let closed = false;
  let authRejected = false;
  let reconnectAttempt = 0;

  let connectionState: RelayConnectionState = config.enabled ? 'connecting' : 'disabled';
  let desktopId: string | null = null;
  let pairingCode: string | null = null;
  let pairingExpiresAt: number | null = null;
  let pairingPending = false;
  let lastError: string | null = null;

  let reconnectTimer: NodeJS.Timeout | null = null;
  let heartbeatIntervalTimer: NodeJS.Timeout | null = null;
  let heartbeatTimeoutTimer: NodeJS.Timeout | null = null;
  let pairingExpiryTimer: NodeJS.Timeout | null = null;
  let throttleTimer: NodeJS.Timeout | null = null;
  let idleTimer: NodeJS.Timeout | null = null;

  let currentState: RemoteState | null = null;
  let lastDiscreteKey: string | null = null;
  let lastSentAt = 0;

  const sessions = new Map<string, RemoteClientInfo>();

  const getConnectedClients = (): RemoteClientInfo[] => Array.from(sessions.values());

  const getStatus = (): RelayStatusSnapshot => ({
    enabled: config.enabled,
    relayUrl: config.relayUrl,
    remoteAppUrl: config.remoteAppUrl,
    hasDesktopAuthToken: config.desktopAuthToken.length > 0,
    connectionState,
    desktopId,
    pairingCode,
    pairingExpiresAt,
    pairingPending,
    lastError
  });

  const emitStatus = (): void => {
    if (!onStatusChange) return;
    try {
      onStatusChange(getStatus());
    } catch (error) {
      console.error('[RelayClient] onStatusChange callback failed:', error);
    }
  };

  const emitClients = (): void => {
    if (!onClientsChange) return;
    try {
      onClientsChange(getConnectedClients());
    } catch (error) {
      console.error('[RelayClient] onClientsChange callback failed:', error);
    }
  };

  const clearTimer = (timer: NodeJS.Timeout | null): null => {
    if (timer) clearTimeout(timer);
    return null;
  };

  const clearHeartbeatTimers = (): void => {
    if (heartbeatIntervalTimer) {
      clearInterval(heartbeatIntervalTimer);
      heartbeatIntervalTimer = null;
    }
    heartbeatTimeoutTimer = clearTimer(heartbeatTimeoutTimer);
  };

  const clearPairingState = (resetPending = true): void => {
    pairingExpiryTimer = clearTimer(pairingExpiryTimer);
    pairingCode = null;
    pairingExpiresAt = null;
    if (resetPending) {
      pairingPending = false;
    }
  };

  const clearSessions = (): void => {
    if (sessions.size === 0) return;
    sessions.clear();
    emitClients();
  };

  const clearStateThrottle = (): void => {
    throttleTimer = clearTimer(throttleTimer);
  };

  const clearIdleTimer = (): void => {
    idleTimer = clearTimer(idleTimer);
  };

  const syncIdleTimer = (): void => {
    const isActive = sessions.size > 0 || pairingPending || pairingCode !== null;
    if (closed || !config.enabled || connectionState !== 'connected' || isActive || idleTimeoutMs <= 0) {
      clearIdleTimer();
      return;
    }

    if (idleTimer) return;

    idleTimer = setTimeout(() => {
      idleTimer = null;
      if (
        closed ||
        !config.enabled ||
        connectionState !== 'connected' ||
        sessions.size > 0 ||
        pairingPending ||
        pairingCode !== null
      ) {
        return;
      }

      console.log('[RelayClient] Auto-disabling relay after inactivity');
      config = { ...config, enabled: false };
      authRejected = false;
      reconnectAttempt = 0;
      teardownSocket();
      desktopId = null;
      clearPairingState();
      clearSessions();
      lastDiscreteKey = null;
      connectionState = 'disabled';
      lastError = null;
      emitStatus();
      try {
        onAutoDisabled?.();
      } catch (error) {
        console.error('[RelayClient] onAutoDisabled callback failed:', error);
      }
    }, idleTimeoutMs);
  };

  const sendMessage = (message: RelayDesktopToRelayMessage): boolean => {
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      return false;
    }

    const serialized = serializeRelayDesktopToRelayMessage(message);
    if (!isWithinRelayPayloadLimit(serialized)) {
      console.warn(`[RelayClient] Dropping oversized outbound message (${message.type})`);
      return false;
    }

    try {
      socket.send(serialized);
      return true;
    } catch (error) {
      console.error('[RelayClient] Failed to send message:', error);
      return false;
    }
  };

  const sendStateNow = (state: RemoteState, sessionId?: string): void => {
    const payload: RelayDesktopToRelayMessage = sessionId
      ? { type: 'relay.state', state, sessionId }
      : { type: 'relay.state', state };

    if (sendMessage(payload)) {
      if (!sessionId) {
        lastSentAt = Date.now();
        lastDiscreteKey = getDiscreteStateKey(state);
      }
    }
  };

  const schedulePairingExpiry = (expiresAt: number): void => {
    pairingExpiryTimer = clearTimer(pairingExpiryTimer);
    const delayMs = Math.max(0, Math.min(expiresAt - Date.now(), MAX_TIMEOUT_MS));
    pairingExpiryTimer = setTimeout(() => {
      pairingExpiryTimer = null;
      if (pairingExpiresAt !== null && Date.now() >= pairingExpiresAt) {
        pairingCode = null;
        pairingExpiresAt = null;
        emitStatus();
        syncIdleTimer();
      }
    }, delayMs);
  };

  const startHeartbeat = (activeSocket: WebSocket, generation: number): void => {
    clearHeartbeatTimers();

    heartbeatIntervalTimer = setInterval(() => {
      if (closed || generation !== connectionGeneration || socket !== activeSocket) {
        clearHeartbeatTimers();
        return;
      }

      if (activeSocket.readyState !== WebSocket.OPEN) {
        return;
      }

      sendMessage({ type: 'relay.ping', ts: Date.now() });

      if (!heartbeatTimeoutTimer) {
        heartbeatTimeoutTimer = setTimeout(() => {
          heartbeatTimeoutTimer = null;
          if (closed || generation !== connectionGeneration || socket !== activeSocket) {
            return;
          }
          console.warn('[RelayClient] Heartbeat timeout; terminating connection');
          activeSocket.terminate();
        }, RELAY_HEARTBEAT_TIMEOUT_MS);
      }
    }, RELAY_HEARTBEAT_INTERVAL_MS);
  };

  const teardownSocket = (): void => {
    connectionGeneration += 1;
    clearHeartbeatTimers();
    reconnectTimer = clearTimer(reconnectTimer);
    clearStateThrottle();
    clearIdleTimer();

    const active = socket;
    socket = null;
    if (active) {
      active.removeAllListeners();
      try {
        if (active.readyState === WebSocket.OPEN || active.readyState === WebSocket.CONNECTING) {
          active.close(1000, 'Client closing');
        } else {
          active.terminate();
        }
      } catch {
        // Ignore close errors during teardown
      }
    }
  };

  const scheduleReconnect = (): void => {
    if (closed || !config.enabled || authRejected) return;
    if (reconnectTimer) return;

    reconnectAttempt += 1;
    const expDelay = Math.min(
      RECONNECT_BASE_DELAY_MS * 2 ** Math.max(0, reconnectAttempt - 1),
      RECONNECT_MAX_DELAY_MS
    );
    const jitterFactor = 0.75 + Math.random() * 0.5;
    const delayMs = Math.round(expDelay * jitterFactor);

    connectionState = 'reconnecting';
    emitStatus();

    console.log(`[RelayClient] Scheduling reconnect attempt #${reconnectAttempt} in ${delayMs}ms`);
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connect();
    }, delayMs);
  };

  const handleCommandRequest = async (sessionId: string, request: RemoteCommandRequest) => {
    let response: RemoteCommandResponse;

    try {
      response = await onCommandRequest(request, sessionId);
    } catch (error) {
      console.error('[RelayClient] Command execution failed:', error);
      response = {
        type: 'command.response',
        requestId: request.requestId,
        success: false,
        error: {
          code: 'COMMAND_FAILED',
          message: 'Failed to execute remote command'
        }
      };
    }

    if (response.requestId !== request.requestId) {
      console.error('[RelayClient] Mismatched response requestId');
      return;
    }

    if (connectionState !== 'connected') {
      return;
    }

    sendMessage({
      type: 'relay.command.response',
      sessionId,
      response
    });
  };

  const handleServerMessage = (
    message: RelayToDesktopMessage,
    activeSocket: WebSocket,
    generation: number
  ): void => {
    switch (message.type) {
      case 'relay.ping':
        sendMessage({ type: 'relay.pong', ts: message.ts });
        return;

      case 'relay.pong':
        heartbeatTimeoutTimer = clearTimer(heartbeatTimeoutTimer);
        return;

      case 'relay.desktop.auth.ok':
        desktopId = message.desktopId;
        connectionState = 'connected';
        lastError = null;
        reconnectAttempt = 0;
        lastDiscreteKey = null;
        startHeartbeat(activeSocket, generation);
        console.log('[RelayClient] Authenticated with relay server');
        emitStatus();
        syncIdleTimer();
        return;

      case 'relay.desktop.auth.error':
        authRejected = true;
        desktopId = null;
        clearPairingState();
        clearSessions();
        clearStateThrottle();
        lastDiscreteKey = null;
        connectionState = 'error';
        lastError = message.error.message;
        console.warn(`[RelayClient] Authentication rejected (${message.error.code})`);
        emitStatus();
        activeSocket.close(1000, 'Authentication rejected');
        return;

      case 'relay.pair.code': {
        pairingCode = message.code;
        pairingExpiresAt = message.expiresAt;
        pairingPending = false;
        lastError = null;
        schedulePairingExpiry(message.expiresAt);
        const ttlSec = Math.max(0, Math.round((message.expiresAt - Date.now()) / 1000));
        console.log(`[RelayClient] Pairing code issued (expires in ${ttlSec}s)`);
        emitStatus();
        syncIdleTimer();
        return;
      }

      case 'relay.pair.error':
        pairingPending = false;
        lastError = message.error.message;
        console.warn(`[RelayClient] Pairing error (${message.error.code})`);
        emitStatus();
        syncIdleTimer();
        return;

      case 'relay.session.connected': {
        const clientInfo: RemoteClientInfo = {
          id: message.sessionId,
          address: 'Relay (WSS)',
          userAgent: sanitizeUserAgent(message.userAgent),
          connectedAt: message.connectedAt,
          authenticated: true,
          transport: 'relay'
        };
        sessions.set(message.sessionId, clientInfo);
        console.log('[RelayClient] Mobile session connected');
        syncIdleTimer();
        emitClients();
        if (currentState) {
          sendStateNow(currentState, message.sessionId);
        }
        return;
      }

      case 'relay.session.disconnected':
        if (sessions.delete(message.sessionId)) {
          console.log('[RelayClient] Mobile session disconnected');
          emitClients();
          syncIdleTimer();
        }
        return;

      case 'relay.command.request':
        void handleCommandRequest(message.sessionId, message.request);
        return;

      case 'relay.error':
        lastError = message.error.message;
        console.warn(`[RelayClient] Relay error (${message.error.code}): ${message.error.message}`);
        emitStatus();
        return;
    }
  };

  const connect = (): void => {
    if (closed) return;

    if (!config.enabled) {
      teardownSocket();
      desktopId = null;
      clearPairingState();
      clearSessions();
      lastDiscreteKey = null;
      connectionState = 'disabled';
      lastError = null;
      emitStatus();
      return;
    }

    if (!isAllowedRelayUrl(config.relayUrl)) {
      teardownSocket();
      desktopId = null;
      clearPairingState();
      clearSessions();
      lastDiscreteKey = null;
      connectionState = 'error';
      lastError = 'Invalid relay URL. Use wss:// (or ws://localhost in development).';
      emitStatus();
      return;
    }

    teardownSocket();
    const generation = connectionGeneration;

    connectionState = reconnectAttempt > 0 ? 'reconnecting' : 'connecting';
    desktopId = null;
    clearPairingState();
    lastDiscreteKey = null;
    emitStatus();

    let nextSocket: WebSocket;
    try {
      nextSocket = new WebSocket(config.relayUrl, {
        maxPayload: RELAY_MAX_PAYLOAD_BYTES
      });
    } catch (error) {
      console.error('[RelayClient] Failed to create WebSocket:', error);
      connectionState = 'error';
      lastError = error instanceof Error ? error.message : 'Failed to open relay connection';
      emitStatus();
      scheduleReconnect();
      return;
    }

    socket = nextSocket;

    nextSocket.on('open', () => {
      if (closed || generation !== connectionGeneration || socket !== nextSocket) return;

      connectionState = 'authenticating';
      emitStatus();

      const authMessage: RelayDesktopToRelayMessage = {
        type: 'relay.desktop.auth',
        ...(config.desktopAuthToken ? { token: config.desktopAuthToken } : {}),
        desktopName: getDesktopName(),
        version: app.getVersion()
      };
      sendMessage(authMessage);
    });

    nextSocket.on('message', (data: RawData) => {
      if (closed || generation !== connectionGeneration || socket !== nextSocket) return;

      const parsed = parseRelayToDesktopMessage(rawDataToString(data));
      if (!parsed) {
        console.warn('[RelayClient] Ignored invalid message from relay');
        return;
      }

      handleServerMessage(parsed, nextSocket, generation);
    });

    nextSocket.on('error', (error: Error) => {
      if (closed || generation !== connectionGeneration || socket !== nextSocket) return;

      lastError = error.message || 'Relay connection error';
      console.warn(`[RelayClient] Socket error: ${lastError}`);
      emitStatus();
    });

    nextSocket.on('close', (code: number) => {
      if (closed || generation !== connectionGeneration || socket !== nextSocket) return;

      clearHeartbeatTimers();
      clearStateThrottle();
      socket = null;
      desktopId = null;
      clearPairingState();
      clearSessions();
      lastDiscreteKey = null;

      if (code === RELAY_CLOSE_CODES.AUTH_FAILED) {
        authRejected = true;
        connectionState = 'error';
        lastError = lastError ?? 'Relay authentication failed';
        console.warn('[RelayClient] Closed with AUTH_FAILED');
        emitStatus();
        return;
      }

      console.log(`[RelayClient] Connection closed (code ${code})`);

      if (authRejected) {
        connectionState = 'error';
        emitStatus();
        return;
      }

      if (!config.enabled) {
        connectionState = 'disabled';
        emitStatus();
        return;
      }

      scheduleReconnect();
    });
  };

  const updateState = (state: RemoteState): void => {
    currentState = state;

    if (connectionState !== 'connected' || sessions.size === 0) {
      lastDiscreteKey = null;
      clearStateThrottle();
      return;
    }

    const discreteKey = getDiscreteStateKey(state);
    if (discreteKey !== lastDiscreteKey) {
      clearStateThrottle();
      sendStateNow(state);
      return;
    }

    const elapsed = Date.now() - lastSentAt;
    if (elapsed >= WAN_PROGRESS_THROTTLE_MS) {
      clearStateThrottle();
      sendStateNow(state);
      return;
    }

    if (!throttleTimer) {
      const waitMs = Math.max(0, WAN_PROGRESS_THROTTLE_MS - elapsed);
      throttleTimer = setTimeout(() => {
        throttleTimer = null;
        if (
          closed ||
          connectionState !== 'connected' ||
          sessions.size === 0 ||
          !currentState
        ) {
          return;
        }
        sendStateNow(currentState);
      }, waitMs);
    }
  };

  const disconnectClient = (sessionId: string): boolean => {
    if (!sessions.has(sessionId)) return false;

    if (connectionState === 'connected') {
      sendMessage({
        type: 'relay.session.revoke',
        sessionId
      });
    }

    sessions.delete(sessionId);
    emitClients();
    syncIdleTimer();
    return true;
  };

  const requestPairingCode = (): boolean => {
    if (!config.enabled || connectionState !== 'connected' || !socket || socket.readyState !== WebSocket.OPEN) {
      lastError = 'Relay is not connected yet';
      emitStatus();
      return false;
    }

    pairingPending = true;
    lastError = null;
    syncIdleTimer();
    emitStatus();

    const sent = sendMessage({ type: 'relay.pair.request' });
    if (!sent) {
      pairingPending = false;
      lastError = 'Failed to request pairing code from relay';
      emitStatus();
      syncIdleTimer();
      return false;
    }

    return true;
  };

  const updateConfig = (nextConfig: PersistedRelayConfig): void => {
    const normalized: PersistedRelayConfig = {
      enabled: Boolean(nextConfig.enabled),
      relayUrl: nextConfig.relayUrl.trim(),
      remoteAppUrl: nextConfig.remoteAppUrl.trim(),
      desktopAuthToken: nextConfig.desktopAuthToken.trim()
    };

    const connectionParamsChanged =
      normalized.enabled !== config.enabled ||
      normalized.relayUrl !== config.relayUrl ||
      normalized.desktopAuthToken !== config.desktopAuthToken;

    config = normalized;

    if (!config.enabled) {
      authRejected = false;
      reconnectAttempt = 0;
      teardownSocket();
      desktopId = null;
      clearPairingState();
      clearSessions();
      lastDiscreteKey = null;
      connectionState = 'disabled';
      lastError = null;
      emitStatus();
      return;
    }

    if (connectionParamsChanged || authRejected || !socket) {
      authRejected = false;
      reconnectAttempt = 0;
      lastError = null;
      connect();
      return;
    }

    emitStatus();
  };

  const close = (): void => {
    closed = true;
    teardownSocket();
    clearPairingState();
    sessions.clear();
    lastDiscreteKey = null;
    desktopId = null;
    connectionState = 'disabled';
  };

  if (config.enabled) {
    connect();
  }

  return {
    updateState,
    getConnectedClients,
    disconnectClient,
    requestPairingCode,
    updateConfig,
    getStatus,
    close
  };
};
