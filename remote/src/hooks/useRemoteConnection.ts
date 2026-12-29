import {
  isValidRelayPairingCode,
  type RemoteCommand,
  type RemoteCommandRequest,
  type RemoteState
} from '@bgpads/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  COMMAND_TIMEOUT_MS,
  LAST_HOST_STORAGE_KEY,
  LAST_RELAY_URL_STORAGE_KEY,
  TRANSPORT_MODE_STORAGE_KEY
} from '../constants';
import { LocalTransport } from '../transports/localTransport';
import { RelayTransport } from '../transports/relayTransport';
import type { RemoteTransport, RemoteTransportCallbacks } from '../transports/types';
import type { ConnectionStatus, RemoteCommandResult, SendRemoteCommand } from '../types';
import { getCommandErrorMessage } from '../utils/commandErrors';
import {
  clearRelayUrlParams,
  getDefaultRelayUrl,
  isHttpsNonLocalContext,
  isLanPageHost,
  normalizePairingCode,
  normalizeRelayUrl,
  readInitialRelayParams,
  type TransportMode
} from '../utils/relayUtils';
import { createRequestId } from '../utils/requestId';
import { useI18n } from './useI18n';

interface PendingCommand {
  timeoutId: number;
  resolve: (result: RemoteCommandResult) => void;
}

export interface UseRemoteConnectionOptions {
  createTransport?: (callbacks: RemoteTransportCallbacks) => RemoteTransport;
  autoConnectLocal?: boolean;
}

const readLastHost = (): string => {
  try {
    return localStorage.getItem(LAST_HOST_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
};

const writeLastHost = (host: string): void => {
  try {
    localStorage.setItem(LAST_HOST_STORAGE_KEY, host);
  } catch {
    // Ignore storage access errors in restricted browsing contexts.
  }
};

const readLastRelayUrl = (): string => {
  try {
    return localStorage.getItem(LAST_RELAY_URL_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
};

const writeLastRelayUrl = (url: string): void => {
  try {
    localStorage.setItem(LAST_RELAY_URL_STORAGE_KEY, url);
  } catch {
    // Ignore storage access errors in restricted browsing contexts.
  }
};

const readStoredMode = (): TransportMode | null => {
  try {
    const value = localStorage.getItem(TRANSPORT_MODE_STORAGE_KEY);
    return value === 'local' || value === 'relay' ? value : null;
  } catch {
    return null;
  }
};

const writeStoredMode = (mode: TransportMode): void => {
  try {
    localStorage.setItem(TRANSPORT_MODE_STORAGE_KEY, mode);
  } catch {
    // Ignore storage access errors in restricted browsing contexts.
  }
};

const resolveInitialMode = (): TransportMode => {
  const initialParams = readInitialRelayParams();
  if (initialParams.hadRelayParams) return 'relay';
  if (isHttpsNonLocalContext()) return 'relay';
  return readStoredMode() ?? 'local';
};

const resolveInitialRelayUrl = (): string => {
  const initialParams = readInitialRelayParams();
  if (initialParams.relayUrl) return initialParams.relayUrl;

  const stored = readLastRelayUrl().trim();
  if (stored) {
    const normalized = normalizeRelayUrl(stored);
    if (normalized.ok) return normalized.url;
  }

  return getDefaultRelayUrl();
};

const resolveInitialPairingCode = (): string => {
  return readInitialRelayParams().pairCode ?? '';
};

const SILENT_RELAY_ERRORS = new Set(['DISCONNECTED']);

export const useRemoteConnection = (options: UseRemoteConnectionOptions = {}) => {
  const { t } = useI18n();
  const autoConnectLocal = options.autoConnectLocal ?? true;
  const customCreateTransport = options.createTransport;

  const transportRef = useRef<RemoteTransport | null>(null);
  const pendingCommandsRef = useRef<Map<string, PendingCommand>>(new Map());
  const statusRef = useRef<ConnectionStatus>('disconnected');
  const activeHostRef = useRef<string | null>(null);
  const pendingRelayConnectRef = useRef<{ url: string; code: string } | null>(null);
  const tRef = useRef(t);

  useEffect(() => {
    tRef.current = t;
  }, [t]);

  const [mode, setModeState] = useState<TransportMode>(resolveInitialMode);
  const modeRef = useRef<TransportMode>(mode);

  const [status, setStatus] = useState<ConnectionStatus>('disconnected');
  const [remoteState, setRemoteState] = useState<RemoteState | null>(null);
  const [lastHost, setLastHost] = useState<string>(readLastHost);
  const [relayUrl, setRelayUrlState] = useState<string>(resolveInitialRelayUrl);
  const [initialPairingCode] = useState<string>(resolveInitialPairingCode);
  const [activeHost, setActiveHost] = useState<string | null>(null);
  const [reconnectAttempt, setReconnectAttempt] = useState(0);
  const [authRequired, setAuthRequired] = useState(false);
  const [authPending, setAuthPending] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [relayError, setRelayError] = useState<string | null>(null);
  const [desktopOnline, setDesktopOnline] = useState(true);
  const [disconnectedByHost, setDisconnectedByHost] = useState(false);

  const isHttpsContext = isHttpsNonLocalContext();

  const resetAuthState = useCallback(() => {
    setAuthRequired(false);
    setAuthPending(false);
    setAuthError(null);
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

  const setRelayUrl = useCallback((nextUrl: string) => {
    setRelayUrlState(nextUrl);
  }, []);

  const callbacksRef = useRef<RemoteTransportCallbacks>({
    onStatusChange: () => {},
    onState: () => {},
    onCommandResponse: () => {},
    onAuthChallenge: () => {},
    onAuthResult: () => {},
    onAuthPendingChange: () => {},
    onDisconnectedByHost: () => {},
    onTransportError: () => {},
    onReconnectAttempt: () => {},
    onConnected: () => {},
    onDesktopStatusChange: () => {},
    onSessionRevoked: () => {},
    onPairingError: () => {}
  });

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    callbacksRef.current = {
      onStatusChange: (nextStatus) => {
        statusRef.current = nextStatus;

        if (nextStatus === 'connecting') {
          resetAuthState();
          setDisconnectedByHost(false);
          setRemoteState(null);
        }

        setStatus(nextStatus);
      },
      onState: (state) => {
        resetAuthState();
        setRemoteState(state);
      },
      onCommandResponse: (commandResponse) => {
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
      },
      onAuthChallenge: () => {
        setAuthRequired(true);
        setRemoteState(null);
        setAuthPending(false);
        setAuthError(null);
        settleAllPendingCommands('UNAUTHORIZED', 'PIN authentication required.');
      },
      onAuthResult: (authResult) => {
        if (authResult.success) {
          resetAuthState();
        } else {
          setAuthPending(false);
          setAuthError(getCommandErrorMessage(authResult.error, t));
        }
      },
      onAuthPendingChange: (pending) => {
        setAuthPending(pending);
      },
      onDisconnectedByHost: () => {
        activeHostRef.current = null;
        setActiveHost(null);
        settleAllPendingCommands('DISCONNECTED_BY_HOST', 'Disconnected by BGPads Desktop.');
        resetAuthState();
        setRemoteState(null);
        setDisconnectedByHost(true);
      },
      onTransportError: (error) => {
        settleAllPendingCommands(error.code, error.message);

        if (modeRef.current === 'relay' && !SILENT_RELAY_ERRORS.has(error.code)) {
          setRelayError(getCommandErrorMessage(error, t));
        }
      },
      onReconnectAttempt: (attempt) => {
        setReconnectAttempt(attempt);
      },
      onConnected: (target) => {
        if (modeRef.current === 'local') {
          writeLastHost(target);
          setLastHost(target);
        } else {
          setRelayError(null);
        }

        activeHostRef.current = target;
        setActiveHost(target);
        setDisconnectedByHost(false);
      },
      onDesktopStatusChange: (online) => {
        setDesktopOnline(online);
        if (!online) {
          settleAllPendingCommands('DESKTOP_OFFLINE', 'BGPads Desktop is currently offline.');
        }
      },
      onSessionRevoked: () => {
        setRelayError(t('errorSessionRevoked'));
        setDesktopOnline(true);
      },
      onPairingError: (error) => {
        setRelayError(getCommandErrorMessage(error, t));
      }
    };
  }, [resetAuthState, settleAllPendingCommands, t]);

  useEffect(() => {
    let active = true;
    const adapter: RemoteTransportCallbacks = {
      onStatusChange: (nextStatus) => {
        if (!active) return;
        callbacksRef.current.onStatusChange(nextStatus);
      },
      onState: (state) => {
        if (!active) return;
        callbacksRef.current.onState(state);
      },
      onCommandResponse: (response) => {
        if (!active) return;
        callbacksRef.current.onCommandResponse(response);
      },
      onAuthChallenge: () => {
        if (!active) return;
        callbacksRef.current.onAuthChallenge();
      },
      onAuthResult: (result) => {
        if (!active) return;
        callbacksRef.current.onAuthResult(result);
      },
      onAuthPendingChange: (pending) => {
        if (!active) return;
        callbacksRef.current.onAuthPendingChange?.(pending);
      },
      onDisconnectedByHost: () => {
        if (!active) return;
        callbacksRef.current.onDisconnectedByHost();
      },
      onTransportError: (error) => {
        if (!active) return;
        callbacksRef.current.onTransportError(error);
      },
      onReconnectAttempt: (attempt) => {
        if (!active) return;
        callbacksRef.current.onReconnectAttempt(attempt);
      },
      onConnected: (target) => {
        if (!active) return;
        callbacksRef.current.onConnected(target);
      },
      onDesktopStatusChange: (online) => {
        if (!active) return;
        callbacksRef.current.onDesktopStatusChange?.(online);
      },
      onSessionRevoked: (reason) => {
        if (!active) return;
        callbacksRef.current.onSessionRevoked?.(reason);
      },
      onPairingError: (error) => {
        if (!active) return;
        callbacksRef.current.onPairingError?.(error);
      }
    };

    const transport: RemoteTransport = customCreateTransport
      ? customCreateTransport(adapter)
      : mode === 'relay'
        ? new RelayTransport(adapter)
        : new LocalTransport(adapter);

    transportRef.current = transport;

    if (mode === 'relay' && pendingRelayConnectRef.current) {
      const pending = pendingRelayConnectRef.current;
      pendingRelayConnectRef.current = null;
      activeHostRef.current = pending.url;
      transport.connect(pending.url);
      transport.submitPairingCode?.(pending.code);
    }

    return () => {
      active = false;
      if (transportRef.current === transport) {
        transportRef.current = null;
      }
      settleAllPendingCommands('CONNECTION_CLOSED', 'Remote session closed.');
      transport.disconnect();
    };
  }, [customCreateTransport, mode, settleAllPendingCommands]);

  const setMode = useCallback(
    (nextMode: TransportMode) => {
      if (nextMode === modeRef.current) return;

      pendingRelayConnectRef.current = null;
      activeHostRef.current = null;
      setActiveHost(null);
      settleAllPendingCommands('DISCONNECTED', 'Switched connection mode.');
      transportRef.current?.disconnect();

      resetAuthState();
      setRelayError(null);
      setDesktopOnline(true);
      setDisconnectedByHost(false);
      setRemoteState(null);
      setReconnectAttempt(0);
      statusRef.current = 'disconnected';
      setStatus('disconnected');

      modeRef.current = nextMode;
      setModeState(nextMode);
      writeStoredMode(nextMode);
    },
    [resetAuthState, settleAllPendingCommands]
  );

  const connect = useCallback((host: string) => {
    const normalizedHost = host.trim();
    if (!normalizedHost) return;

    const transport = transportRef.current;
    if (!transport) return;

    if (activeHostRef.current !== normalizedHost || statusRef.current === 'disconnected') {
      activeHostRef.current = normalizedHost;
      setActiveHost(normalizedHost);
    }

    transport.connect(normalizedHost);
  }, []);

  const connectRelay = useCallback(
    (rawRelayUrl: string, rawCode: string) => {
      const normalizedUrl = normalizeRelayUrl(rawRelayUrl);
      if (!normalizedUrl.ok) {
        setRelayError(tRef.current(normalizedUrl.errorKey));
        return;
      }

      const normalizedCode = normalizePairingCode(rawCode);
      if (!isValidRelayPairingCode(normalizedCode)) {
        setRelayError(tRef.current('errorInvalidPairingCode'));
        return;
      }

      setRelayUrlState(normalizedUrl.url);
      writeLastRelayUrl(normalizedUrl.url);
      setRelayError(null);
      setDesktopOnline(true);
      setDisconnectedByHost(false);
      resetAuthState();
      setRemoteState(null);

      if (modeRef.current !== 'relay') {
        pendingRelayConnectRef.current = {
          url: normalizedUrl.url,
          code: normalizedCode
        };
        modeRef.current = 'relay';
        setModeState('relay');
        writeStoredMode('relay');
        setActiveHost(normalizedUrl.url);
        activeHostRef.current = normalizedUrl.url;
        return;
      }

      const transport = transportRef.current;
      if (!transport) {
        pendingRelayConnectRef.current = {
          url: normalizedUrl.url,
          code: normalizedCode
        };
        return;
      }

      activeHostRef.current = normalizedUrl.url;
      setActiveHost(normalizedUrl.url);
      transport.connect(normalizedUrl.url);
      transport.submitPairingCode?.(normalizedCode);
    },
    [resetAuthState]
  );

  const disconnect = useCallback(() => {
    pendingRelayConnectRef.current = null;
    activeHostRef.current = null;
    setActiveHost(null);

    settleAllPendingCommands('DISCONNECTED', 'Disconnected from BGPads Desktop.');
    transportRef.current?.disconnect();

    resetAuthState();
    setRelayError(null);
    setDesktopOnline(true);
    setDisconnectedByHost(false);
    setRemoteState(null);
    statusRef.current = 'disconnected';
    setStatus('disconnected');
  }, [resetAuthState, settleAllPendingCommands]);

  const submitPin = useCallback(
    (pin: string) => {
      const normalizedPin = pin.trim();
      if (!normalizedPin) return;

      const transport = transportRef.current;
      if (!transport || statusRef.current !== 'connected') {
        setAuthError(t('errorDisconnected'));
        return;
      }

      if (!transport.submitPin) {
        setAuthError(t('errorSendFailed'));
        return;
      }

      setAuthPending(true);
      setAuthError(null);

      const sent = transport.submitPin(normalizedPin);
      if (!sent) {
        setAuthPending(false);
        setAuthError(t('errorSendFailed'));
      }
    },
    [t]
  );

  const sendCommand: SendRemoteCommand = useCallback((command: RemoteCommand) => {
    const transport = transportRef.current;
    if (!transport || statusRef.current !== 'connected') {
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

      const sent = transport.sendCommand(request);
      if (!sent) {
        pendingCommandsRef.current.delete(requestId);
        window.clearTimeout(timeoutId);
        resolve({
          ok: false,
          code: 'SEND_FAILED',
          message: 'Failed to send command.'
        });
      }
    });
  }, []);

  useEffect(() => {
    clearRelayUrlParams();

    const initialParams = readInitialRelayParams();
    if (initialParams.pairCode) {
      const targetRelayUrl = initialParams.relayUrl ?? resolveInitialRelayUrl();
      if (targetRelayUrl) {
        const normalizedUrl = normalizeRelayUrl(targetRelayUrl);
        if (normalizedUrl.ok) {
          connectRelay(normalizedUrl.url, initialParams.pairCode);
          return;
        }
      }
      return;
    }

    if (!autoConnectLocal || modeRef.current !== 'local') return;

    const pageHost = window.location.hostname;
    if (!isLanPageHost(pageHost)) return;

    connect(pageHost);
  }, [autoConnectLocal, connect, connectRelay]);

  return {
    mode,
    setMode,
    isHttpsContext,
    relayUrl,
    setRelayUrl,
    initialPairingCode,
    desktopOnline,
    relayError,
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
    connectRelay,
    disconnect,
    submitPin,
    sendCommand
  };
};
