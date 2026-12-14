/**
 * Minimal in-process metrics. One process shows its own numbers.
 * In production, send these to your metrics system (OpenTelemetry, StatsD).
 */
export class Metrics {
  private static counters = new Map<string, number>();
  private static startedAt = Date.now();

  public static inc(name: string, value = 1): void {
    const current = this.counters.get(name) || 0;
    this.counters.set(name, current + value);
  }

  public static snapshot() {
    const counters: Record<string, number> = {};
    for (const [key, value] of this.counters.entries()) {
      counters[key] = value;
    }
    const memory = typeof process !== "undefined" ? process.memoryUsage() : null;
    return {
      uptimeSeconds: Math.round((Date.now() - this.startedAt) / 1000),
      counters,
      memory: memory
        ? {
            rssBytes: memory.rss,
            heapUsedBytes: memory.heapUsed
          }
        : null
    };
  }

  public static reset(): void {
    this.counters.clear();
    this.startedAt = Date.now();
  }
}

/**
 * Fixed window rate limiter. Good enough to stop runaway clients in one process.
 */
export class RateLimiter {
  private buckets = new Map<string, { count: number; resetAt: number }>();

  constructor(
    private limitPerWindow: number,
    private windowMs: number
  ) {}

  public take(key: string): boolean {
    const now = Date.now();
    const bucket = this.buckets.get(key);

    if (!bucket || bucket.resetAt <= now) {
      this.buckets.set(key, { count: 1, resetAt: now + this.windowMs });
      return true;
    }

    if (bucket.count >= this.limitPerWindow) return false;
    bucket.count += 1;
    return true;
  }

  public reset(): void {
    this.buckets.clear();
  }
}

/**
 * Remembers the result of a write for a short time, so a retry does not apply twice.
 */
export class IdempotencyStore {
  private entries = new Map<string, { at: number; value: unknown }>();

  constructor(private ttlMs = 10 * 60 * 1000) {}

  public get<T>(key: string): T | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (Date.now() - entry.at > this.ttlMs) {
      this.entries.delete(key);
      return undefined;
    }
    return entry.value as T;
  }

  public set(key: string, value: unknown): void {
    this.prune();
    this.entries.set(key, { at: Date.now(), value });
  }

  public size(): number {
    return this.entries.size;
  }

  public reset(): void {
    this.entries.clear();
  }

  private prune(): void {
    const now = Date.now();
    for (const [key, entry] of this.entries.entries()) {
      if (now - entry.at > this.ttlMs) this.entries.delete(key);
    }
  }
}
