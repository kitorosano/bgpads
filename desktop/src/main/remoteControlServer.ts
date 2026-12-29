import {
  parseRemoteAuthRequest,
  parseRemoteCommandRequest,
  RELAY_MAX_PAYLOAD_BYTES,
  REMOTE_CONTROL_PORT,
  REMOTE_DISCONNECT_BY_HOST_CODE,
  serializeRemoteAuthChallenge,
  serializeRemoteAuthResult,
  serializeRemoteCommandResponse,
  serializeRemoteState,
  type RemoteClientInfo,
  type RemoteCommandRequest,
  type RemoteCommandResponse,
  type RemoteSecurityConfig,
  type RemoteState
} from '@bgpads/shared';
import { randomUUID, timingSafeEqual } from 'crypto';
import { app } from 'electron';
import { createReadStream, promises as fsPromises } from 'fs';
import { createServer } from 'http';
import { extname, join, relative, resolve } from 'path';
import { WebSocketServer, type WebSocket } from 'ws';
import { isTailscaleAddress } from './network';

interface Props {
  onCommandRequest: (
    request: RemoteCommandRequest,
    clientId: string
  ) => Promise<RemoteCommandResponse>;
  initialSecurity?: RemoteSecurityConfig;
  onClientsChange?: (clients: RemoteClientInfo[]) => void;
}

interface TrackedClient {
  id: string;
  socket: WebSocket;
  address: string;
  userAgent: string;
  connectedAt: number;
  authenticated: boolean;
}

interface AuthRateLimitEntry {
  failedAttempts: number;
  lockoutUntil: number;
}

const MAX_FAILED_PIN_ATTEMPTS = 5;
const PIN_LOCKOUT_MS = 15_000;
const MAX_USER_AGENT_LENGTH = 200;

const getRemoteDistPath = (): string => {
  if (app.isPackaged) {
    return join(process.resourcesPath, 'remote');
  }

  return resolve(app.getAppPath(), '..', 'remote', 'dist');
};

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json'
};

const normalizeRemoteAddress = (rawAddress: string | undefined): string => {
  if (!rawAddress) return 'unknown';

  const trimmed = rawAddress.trim();
  if (!trimmed) return 'unknown';

  if (trimmed.toLowerCase().startsWith('::ffff:')) {
    return trimmed.slice('::ffff:'.length);
  }

  return trimmed;
};

const sanitizeUserAgent = (rawUserAgent: string | string[] | undefined): string => {
  const value = Array.isArray(rawUserAgent) ? rawUserAgent[0] : rawUserAgent;
  if (!value) return 'Unknown';

  const cleaned = value
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x1f\x7f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_USER_AGENT_LENGTH);

  return cleaned || 'Unknown';
};

const normalizeSecurityConfig = (config?: RemoteSecurityConfig): RemoteSecurityConfig => ({
  requirePin: Boolean(config?.requirePin),
  pin: typeof config?.pin === 'string' ? config.pin.trim() : ''
});

const verifyPin = (candidatePin: string, expectedPin: string): boolean => {
  const candidateBuf = Buffer.from(candidatePin.trim(), 'utf8');
  const expectedBuf = Buffer.from(expectedPin, 'utf8');

  if (candidateBuf.length !== expectedBuf.length) {
    timingSafeEqual(expectedBuf, expectedBuf);
    return false;
  }

  return timingSafeEqual(candidateBuf, expectedBuf);
};

export const createRemoteControlServer = ({
  onCommandRequest,
  initialSecurity,
  onClientsChange
}: Props) => {
  const remoteDistPath = getRemoteDistPath();

  const httpServer = createServer(async (request, response) => {
    const url = new URL(request.url ?? '/', 'http://localhost');
    const requestPath = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);

    const rootPath = resolve(remoteDistPath);
    const filePath = resolve(rootPath, requestPath);
    const relativePath = relative(rootPath, filePath);

    if (relativePath.startsWith('..') || relativePath.includes(':')) {
      response.writeHead(403);
      response.end();
      return;
    }

    try {
      const stats = await fsPromises.stat(filePath);
      if (!stats.isFile()) {
        response.writeHead(404);
        response.end();
        return;
      }
    } catch {
      response.writeHead(404);
      response.end();
      return;
    }

    const contentType =
      CONTENT_TYPES[extname(filePath).toLowerCase()] ?? 'application/octet-stream';

    response.writeHead(200, {
      'Content-Type': contentType
    });

    createReadStream(filePath).pipe(response);
  });

  const server = new WebSocketServer({
    server: httpServer,
    maxPayload: RELAY_MAX_PAYLOAD_BYTES
  });

  httpServer.listen(REMOTE_CONTROL_PORT);

  let currentState: RemoteState | null = null;
  let lastSerializedState: string | null = null;
  let securityConfig = normalizeSecurityConfig(initialSecurity);

  const clients = new Map<string, TrackedClient>();
  const authRateLimits = new Map<string, AuthRateLimitEntry>();

  const isPinRequired = (): boolean => securityConfig.requirePin && securityConfig.pin.length > 0;
  const isPinRequiredForAddress = (address: string): boolean =>
    isPinRequired() && !isTailscaleAddress(address);

  const getConnectedClients = (): RemoteClientInfo[] =>
    Array.from(clients.values(), ({ id, address, userAgent, connectedAt, authenticated }) => ({
      id,
      address,
      userAgent,
      connectedAt,
      authenticated,
      transport: 'local'
    }));

  const notifyClientsChange = (): void => {
    if (!onClientsChange) return;

    try {
      onClientsChange(getConnectedClients());
    } catch (error) {
      console.error('[RemoteControl] onClientsChange callback failed:', error);
    }
  };

  const sendIfOpen = (socket: WebSocket, payload: string): void => {
    if (socket.readyState === socket.OPEN) {
      socket.send(payload);
    }
  };

  const sendCurrentStateToClient = (socket: WebSocket): void => {
    if (!currentState) return;
    sendIfOpen(socket, lastSerializedState ?? serializeRemoteState(currentState));
  };

  const getRateLimitKey = (client: TrackedClient): string =>
    client.address !== 'unknown' ? client.address : client.id;

  const pruneExpiredRateLimits = (now: number): void => {
    for (const [key, entry] of authRateLimits.entries()) {
      if (entry.lockoutUntil > 0 && now >= entry.lockoutUntil && entry.failedAttempts === 0) {
        authRateLimits.delete(key);
      }
    }
  };

  server.on('connection', (socket, request) => {
    const address = normalizeRemoteAddress(request.socket.remoteAddress);
    const client: TrackedClient = {
      id: randomUUID(),
      socket,
      address,
      userAgent: sanitizeUserAgent(request.headers['user-agent']),
      connectedAt: Date.now(),
      authenticated: !isPinRequiredForAddress(address)
    };

    clients.set(client.id, client);
    console.log(`[RemoteControl] Client connected (${client.id} @ ${client.address})`);
    notifyClientsChange();

    if (!client.authenticated) {
      sendIfOpen(socket, serializeRemoteAuthChallenge({ type: 'auth.required' }));
    } else {
      sendCurrentStateToClient(socket);
    }

    socket.on('message', async (data) => {
      const message = data.toString();

      const authRequest = parseRemoteAuthRequest(message);
      if (authRequest) {
        if (!isPinRequiredForAddress(client.address)) {
          const authChanged = !client.authenticated;
          client.authenticated = true;
          sendIfOpen(socket, serializeRemoteAuthResult({ type: 'auth.result', success: true }));
          sendCurrentStateToClient(socket);
          if (authChanged) {
            notifyClientsChange();
          }
          return;
        }

        if (client.authenticated) {
          sendIfOpen(socket, serializeRemoteAuthResult({ type: 'auth.result', success: true }));
          return;
        }

        const now = Date.now();
        pruneExpiredRateLimits(now);

        const rateLimitKey = getRateLimitKey(client);
        const existingEntry = authRateLimits.get(rateLimitKey);

        if (existingEntry && now < existingEntry.lockoutUntil) {
          sendIfOpen(
            socket,
            serializeRemoteAuthResult({
              type: 'auth.result',
              success: false,
              error: {
                code: 'TOO_MANY_ATTEMPTS',
                message: 'Too many failed PIN attempts. Please wait 15 seconds.'
              }
            })
          );
          return;
        }

        if (verifyPin(authRequest.pin, securityConfig.pin)) {
          authRateLimits.delete(rateLimitKey);
          client.authenticated = true;
          sendIfOpen(socket, serializeRemoteAuthResult({ type: 'auth.result', success: true }));
          sendCurrentStateToClient(socket);
          notifyClientsChange();
          return;
        }

        const failedAttempts = (existingEntry?.failedAttempts ?? 0) + 1;
        if (failedAttempts >= MAX_FAILED_PIN_ATTEMPTS) {
          authRateLimits.set(rateLimitKey, {
            failedAttempts: 0,
            lockoutUntil: now + PIN_LOCKOUT_MS
          });
          sendIfOpen(
            socket,
            serializeRemoteAuthResult({
              type: 'auth.result',
              success: false,
              error: {
                code: 'TOO_MANY_ATTEMPTS',
                message: 'Too many failed PIN attempts. Please wait 15 seconds.'
              }
            })
          );
          return;
        }

        authRateLimits.set(rateLimitKey, {
          failedAttempts,
          lockoutUntil: 0
        });
        sendIfOpen(
          socket,
          serializeRemoteAuthResult({
            type: 'auth.result',
            success: false,
            error: {
              code: 'INVALID_PIN',
              message: 'Invalid PIN'
            }
          })
        );
        return;
      }

      const request = parseRemoteCommandRequest(message);

      if (!request) {
        console.warn('[RemoteControl] Invalid command request received');
        return;
      }

      if (!client.authenticated) {
        sendIfOpen(
          socket,
          serializeRemoteCommandResponse({
            type: 'command.response',
            requestId: request.requestId,
            success: false,
            error: {
              code: 'UNAUTHORIZED',
              message: 'PIN authentication required'
            }
          })
        );
        return;
      }

      let response: RemoteCommandResponse;

      try {
        response = await onCommandRequest(request, client.id);
      } catch (error) {
        console.error('[RemoteControl] Command failed:', error);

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

      // La respuesta debe corresponder a esta solicitud.
      if (response.requestId !== request.requestId) {
        console.error('[RemoteControl] Mismatched response ID');
        return;
      }

      // Respondemos únicamente al cliente que envió el comando.
      sendIfOpen(socket, serializeRemoteCommandResponse(response));
    });

    socket.on('close', () => {
      console.log(`[RemoteControl] Client disconnected (${client.id})`);
      if (clients.delete(client.id)) {
        notifyClientsChange();
      }
    });
  });

  server.on('listening', () => {
    console.log(`[RemoteControl] Listening on port ${REMOTE_CONTROL_PORT}`);
  });

  server.on('error', (error) => {
    console.error('[RemoteControl] Server error:', error);
  });

  const updateState = (state: RemoteState) => {
    const message = serializeRemoteState(state);
    if (message === lastSerializedState) return;

    currentState = state;
    lastSerializedState = message;

    for (const client of clients.values()) {
      if (client.authenticated) {
        sendIfOpen(client.socket, message);
      }
    }
  };

  const disconnectClient = (clientId: string): boolean => {
    const client = clients.get(clientId);
    if (!client) return false;

    clients.delete(clientId);

    if (
      client.socket.readyState === client.socket.OPEN ||
      client.socket.readyState === client.socket.CONNECTING
    ) {
      client.socket.close(REMOTE_DISCONNECT_BY_HOST_CODE, 'Disconnected by Desktop');
    }

    notifyClientsChange();
    return true;
  };

  const setSecurityConfig = (config: RemoteSecurityConfig): void => {
    const wasPinRequired = isPinRequired();
    const previousPin = securityConfig.pin;

    securityConfig = normalizeSecurityConfig(config);

    const nowPinRequired = isPinRequired();

    if (nowPinRequired && (!wasPinRequired || previousPin !== securityConfig.pin)) {
      authRateLimits.clear();
      const challengePayload = serializeRemoteAuthChallenge({ type: 'auth.required' });
      let changed = false;

      for (const client of clients.values()) {
        if (isTailscaleAddress(client.address)) {
          if (!client.authenticated) {
            client.authenticated = true;
            changed = true;
            sendCurrentStateToClient(client.socket);
          }
          continue;
        }
        if (client.authenticated) {
          client.authenticated = false;
          changed = true;
        }
        sendIfOpen(client.socket, challengePayload);
      }

      if (changed) {
        notifyClientsChange();
      }
      return;
    }

    if (!nowPinRequired && wasPinRequired) {
      authRateLimits.clear();
      const successPayload = serializeRemoteAuthResult({ type: 'auth.result', success: true });
      let changed = false;

      for (const client of clients.values()) {
        if (!client.authenticated) {
          client.authenticated = true;
          changed = true;
          sendIfOpen(client.socket, successPayload);
          sendCurrentStateToClient(client.socket);
        }
      }

      if (changed) {
        notifyClientsChange();
      }
    }
  };

  return {
    updateState,
    getConnectedClients,
    disconnectClient,
    setSecurityConfig,
    close: () => {
      clients.clear();
      authRateLimits.clear();
      server.close();
      httpServer.close();
    }
  };
};
