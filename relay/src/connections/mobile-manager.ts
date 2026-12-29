import type { WebSocket } from 'ws';

export type MobileRole = 'unpaired' | 'paired';

export interface MobileRecord {
  connectionId: string;
  ws: WebSocket;
  ip: string;
  userAgent: string;
  connectedAt: number;
  role: MobileRole;
  sessionId: string | null;
}

export class MobileManager {
  private readonly mobiles = new Map<string, MobileRecord>();
  private readonly socketToConnectionId = new Map<WebSocket, string>();
  private readonly sessionToConnectionId = new Map<string, string>();

  register(input: {
    connectionId: string;
    ws: WebSocket;
    ip: string;
    userAgent: string;
    connectedAt?: number;
  }): MobileRecord {
    const record: MobileRecord = {
      connectionId: input.connectionId,
      ws: input.ws,
      ip: input.ip,
      userAgent: input.userAgent,
      connectedAt: input.connectedAt ?? Date.now(),
      role: 'unpaired',
      sessionId: null
    };
    this.mobiles.set(record.connectionId, record);
    this.socketToConnectionId.set(record.ws, record.connectionId);
    return record;
  }

  get(connectionId: string): MobileRecord | undefined {
    return this.mobiles.get(connectionId);
  }

  getBySocket(ws: WebSocket): MobileRecord | undefined {
    const connectionId = this.socketToConnectionId.get(ws);
    return connectionId ? this.mobiles.get(connectionId) : undefined;
  }

  getBySessionId(sessionId: string): MobileRecord | undefined {
    const connectionId = this.sessionToConnectionId.get(sessionId);
    return connectionId ? this.mobiles.get(connectionId) : undefined;
  }

  /**
   * Binds a mobile connection to a single session immutably.
   * Rejects re-binding an already paired connection to a different session.
   */
  bindToSession(connectionId: string, sessionId: string): boolean {
    const record = this.mobiles.get(connectionId);
    if (!record) return false;
    if (record.role === 'paired' && record.sessionId !== sessionId) {
      return false;
    }

    const previousHolder = this.sessionToConnectionId.get(sessionId);
    if (previousHolder && previousHolder !== connectionId) {
      const prevRecord = this.mobiles.get(previousHolder);
      if (prevRecord) {
        prevRecord.sessionId = null;
        prevRecord.role = 'unpaired';
      }
    }

    record.role = 'paired';
    record.sessionId = sessionId;
    this.sessionToConnectionId.set(sessionId, connectionId);
    return true;
  }

  remove(connectionId: string): MobileRecord | undefined {
    const record = this.mobiles.get(connectionId);
    if (!record) return undefined;
    this.mobiles.delete(connectionId);
    this.socketToConnectionId.delete(record.ws);
    if (record.sessionId && this.sessionToConnectionId.get(record.sessionId) === connectionId) {
      this.sessionToConnectionId.delete(record.sessionId);
    }
    return record;
  }

  removeBySocket(ws: WebSocket): MobileRecord | undefined {
    const connectionId = this.socketToConnectionId.get(ws);
    if (!connectionId) return undefined;
    return this.remove(connectionId);
  }

  list(): MobileRecord[] {
    return Array.from(this.mobiles.values());
  }

  get size(): number {
    return this.mobiles.size;
  }
}
