import {
  RELAY_CLOSE_CODES,
  serializeRelayToDesktopMessage,
  serializeRelayToMobileMessage,
  type RelayDesktopAuthMessage,
  type RelayDesktopToRelayMessage,
  type RelayMobileToRelayMessage,
  type RelayToDesktopMessage,
  type RelayToMobileMessage
} from '@bgpads/shared';
import { WebSocket } from 'ws';
import type { RelayLogger } from '../config.js';
import type { DesktopManager } from '../connections/desktop-manager.js';
import type { MobileManager } from '../connections/mobile-manager.js';
import type { SessionManager } from '../connections/session-manager.js';
import type { PairingManager } from '../pairing/pairing-manager.js';
import { generateDesktopId, verifyDesktopToken } from '../security/authentication.js';
import type { SlidingWindowRateLimiter } from '../security/rate-limiter.js';

export interface RouterDependencies {
  desktopAuthToken?: string;
  desktopManager: DesktopManager;
  mobileManager: MobileManager;
  sessionManager: SessionManager;
  pairingManager: PairingManager;
  pairClaimLimiter: SlidingWindowRateLimiter;
  pairRequestLimiter: SlidingWindowRateLimiter;
  logger: RelayLogger;
}

export interface ConnectionContext {
  connectionId: string;
  ws: WebSocket;
  ip: string;
  userAgent: string;
}

const sendRaw = (ws: WebSocket, payload: string): boolean => {
  if (ws.readyState !== WebSocket.OPEN) {
    return false;
  }
  ws.send(payload);
  return true;
};

export const sendToDesktop = (ws: WebSocket, message: RelayToDesktopMessage): boolean =>
  sendRaw(ws, serializeRelayToDesktopMessage(message));

export const sendToMobile = (ws: WebSocket, message: RelayToMobileMessage): boolean =>
  sendRaw(ws, serializeRelayToMobileMessage(message));

const closeSocket = (ws: WebSocket, code: number, reason: string): void => {
  if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
    ws.close(code, reason);
  }
};

export class MessageRouter {
  constructor(private readonly deps: RouterDependencies) {}

  handleDesktopAuth(ctx: ConnectionContext, message: RelayDesktopAuthMessage): boolean {
    if (this.deps.desktopManager.getBySocket(ctx.ws)) {
      sendToDesktop(ctx.ws, {
        type: 'relay.error',
        error: { code: 'ALREADY_AUTHENTICATED', message: 'Desktop is already authenticated' }
      });
      return false;
    }

    if (!verifyDesktopToken(message.token, this.deps.desktopAuthToken)) {
      this.deps.logger.warn('desktop.auth.failed', { connectionId: ctx.connectionId, ip: ctx.ip });
      sendToDesktop(ctx.ws, {
        type: 'relay.desktop.auth.error',
        error: { code: 'AUTH_FAILED', message: 'Authentication failed' }
      });
      closeSocket(ctx.ws, RELAY_CLOSE_CODES.AUTH_FAILED, 'Authentication failed');
      return false;
    }

    const desktopId = generateDesktopId();
    this.deps.desktopManager.register({
      desktopId,
      ws: ctx.ws,
      desktopName: message.desktopName,
      version: message.version,
      ip: ctx.ip,
      connectedAt: Date.now()
    });

    this.deps.logger.info('desktop.authenticated', { desktopId, connectionId: ctx.connectionId });
    sendToDesktop(ctx.ws, {
      type: 'relay.desktop.auth.ok',
      desktopId
    });
    return true;
  }

  handleDesktopMessage(ctx: ConnectionContext, message: RelayDesktopToRelayMessage): void {
    if (message.type === 'relay.ping') {
      sendToDesktop(ctx.ws, { type: 'relay.pong', ts: message.ts });
      return;
    }
    if (message.type === 'relay.pong') {
      return;
    }
    if (message.type === 'relay.desktop.auth') {
      this.handleDesktopAuth(ctx, message);
      return;
    }

    const desktop = this.deps.desktopManager.getBySocket(ctx.ws);
    if (!desktop) {
      sendToDesktop(ctx.ws, {
        type: 'relay.error',
        error: { code: 'NOT_AUTHENTICATED', message: 'Desktop must authenticate first' }
      });
      closeSocket(ctx.ws, RELAY_CLOSE_CODES.AUTH_FAILED, 'Not authenticated');
      return;
    }

    switch (message.type) {
      case 'relay.pair.request': {
        if (!this.deps.pairRequestLimiter.consume(desktop.desktopId)) {
          this.deps.logger.warn('pair.request.rate_limited', { desktopId: desktop.desktopId });
          sendToDesktop(ctx.ws, {
            type: 'relay.pair.error',
            error: { code: 'RATE_LIMITED', message: 'Too many pairing code requests' }
          });
          return;
        }
        const { code, expiresAt } = this.deps.pairingManager.issueCode(desktop.desktopId);
        this.deps.logger.info('pair.code.issued', { desktopId: desktop.desktopId, expiresAt });
        sendToDesktop(ctx.ws, {
          type: 'relay.pair.code',
          code,
          expiresAt
        });
        return;
      }

      case 'relay.session.revoke': {
        const revoked = this.deps.sessionManager.revokeSession(desktop.desktopId, message.sessionId);
        if (!revoked) {
          sendToDesktop(ctx.ws, {
            type: 'relay.error',
            error: { code: 'SESSION_NOT_FOUND', message: 'Session not found' }
          });
          return;
        }

        const mobile = this.deps.mobileManager.getBySessionId(revoked.sessionId);
        if (mobile) {
          sendToMobile(mobile.ws, {
            type: 'relay.session.revoked',
            reason: 'revoked_by_desktop'
          });
          this.deps.mobileManager.remove(mobile.connectionId);
          closeSocket(mobile.ws, RELAY_CLOSE_CODES.SESSION_REVOKED, 'Session revoked');
        }

        this.deps.logger.info('session.revoked', {
          desktopId: desktop.desktopId,
          sessionId: revoked.sessionId
        });
        sendToDesktop(ctx.ws, {
          type: 'relay.session.disconnected',
          sessionId: revoked.sessionId,
          reason: 'revoked'
        });
        return;
      }

      case 'relay.state': {
        if (message.sessionId !== undefined) {
          const session = this.deps.sessionManager.getSession(message.sessionId);
          if (!session || session.desktopId !== desktop.desktopId) {
            sendToDesktop(ctx.ws, {
              type: 'relay.error',
              error: { code: 'FORBIDDEN_SESSION', message: 'Session does not belong to desktop' }
            });
            return;
          }
          const mobile = this.deps.mobileManager.getBySessionId(session.sessionId);
          if (mobile) {
            sendToMobile(mobile.ws, { type: 'relay.state', state: message.state });
          }
          return;
        }

        const sessions = this.deps.sessionManager.getSessionsByDesktop(desktop.desktopId);
        for (const session of sessions) {
          const mobile = this.deps.mobileManager.getBySessionId(session.sessionId);
          if (mobile) {
            sendToMobile(mobile.ws, { type: 'relay.state', state: message.state });
          }
        }
        return;
      }

      case 'relay.command.response': {
        const session = this.deps.sessionManager.getSession(message.sessionId);
        if (!session || session.desktopId !== desktop.desktopId) {
          sendToDesktop(ctx.ws, {
            type: 'relay.error',
            error: { code: 'FORBIDDEN_SESSION', message: 'Session does not belong to desktop' }
          });
          return;
        }
        const mobile = this.deps.mobileManager.getBySessionId(session.sessionId);
        if (mobile) {
          sendToMobile(mobile.ws, {
            type: 'relay.command.response',
            response: message.response
          });
        }
        return;
      }
    }
  }

  handleMobileMessage(ctx: ConnectionContext, message: RelayMobileToRelayMessage): void {
    if (message.type === 'relay.ping') {
      sendToMobile(ctx.ws, { type: 'relay.pong', ts: message.ts });
      return;
    }
    if (message.type === 'relay.pong') {
      return;
    }

    let mobile = this.deps.mobileManager.getBySocket(ctx.ws);
    if (!mobile) {
      mobile = this.deps.mobileManager.register({
        connectionId: ctx.connectionId,
        ws: ctx.ws,
        ip: ctx.ip,
        userAgent: ctx.userAgent
      });
    }

    switch (message.type) {
      case 'relay.pair.claim': {
        if (mobile.role === 'paired') {
          sendToMobile(ctx.ws, {
            type: 'relay.pair.error',
            error: { code: 'ALREADY_PAIRED', message: 'Connection is already paired' }
          });
          return;
        }

        if (!this.deps.pairClaimLimiter.consume(mobile.ip)) {
          this.deps.logger.warn('pair.claim.rate_limited', {
            connectionId: mobile.connectionId,
            ip: mobile.ip
          });
          sendToMobile(ctx.ws, {
            type: 'relay.pair.error',
            error: { code: 'RATE_LIMITED', message: 'Too many pairing attempts' }
          });
          return;
        }

        const result = this.deps.pairingManager.claimCode(message.code, mobile.ip);
        if (!result.ok) {
          this.deps.logger.warn('pair.claim.failed', {
            connectionId: mobile.connectionId,
            ip: mobile.ip,
            reason: result.reason
          });
          sendToMobile(ctx.ws, {
            type: 'relay.pair.error',
            error: {
              code: result.reason,
              message:
                result.reason === 'CODE_EXPIRED'
                  ? 'Pairing code has expired'
                  : result.reason === 'TOO_MANY_ATTEMPTS'
                    ? 'Too many failed pairing attempts'
                    : 'Invalid pairing code'
            }
          });
          return;
        }

        const desktop = this.deps.desktopManager.get(result.desktopId);
        if (!desktop) {
          sendToMobile(ctx.ws, {
            type: 'relay.pair.error',
            error: { code: 'DESKTOP_OFFLINE', message: 'Desktop is no longer online' }
          });
          return;
        }

        const session = this.deps.sessionManager.createSession({
          desktopId: desktop.desktopId,
          desktopName: desktop.desktopName,
          mobileConnectionId: mobile.connectionId,
          userAgent: mobile.userAgent
        });

        const bound = this.deps.mobileManager.bindToSession(mobile.connectionId, session.sessionId);
        if (!bound) {
          this.deps.sessionManager.revokeSession(desktop.desktopId, session.sessionId);
          sendToMobile(ctx.ws, {
            type: 'relay.pair.error',
            error: { code: 'ALREADY_PAIRED', message: 'Connection is already paired' }
          });
          return;
        }

        this.deps.logger.info('pair.claimed', {
          desktopId: desktop.desktopId,
          sessionId: session.sessionId,
          connectionId: mobile.connectionId
        });

        sendToMobile(ctx.ws, {
          type: 'relay.pair.ok',
          sessionId: session.sessionId,
          sessionToken: session.sessionToken,
          ...(desktop.desktopName ? { desktopName: desktop.desktopName } : {})
        });
        sendToMobile(ctx.ws, {
          type: 'relay.desktop.status',
          online: true
        });
        sendToDesktop(desktop.ws, {
          type: 'relay.session.connected',
          sessionId: session.sessionId,
          userAgent: mobile.userAgent,
          connectedAt: session.createdAt
        });
        return;
      }

      case 'relay.session.resume': {
        if (mobile.role === 'paired') {
          sendToMobile(ctx.ws, {
            type: 'relay.error',
            error: { code: 'ALREADY_PAIRED', message: 'Connection is already paired' }
          });
          return;
        }

        if (!this.deps.pairClaimLimiter.consume(mobile.ip)) {
          this.deps.logger.warn('session.resume.rate_limited', {
            connectionId: mobile.connectionId,
            ip: mobile.ip
          });
          sendToMobile(ctx.ws, {
            type: 'relay.error',
            error: { code: 'RATE_LIMITED', message: 'Too many resume attempts' }
          });
          return;
        }

        const result = this.deps.sessionManager.resumeSession(
          message.sessionId,
          message.sessionToken,
          mobile.connectionId,
          mobile.userAgent
        );

        if (!result.ok) {
          this.deps.logger.warn('session.resume.failed', {
            connectionId: mobile.connectionId,
            reason: result.reason
          });
          sendToMobile(ctx.ws, {
            type: 'relay.error',
            error: {
              code: result.reason,
              message:
                result.reason === 'SESSION_REVOKED'
                  ? 'Session has been revoked'
                  : 'Invalid session credentials'
            }
          });
          closeSocket(ctx.ws, RELAY_CLOSE_CODES.AUTH_FAILED, 'Invalid session');
          return;
        }

        const { session, previousMobileConnectionId } = result;
        if (previousMobileConnectionId) {
          const prev = this.deps.mobileManager.remove(previousMobileConnectionId);
          if (prev) {
            closeSocket(prev.ws, RELAY_CLOSE_CODES.PROTOCOL_ERROR, 'Replaced by resumed session');
          }
        }

        const bound = this.deps.mobileManager.bindToSession(mobile.connectionId, session.sessionId);
        if (!bound) {
          sendToMobile(ctx.ws, {
            type: 'relay.error',
            error: { code: 'ALREADY_PAIRED', message: 'Connection is already paired' }
          });
          return;
        }

        this.deps.logger.info('session.resumed', {
          sessionId: session.sessionId,
          desktopId: session.desktopId,
          connectionId: mobile.connectionId
        });

        sendToMobile(ctx.ws, {
          type: 'relay.session.resumed',
          sessionId: session.sessionId,
          ...(session.desktopName ? { desktopName: session.desktopName } : {})
        });
        sendToMobile(ctx.ws, {
          type: 'relay.desktop.status',
          online: session.desktopOnline
        });

        const desktop = this.deps.desktopManager.get(session.desktopId);
        if (desktop && session.desktopOnline) {
          sendToDesktop(desktop.ws, {
            type: 'relay.session.connected',
            sessionId: session.sessionId,
            userAgent: mobile.userAgent,
            connectedAt: Date.now()
          });
        }
        return;
      }

      case 'relay.command.request': {
        if (mobile.role !== 'paired' || !mobile.sessionId) {
          sendToMobile(ctx.ws, {
            type: 'relay.error',
            error: { code: 'NOT_PAIRED', message: 'Mobile must pair before sending commands' }
          });
          return;
        }

        const session = this.deps.sessionManager.getSession(mobile.sessionId);
        if (!session) {
          sendToMobile(ctx.ws, {
            type: 'relay.error',
            error: { code: 'SESSION_REVOKED', message: 'Session is no longer valid' }
          });
          closeSocket(ctx.ws, RELAY_CLOSE_CODES.SESSION_REVOKED, 'Session invalid');
          return;
        }

        const desktop = this.deps.desktopManager.get(session.desktopId);
        if (!session.desktopOnline || !desktop) {
          sendToMobile(ctx.ws, {
            type: 'relay.error',
            error: { code: 'DESKTOP_OFFLINE', message: 'Desktop is currently offline' }
          });
          return;
        }

        this.deps.sessionManager.touch(session.sessionId);
        sendToDesktop(desktop.ws, {
          type: 'relay.command.request',
          sessionId: session.sessionId,
          request: message.request
        });
        return;
      }
    }
  }

  handleDisconnect(ctx: ConnectionContext): void {
    const desktop = this.deps.desktopManager.removeBySocket(ctx.ws);
    if (desktop) {
      this.deps.pairingManager.invalidateByDesktop(desktop.desktopId);
      const affected = this.deps.sessionManager.markDesktopOffline(desktop.desktopId);
      for (const session of affected) {
        const mobile = this.deps.mobileManager.getBySessionId(session.sessionId);
        if (mobile) {
          sendToMobile(mobile.ws, {
            type: 'relay.desktop.status',
            online: false
          });
        }
      }
      this.deps.logger.info('desktop.disconnected', {
        desktopId: desktop.desktopId,
        affectedSessions: affected.length
      });
      return;
    }

    const mobile = this.deps.mobileManager.removeBySocket(ctx.ws);
    if (mobile && mobile.sessionId) {
      const session = this.deps.sessionManager.detachMobile(mobile.sessionId, mobile.connectionId);
      if (session && session.desktopOnline) {
        const desktopRecord = this.deps.desktopManager.get(session.desktopId);
        if (desktopRecord) {
          sendToDesktop(desktopRecord.ws, {
            type: 'relay.session.disconnected',
            sessionId: session.sessionId,
            reason: 'mobile_disconnected'
          });
        }
      }
      this.deps.logger.info('mobile.disconnected', {
        connectionId: mobile.connectionId,
        sessionId: mobile.sessionId
      });
      return;
    }

    this.deps.logger.info('client.disconnected', { connectionId: ctx.connectionId });
  }
}
