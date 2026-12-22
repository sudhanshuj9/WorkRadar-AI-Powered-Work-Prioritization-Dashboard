import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createQuotaCooldown,
  createTtlCache,
  formatRemainingCooldown,
  QUOTA_COOLDOWN_MS,
  serializeBriefCacheInput,
  serializeNudgeCacheInput,
  SERVER_CACHE_TTL_MS,
} from './aiCache';

describe('serializeBriefCacheInput and serializeNudgeCacheInput', () => {
  it('produces identical canonical keys regardless of brief item order', () => {
    const k1 = serializeBriefCacheInput([
      { id: 2, score: 88, owner: 'priya', status: 'active' },
      { id: 1, score: 100, owner: 'ananya', status: 'active' },
    ]);
    const k2 = serializeBriefCacheInput([
      { id: 1, score: 100, owner: 'ananya', status: 'active' },
      { id: 2, score: 88, owner: 'priya', status: 'active' },
    ]);
    const k3 = serializeBriefCacheInput([
      { id: 1, score: 90, owner: 'ananya', status: 'active' },
      { id: 2, score: 88, owner: 'priya', status: 'active' },
    ]);
    assert.equal(k1, k2);
    assert.notEqual(k1, k3);
  });

  it('distinguishes nudge tone and item id cleanly', () => {
    const direct = serializeNudgeCacheInput({ id: 1, tone: 'direct', score: 100, owner: 'ananya', status: 'active' });
    const collab = serializeNudgeCacheInput({ id: 1, tone: 'collaborative', score: 100, owner: 'ananya', status: 'active' });
    const other = serializeNudgeCacheInput({ id: 2, tone: 'direct', score: 100, owner: 'ananya', status: 'active' });
    assert.notEqual(direct, collab);
    assert.notEqual(direct, other);
  });
});

describe('createTtlCache', () => {
  it('caches entries for 6 hours and expires them afterwards', () => {
    const cache = createTtlCache<string>({ ttlMs: SERVER_CACHE_TTL_MS, maxEntries: 3 });
    cache.set('a', 'first-brief', 1000);
    assert.equal(cache.get('a', 1000 + SERVER_CACHE_TTL_MS - 1), 'first-brief');
    assert.equal(cache.get('a', 1000 + SERVER_CACHE_TTL_MS), undefined);
  });

  it('bounds cache size to maxEntries', () => {
    const cache = createTtlCache<number>({ ttlMs: 10_000, maxEntries: 2 });
    cache.set('k1', 1, 100);
    cache.set('k2', 2, 200);
    cache.set('k3', 3, 300);
    assert.equal(cache.size(), 2);
    assert.equal(cache.get('k1', 400), undefined);
    assert.equal(cache.get('k3', 400), 3);
  });
});

describe('createQuotaCooldown', () => {
  it('stays active for 10 minutes after a 429 trip and exposes remaining seconds', () => {
    const cooldown = createQuotaCooldown(QUOTA_COOLDOWN_MS);
    assert.equal(cooldown.check(1000).active, false);

    const tripped = cooldown.trip(1000);
    assert.equal(tripped.active, true);
    assert.equal(tripped.retryAfterSeconds, 600);

    const mid = cooldown.check(1000 + 95_000);
    assert.equal(mid.active, true);
    assert.equal(mid.retryAfterSeconds, 505);

    const after = cooldown.check(1000 + QUOTA_COOLDOWN_MS);
    assert.equal(after.active, false);
    assert.equal(after.retryAfterSeconds, 0);
  });
});

describe('formatRemainingCooldown', () => {
  it('formats minutes and seconds concisely', () => {
    assert.equal(formatRemainingCooldown(0), '0s');
    assert.equal(formatRemainingCooldown(45), '45s');
    assert.equal(formatRemainingCooldown(60), '1m');
    assert.equal(formatRemainingCooldown(599), '9m 59s');
  });
});
