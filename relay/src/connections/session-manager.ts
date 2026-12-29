import {
  generateSessionId,
  generateSessionToken,
  safeCompare
} from '../security/authentication.js';

export interface SessionRecord {
  sessionId: string;
  sessionToken: string;
  desktopId: string;
  desktopName?: string;
  desktopOnline: boolean;
  desktopOfflineAt: number | null;
  mobileConnectionId: string | null;
  mobileDetachedAt: number | null;
  userAgent: string;
  createdAt: number;
  lastActivityAt: number;
  revoked: boolean;
}

export type ResumeSessionResult =
  | { ok: true; session: SessionRecord; previousMobileConnectionId: string | null }
  | { ok: false; reason: 'SESSION_INVALID' | 'SESSION_REVOKED' };

export class SessionManager {
  private readonly sessions = new Map<string, SessionRecord>();
  private readonly desktopSessions = new Map<string, Set<string>>();

  createSession(input: {
    desktopId: string;
    desktopName?: string;
    mobileConnectionId: string;
    userAgent: string;
    now?: number;
  }): SessionRecord {
    const now = input.now ?? Date.now();
    const session: SessionRecord = {
      sessionId: generateSessionId(),
      sessionToken: generateSessionToken(),
      desktopId: input.desktopId,
      desktopName: input.desktopName,
      desktopOnline: true,
      desktopOfflineAt: null,
      mobileConnectionId: input.mobileConnectionId,
      mobileDetachedAt: null,
      userAgent: input.userAgent,
      createdAt: now,
      lastActivityAt: now,
      revoked: false
    };

    this.sessions.set(session.sessionId, session);
    let ids = this.desktopSessions.get(session.desktopId);
    if (!ids) {
      ids = new Set();
      this.desktopSessions.set(session.desktopId, ids);
    }
    ids.add(session.sessionId);
    return session;
  }

  getSession(sessionId: string): SessionRecord | undefined {
    const session = this.sessions.get(sessionId);
    if (!session || session.revoked) return undefined;
    return session;
  }

  getSessionsByDesktop(desktopId: string): SessionRecord[] {
    const ids = this.desktopSessions.get(desktopId);
    if (!ids) return [];
    const result: SessionRecord[] = [];
    for (const id of ids) {
      const session = this.sessions.get(id);
      if (session && !session.revoked) {
        result.push(session);
      }
    }
    return result;
  }

  resumeSession(
    sessionId: string,
    sessionToken: string,
    newMobileConnectionId: string,
    userAgent: string,
    now = Date.now()
  ): ResumeSessionResult {
    const session = this.sessions.get(sessionId);
    if (!session) {
      return { ok: false, reason: 'SESSION_INVALID' };
    }
    if (session.revoked) {
      return { ok: false, reason: 'SESSION_REVOKED' };
    }
    if (!safeCompare(session.sessionToken, sessionToken)) {
      return { ok: false, reason: 'SESSION_INVALID' };
    }

    const previousMobileConnectionId =
      session.mobileConnectionId && session.mobileConnectionId !== newMobileConnectionId
        ? session.mobileConnectionId
        : null;

    session.mobileConnectionId = newMobileConnectionId;
    session.mobileDetachedAt = null;
    session.userAgent = userAgent;
    session.lastActivityAt = now;

    return { ok: true, session, previousMobileConnectionId };
  }

  detachMobile(sessionId: string, mobileConnectionId: string, now = Date.now()): SessionRecord | undefined {
    const session = this.sessions.get(sessionId);
    if (!session) return undefined;
    if (session.mobileConnectionId === mobileConnectionId) {
      session.mobileConnectionId = null;
      session.mobileDetachedAt = now;
      session.lastActivityAt = now;
    }
    return session;
  }

  touch(sessionId: string, now = Date.now()): void {
    const session = this.sessions.get(sessionId);
    if (session && !session.revoked) {
      session.lastActivityAt = now;
    }
  }

  markDesktopOffline(desktopId: string, now = Date.now()): SessionRecord[] {
    const affected = this.getSessionsByDesktop(desktopId);
    for (const session of affected) {
      session.desktopOnline = false;
      session.desktopOfflineAt = now;
      session.lastActivityAt = now;
    }
    return affected;
  }

  /**
   * Revokes a session strictly if it belongs to the requesting desktopId.
   */
  revokeSession(desktopId: string, sessionId: string): SessionRecord | null {
    const session = this.sessions.get(sessionId);
    if (!session || session.desktopId !== desktopId) {
      return null;
    }
    session.revoked = true;
    this.deleteSessionInternal(session);
    return session;
  }

  cleanupExpired(offlineTtlMs: number, now = Date.now()): SessionRecord[] {
    const removed: SessionRecord[] = [];
    for (const session of this.sessions.values()) {
      const desktopExpired =
        !session.desktopOnline &&
        session.desktopOfflineAt !== null &&
        now - session.desktopOfflineAt >= offlineTtlMs;
      const mobileExpired =
        session.mobileConnectionId === null &&
        session.mobileDetachedAt !== null &&
        now - session.mobileDetachedAt >= offlineTtlMs;

      if (desktopExpired || mobileExpired) {
        this.deleteSessionInternal(session);
        removed.push(session);
      }
    }
    return removed;
  }

  clear(): void {
    this.sessions.clear();
    this.desktopSessions.clear();
  }

  get size(): number {
    return this.sessions.size;
  }

  private deleteSessionInternal(session: SessionRecord): void {
    this.sessions.delete(session.sessionId);
    const ids = this.desktopSessions.get(session.desktopId);
    if (ids) {
      ids.delete(session.sessionId);
      if (ids.size === 0) {
        this.desktopSessions.delete(session.desktopId);
      }
    }
  }
}
