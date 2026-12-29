interface BucketState {
  tokens: number;
  lastRefillAt: number;
}

/**
 * In-memory token bucket rate limiter keyed by connection ID or IP.
 * Allows short bursts while enforcing sustained rate limits.
 */
export class TokenBucketRateLimiter {
  private readonly buckets = new Map<string, BucketState>();
  private readonly refillPerMs: number;

  constructor(
    private readonly ratePerSecond: number,
    private readonly burstCapacity: number
  ) {
    this.refillPerMs = ratePerSecond / 1000;
  }

  consume(key: string, cost = 1, now = Date.now()): boolean {
    if (this.ratePerSecond <= 0 || this.burstCapacity <= 0) {
      return false;
    }

    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = { tokens: this.burstCapacity, lastRefillAt: now };
      this.buckets.set(key, bucket);
    } else {
      const elapsed = Math.max(0, now - bucket.lastRefillAt);
      if (elapsed > 0) {
        bucket.tokens = Math.min(
          this.burstCapacity,
          bucket.tokens + elapsed * this.refillPerMs
        );
        bucket.lastRefillAt = now;
      }
    }

    if (bucket.tokens < cost) {
      return false;
    }

    bucket.tokens -= cost;
    return true;
  }

  delete(key: string): void {
    this.buckets.delete(key);
  }

  prune(maxIdleMs: number, now = Date.now()): void {
    for (const [key, bucket] of this.buckets) {
      if (now - bucket.lastRefillAt >= maxIdleMs) {
        this.buckets.delete(key);
      }
    }
  }
}

/**
 * In-memory sliding window rate limiter for sensitive operations (pairing claim/request).
 */
export class SlidingWindowRateLimiter {
  private readonly windows = new Map<string, number[]>();

  constructor(
    private readonly maxEvents: number,
    private readonly windowMs: number
  ) {}

  consume(key: string, now = Date.now()): boolean {
    if (this.maxEvents <= 0) {
      return false;
    }

    const cutoff = now - this.windowMs;
    const existing = this.windows.get(key);
    const active = existing ? existing.filter((ts) => ts > cutoff) : [];

    if (active.length >= this.maxEvents) {
      this.windows.set(key, active);
      return false;
    }

    active.push(now);
    this.windows.set(key, active);
    return true;
  }

  delete(key: string): void {
    this.windows.delete(key);
  }

  prune(now = Date.now()): void {
    const cutoff = now - this.windowMs;
    for (const [key, timestamps] of this.windows) {
      const active = timestamps.filter((ts) => ts > cutoff);
      if (active.length === 0) {
        this.windows.delete(key);
      } else {
        this.windows.set(key, active);
      }
    }
  }
}
