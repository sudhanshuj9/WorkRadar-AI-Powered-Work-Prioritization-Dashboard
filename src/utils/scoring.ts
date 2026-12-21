import type {
  ManagerOverride,
  OverrideAction,
  OverrideReason,
  PriorityTier,
  ScoredWorkItem,
  ScoreFactors,
  WorkItem,
} from '../types';

export const SCORE_WEIGHTS = {
  L: 35,
  B: 25,
  D: 20,
  E: 20,
} as const;

export const LIVE_RISK_FLOOR = 90;

export const TIER_THRESHOLDS = {
  critical: 80,
  high: 60,
} as const;

export const OVERRIDE_REASONS: OverrideReason[] = [
  'Offline context',
  'Stakeholder reprioritised',
  'False positive',
];

export function clampFactor(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

/**
 * Computes raw weighted priority score:
 * Math.round((35 * L + 25 * B + 20 * D + 20 * E) / 100)
 */
export function computeRawScore(factors: ScoreFactors): number {
  const L = clampFactor(factors.L);
  const B = clampFactor(factors.B);
  const D = clampFactor(factors.D);
  const E = clampFactor(factors.E);
  return Math.round(
    (SCORE_WEIGHTS.L * L +
      SCORE_WEIGHTS.B * B +
      SCORE_WEIGHTS.D * D +
      SCORE_WEIGHTS.E * E) /
      100
  );
}

/**
 * Applies the liveRisk floor (score >= 90) when an item is not done.
 */
export function computeEffectiveScore(
  factors: ScoreFactors,
  liveRisk: boolean,
  isDone: boolean
): { rawScore: number; score: number; liveRiskBoostApplied: boolean } {
  const rawScore = computeRawScore(factors);
  if (liveRisk && !isDone && rawScore < LIVE_RISK_FLOOR) {
    return {
      rawScore,
      score: LIVE_RISK_FLOOR,
      liveRiskBoostApplied: true,
    };
  }
  return {
    rawScore,
    score: rawScore,
    liveRiskBoostApplied: false,
  };
}

/**
 * Maps numeric score to tier:
 * Critical >= 80, High 60-79, Normal < 60
 */
export function getPriorityTier(score: number): PriorityTier {
  if (score >= TIER_THRESHOLDS.critical) return 'Critical';
  if (score >= TIER_THRESHOLDS.high) return 'High';
  return 'Normal';
}

export function stepTier(tier: PriorityTier, direction: 'up' | 'down'): PriorityTier {
  if (direction === 'up') {
    if (tier === 'Normal') return 'High';
    return 'Critical';
  }
  if (tier === 'Critical') return 'High';
  return 'Normal';
}

export function createManagerOverride(
  item: WorkItem,
  action: OverrideAction,
  reason: OverrideReason,
  timestamp: string
): ManagerOverride {
  const { score } = computeEffectiveScore(item.factors, item.liveRisk, item.status === 'done');
  const computedTier = getPriorityTier(score);
  const baseTier = item.managerOverride?.resultingTier ?? computedTier;

  if (action === 'pin') {
    return {
      action,
      reason,
      previousTier: baseTier,
      resultingTier: baseTier,
      pinned: true,
      timestamp,
    };
  }

  return {
    action,
    reason,
    previousTier: baseTier,
    resultingTier: stepTier(baseTier, action),
    pinned: false,
    timestamp,
  };
}

export function scoreWorkItem(item: WorkItem): ScoredWorkItem {
  const isDone = item.status === 'done';
  const { rawScore, score, liveRiskBoostApplied } = computeEffectiveScore(
    item.factors,
    item.liveRisk,
    isDone
  );
  const computedTier = getPriorityTier(score);
  const override = item.managerOverride;
  const tier =
    override && (override.action === 'up' || override.action === 'down')
      ? override.resultingTier
      : computedTier;
  const isPinned = Boolean(override?.pinned);

  return {
    ...item,
    rawScore,
    score,
    liveRiskBoostApplied,
    computedTier,
    tier,
    isPinned,
  };
}

export function sortByPriority<T extends ScoredWorkItem>(items: T[]): T[] {
  const tierRank: Record<PriorityTier, number> = {
    Critical: 3,
    High: 2,
    Normal: 1,
  };

  return [...items].sort((a, b) => {
    // Pinned items always float to the top
    if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;

    // Tier order respects manager up/down overrides
    const tierDiff = tierRank[b.tier] - tierRank[a.tier];
    if (tierDiff !== 0) return tierDiff;

    // Within same tier, sort by effective score descending
    if (b.score !== a.score) return b.score - a.score;

    // Tie-break: manager override direction, then liveRisk
    const dirRank = (i: ScoredWorkItem) =>
      i.managerOverride?.action === 'up' ? 1 : i.managerOverride?.action === 'down' ? -1 : 0;
    const dirDiff = dirRank(b) - dirRank(a);
    if (dirDiff !== 0) return dirDiff;

    return Number(b.liveRisk) - Number(a.liveRisk);
  });
}

export function applyDecisionToItem(
  item: WorkItem,
  optionId: string,
  timestamp: string
): WorkItem {
  const option = item.decisionOptions?.find((o) => o.id === optionId);
  if (!option) return item;

  return {
    ...item,
    factors: {
      ...item.factors,
      B: clampFactor(option.nextBlockerFactor),
    },
    // liveRisk explicitly remains true until Mark Done
    liveRisk: item.liveRisk,
    isBlocked: false,
    waitingOnLabel: option.nextWaitingLabel,
    waitingHours: undefined,
    selectedDecisionId: option.id,
    decidedAt: timestamp,
    briefLine: `${item.title} (${item.jiraKey}): Decision recorded — ${option.label}.`,
  };
}

export function buildTemplateBriefLines(activeItems: ScoredWorkItem[]): string[] {
  const ranked = sortByPriority(activeItems);
  if (ranked.length === 0) {
    return [
      'All priority items are cleared or snoozed as of Tuesday 10:30 AM. Check back if new blockers arrive from Email, Slack, Jira, or GitHub.',
    ];
  }
  return ranked.slice(0, 3).map((item, idx) => `${idx + 1}. ${item.briefLine}`);
}

export function buildRuleBasedSummary(activeItems: ScoredWorkItem[]): string[] {
  const ranked = sortByPriority(activeItems);
  if (ranked.length === 0) {
    return ['No active items requiring manager action as of Tuesday 10:30 AM.'];
  }

  const critical = ranked.filter((i) => i.tier === 'Critical');
  const high = ranked.filter((i) => i.tier === 'High');
  const normal = ranked.filter((i) => i.tier === 'Normal');
  const lines: string[] = [];

  if (critical.length > 0) {
    const desc = critical
      .map(
        (i) =>
          `${i.title} (score ${i.score}${i.waitingHours ? `, waiting ${i.waitingHours}h` : ''})`
      )
      .join('; ');
    lines.push(`${critical.length} Critical ${critical.length === 1 ? 'item' : 'items'}: ${desc}.`);
  }
  if (high.length > 0) {
    const desc = high
      .map((i) => `${i.title} (score ${i.score}${i.needsCheckIn ? ', needs check-in' : ''})`)
      .join('; ');
    lines.push(`${high.length} High ${high.length === 1 ? 'item' : 'items'}: ${desc}.`);
  }
  if (normal.length > 0) {
    lines.push(
      `${normal.length} Normal ${normal.length === 1 ? 'item' : 'items'} on track (${normal.map((i) => i.jiraKey).join(', ')}).`
    );
  }
  return lines;
}
