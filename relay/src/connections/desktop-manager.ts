import type { WebSocket } from 'ws';

export interface DesktopRecord {
  desktopId: string;
  ws: WebSocket;
  desktopName?: string;
  version?: string;
  ip: string;
  connectedAt: number;
}

export class DesktopManager {
  private readonly desktops = new Map<string, DesktopRecord>();
  private readonly socketToDesktopId = new Map<WebSocket, string>();

  register(record: DesktopRecord): DesktopRecord {
    const existing = this.desktops.get(record.desktopId);
    if (existing) {
      this.socketToDesktopId.delete(existing.ws);
    }
    this.desktops.set(record.desktopId, record);
    this.socketToDesktopId.set(record.ws, record.desktopId);
    return record;
  }

  get(desktopId: string): DesktopRecord | undefined {
    return this.desktops.get(desktopId);
  }

  getBySocket(ws: WebSocket): DesktopRecord | undefined {
    const desktopId = this.socketToDesktopId.get(ws);
    return desktopId ? this.desktops.get(desktopId) : undefined;
  }

  remove(desktopId: string): DesktopRecord | undefined {
    const existing = this.desktops.get(desktopId);
    if (!existing) return undefined;
    this.desktops.delete(desktopId);
    this.socketToDesktopId.delete(existing.ws);
    return existing;
  }

  removeBySocket(ws: WebSocket): DesktopRecord | undefined {
    const desktopId = this.socketToDesktopId.get(ws);
    if (!desktopId) return undefined;
    return this.remove(desktopId);
  }

  list(): DesktopRecord[] {
    return Array.from(this.desktops.values());
  }

  get size(): number {
    return this.desktops.size;
  }
}
