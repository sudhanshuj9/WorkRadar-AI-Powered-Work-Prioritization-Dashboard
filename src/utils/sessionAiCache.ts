import type { BriefLine } from './aiGuards';

export interface CachedBriefSession {
  lines: BriefLine[];
  generatedAt: string;
  cached: boolean;
}

const BRIEF_PREFIX = 'workradar:brief:v1:';
const NUDGE_PREFIX = 'workradar:nudge:v1:';
const REGEN_PREFIX = 'workradar:brief-regen-until:v1:';
const QUOTA_KEY = 'workradar:quota-cooldown-until:v1';

function readStorage(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

function removeStorage(key: string): void {
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // Ignore
  }
}

export function loadCachedBrief(uid: string): CachedBriefSession | null {
  const raw = readStorage(`${BRIEF_PREFIX}${uid}`);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<CachedBriefSession>;
    if (
      !Array.isArray(parsed.lines) ||
      parsed.lines.length !== 3 ||
      typeof parsed.generatedAt !== 'string'
    ) {
      return null;
    }
    return {
      lines: parsed.lines as BriefLine[],
      generatedAt: parsed.generatedAt,
      cached: Boolean(parsed.cached),
    };
  } catch {
    return null;
  }
}

export function saveCachedBrief(uid: string, entry: CachedBriefSession): void {
  writeStorage(`${BRIEF_PREFIX}${uid}`, JSON.stringify(entry));
}

export function loadCachedNudge(
  uid: string,
  itemId: string,
  tone: 'direct' | 'collaborative'
): string | null {
  const raw = readStorage(`${NUDGE_PREFIX}${uid}:${itemId}:${tone}`);
  if (!raw) return null;
  return raw.trim() ? raw : null;
}

export function saveCachedNudge(
  uid: string,
  itemId: string,
  tone: 'direct' | 'collaborative',
  message: string
): void {
  writeStorage(`${NUDGE_PREFIX}${uid}:${itemId}:${tone}`, message);
}

export function loadRegenerateCooldownUntil(uid: string): number {
  const raw = readStorage(`${REGEN_PREFIX}${uid}`);
  const parsed = raw ? Number(raw) : 0;
  return Number.isFinite(parsed) && parsed > Date.now() ? parsed : 0;
}

export function saveRegenerateCooldownUntil(uid: string, untilMs: number): void {
  writeStorage(`${REGEN_PREFIX}${uid}`, String(untilMs));
}

export function loadQuotaCooldownUntil(): number {
  const raw = readStorage(QUOTA_KEY);
  const parsed = raw ? Number(raw) : 0;
  return Number.isFinite(parsed) && parsed > Date.now() ? parsed : 0;
}

export function saveQuotaCooldownUntil(untilMs: number): void {
  if (untilMs > Date.now()) {
    writeStorage(QUOTA_KEY, String(untilMs));
  } else {
    removeStorage(QUOTA_KEY);
  }
}

export function clearUserAiSessionCache(uid: string): void {
  removeStorage(`${BRIEF_PREFIX}${uid}`);
  removeStorage(`${REGEN_PREFIX}${uid}`);
  try {
    const prefix = `${NUDGE_PREFIX}${uid}:`;
    const toRemove: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i += 1) {
      const key = window.sessionStorage.key(i);
      if (key && key.startsWith(prefix)) {
        toRemove.push(key);
      }
    }
    for (const key of toRemove) {
      window.sessionStorage.removeItem(key);
    }
  } catch {
    // Ignore
  }
}
