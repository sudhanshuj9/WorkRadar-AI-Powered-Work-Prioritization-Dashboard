/**
 * Pure, browser-safe helpers for AI response caching, quota cooldown tracking,
 * canonical input serialization, and countdown formatting.
 */

export const SERVER_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
export const QUOTA_COOLDOWN_MS = 10 * 60 * 1000; // 10 minutes
export const REGENERATE_COOLDOWN_MS = 60 * 1000; // 60 seconds

export interface BriefCacheEntryInput {
  id: number;
  score: number;
  owner: string;
  status: string;
}

export interface NudgeCacheEntryInput {
  id: number;
  tone: string;
  score?: number;
  owner?: string;
  status?: string;
}

/**
 * Deterministic canonical JSON string for validated brief inputs so identical
 * state always maps to the same cache key regardless of array order.
 */
export function serializeBriefCacheInput(
  items: ReadonlyArray<BriefCacheEntryInput>
): string {
  const canonical = [...items]
    .sort((a, b) => a.id - b.id)
    .map((item) => ({
      id: item.id,
      score: Math.round(item.score),
      owner: item.owner,
      status: item.status,
    }));
  return JSON.stringify({ kind: 'brief', items: canonical });
}

/**
 * Deterministic canonical JSON string for validated nudge inputs.
 */
export function serializeNudgeCacheInput(input: NudgeCacheEntryInput): string {
  return JSON.stringify({
    kind: 'nudge',
    id: input.id,
    tone: input.tone,
    score: input.score === undefined ? null : Math.round(input.score),
    owner: input.owner ?? null,
    status: input.status ?? null,
  });
}

export interface TtlCacheOptions {
  ttlMs: number;
  maxEntries?: number;
}

export function createTtlCache<T>(options: TtlCacheOptions) {
  const { ttlMs, maxEntries = 200 } = options;
  const store = new Map<string, { value: T; expiresAt: number }>();

  function prune(now: number) {
    for (const [key, entry] of store.entries()) {
      if (now >= entry.expiresAt) {
        store.delete(key);
      }
    }
    while (store.size > maxEntries) {
      const oldest = store.keys().next().value;
      if (oldest === undefined) break;
      store.delete(oldest);
    }
  }

  return {
    get(key: string, now = Date.now()): T | undefined {
      const entry = store.get(key);
      if (!entry) return undefined;
      if (now >= entry.expiresAt) {
        store.delete(key);
        return undefined;
      }
      return entry.value;
    },
    set(key: string, value: T, now = Date.now()): void {
      store.set(key, { value, expiresAt: now + ttlMs });
      if (store.size > maxEntries) {
        prune(now);
      }
    },
    clear(): void {
      store.clear();
    },
    size(): number {
      return store.size;
    },
  };
}

export interface QuotaCooldownStatus {
  active: boolean;
  retryAfterSeconds: number;
  untilMs: number;
}

export function createQuotaCooldown(durationMs = QUOTA_COOLDOWN_MS) {
  let cooldownUntilMs = 0;

  return {
    trip(now = Date.now()): QuotaCooldownStatus {
      cooldownUntilMs = now + durationMs;
      return {
        active: true,
        retryAfterSeconds: Math.ceil(durationMs / 1000),
        untilMs: cooldownUntilMs,
      };
    },
    check(now = Date.now()): QuotaCooldownStatus {
      if (cooldownUntilMs <= now) {
        cooldownUntilMs = 0;
        return { active: false, retryAfterSeconds: 0, untilMs: 0 };
      }
      const remainingMs = cooldownUntilMs - now;
      return {
        active: true,
        retryAfterSeconds: Math.ceil(remainingMs / 1000),
        untilMs: cooldownUntilMs,
      };
    },
    reset(): void {
      cooldownUntilMs = 0;
    },
  };
}

export function formatRemainingCooldown(totalSeconds: number): string {
  const clamped = Math.max(0, Math.ceil(totalSeconds));
  if (clamped >= 60) {
    const mins = Math.floor(clamped / 60);
    const secs = clamped % 60;
    return secs === 0 ? `${mins}m` : `${mins}m ${secs}s`;
  }
  return `${clamped}s`;
}
