import type { TeamMemberId, WorkItem, WorkItemStatus } from '../types';

export type NumericItemId = 1 | 2 | 3 | 4 | 5;
export type NudgeTone = 'direct' | 'collaborative';

export interface ValidatedBriefItemInput {
  id: NumericItemId;
  score: number;
  owner: TeamMemberId;
  status: WorkItemStatus;
}

export interface ValidatedBriefRequest {
  items: ValidatedBriefItemInput[];
}

export interface ValidatedNudgeRequest {
  id: NumericItemId;
  tone: NudgeTone;
  score?: number;
  owner?: TeamMemberId;
  status?: WorkItemStatus;
}

export interface BriefLine {
  text: string;
  sourceIds: NumericItemId[];
}

export const ITEM_NUMERIC_ID_MAP: Record<NumericItemId, string> = {
  1: 'item-login-bug',
  2: 'item-slide-deck',
  3: 'item-certificates',
  4: 'item-checkout-retry',
  5: 'item-leaderboard',
};

const ITEM_ID_TO_NUMERIC: Record<string, NumericItemId> = {
  'item-login-bug': 1,
  'item-slide-deck': 2,
  'item-certificates': 3,
  'item-checkout-retry': 4,
  'item-leaderboard': 5,
};

export const VALID_TEAM_MEMBER_IDS = new Set<string>([
  'ananya',
  'rohan',
  'kabir',
  'meera',
  'dev',
  'priya',
  'siddharth',
]);

export const VALID_ITEM_STATUSES = new Set<string>(['active', 'done', 'snoozed']);
export const VALID_NUDGE_TONES = new Set<string>(['direct', 'collaborative']);

const BRIEF_ROOT_KEYS = new Set(['items']);
const BRIEF_ITEM_KEYS = new Set(['id', 'score', 'owner', 'status']);
const NUDGE_ROOT_KEYS = new Set(['id', 'tone', 'score', 'owner', 'status']);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isNumericItemId(value: unknown): value is NumericItemId {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= 5
  );
}

export function numericIdFromItemId(itemId: string): NumericItemId | null {
  return ITEM_ID_TO_NUMERIC[itemId] ?? null;
}

export function itemIdFromNumericId(id: NumericItemId): string {
  return ITEM_NUMERIC_ID_MAP[id];
}

function hasOnlyAllowedKeys(
  obj: Record<string, unknown>,
  allowed: Set<string>
): string | null {
  for (const key of Object.keys(obj)) {
    if (!allowed.has(key)) {
      return key;
    }
  }
  return null;
}

function validateScore(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100;
}

export function validateBriefRequestBody(
  body: unknown
): { ok: true; data: ValidatedBriefRequest } | { ok: false; error: string } {
  if (!isPlainObject(body)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }

  const extraRootKey = hasOnlyAllowedKeys(body, BRIEF_ROOT_KEYS);
  if (extraRootKey) {
    return { ok: false, error: `Unexpected field "${extraRootKey}".` };
  }

  if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 5) {
    return { ok: false, error: 'items must be an array containing 1 to 5 items.' };
  }

  const seenIds = new Set<number>();
  const validatedItems: ValidatedBriefItemInput[] = [];

  for (let idx = 0; idx < body.items.length; idx += 1) {
    const entry = body.items[idx];
    if (!isPlainObject(entry)) {
      return { ok: false, error: `items[${idx}] must be an object.` };
    }

    const extraItemKey = hasOnlyAllowedKeys(entry, BRIEF_ITEM_KEYS);
    if (extraItemKey) {
      return {
        ok: false,
        error: `Unexpected field "${extraItemKey}" in items[${idx}].`,
      };
    }

    if (!isNumericItemId(entry.id)) {
      return { ok: false, error: `items[${idx}].id must be an integer from 1 to 5.` };
    }
    if (seenIds.has(entry.id)) {
      return { ok: false, error: `Duplicate item id ${entry.id}.` };
    }
    seenIds.add(entry.id);

    if (!validateScore(entry.score)) {
      return { ok: false, error: `items[${idx}].score must be a number from 0 to 100.` };
    }

    if (typeof entry.owner !== 'string' || !VALID_TEAM_MEMBER_IDS.has(entry.owner)) {
      return { ok: false, error: `items[${idx}].owner is invalid.` };
    }

    if (typeof entry.status !== 'string' || !VALID_ITEM_STATUSES.has(entry.status)) {
      return {
        ok: false,
        error: `items[${idx}].status must be "active", "done", or "snoozed".`,
      };
    }

    validatedItems.push({
      id: entry.id,
      score: Math.round(entry.score),
      owner: entry.owner as TeamMemberId,
      status: entry.status as WorkItemStatus,
    });
  }

  return { ok: true, data: { items: validatedItems } };
}

export function validateNudgeRequestBody(
  body: unknown
): { ok: true; data: ValidatedNudgeRequest } | { ok: false; error: string } {
  if (!isPlainObject(body)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }

  const extraKey = hasOnlyAllowedKeys(body, NUDGE_ROOT_KEYS);
  if (extraKey) {
    return { ok: false, error: `Unexpected field "${extraKey}".` };
  }

  if (!isNumericItemId(body.id)) {
    return { ok: false, error: 'id must be an integer from 1 to 5.' };
  }

  if (typeof body.tone !== 'string' || !VALID_NUDGE_TONES.has(body.tone)) {
    return { ok: false, error: 'tone must be "direct" or "collaborative".' };
  }

  const result: ValidatedNudgeRequest = {
    id: body.id,
    tone: body.tone as NudgeTone,
  };

  if (body.score !== undefined) {
    if (!validateScore(body.score)) {
      return { ok: false, error: 'score must be a number from 0 to 100.' };
    }
    result.score = Math.round(body.score);
  }

  if (body.owner !== undefined) {
    if (typeof body.owner !== 'string' || !VALID_TEAM_MEMBER_IDS.has(body.owner)) {
      return { ok: false, error: 'owner is invalid.' };
    }
    result.owner = body.owner as TeamMemberId;
  }

  if (body.status !== undefined) {
    if (typeof body.status !== 'string' || !VALID_ITEM_STATUSES.has(body.status)) {
      return { ok: false, error: 'status must be "active", "done", or "snoozed".' };
    }
    result.status = body.status as WorkItemStatus;
  }

  return { ok: true, data: result };
}

/**
 * Keyed strictly by sorted item id + status so the cached brief persists
 * until any item's status changes.
 */
export function buildBriefCacheKey(
  items: ReadonlyArray<{ id: NumericItemId | string; status: WorkItemStatus }>
): string {
  return items
    .map((item) => {
      const normalizedId =
        typeof item.id === 'number' ? item.id : numericIdFromItemId(item.id) ?? item.id;
      return `${normalizedId}:${item.status}`;
    })
    .sort()
    .join('|');
}

export interface RateLimitDecision {
  allowed: boolean;
  retryAfterSeconds: number;
  remaining: number;
}

export function createRateLimiter(options: {
  maxRequests: number;
  windowMs: number;
  maxVisitors?: number;
}) {
  const { maxRequests, windowMs, maxVisitors = 500 } = options;
  const buckets = new Map<string, number[]>();

  function pruneExpired(now: number) {
    for (const [key, timestamps] of buckets.entries()) {
      const active = timestamps.filter((ts) => now - ts < windowMs);
      if (active.length === 0) {
        buckets.delete(key);
      } else {
        buckets.set(key, active);
      }
    }
  }

  return {
    check(visitorKey: string, now = Date.now()): RateLimitDecision {
      if (buckets.size > maxVisitors) {
        pruneExpired(now);
      }

      const key = visitorKey || 'unknown';
      const existing = buckets.get(key) ?? [];
      const recent = existing.filter((ts) => now - ts < windowMs);

      if (recent.length >= maxRequests) {
        const oldestInWindow = recent[0];
        const retryAfterMs = Math.max(1000, windowMs - (now - oldestInWindow));
        buckets.set(key, recent);
        return {
          allowed: false,
          retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
          remaining: 0,
        };
      }

      recent.push(now);
      buckets.set(key, recent);
      return {
        allowed: true,
        retryAfterSeconds: 0,
        remaining: Math.max(0, maxRequests - recent.length),
      };
    },
    reset() {
      buckets.clear();
    },
  };
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function validateBriefOutput(
  raw: unknown
): { ok: true; lines: BriefLine[] } | { ok: false; error: string } {
  if (!isPlainObject(raw) || !Array.isArray(raw.lines) || raw.lines.length !== 3) {
    return { ok: false, error: 'Brief must contain exactly 3 lines.' };
  }

  const lines: BriefLine[] = [];
  for (let i = 0; i < raw.lines.length; i += 1) {
    const entry = raw.lines[i];
    if (!isPlainObject(entry) || typeof entry.text !== 'string') {
      return { ok: false, error: `Brief line ${i + 1} is missing text.` };
    }

    const cleanedText = entry.text.replace(/\s+/g, ' ').trim();
    if (!cleanedText || cleanedText.length > 220) {
      return { ok: false, error: `Brief line ${i + 1} must be short (1-220 chars).` };
    }

    if (!Array.isArray(entry.sourceIds) || entry.sourceIds.length === 0) {
      return { ok: false, error: `Brief line ${i + 1} must include source item IDs.` };
    }

    const uniqueSourceIds: NumericItemId[] = [];
    for (const id of entry.sourceIds) {
      if (!isNumericItemId(id)) {
        return { ok: false, error: `Brief line ${i + 1} has invalid source id.` };
      }
      if (!uniqueSourceIds.includes(id)) {
        uniqueSourceIds.push(id);
      }
    }

    lines.push({ text: cleanedText, sourceIds: uniqueSourceIds });
  }

  return { ok: true, lines };
}

export function validateNudgeOutput(
  rawText: unknown,
  requiredTokens: string[]
): { ok: true; message: string } | { ok: false; error: string } {
  if (typeof rawText !== 'string') {
    return { ok: false, error: 'Nudge output must be text.' };
  }

  const cleaned = rawText
    .replace(/^["'`]+|["'`]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) {
    return { ok: false, error: 'Nudge output was empty.' };
  }

  const words = countWords(cleaned);
  if (words >= 60) {
    return { ok: false, error: `Nudge exceeded 60 words (${words} words).` };
  }

  const lower = cleaned.toLowerCase();
  const hasRef = requiredTokens.some((tok) => {
    const normalized = tok.trim().toLowerCase();
    return normalized.length > 0 && lower.includes(normalized);
  });
  if (!hasRef) {
    return { ok: false, error: 'Nudge must name the ticket or PR.' };
  }

  return { ok: true, message: cleaned };
}

export function buildServerBriefPrompt(
  validatedItems: ValidatedBriefItemInput[],
  serverFactsByNumericId: Map<NumericItemId, WorkItem>,
  teamNameById: Map<string, string>
): string {
  const sorted = [...validatedItems].sort((a, b) => b.score - a.score);
  const factLines = sorted.map((entry) => {
    const fact = serverFactsByNumericId.get(entry.id);
    if (!fact) return '';
    const ownerName = teamNameById.get(entry.owner) ?? entry.owner;
    const refs = fact.prNumber ? `${fact.jiraKey}, ${fact.prNumber}` : fact.jiraKey;
    const waiting = fact.waitingOnLabel
      ? `${fact.waitingOnLabel}${fact.waitingHours ? ` (${fact.waitingHours}h)` : ''}`
      : 'No active blocker';
    const quiet = fact.noCommitsHours ? `No commits for ${fact.noCommitsHours}h.` : '';
    const live = fact.liveRisk ? 'liveRisk=true.' : '';
    const due = fact.dueLabel ? `Due: ${fact.dueLabel}.` : '';
    const quotes = fact.evidence
      .slice(0, 2)
      .map((ev) => `${ev.label}: ${ev.body}`)
      .join(' | ');

    return [
      `Item #${entry.id}: ${fact.title} (${refs})`,
      `score=${entry.score}`,
      `owner=${ownerName}`,
      `status=${entry.status}`,
      `impact=${fact.learnerImpactSummary}`,
      `waiting=${waiting}`,
      due,
      quiet,
      live,
      `evidence=${quotes}`,
    ]
      .filter(Boolean)
      .join('; ');
  });

  return [
    'Facts (use ONLY these facts, do not invent details or external context):',
    ...factLines,
    '',
    'Write exactly 3 short executive brief lines for Tuesday 10:30 AM at EduPulse.',
    'Each line must cite one or more numeric item IDs (1-5) in sourceIds and stay under 160 characters.',
  ].join('\n');
}

export function buildServerNudgePrompt(
  meta: ValidatedNudgeRequest,
  fact: WorkItem,
  teamNameById: Map<string, string>
): string {
  const ownerId = meta.owner ?? fact.ownerId;
  const ownerName = teamNameById.get(ownerId) ?? ownerId;
  const recipientId = fact.nudge?.recipientId ?? ownerId;
  const recipientName = teamNameById.get(recipientId) ?? recipientId;
  const refs = fact.prNumber ? `${fact.jiraKey} and ${fact.prNumber}` : fact.jiraKey;
  const toneGuide =
    meta.tone === 'direct'
      ? 'Tone: direct, crisp, action-oriented, respectful.'
      : 'Tone: collaborative, supportive, open to pairing or quick sync.';

  return [
    'Draft one Slack message nudge from an engineering manager using ONLY these facts:',
    `Item #${meta.id}: ${fact.title}`,
    `Ticket/PR: ${refs}`,
    `Recipient: ${recipientName}`,
    `Owner: ${ownerName}`,
    `Status: ${meta.status ?? fact.status}`,
    meta.score !== undefined ? `Priority score: ${meta.score}/100` : '',
    `Impact: ${fact.learnerImpactSummary}`,
    fact.waitingOnLabel
      ? `Waiting: ${fact.waitingOnLabel}${fact.waitingHours ? ` (${fact.waitingHours}h)` : ''}`
      : '',
    fact.dueLabel ? `Deadline: ${fact.dueLabel}` : '',
    fact.noCommitsHours ? `No commits for ${fact.noCommitsHours}h` : '',
    toneGuide,
    'Constraints: strictly under 55 words, single short paragraph, no quotes around the message, and explicitly name the ticket or PR.',
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildFallbackBriefLines(
  items: ReadonlyArray<WorkItem & { score: number }>
): BriefLine[] {
  const active = [...items]
    .filter((i) => i.status === 'active')
    .sort((a, b) => b.score - a.score);

  const pool = active.length > 0 ? active : [...items].sort((a, b) => b.score - a.score);
  const lines: BriefLine[] = [];

  for (const item of pool.slice(0, 3)) {
    const numId = numericIdFromItemId(item.id) ?? 1;
    lines.push({
      text: item.briefLine,
      sourceIds: [numId],
    });
  }

  while (lines.length < 3) {
    lines.push({
      text:
        active.length === 0
          ? 'No active priority items remain in the queue right now.'
          : 'Review remaining items in Priority Feed for score and owner details.',
      sourceIds: [numericIdFromItemId(pool[0]?.id ?? 'item-login-bug') ?? 1],
    });
  }

  return lines.slice(0, 3);
}
