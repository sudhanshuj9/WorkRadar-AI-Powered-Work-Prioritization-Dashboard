import express from 'express';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import {
  APP_CONTEXT,
  INITIAL_ACTIVITIES,
  INITIAL_FEEDBACK_LOG,
  INITIAL_TEAM,
  INITIAL_WORK_ITEMS,
} from './src/data/mockData';
import {
  applyDecisionToItem,
  clampFactor,
  createManagerOverride,
  OVERRIDE_REASONS,
  scoreWorkItem,
  sortByPriority,
} from './src/utils/scoring';
import {
  buildServerBriefPrompt,
  buildServerNudgePrompt,
  createRateLimiter,
  itemIdFromNumericId,
  numericIdFromItemId,
  validateBriefOutput,
  validateBriefRequestBody,
  validateNudgeOutput,
  validateNudgeRequestBody,
  type BriefLine,
  type NumericItemId,
} from './src/utils/aiGuards';
import {
  createQuotaCooldown,
  createTtlCache,
  QUOTA_COOLDOWN_MS,
  serializeBriefCacheInput,
  serializeNudgeCacheInput,
  SERVER_CACHE_TTL_MS,
} from './src/utils/aiCache';
import {
  GEMINI_MODEL,
  GEMINI_THINKING_LEVEL,
  GEMINI_TIMEOUT_MS,
  GeminiTimeoutError,
  GeminiUnavailableError,
  getServerGeminiClient,
  runWithTimeout,
} from './src/server/geminiClient';
import { adminAuth } from './src/server/firebaseAuth';
import {
  evaluateAccessPolicy,
  extractBearerToken,
} from './src/utils/authHelpers';
import type {
  ActivityEntry,
  FeedbackLogEntry,
  OverrideAction,
  OverrideReason,
  ScoreFactors,
  SnoozeDuration,
  TeamMember,
  TeamMemberId,
  WorkItem,
  WorkItemStatus,
  WorkspaceSnapshot,
} from './src/types';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const VALID_TEAM_IDS = new Set<string>(INITIAL_TEAM.map((m) => m.id));
const VALID_STATUSES = new Set<string>(['active', 'done', 'snoozed']);
const VALID_SNOOZE = new Set<string>(['1h', '4h', 'tomorrow']);
const VALID_OVERRIDE_ACTIONS = new Set<string>(['up', 'down', 'pin']);
const VALID_OVERRIDE_REASONS = new Set<string>(OVERRIDE_REASONS);

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

// In-memory state (mock data only, no database)
let items: WorkItem[] = clone(INITIAL_WORK_ITEMS);
let team: TeamMember[] = clone(INITIAL_TEAM);
let activities: ActivityEntry[] = clone(INITIAL_ACTIVITIES);
let feedbackLog: FeedbackLogEntry[] = clone(INITIAL_FEEDBACK_LOG);

// Keep snapshot history keyed by undoId so toast Undo restores exact prior state
const undoSnapshots = new Map<string, WorkspaceSnapshot>();

function saveUndoSnapshot(): string {
  const undoId = `undo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  undoSnapshots.set(undoId, {
    team: clone(team),
    items: clone(items),
    activities: clone(activities),
    feedbackLog: clone(feedbackLog),
  });
  // Bound memory to last 25 actions
  if (undoSnapshots.size > 25) {
    const oldest = undoSnapshots.keys().next().value;
    if (oldest) undoSnapshots.delete(oldest);
  }
  return undoId;
}

function buildWorkspacePayload(undoId?: string) {
  const scored = sortByPriority(items.map(scoreWorkItem));
  return {
    context: APP_CONTEXT,
    team,
    items: scored,
    activities,
    feedbackLog,
    undoId,
  };
}

function appendFeedback(entry: Omit<FeedbackLogEntry, 'id' | 'timestamp'>) {
  feedbackLog = [
    {
      ...entry,
      id: `fb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: APP_CONTEXT.currentTime,
    },
    ...feedbackLog,
  ];
}

function syncTeamStatusesForLoginDecision(optionId: string) {
  team = team.map((member) => {
    if (member.id === 'rohan') {
      if (optionId === 'login-reassign-kabir') {
        return {
          ...member,
          pendingReviews: 3,
          statusLabel: 'Stretched · 3 reviews',
          tone: 'high',
        };
      }
      if (optionId === 'login-rohan-first') {
        return {
          ...member,
          pendingReviews: 4,
          statusLabel: 'Reviewing PR #418 first',
          tone: 'primary',
        };
      }
      if (optionId === 'login-rollback-auth') {
        return {
          ...member,
          pendingReviews: 3,
          statusLabel: 'Rollback queued · 3 rev',
          tone: 'high',
        };
      }
    }
    if (member.id === 'kabir' && optionId === 'login-reassign-kabir') {
      return {
        ...member,
        statusLabel: 'Reviewing PR #418 (1-2h)',
        tone: 'primary',
      };
    }
    if (member.id === 'ananya') {
      return {
        ...member,
        statusLabel: optionId === 'login-rollback-auth' ? 'Rollback ready' : 'Unblocking',
        tone: 'primary',
      };
    }
    return member;
  });
}

async function createServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '16kb' }));

  const briefLimiter = createRateLimiter({ maxRequests: 10, windowMs: 60_000 });
  const nudgeLimiter = createRateLimiter({ maxRequests: 10, windowMs: 60_000 });

  // 6-hour shared server caches keyed by SHA-256 hash of canonical validated inputs
  const briefCache = createTtlCache<{ lines: BriefLine[]; generatedAt: string }>({
    ttlMs: SERVER_CACHE_TTL_MS,
  });
  const nudgeCache = createTtlCache<{ message: string; generatedAt: string }>({
    ttlMs: SERVER_CACHE_TTL_MS,
  });
  // 10-minute global quota cooldown after any 429 from Gemini
  const quotaCooldown = createQuotaCooldown(QUOTA_COOLDOWN_MS);

  function hashCacheKey(serialized: string): string {
    return crypto.createHash('sha256').update(serialized).digest('hex');
  }

  const SERVER_FACTS_BY_NUMERIC_ID = new Map<NumericItemId, WorkItem>();
  for (const baseItem of INITIAL_WORK_ITEMS) {
    const numId = numericIdFromItemId(baseItem.id);
    if (numId) {
      SERVER_FACTS_BY_NUMERIC_ID.set(numId, baseItem);
    }
  }

  function getServerFact(id: NumericItemId): WorkItem | undefined {
    const itemId = itemIdFromNumericId(id);
    return items.find((i) => i.id === itemId) ?? SERVER_FACTS_BY_NUMERIC_ID.get(id);
  }

  function getTeamNameMap(): Map<string, string> {
    return new Map(team.map((m) => [m.id, m.name]));
  }

  async function requireAuthorizedUser(
    req: express.Request,
    res: express.Response
  ): Promise<{ uid: string; email?: string } | null> {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      res.status(401).json({
        label: 'Rule-based fallback',
        error: 'Sign in to use AI features. Showing rule-based fallback.',
      });
      return null;
    }

    let decoded: { uid: string; email?: string; email_verified?: boolean };
    try {
      decoded = await adminAuth.verifyIdToken(token);
    } catch {
      res.status(401).json({
        label: 'Rule-based fallback',
        error: 'Your session expired. Showing rule-based fallback.',
      });
      return null;
    }

    const decision = evaluateAccessPolicy({
      email: decoded.email,
      emailVerified: decoded.email_verified,
    });
    if (!decision.allowed) {
      res.status(403).json({
        label: 'Rule-based fallback',
        error: 'Access restricted. Showing rule-based fallback.',
      });
      return null;
    }

    return { uid: decoded.uid, email: decoded.email };
  }

  function isRateLimitError(err: unknown): boolean {
    const errObj = err as { status?: unknown; statusCode?: unknown; name?: unknown } | null;
    const statusCode =
      typeof errObj?.status === 'number'
        ? errObj.status
        : typeof errObj?.statusCode === 'number'
          ? errObj.statusCode
          : 0;
    return statusCode === 429 || errObj?.name === 'RateLimitError';
  }

  function getSafeAiErrorResponse(
    err: unknown
  ): { status: number; error: string; retryAfterSeconds?: number; cooldownUntilMs?: number } {
    if (err instanceof GeminiTimeoutError) {
      return {
        status: 504,
        error: 'AI request timed out after 8s. Showing rule-based fallback.',
      };
    }
    if (err instanceof GeminiUnavailableError) {
      return {
        status: 503,
        error: 'AI service is not configured on the server. Showing rule-based fallback.',
      };
    }
    if (isRateLimitError(err)) {
      const cd = quotaCooldown.trip();
      return {
        status: 429,
        error: 'AI quota cooldown active (10m). Showing rule-based fallback.',
        retryAfterSeconds: cd.retryAfterSeconds,
        cooldownUntilMs: cd.untilMs,
      };
    }
    return {
      status: 503,
      error: 'AI service unavailable. Showing rule-based fallback.',
    };
  }

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, time: APP_CONTEXT.currentTime });
  });

  app.get('/api/workspace', (_req, res) => {
    res.json(buildWorkspacePayload());
  });

  app.get('/api/items', (_req, res) => {
    res.json({ items: sortByPriority(items.map(scoreWorkItem)) });
  });

  app.post('/api/brief', async (req, res) => {
    const authUser = await requireAuthorizedUser(req, res);
    if (!authUser) return;

    const validation = validateBriefRequestBody(req.body);
    if (!validation.ok) {
      res.status(400).json({ error: validation.error });
      return;
    }

    const limit = briefLimiter.check(authUser.uid);
    if (!limit.allowed) {
      res.set('Retry-After', String(limit.retryAfterSeconds));
      res.status(429).json({
        label: 'Rule-based fallback',
        error: `Too many requests. Try again in ${limit.retryAfterSeconds}s.`,
        retryAfterSeconds: limit.retryAfterSeconds,
      });
      return;
    }

    const cacheKey = hashCacheKey(serializeBriefCacheInput(validation.data.items));
    const cached = briefCache.get(cacheKey);
    if (cached) {
      console.log(`[AI /api/brief] cache hit (${cacheKey.slice(0, 8)})`);
      res.json({
        label: 'AI generated',
        cached: true,
        lines: cached.lines,
        generatedAt: cached.generatedAt,
      });
      return;
    }

    const cooldown = quotaCooldown.check();
    if (cooldown.active) {
      console.log(`[AI /api/brief] quota cooldown (${cooldown.retryAfterSeconds}s left)`);
      res.set('Retry-After', String(cooldown.retryAfterSeconds));
      res.status(429).json({
        label: 'Rule-based fallback',
        error: 'AI quota cooldown active. Showing rule-based fallback.',
        retryAfterSeconds: cooldown.retryAfterSeconds,
        cooldownUntilMs: cooldown.untilMs,
      });
      return;
    }

    console.log(`[AI /api/brief] cache miss (${cacheKey.slice(0, 8)})`);

    const factsById = new Map<NumericItemId, WorkItem>();
    for (const entry of validation.data.items) {
      const fact = getServerFact(entry.id);
      if (fact) factsById.set(entry.id, fact);
    }

    const serverPrompt = buildServerBriefPrompt(
      validation.data.items,
      factsById,
      getTeamNameMap()
    );

    try {
      const ai = getServerGeminiClient();
      const interaction = await runWithTimeout(
        (signal) =>
          ai.interactions.create(
            {
              model: GEMINI_MODEL,
              system_instruction:
                'You write crisp engineering standup briefs for an engineering manager. Output strictly valid JSON matching the schema: exactly 3 short single-line bullet strings, each citing one or more numeric item IDs (1-5) in sourceIds. Use only the provided facts.',
              input: serverPrompt,
              generation_config: {
                thinking_level: GEMINI_THINKING_LEVEL,
              },
              response_format: {
                type: 'text',
                mime_type: 'application/json',
                schema: {
                  type: 'object',
                  properties: {
                    lines: {
                      type: 'array',
                      minItems: 3,
                      maxItems: 3,
                      items: {
                        type: 'object',
                        properties: {
                          text: { type: 'string' },
                          sourceIds: {
                            type: 'array',
                            minItems: 1,
                            items: { type: 'integer', minimum: 1, maximum: 5 },
                          },
                        },
                        required: ['text', 'sourceIds'],
                      },
                    },
                  },
                  required: ['lines'],
                },
              },
              store: false,
            },
            {
              retries: { strategy: 'none' },
              timeout_ms: GEMINI_TIMEOUT_MS,
              fetch_options: { signal },
            }
          ),
        GEMINI_TIMEOUT_MS
      );

      const rawText = interaction.output_text;
      if (!rawText) {
        res.status(502).json({
          label: 'Rule-based fallback',
          error: 'AI returned an empty brief. Showing rule-based fallback.',
        });
        return;
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        res.status(502).json({
          label: 'Rule-based fallback',
          error: 'AI returned an unexpected brief format. Showing rule-based fallback.',
        });
        return;
      }

      const checked = validateBriefOutput(parsed);
      if (!checked.ok) {
        res.status(502).json({
          label: 'Rule-based fallback',
          error: `${checked.error} Showing rule-based fallback.`,
        });
        return;
      }

      const entry = {
        lines: checked.lines,
        generatedAt: APP_CONTEXT.currentTime,
      };
      briefCache.set(cacheKey, entry);

      res.json({
        label: 'AI generated',
        cached: false,
        lines: entry.lines,
        generatedAt: entry.generatedAt,
      });
    } catch (err) {
      const safe = getSafeAiErrorResponse(err);
      if (safe.retryAfterSeconds) {
        res.set('Retry-After', String(safe.retryAfterSeconds));
      }
      res.status(safe.status).json({
        label: 'Rule-based fallback',
        error: safe.error,
        retryAfterSeconds: safe.retryAfterSeconds,
        cooldownUntilMs: safe.cooldownUntilMs,
      });
    }
  });

  app.post('/api/nudge', async (req, res) => {
    const authUser = await requireAuthorizedUser(req, res);
    if (!authUser) return;

    const validation = validateNudgeRequestBody(req.body);
    if (!validation.ok) {
      res.status(400).json({ error: validation.error });
      return;
    }

    const limit = nudgeLimiter.check(authUser.uid);
    if (!limit.allowed) {
      res.set('Retry-After', String(limit.retryAfterSeconds));
      res.status(429).json({
        label: 'Rule-based fallback',
        error: `Too many requests. Try again in ${limit.retryAfterSeconds}s.`,
        retryAfterSeconds: limit.retryAfterSeconds,
      });
      return;
    }

    const cacheKey = hashCacheKey(serializeNudgeCacheInput(validation.data));
    const cached = nudgeCache.get(cacheKey);
    if (cached) {
      console.log(`[AI /api/nudge] cache hit (${cacheKey.slice(0, 8)})`);
      res.json({
        label: 'AI generated',
        cached: true,
        itemId: validation.data.id,
        tone: validation.data.tone,
        message: cached.message,
      });
      return;
    }

    const cooldown = quotaCooldown.check();
    if (cooldown.active) {
      console.log(`[AI /api/nudge] quota cooldown (${cooldown.retryAfterSeconds}s left)`);
      res.set('Retry-After', String(cooldown.retryAfterSeconds));
      res.status(429).json({
        label: 'Rule-based fallback',
        error: 'AI quota cooldown active. Showing rule-based fallback.',
        retryAfterSeconds: cooldown.retryAfterSeconds,
        cooldownUntilMs: cooldown.untilMs,
      });
      return;
    }

    console.log(`[AI /api/nudge] cache miss (${cacheKey.slice(0, 8)})`);

    const fact = getServerFact(validation.data.id);
    if (!fact) {
      res.status(404).json({ error: 'Item not found.' });
      return;
    }

    const requiredTokens = [fact.jiraKey, fact.prNumber].filter(
      (token): token is string => Boolean(token)
    );
    const serverPrompt = buildServerNudgePrompt(
      validation.data,
      fact,
      getTeamNameMap()
    );

    try {
      const ai = getServerGeminiClient();
      const interaction = await runWithTimeout(
        (signal) =>
          ai.interactions.create(
            {
              model: GEMINI_MODEL,
              system_instruction:
                'You draft concise, respectful Slack messages from an engineering manager to a teammate. Stay strictly under 60 words, write plain text without surrounding quotes, use only the provided facts, and explicitly mention the ticket ID or PR number.',
              input: serverPrompt,
              generation_config: {
                thinking_level: GEMINI_THINKING_LEVEL,
              },
              store: false,
            },
            {
              retries: { strategy: 'none' },
              timeout_ms: GEMINI_TIMEOUT_MS,
              fetch_options: { signal },
            }
          ),
        GEMINI_TIMEOUT_MS
      );

      const checked = validateNudgeOutput(interaction.output_text, requiredTokens);
      if (!checked.ok) {
        res.status(502).json({
          label: 'Rule-based fallback',
          error: `${checked.error} Showing rule-based fallback.`,
        });
        return;
      }

      nudgeCache.set(cacheKey, {
        message: checked.message,
        generatedAt: APP_CONTEXT.currentTime,
      });

      res.json({
        label: 'AI generated',
        cached: false,
        itemId: validation.data.id,
        tone: validation.data.tone,
        message: checked.message,
      });
    } catch (err) {
      const safe = getSafeAiErrorResponse(err);
      if (safe.retryAfterSeconds) {
        res.set('Retry-After', String(safe.retryAfterSeconds));
      }
      res.status(safe.status).json({
        label: 'Rule-based fallback',
        error: safe.error,
        retryAfterSeconds: safe.retryAfterSeconds,
        cooldownUntilMs: safe.cooldownUntilMs,
      });
    }
  });

  app.patch('/api/items/:id', (req, res) => {
    const id = req.params.id;
    const idx = items.findIndex((i) => i.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Item not found' });
      return;
    }

    const undoId = saveUndoSnapshot();
    const body = req.body as Record<string, unknown>;
    const current = items[idx];
    const updated: WorkItem = { ...current };

    if (typeof body.status === 'string' && VALID_STATUSES.has(body.status)) {
      const nextStatus = body.status as WorkItemStatus;
      updated.status = nextStatus;

      if (nextStatus === 'snoozed') {
        const dur =
          typeof body.snoozeUntil === 'string' && VALID_SNOOZE.has(body.snoozeUntil)
            ? (body.snoozeUntil as SnoozeDuration)
            : '1h';
        updated.snoozeUntil = dur;
        appendFeedback({
          itemId: current.id,
          itemTitle: current.title,
          type: 'status',
          summary: `Snoozed for ${dur}`,
        });
      } else if (nextStatus === 'done') {
        updated.snoozeUntil = undefined;
        // Add to Shipped log when marked done
        const exists = activities.some(
          (a) => a.category === 'shipped' && a.itemId === current.id
        );
        if (!exists) {
          activities = [
            {
              id: `act-ship-${current.id}-${Date.now()}`,
              category: 'shipped',
              title: `${current.title} (${current.jiraKey})`,
              meta: 'Marked done',
              ownerName: team.find((m) => m.id === updated.ownerId)?.name,
              timestamp: APP_CONTEXT.currentTime,
              itemId: current.id,
            },
            ...activities,
          ];
        }
        appendFeedback({
          itemId: current.id,
          itemTitle: current.title,
          type: 'status',
          summary: 'Marked Done',
          detail: current.liveRisk ? 'liveRisk floor cleared' : undefined,
        });
      } else {
        updated.snoozeUntil = undefined;
        activities = activities.filter(
          (a) => !(a.category === 'shipped' && a.itemId === current.id)
        );
        appendFeedback({
          itemId: current.id,
          itemTitle: current.title,
          type: 'status',
          summary: 'Reopened to active queue',
        });
      }
    }

    if (typeof body.ownerId === 'string' && VALID_TEAM_IDS.has(body.ownerId)) {
      const nextOwnerId = body.ownerId as TeamMemberId;
      const prevOwner = team.find((m) => m.id === current.ownerId)?.name ?? current.ownerId;
      const nextOwner = team.find((m) => m.id === nextOwnerId)?.name ?? nextOwnerId;
      updated.ownerId = nextOwnerId;
      appendFeedback({
        itemId: current.id,
        itemTitle: current.title,
        type: 'assign',
        summary: `Assigned from ${prevOwner} to ${nextOwner}`,
      });
    }

    if (body.factors && typeof body.factors === 'object') {
      const f = body.factors as Partial<ScoreFactors>;
      updated.factors = {
        L: typeof f.L === 'number' ? clampFactor(f.L) : current.factors.L,
        B: typeof f.B === 'number' ? clampFactor(f.B) : current.factors.B,
        D: typeof f.D === 'number' ? clampFactor(f.D) : current.factors.D,
        E: typeof f.E === 'number' ? clampFactor(f.E) : current.factors.E,
      };
    }

    items[idx] = updated;
    res.json(buildWorkspacePayload(undoId));
  });

  app.post('/api/items/:id/override', (req, res) => {
    const id = req.params.id;
    const idx = items.findIndex((i) => i.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Item not found' });
      return;
    }

    const body = req.body as { action?: unknown; reason?: unknown };
    const current = items[idx];

    if (body.action === null) {
      const undoId = saveUndoSnapshot();
      items[idx] = { ...current, managerOverride: undefined };
      appendFeedback({
        itemId: current.id,
        itemTitle: current.title,
        type: 'override',
        summary: 'Cleared manager override',
      });
      res.json(buildWorkspacePayload(undoId));
      return;
    }

    if (
      typeof body.action !== 'string' ||
      !VALID_OVERRIDE_ACTIONS.has(body.action) ||
      typeof body.reason !== 'string' ||
      !VALID_OVERRIDE_REASONS.has(body.reason)
    ) {
      res.status(400).json({ error: 'Valid override action and reason are required' });
      return;
    }

    const undoId = saveUndoSnapshot();
    const action = body.action as OverrideAction;
    const reason = body.reason as OverrideReason;
    const override = createManagerOverride(current, action, reason, APP_CONTEXT.currentTime);

    items[idx] = { ...current, managerOverride: override };

    const actionLabel =
      action === 'pin'
        ? 'Pinned to top'
        : action === 'up'
          ? `Boosted ${override.previousTier} → ${override.resultingTier}`
          : `Lowered ${override.previousTier} → ${override.resultingTier}`;

    appendFeedback({
      itemId: current.id,
      itemTitle: current.title,
      type: 'override',
      summary: `Manager override: ${actionLabel}`,
      reason,
    });

    activities = [
      {
        id: `act-ovr-${current.id}-${Date.now()}`,
        category: 'decisions',
        title: `Override (${actionLabel}) on ${current.shortTitle} — ${reason}`,
        meta: current.jiraKey,
        ownerName: APP_CONTEXT.manager.name,
        timestamp: APP_CONTEXT.currentTime,
        itemId: current.id,
      },
      ...activities,
    ];

    res.json(buildWorkspacePayload(undoId));
  });

  app.post('/api/items/:id/decision', (req, res) => {
    const id = req.params.id;
    const idx = items.findIndex((i) => i.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Item not found' });
      return;
    }

    const body = req.body as { optionId?: unknown };
    const current = items[idx];

    if (typeof body.optionId !== 'string') {
      res.status(400).json({ error: 'Invalid optionId' });
      return;
    }

    const option = current.decisionOptions?.find((o) => o.id === body.optionId);
    if (!option) {
      res.status(400).json({ error: 'Decision option not found' });
      return;
    }

    const undoId = saveUndoSnapshot();
    const updated = applyDecisionToItem(current, option.id, APP_CONTEXT.currentTime);
    items[idx] = updated;

    if (current.id === 'item-login-bug') {
      syncTeamStatusesForLoginDecision(option.id);
      if (option.id === 'login-reassign-kabir') {
        const lbIdx = items.findIndex((i) => i.id === 'item-leaderboard');
        if (lbIdx >= 0) {
          items[lbIdx] = {
            ...items[lbIdx],
            learnerImpactSummary: 'Paused while Kabir reviews PR #418 (1-2h)',
            affectedLabel: 'Paused for PR #418',
          };
        }
      }
    } else if (current.id === 'item-slide-deck') {
      team = team.map((m) =>
        m.id === 'priya'
          ? {
              ...m,
              statusLabel:
                option.id === 'deck-priya-splits' ? 'Splitting deck (30m)' : 'Hotfix queued',
              tone: 'primary',
            }
          : m
      );
    }

    const existingIdx = activities.findIndex(
      (a) => a.category === 'decisions' && a.meta === current.jiraKey && a.itemId === current.id
    );
    const newEntry: ActivityEntry = {
      id: `act-dec-${current.id}-${Date.now()}`,
      category: 'decisions',
      title: `${option.label.replace(/^Option [ABC]:\s*/i, '')} (${current.shortTitle})`,
      meta: current.jiraKey,
      ownerName: APP_CONTEXT.manager.name,
      timestamp: APP_CONTEXT.currentTime,
      itemId: current.id,
    };
    if (existingIdx >= 0) {
      activities[existingIdx] = newEntry;
    } else {
      activities = [newEntry, ...activities];
    }

    appendFeedback({
      itemId: current.id,
      itemTitle: current.title,
      type: 'decision',
      summary: `Confirmed ${option.label}`,
      detail: option.effectNote,
    });

    res.json(buildWorkspacePayload(undoId));
  });

  app.post('/api/items/:id/nudge', (req, res) => {
    const id = req.params.id;
    const idx = items.findIndex((i) => i.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Item not found' });
      return;
    }

    const body = req.body as { message?: unknown; tone?: unknown };
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    if (!message) {
      res.status(400).json({ error: 'Message cannot be empty' });
      return;
    }
    const tone = body.tone === 'collaborative' ? 'collaborative' : 'direct';

    const undoId = saveUndoSnapshot();
    const current = items[idx];
    items[idx] = {
      ...current,
      nudgeSentAt: APP_CONTEXT.currentTime,
      lastSentNudgeText: message.slice(0, 1000),
    };

    const recipientName =
      team.find((m) => m.id === current.nudge?.recipientId)?.name ?? 'teammate';
    appendFeedback({
      itemId: current.id,
      itemTitle: current.title,
      type: 'nudge',
      tone,
      summary: `Sent ${tone} nudge to ${recipientName} (simulated)`,
      detail: message.slice(0, 160),
    });

    res.json(buildWorkspacePayload(undoId));
  });

  app.post('/api/undo', (req, res) => {
    const body = req.body as { undoId?: unknown };
    const undoId = typeof body.undoId === 'string' ? body.undoId : '';
    const snapshot = undoSnapshots.get(undoId);
    if (!snapshot) {
      res.status(404).json({ error: 'Undo snapshot expired or not found' });
      return;
    }

    team = clone(snapshot.team);
    items = clone(snapshot.items);
    activities = clone(snapshot.activities);
    feedbackLog = clone(snapshot.feedbackLog);
    undoSnapshots.delete(undoId);

    res.json(buildWorkspacePayload());
  });

  app.post('/api/reset', (_req, res) => {
    items = clone(INITIAL_WORK_ITEMS);
    team = clone(INITIAL_TEAM);
    activities = clone(INITIAL_ACTIVITIES);
    feedbackLog = clone(INITIAL_FEEDBACK_LOG);
    undoSnapshots.clear();
    res.json(buildWorkspacePayload());
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distPath = path.resolve(__dirname, 'dist');

  if (!isProd && !fs.existsSync(path.join(distPath, 'index.html'))) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (isProd) {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`WorkRadar server running on http://localhost:${port}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start WorkRadar server:', err);
  process.exit(1);
});
