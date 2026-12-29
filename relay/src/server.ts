import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  RELAY_CLOSE_CODES,
  serializeRelayToDesktopMessage,
  serializeRelayToMobileMessage
} from '@bgpads/shared';
import { WebSocket, WebSocketServer, type RawData } from 'ws';
import type { RelayConfig } from './config.js';
import { DesktopManager } from './connections/desktop-manager.js';
import { MobileManager } from './connections/mobile-manager.js';
import { SessionManager } from './connections/session-manager.js';
import { createConsoleLogger } from './logger.js';
import { PairingManager } from './pairing/pairing-manager.js';
import {
  isAllowedOrigin,
  validateDesktopMessage,
  validateMobileMessage
} from './protocol/message-validator.js';
import { MessageRouter, type ConnectionContext } from './relay/message-router.js';
import { generateConnectionId } from './security/authentication.js';
import {
  SlidingWindowRateLimiter,
  TokenBucketRateLimiter
} from './security/rate-limiter.js';

type ClientRole = 'pending' | 'desktop' | 'mobile';

interface TrackedConnection extends ConnectionContext {
  role: ClientRole;
  restrictedRole: 'desktop' | 'mobile' | null;
  lastPongAt: number;
}

export interface RelayServerInstance {
  listen(): Promise<{ host: string; port: number; url: string }>;
  close(): Promise<void>;
  getStats(): {
    desktops: number;
    mobiles: number;
    sessions: number;
    activePairingCodes: number;
  };
}

const rawDataToString = (data: RawData): string => {
  if (typeof data === 'string') return data;
  if (Buffer.isBuffer(data)) return data.toString('utf8');
  if (Array.isArray(data)) return Buffer.concat(data).toString('utf8');
  return Buffer.from(data).toString('utf8');
};

const getClientIp = (req: IncomingMessage, trustProxy: boolean): string => {
  if (trustProxy) {
    const forwarded = req.headers['x-forwarded-for'];
    const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded;
    if (raw) {
      const first = raw.split(',')[0]?.trim();
      if (first) return first;
    }
  }
  return req.socket.remoteAddress ?? 'unknown';
};

const getRestrictedRole = (pathname: string): 'desktop' | 'mobile' | null | 'invalid' => {
  if (pathname === '/' || pathname === '/ws') return null;
  if (pathname === '/desktop') return 'desktop';
  if (pathname === '/mobile') return 'mobile';
  return 'invalid';
};

export const createRelayServer = (config: RelayConfig): RelayServerInstance => {
  const logger = config.logger ?? createConsoleLogger();
  const startedAt = Date.now();
  const desktopManager = new DesktopManager();
  const mobileManager = new MobileManager();
  const sessionManager = new SessionManager();
  const pairingManager = new PairingManager(
    config.pairingCodeTtlMs,
    config.pairingMaxAttempts,
    config.pairingGlobalMaxAttempts
  );

  const messageLimiter = new TokenBucketRateLimiter(
    config.maxMessagesPerSec,
    config.maxMessageBurst
  );
  const pairClaimLimiter = new SlidingWindowRateLimiter(config.maxPairAttemptsPerMin, 60_000);
  const pairRequestLimiter = new SlidingWindowRateLimiter(config.maxPairAttemptsPerMin, 60_000);

  const router = new MessageRouter({
    desktopAuthToken: config.desktopAuthToken,
    desktopManager,
    mobileManager,
    sessionManager,
    pairingManager,
    pairClaimLimiter,
    pairRequestLimiter,
    logger
  });

  const connections = new Set<TrackedConnection>();

  const handleHttpRequest = (req: IncomingMessage, res: ServerResponse): void => {
    const url = new URL(req.url ?? '/', 'http://localhost');

    if (req.method === 'GET' && url.pathname === '/health') {
      const body = JSON.stringify({
        status: 'ok',
        uptime: Math.floor((Date.now() - startedAt) / 1000)
      });
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store'
      });
      res.end(body);
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not Found' }));
  };

  const httpServer = createServer(handleHttpRequest);
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: config.maxPayloadBytes
  });

  const sendProtocolError = (conn: TrackedConnection, message: string): void => {
    if (conn.ws.readyState === WebSocket.OPEN) {
      const payload =
        conn.role === 'desktop'
          ? serializeRelayToDesktopMessage({
              type: 'relay.error',
              error: { code: 'PROTOCOL_ERROR', message }
            })
          : serializeRelayToMobileMessage({
              type: 'relay.error',
              error: { code: 'PROTOCOL_ERROR', message }
            });
      conn.ws.send(payload);
    }
    if (conn.ws.readyState === WebSocket.OPEN || conn.ws.readyState === WebSocket.CONNECTING) {
      conn.ws.close(RELAY_CLOSE_CODES.PROTOCOL_ERROR, 'Protocol error');
    }
  };

  const sendRateLimitedError = (conn: TrackedConnection): void => {
    if (conn.ws.readyState === WebSocket.OPEN) {
      const payload =
        conn.role === 'desktop'
          ? serializeRelayToDesktopMessage({
              type: 'relay.error',
              error: { code: 'RATE_LIMITED', message: 'Message rate limit exceeded' }
            })
          : serializeRelayToMobileMessage({
              type: 'relay.error',
              error: { code: 'RATE_LIMITED', message: 'Message rate limit exceeded' }
            });
      conn.ws.send(payload);
    }
  };

  const handleMessage = (conn: TrackedConnection, raw: string): void => {
    if (!messageLimiter.consume(conn.connectionId)) {
      logger.warn('rate_limit.exceeded', {
        connectionId: conn.connectionId,
        role: conn.role
      });
      sendRateLimitedError(conn);
      return;
    }

    if (conn.role === 'desktop') {
      const message = validateDesktopMessage(raw);
      if (!message) {
        logger.warn('protocol.invalid_desktop_message', { connectionId: conn.connectionId });
        sendProtocolError(conn, 'Invalid desktop message');
        return;
      }
      router.handleDesktopMessage(conn, message);
      return;
    }

    if (conn.role === 'mobile') {
      const message = validateMobileMessage(raw);
      if (!message) {
        logger.warn('protocol.invalid_mobile_message', { connectionId: conn.connectionId });
        sendProtocolError(conn, 'Invalid mobile message');
        return;
      }
      router.handleMobileMessage(conn, message);
      return;
    }

    // Pending role: determine strictly from allowed initial message (and path restriction)
    if (conn.restrictedRole === 'desktop') {
      const desktopMsg = validateDesktopMessage(raw);
      if (!desktopMsg) {
        sendProtocolError(conn, 'Invalid desktop message');
        return;
      }
      if (desktopMsg.type === 'relay.desktop.auth') {
        conn.role = 'desktop';
      }
      router.handleDesktopMessage(conn, desktopMsg);
      return;
    }

    if (conn.restrictedRole === 'mobile') {
      const mobileMsg = validateMobileMessage(raw);
      if (!mobileMsg) {
        sendProtocolError(conn, 'Invalid mobile message');
        return;
      }
      if (
        mobileMsg.type === 'relay.pair.claim' ||
        mobileMsg.type === 'relay.session.resume'
      ) {
        conn.role = 'mobile';
      }
      router.handleMobileMessage(conn, mobileMsg);
      return;
    }

    // Path-agnostic endpoint ('/' or '/ws')
    const desktopMsg = validateDesktopMessage(raw);
    if (desktopMsg) {
      if (desktopMsg.type === 'relay.ping') {
        conn.ws.send(
          serializeRelayToDesktopMessage({ type: 'relay.pong', ts: desktopMsg.ts })
        );
        return;
      }
      if (desktopMsg.type === 'relay.pong') {
        return;
      }
      if (desktopMsg.type === 'relay.desktop.auth') {
        conn.role = 'desktop';
        router.handleDesktopMessage(conn, desktopMsg);
        return;
      }
    }

    const mobileMsg = validateMobileMessage(raw);
    if (
      mobileMsg &&
      (mobileMsg.type === 'relay.pair.claim' || mobileMsg.type === 'relay.session.resume')
    ) {
      conn.role = 'mobile';
      router.handleMobileMessage(conn, mobileMsg);
      return;
    }

    logger.warn('protocol.invalid_initial_message', { connectionId: conn.connectionId });
    sendProtocolError(conn, 'Invalid initial message');
  };

  httpServer.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const restrictedRole = getRestrictedRole(url.pathname);
    if (restrictedRole === 'invalid') {
      socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    const origin = req.headers.origin;
    if (!isAllowedOrigin(origin, config.allowedOrigins)) {
      logger.warn('origin.rejected', { origin });
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      const connectionId = generateConnectionId();
      const rawUa = req.headers['user-agent'];
      const userAgent =
        typeof rawUa === 'string' && rawUa.trim().length > 0 ? rawUa.trim().slice(0, 256) : 'unknown';
      const ip = getClientIp(req, Boolean(config.trustProxy));

      const conn: TrackedConnection = {
        connectionId,
        ws,
        ip,
        userAgent,
        role: 'pending',
        restrictedRole,
        lastPongAt: Date.now()
      };
      connections.add(conn);

      ws.on('pong', () => {
        conn.lastPongAt = Date.now();
      });

      ws.on('message', (data, isBinary) => {
        conn.lastPongAt = Date.now();
        if (isBinary) {
          sendProtocolError(conn, 'Binary frames are not supported');
          return;
        }
        handleMessage(conn, rawDataToString(data));
      });

      ws.on('close', () => {
        connections.delete(conn);
        messageLimiter.delete(conn.connectionId);
        router.handleDisconnect(conn);
      });

      ws.on('error', () => {
        logger.warn('socket.error', { connectionId: conn.connectionId, role: conn.role });
      });
    });
  });

  let heartbeatTimer: NodeJS.Timeout | null = null;
  let cleanupTimer: NodeJS.Timeout | null = null;
  let isClosing = false;

  const startTimers = (): void => {
    const staleThresholdMs = config.heartbeatIntervalMs + config.heartbeatTimeoutMs;

    heartbeatTimer = setInterval(() => {
      const now = Date.now();
      for (const conn of connections) {
        if (now - conn.lastPongAt > staleThresholdMs) {
          logger.warn('heartbeat.timeout', {
            connectionId: conn.connectionId,
            role: conn.role
          });
          conn.ws.terminate();
          continue;
        }
        if (conn.ws.readyState === WebSocket.OPEN) {
          conn.ws.ping();
        }
      }
    }, config.heartbeatIntervalMs);
    heartbeatTimer.unref();

    cleanupTimer = setInterval(() => {
      const now = Date.now();
      const expiredCodes = pairingManager.cleanupExpired(now);
      const expiredSessions = sessionManager.cleanupExpired(config.sessionOfflineTtlMs, now);
      messageLimiter.prune(config.sessionOfflineTtlMs, now);
      pairClaimLimiter.prune(now);
      pairRequestLimiter.prune(now);

      if (expiredCodes > 0 || expiredSessions.length > 0) {
        logger.info('cleanup.completed', {
          expiredCodes,
          expiredSessions: expiredSessions.length
        });
      }
    }, config.cleanupIntervalMs);
    cleanupTimer.unref();
  };

  const stopTimers = (): void => {
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    if (cleanupTimer) {
      clearInterval(cleanupTimer);
      cleanupTimer = null;
    }
  };

  return {
    listen: () =>
      new Promise((resolve, reject) => {
        const onError = (err: Error) => {
          reject(err);
        };
        httpServer.once('error', onError);
        httpServer.listen(config.port, config.host, () => {
          httpServer.off('error', onError);
          startTimers();
          const addr = httpServer.address() as AddressInfo;
          const url = `ws://${config.host === '0.0.0.0' ? '127.0.0.1' : config.host}:${addr.port}`;
          logger.info('server.started', {
            host: config.host,
            port: addr.port,
            authRequired: Boolean(config.desktopAuthToken)
          });
          resolve({ host: config.host, port: addr.port, url });
        });
      }),

    close: async () => {
      if (isClosing) return;
      isClosing = true;
      logger.info('server.stopping');
      stopTimers();

      const active = Array.from(connections);
      for (const conn of active) {
        if (conn.ws.readyState === WebSocket.OPEN || conn.ws.readyState === WebSocket.CONNECTING) {
          conn.ws.close(RELAY_CLOSE_CODES.SERVER_RESTARTING, 'Server restarting');
        }
      }

      if (active.length > 0) {
        await new Promise<void>((resolve) => {
          const timeout = setTimeout(() => {
            for (const conn of connections) {
              conn.ws.terminate();
            }
            resolve();
          }, 1_000);
          timeout.unref();

          const check = setInterval(() => {
            if (connections.size === 0) {
              clearTimeout(timeout);
              clearInterval(check);
              resolve();
            }
          }, 10);
          check.unref();
        });
      }

      sessionManager.clear();

      await new Promise<void>((resolve) => {
        wss.close(() => {
          resolve();
        });
      });

      await new Promise<void>((resolve) => {
        httpServer.close(() => {
          resolve();
        });
      });

      logger.info('server.stopped');
    },

    getStats: () => ({
      desktops: desktopManager.size,
      mobiles: mobileManager.size,
      sessions: sessionManager.size,
      activePairingCodes: pairingManager.activeCount
    })
  };
};
