import { isValidRelayPairingCode } from '@bgpads/shared';
import { generatePairingCode } from '../security/authentication.js';

interface PairingEntry {
  code: string;
  desktopId: string;
  createdAt: number;
  expiresAt: number;
}

interface FailedAttemptWindow {
  count: number;
  resetAt: number;
}

export type ClaimCodeResult =
  | { ok: true; desktopId: string }
  | { ok: false; reason: 'CODE_INVALID' | 'CODE_EXPIRED' | 'TOO_MANY_ATTEMPTS' };

const MAX_CODE_GENERATION_RETRIES = 10;

export class PairingManager {
  private readonly entries = new Map<string, PairingEntry>();
  private readonly desktopToCode = new Map<string, string>();
  private readonly failedAttemptsByIp = new Map<string, FailedAttemptWindow>();
  private globalFailedAttempts: FailedAttemptWindow | null = null;

  constructor(
    private readonly ttlMs: number,
    private readonly maxAttempts: number,
    private readonly maxGlobalAttempts = 25
  ) {}

  /**
   * Issues a fresh single-use CSPRNG pairing code for a desktop.
   * Invalidates any previous unused code belonging to the same desktop.
   */
  issueCode(desktopId: string, now = Date.now()): { code: string; expiresAt: number } {
    this.invalidateByDesktop(desktopId);

    let code = '';
    for (let attempt = 0; attempt < MAX_CODE_GENERATION_RETRIES; attempt += 1) {
      const candidate = generatePairingCode();
      if (!this.entries.has(candidate)) {
        code = candidate;
        break;
      }
    }
    if (!code) {
      throw new Error('Failed to generate unique pairing code');
    }

    const expiresAt = now + this.ttlMs;
    this.entries.set(code, { code, desktopId, createdAt: now, expiresAt });
    this.desktopToCode.set(desktopId, code);
    return { code, expiresAt };
  }

  /**
   * Atomically validates and consumes a pairing code.
   * Protects against expiry, reuse, and brute-force guessing via per-IP attempt lockouts.
   */
  claimCode(code: string, ip: string, now = Date.now()): ClaimCodeResult {
    if (this.isGlobalLocked(now) || this.isIpLocked(ip, now)) {
      return { ok: false, reason: 'TOO_MANY_ATTEMPTS' };
    }

    if (!isValidRelayPairingCode(code)) {
      this.recordFailure(ip, now);
      return { ok: false, reason: 'CODE_INVALID' };
    }

    const entry = this.entries.get(code);
    if (!entry) {
      this.recordFailure(ip, now);
      return { ok: false, reason: 'CODE_INVALID' };
    }

    if (now >= entry.expiresAt) {
      this.deleteEntry(entry);
      this.recordFailure(ip, now);
      return { ok: false, reason: 'CODE_EXPIRED' };
    }

    // Consume immediately (single-use)
    this.deleteEntry(entry);
    this.failedAttemptsByIp.delete(ip);
    return { ok: true, desktopId: entry.desktopId };
  }

  invalidateByDesktop(desktopId: string): boolean {
    const code = this.desktopToCode.get(desktopId);
    if (!code) return false;
    this.desktopToCode.delete(desktopId);
    return this.entries.delete(code);
  }

  cleanupExpired(now = Date.now()): number {
    let removed = 0;
    for (const entry of this.entries.values()) {
      if (now >= entry.expiresAt) {
        this.deleteEntry(entry);
        removed += 1;
      }
    }
    for (const [ip, window] of this.failedAttemptsByIp) {
      if (now >= window.resetAt) {
        this.failedAttemptsByIp.delete(ip);
      }
    }
    if (this.globalFailedAttempts && now >= this.globalFailedAttempts.resetAt) {
      this.globalFailedAttempts = null;
    }
    return removed;
  }

  get activeCount(): number {
    return this.entries.size;
  }

  private deleteEntry(entry: PairingEntry): void {
    this.entries.delete(entry.code);
    if (this.desktopToCode.get(entry.desktopId) === entry.code) {
      this.desktopToCode.delete(entry.desktopId);
    }
  }

  private isIpLocked(ip: string, now: number): boolean {
    const window = this.failedAttemptsByIp.get(ip);
    if (!window) return false;
    if (now >= window.resetAt) {
      this.failedAttemptsByIp.delete(ip);
      return false;
    }
    return window.count >= this.maxAttempts;
  }

  private isGlobalLocked(now: number): boolean {
    if (!this.globalFailedAttempts) return false;
    if (now >= this.globalFailedAttempts.resetAt) {
      this.globalFailedAttempts = null;
      return false;
    }
    return this.globalFailedAttempts.count >= this.maxGlobalAttempts;
  }

  private recordFailure(ip: string, now: number): void {
    const existing = this.failedAttemptsByIp.get(ip);
    if (!existing || now >= existing.resetAt) {
      this.failedAttemptsByIp.set(ip, { count: 1, resetAt: now + this.ttlMs });
    } else {
      existing.count += 1;
    }

    if (!this.globalFailedAttempts || now >= this.globalFailedAttempts.resetAt) {
      this.globalFailedAttempts = { count: 1, resetAt: now + this.ttlMs };
    } else {
      this.globalFailedAttempts.count += 1;
    }
  }
}
