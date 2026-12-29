import {
  parseRemoteAuthChallenge,
  parseRemoteAuthResult,
  parseRemoteCommandResponse,
  parseRemoteState,
  REMOTE_CONTROL_PORT,
  REMOTE_DISCONNECT_BY_HOST_CODE,
  serializeRemoteAuthRequest,
  serializeRemoteCommandRequest,
  type RemoteCommand,
  type RemoteCommandRequest,
  type RemoteState
} from '@bgpads/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  COMMAND_TIMEOUT_MS,
  CONNECTION_TIMEOUT_MS,
  LAST_HOST_STORAGE_KEY,
  PIN_SESSION_STORAGE_PREFIX,
  RECONNECT_BACKOFF_MULTIPLIER,
  RECONNECT_INITIAL_DELAY_MS,
  RECONNECT_MAX_DELAY_MS
} from '../constants';
import type { ConnectionStatus, RemoteCommandResult, SendRemoteCommand } from '../types';
import { getCommandErrorMessage } from '../utils/commandErrors';
import { createRequestId } from '../utils/requestId';
import { useI18n } from './useI18n';

interface PendingCommand {
  timeoutId: number;
  resolve: (result: RemoteCommandResult) => void;
}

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

export const useRemoteConnection = () => {
  const { t } = useI18n();

  const socketRef = useRef<WebSocket | null>(null);
  const pendingCommandsRef = useRef<Map<string, PendingCommand>>(new Map());

  const hostRef = useRef<string | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const connectionTimeoutRef = useRef<number | null>(null);
  const reconnectAttemptRef = useRef(0);
  const pendingPinRef = useRef<string | null>(null);
  const autoSubmitFailedHostRef = useRef<string | null>(null);

  const [status, setStatus] = useState<ConnectionStatus>('disconnected');
  const [remoteState, setRemoteState] = useState<RemoteState | null>(null);
  const [lastHost, setLastHost] = useState<string>(() => {
    return localStorage.getItem(LAST_HOST_STORAGE_KEY) ?? '';
  });
  const [activeHost, setActiveHost] = useState<string | null>(null);
  const [reconnectAttempt, setReconnectAttempt] = useState(0);
  const [authRequired, setAuthRequired] = useState(false);
  const [authPending, setAuthPending] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [disconnectedByHost, setDisconnectedByHost] = useState(false);

  const resetAuthState = useCallback(() => {
    pendingPinRef.current = null;
    setAuthRequired(false);
    setAuthPending(false);
    setAuthError(null);
  }, []);

  const getReconnectDelay = useCallback((): number => {
    const attempt = reconnectAttemptRef.current;

    const delay = Math.min(
      RECONNECT_INITIAL_DELAY_MS * RECONNECT_BACKOFF_MULTIPLIER ** attempt,
      RECONNECT_MAX_DELAY_MS
    );

    const nextAttempt = attempt + 1;
    reconnectAttemptRef.current = nextAttempt;
    setReconnectAttempt(nextAttempt);

    return delay;
  }, []);

  const clearReconnectTimer = useCallback(() => {
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
  }, []);

  const clearConnectionTimeout = useCallback(() => {
    if (connectionTimeoutRef.current !== null) {
      window.clearTimeout(connectionTimeoutRef.current);
      connectionTimeoutRef.current = null;
    }
  }, []);

  const settleAllPendingCommands = useCallback((code: string, message: string) => {
    const pending = pendingCommandsRef.current;
    if (pending.size === 0) return;

    const entries = Array.from(pending.values());
    pending.clear();

    for (const entry of entries) {
      window.clearTimeout(entry.timeoutId);
      entry.resolve({ ok: false, code, message });
    }
  }, []);

  const closeCurrentSocket = useCallback(
    (code = 'CONNECTION_CLOSED', message = 'Connection to desktop was closed.') => {
      clearConnectionTimeout();
      settleAllPendingCommands(code, message);

      const socket = socketRef.current;
      socketRef.current = null;
      if (!socket) return;

      socket.onopen = null;
      socket.onmessage = null;
      socket.onerror = null;
      socket.onclose = null;

      if (socket.readyState === WebSocket.CONNECTING || socket.readyState === WebSocket.OPEN) {
        socket.close();
      }
    },
    [clearConnectionTimeout, settleAllPendingCommands]
  );

  const openConnectionRef = useRef<(host: string, reconnecting?: boolean) => void>(() => {});

  const openConnection = useCallback(
    (host: string, reconnecting = false) => {
      clearReconnectTimer();

      setActiveHost(host);
      setStatus(reconnecting ? 'reconnecting' : 'connecting');

      const socket = new WebSocket(`ws://${host}:${REMOTE_CONTROL_PORT}`);
      socketRef.current = socket;

      connectionTimeoutRef.current = window.setTimeout(() => {
        if (socketRef.current !== socket) return;

        connectionTimeoutRef.current = null;

        if (socket.readyState === WebSocket.CONNECTING) {
          console.warn('[Remote] Connection timeout:', host);

          // Cerramos el intento. onclose gestionará la reconexión.
          socket.close();
        }
      }, CONNECTION_TIMEOUT_MS);

      socket.onopen = () => {
        if (socketRef.current !== socket) return;

        clearConnectionTimeout();

        reconnectAttemptRef.current = 0;
        setReconnectAttempt(0);

        localStorage.setItem(LAST_HOST_STORAGE_KEY, host);
        setLastHost(host);
        setActiveHost(host);
        setDisconnectedByHost(false);
        setStatus('connected');
      };

      socket.onmessage = (event) => {
        if (socketRef.current !== socket) return;

        if (typeof event.data !== 'string') {
          console.warn('[Remote] Unexpected message format');
          return;
        }

        const authChallenge = parseRemoteAuthChallenge(event.data);
        if (authChallenge) {
          setAuthRequired(true);
          setRemoteState(null);
          setAuthPending(false);
          setAuthError(null);
          pendingPinRef.current = null;
          settleAllPendingCommands('UNAUTHORIZED', 'PIN authentication required.');

          const currentHost = hostRef.current;
          if (currentHost && autoSubmitFailedHostRef.current !== currentHost) {
            const cachedPin = readSessionPin(currentHost);
            if (cachedPin && socket.readyState === WebSocket.OPEN) {
              pendingPinRef.current = cachedPin;
              setAuthPending(true);
              try {
                socket.send(
                  serializeRemoteAuthRequest({
                    type: 'auth.pin',
                    pin: cachedPin
                  })
                );
              } catch {
                pendingPinRef.current = null;
                setAuthPending(false);
              }
            }
          }
          return;
        }

        const authResult = parseRemoteAuthResult(event.data);
        if (authResult) {
          const currentHost = hostRef.current;

          if (authResult.success) {
            if (currentHost && pendingPinRef.current) {
              writeSessionPin(currentHost, pendingPinRef.current);
            }
            autoSubmitFailedHostRef.current = null;
            pendingPinRef.current = null;
            setAuthRequired(false);
            setAuthPending(false);
            setAuthError(null);
          } else {
            if (currentHost) {
              clearSessionPin(currentHost);
              autoSubmitFailedHostRef.current = currentHost;
            }
            pendingPinRef.current = null;
            setAuthPending(false);
            setAuthError(getCommandErrorMessage(authResult.error, t));
          }
          return;
        }

        const commandResponse = parseRemoteCommandResponse(event.data);
        if (commandResponse) {
          const pending = pendingCommandsRef.current.get(commandResponse.requestId);
          if (!pending) return;

          pendingCommandsRef.current.delete(commandResponse.requestId);
          window.clearTimeout(pending.timeoutId);

          if (commandResponse.success) {
            pending.resolve({ ok: true });
          } else {
            pending.resolve({
              ok: false,
              code: commandResponse.error.code,
              message: commandResponse.error.message
            });
          }
          return;
        }

        const state = parseRemoteState(event.data);

        if (!state) {
          console.warn('[Remote] Invalid message received');
          return;
        }

        setAuthRequired(false);
        setAuthPending(false);
        setAuthError(null);
        setRemoteState(state);
      };

      socket.onerror = () => {
        if (socketRef.current !== socket) return;

        settleAllPendingCommands('CONNECTION_CLOSED', 'Connection error occurred.');
        // onclose handles reconnection.
      };

      socket.onclose = (event) => {
        if (socketRef.current !== socket) return;

        clearConnectionTimeout();
        socketRef.current = null;

        if (event.code === REMOTE_DISCONNECT_BY_HOST_CODE) {
          clearReconnectTimer();
          hostRef.current = null;
          reconnectAttemptRef.current = 0;
          setReconnectAttempt(0);
          setActiveHost(null);
          settleAllPendingCommands('DISCONNECTED_BY_HOST', 'Disconnected by BGPads Desktop.');
          resetAuthState();
          setRemoteState(null);
          setDisconnectedByHost(true);
          setStatus('disconnected');
          return;
        }

        settleAllPendingCommands('CONNECTION_CLOSED', 'Connection to desktop was closed.');

        if (pendingPinRef.current !== null) {
          pendingPinRef.current = null;
          setAuthPending(false);
        }

        setStatus('reconnecting');

        const delay = getReconnectDelay();

        console.log(
          `[Remote] Reconnecting in ${delay}ms ` + `(attempt ${reconnectAttemptRef.current})`
        );

        reconnectTimerRef.current = window.setTimeout(() => {
          reconnectTimerRef.current = null;

          const currentHost = hostRef.current;
          if (!currentHost) return;

          openConnectionRef.current(currentHost, true);
        }, delay);
      };
    },
    [
      clearReconnectTimer,
      clearConnectionTimeout,
      getReconnectDelay,
      resetAuthState,
      settleAllPendingCommands,
      t
    ]
  );

  useEffect(() => {
    openConnectionRef.current = openConnection;
  }, [openConnection]);

  const connect = useCallback(
    (host: string) => {
      const normalizedHost = host.trim();
      if (!normalizedHost) return;

      const currentSocket = socketRef.current;
      const isSameHost = hostRef.current === normalizedHost;

      const hasActiveConnection =
        currentSocket !== null &&
        (currentSocket.readyState === WebSocket.CONNECTING ||
          currentSocket.readyState === WebSocket.OPEN);

      // No reiniciar una conexión activa al mismo servidor.
      if (isSameHost && hasActiveConnection) return;

      clearReconnectTimer();
      closeCurrentSocket('CONNECTION_CLOSED', 'Reconnecting to another host.');

      reconnectAttemptRef.current = 0;
      setReconnectAttempt(0);
      autoSubmitFailedHostRef.current = null;

      hostRef.current = normalizedHost;
      setActiveHost(normalizedHost);

      resetAuthState();
      setDisconnectedByHost(false);
      setRemoteState(null);
      openConnection(normalizedHost);
    },
    [clearReconnectTimer, closeCurrentSocket, openConnection, resetAuthState]
  );

  const disconnect = useCallback(() => {
    // Cancelamos cualquier reconexión programada.
    clearReconnectTimer();

    // Invalidamos el destino para impedir nuevas reconexiones.
    hostRef.current = null;
    setActiveHost(null);

    // Cerramos la conexión sin esperar eventos posteriores.
    closeCurrentSocket('DISCONNECTED', 'Disconnected from BGPads Desktop.');

    // Reiniciamos el contador de intentos de reconexión.
    reconnectAttemptRef.current = 0;
    setReconnectAttempt(0);
    autoSubmitFailedHostRef.current = null;

    // Actualizamos inmediatamente el estado de la interfaz.
    resetAuthState();
    setDisconnectedByHost(false);
    setRemoteState(null);
    setStatus('disconnected');
  }, [clearReconnectTimer, closeCurrentSocket, resetAuthState]);

  const submitPin = useCallback(
    (pin: string) => {
      const normalizedPin = pin.trim();
      if (!normalizedPin) return;

      const socket = socketRef.current;
      if (!socket || socket.readyState !== WebSocket.OPEN) {
        setAuthError(t('errorDisconnected'));
        return;
      }

      pendingPinRef.current = normalizedPin;
      setAuthPending(true);
      setAuthError(null);

      try {
        socket.send(
          serializeRemoteAuthRequest({
            type: 'auth.pin',
            pin: normalizedPin
          })
        );
      } catch {
        pendingPinRef.current = null;
        setAuthPending(false);
        setAuthError(t('errorSendFailed'));
      }
    },
    [t]
  );

  const sendCommand: SendRemoteCommand = useCallback((command: RemoteCommand) => {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      return Promise.resolve({
        ok: false,
        code: 'DISCONNECTED',
        message: 'Not connected to BGPads Desktop.'
      });
    }

    const requestId = createRequestId();
    const request: RemoteCommandRequest = {
      type: 'command.request',
      requestId,
      command
    };

    return new Promise<RemoteCommandResult>((resolve) => {
      const timeoutId = window.setTimeout(() => {
        const pending = pendingCommandsRef.current.get(requestId);
        if (!pending) return;

        pendingCommandsRef.current.delete(requestId);
        pending.resolve({
          ok: false,
          code: 'COMMAND_TIMEOUT',
          message: 'BGPads Desktop did not respond in time.'
        });
      }, COMMAND_TIMEOUT_MS);

      pendingCommandsRef.current.set(requestId, { timeoutId, resolve });

      try {
        socket.send(serializeRemoteCommandRequest(request));
      } catch (error) {
        pendingCommandsRef.current.delete(requestId);
        window.clearTimeout(timeoutId);
        resolve({
          ok: false,
          code: 'SEND_FAILED',
          message: error instanceof Error ? error.message : 'Failed to send command.'
        });
      }
    });
  }, []);

  useEffect(() => {
    const pageHost = window.location.hostname;

    const isLocalHost =
      pageHost.endsWith('.local') ||
      pageHost.endsWith('.ts.net') ||
      /^(?:\d{1,3}\.){3}\d{1,3}$/.test(pageHost);
    if (!isLocalHost) return;

    connect(pageHost);
  }, [connect]);

  useEffect(() => {
    return () => {
      hostRef.current = null;
      reconnectAttemptRef.current = 0;
      clearReconnectTimer();
      closeCurrentSocket('CONNECTION_CLOSED', 'Remote session closed.');
    };
  }, [clearReconnectTimer, closeCurrentSocket]);

  return {
    status,
    remoteState,
    lastHost,
    activeHost,
    reconnectAttempt,
    authRequired,
    authPending,
    authError,
    disconnectedByHost,
    connect,
    disconnect,
    submitPin,
    sendCommand
  };
};
