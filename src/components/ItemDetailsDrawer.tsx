import { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Clock,
  HelpCircle,
  MessageSquarePlus,
  Pin,
  RefreshCw,
  Send,
  SlidersHorizontal,
  Undo2,
  X,
} from 'lucide-react';
import type {
  FeedbackLogEntry,
  OverrideAction,
  OverrideReason,
  ScoredWorkItem,
  ScoreFactors,
  SnoozeDuration,
  TeamMember,
  TeamMemberId,
} from '../types';
import { OVERRIDE_REASONS, SCORE_WEIGHTS } from '../utils/scoring';
import { numericIdFromItemId } from '../utils/aiGuards';
import { formatRemainingCooldown } from '../utils/aiCache';
import { loadCachedNudge, saveCachedNudge } from '../utils/sessionAiCache';
import { getScoreTextClass, PriorityBadge } from './PriorityBadge';
import { SourceIcon } from './SourceIcon';

interface ItemDetailsDrawerProps {
  item: ScoredWorkItem | null;
  team: TeamMember[];
  feedbackLog: FeedbackLogEntry[];
  isGuest: boolean;
  userId: string | null;
  getAuthToken: (() => Promise<string | null>) | null;
  quotaCooldownUntilMs?: number;
  onQuotaCooldown?: (untilMs: number) => void;
  onClose: () => void;
  onAssign: (itemId: string, ownerId: TeamMemberId) => void;
  onSetStatus: (
    itemId: string,
    status: 'active' | 'done' | 'snoozed',
    snoozeUntil?: SnoozeDuration
  ) => void;
  onDecision: (itemId: string, optionId: string) => void;
  onSendNudge: (
    itemId: string,
    message: string,
    tone: 'direct' | 'collaborative'
  ) => void;
  onOverride: (
    itemId: string,
    action: OverrideAction | null,
    reason?: OverrideReason
  ) => void;
}

const SNOOZE_OPTIONS: Array<{ value: SnoozeDuration; label: string }> = [
  { value: '1h', label: '1h' },
  { value: '4h', label: '4h' },
  { value: 'tomorrow', label: 'tomorrow' },
];

export function ItemDetailsDrawer({
  item,
  team,
  feedbackLog,
  isGuest,
  userId,
  getAuthToken,
  quotaCooldownUntilMs = 0,
  onQuotaCooldown,
  onClose,
  onAssign,
  onSetStatus,
  onDecision,
  onSendNudge,
  onOverride,
}: ItemDetailsDrawerProps) {
  const [tone, setTone] = useState<'direct' | 'collaborative'>('direct');
  const [nudgeOpen, setNudgeOpen] = useState(false);
  const [nudgeText, setNudgeText] = useState('');
  const [nudgeLoading, setNudgeLoading] = useState(false);
  const [nudgeSourceLabel, setNudgeSourceLabel] = useState<'AI generated' | 'Rule-based fallback'>(
    'Rule-based fallback'
  );
  const [nudgeError, setNudgeError] = useState<string | null>(null);
  const [nudgeReqSeq, setNudgeReqSeq] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [pendingDecisionId, setPendingDecisionId] = useState<string | null>(null);
  const [showOverride, setShowOverride] = useState(false);
  const [overrideAction, setOverrideAction] = useState<OverrideAction>('up');
  const [overrideReason, setOverrideReason] = useState<OverrideReason>('Offline context');
  const [showAssign, setShowAssign] = useState(false);
  const [showSnooze, setShowSnooze] = useState(false);

  useEffect(() => {
    if (!item) return;
    setTone('direct');
    setNudgeOpen(false);
    setNudgeText(item.nudge?.direct ?? '');
    setNudgeLoading(false);
    setNudgeSourceLabel('Rule-based fallback');
    setNudgeError(null);
    setPendingDecisionId(null);
    setShowOverride(false);
    setOverrideAction(item.managerOverride?.action ?? 'up');
    setOverrideReason(item.managerOverride?.reason ?? 'Offline context');
    setShowAssign(false);
    setShowSnooze(false);
  }, [item?.id]);

  useEffect(() => {
    if (quotaCooldownUntilMs <= Date.now()) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [quotaCooldownUntilMs]);

  useEffect(() => {
    if (!item || !nudgeOpen) return;
    const numericId = numericIdFromItemId(item.id);
    const fallbackText =
      tone === 'direct' ? item.nudge?.direct ?? '' : item.nudge?.collaborative ?? '';
    if (!numericId) {
      setNudgeText(fallbackText);
      setNudgeSourceLabel('Rule-based fallback');
      setNudgeError(null);
      setNudgeLoading(false);
      return;
    }

    if (isGuest || !getAuthToken) {
      setNudgeText(fallbackText);
      setNudgeSourceLabel('Rule-based fallback');
      setNudgeError('Guest mode uses rule-based fallback. Sign in for AI-generated nudges.');
      setNudgeLoading(false);
      return;
    }

    // Reuse session-cached draft for this item + tone (never re-call on reopen, tone switch, or edit)
    if (userId) {
      const cachedDraft = loadCachedNudge(userId, item.id, tone);
      if (cachedDraft) {
        setNudgeText(cachedDraft);
        setNudgeSourceLabel('AI generated');
        setNudgeError(null);
        setNudgeLoading(false);
        return;
      }
    }

    if (quotaCooldownUntilMs > Date.now()) {
      setNudgeText(fallbackText);
      setNudgeSourceLabel('Rule-based fallback');
      setNudgeError('AI quota cooldown active. Showing rule-based fallback.');
      setNudgeLoading(false);
      return;
    }

    const controller = new AbortController();
    let timeoutId: number | undefined;
    let active = true;

    setNudgeLoading(true);
    setNudgeError(null);

    getAuthToken()
      .then((token) => {
        if (!active) return null;
        if (!token) {
          throw new Error('Sign in to use AI nudges. Showing rule-based fallback.');
        }
        timeoutId = window.setTimeout(() => controller.abort(), 8000);
        return fetch('/api/nudge', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            id: numericId,
            tone,
            score: item.score,
            owner: item.ownerId,
            status: item.status,
          }),
          signal: controller.signal,
        });
      })
      .then(async (res) => {
        if (!res) return;
        const data = (await res.json().catch(() => null)) as {
          message?: string;
          error?: string;
          retryAfterSeconds?: number;
          cooldownUntilMs?: number;
        } | null;
        if (res.status === 429 && (data?.cooldownUntilMs || data?.retryAfterSeconds)) {
          const until =
            typeof data.cooldownUntilMs === 'number' && data.cooldownUntilMs > Date.now()
              ? data.cooldownUntilMs
              : Date.now() + (data.retryAfterSeconds ?? 600) * 1000;
          onQuotaCooldown?.(until);
        }
        if (!res.ok || !data?.message) {
          throw new Error(data?.error ?? 'AI nudge unavailable. Showing rule-based fallback.');
        }
        if (!active) return;
        if (userId) {
          saveCachedNudge(userId, item.id, tone, data.message);
        }
        setNudgeText(data.message);
        setNudgeSourceLabel('AI generated');
        setNudgeError(null);
      })
      .catch((err) => {
        if (!active) return;
        const message =
          err instanceof DOMException && err.name === 'AbortError'
            ? 'AI nudge timed out after 8s. Showing rule-based fallback.'
            : err instanceof Error
              ? err.message
              : 'AI nudge unavailable. Showing rule-based fallback.';
        setNudgeText(fallbackText);
        setNudgeSourceLabel('Rule-based fallback');
        setNudgeError(message);
      })
      .finally(() => {
        if (timeoutId !== undefined) window.clearTimeout(timeoutId);
        if (active) setNudgeLoading(false);
      });

    return () => {
      active = false;
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, [item?.id, nudgeOpen, tone, nudgeReqSeq, isGuest, userId, getAuthToken, quotaCooldownUntilMs, onQuotaCooldown]);

  useEffect(() => {
    if (!item) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [item, onClose]);

  if (!item) return null;

  const memberById = new Map(team.map((m) => [m.id, m]));
  const owner = memberById.get(item.ownerId);
  const recipient = item.nudge?.recipientId
    ? memberById.get(item.nudge.recipientId)
    : undefined;
  const itemLogs = feedbackLog.filter((entry) => entry.itemId === item.id);
  const pendingOption = pendingDecisionId
    ? item.decisionOptions?.find((o) => o.id === pendingDecisionId) ?? null
    : null;
  const chosenOption = item.selectedDecisionId
    ? item.decisionOptions?.find((o) => o.id === item.selectedDecisionId) ?? null
    : null;

  const handleToneChange = (nextTone: 'direct' | 'collaborative') => {
    if (nextTone === tone) return;
    setTone(nextTone);
  };

  const handleCancelNudge = () => {
    setNudgeOpen(false);
    setTone('direct');
    setNudgeText(item.nudge?.direct ?? '');
    setNudgeError(null);
    setNudgeLoading(false);
  };

  const handleSend = () => {
    const trimmed = nudgeText.trim();
    if (!trimmed) return;
    onSendNudge(item.id, trimmed, tone);
    setNudgeOpen(false);
  };

  const handleApplyOverride = () => {
    onOverride(item.id, overrideAction, overrideReason);
    setShowOverride(false);
  };

  const factorBars: Array<{
    key: keyof ScoreFactors;
    label: string;
    weight: number;
    value: number;
    barClass: string;
  }> = [
    {
      key: 'L',
      label: 'Learner impact',
      weight: SCORE_WEIGHTS.L,
      value: item.factors.L,
      barClass: 'bg-critical',
    },
    {
      key: 'B',
      label: 'Blocker',
      weight: SCORE_WEIGHTS.B,
      value: item.factors.B,
      barClass: 'bg-primary',
    },
    {
      key: 'D',
      label: 'Deadline',
      weight: SCORE_WEIGHTS.D,
      value: item.factors.D,
      barClass: 'bg-high',
    },
    {
      key: 'E',
      label: 'Escalation',
      weight: SCORE_WEIGHTS.E,
      value: item.factors.E,
      barClass: 'bg-high',
    },
  ];

  const refLabel = item.prNumber ? `${item.jiraKey} · ${item.prNumber}` : item.jiraKey;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      {/* Scrim */}
      <div
        className="fixed inset-0 bg-ink/20 transition-opacity duration-150"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Slide-Over Panel */}
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`Item details: ${item.title}`}
        className="relative z-10 w-[600px] max-w-full bg-surface-card border-l border-outline-variant shadow-xl h-full flex flex-col"
      >
        {/* Header */}
        <div className="p-5 sm:p-6 border-b border-outline-variant flex items-start justify-between gap-4 shrink-0">
          <div className="flex flex-col gap-1.5 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <PriorityBadge tier={item.tier} />
              {item.managerOverride && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-primary-container text-on-primary-container border border-outline-variant text-[11px] font-medium whitespace-nowrap">
                  {item.isPinned && <Pin className="w-3 h-3" aria-hidden="true" />}
                  <span>Manager override</span>
                </span>
              )}
              <span className="font-mono text-[12px] font-medium text-ink-muted">
                {refLabel}
              </span>
              {item.status !== 'active' && (
                <span className="text-[12px] font-medium text-ink-secondary">
                  · {item.status === 'done' ? 'Done' : `Snoozed (${item.snoozeUntil ?? '1h'})`}
                </span>
              )}
            </div>
            <h2 className="text-[18px] leading-[24px] tracking-[-0.2px] font-semibold text-ink">
              {item.title}
            </h2>
            <p className="text-[13px] text-ink-secondary">
              Owner: {owner?.name}
              {item.waitingOnLabel
                ? ` · ${item.waitingOnLabel}${item.waitingHours ? ` (${item.waitingHours}h)` : ''}`
                : item.dueLabel
                  ? ` · ${item.dueLabel}`
                  : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close details panel"
            className="inline-flex items-center justify-center w-8 h-8 rounded text-ink-secondary hover:bg-surface-subtle hover:text-ink transition-colors duration-150 shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 pb-10 flex flex-col gap-6">
          {/* Score Breakdown */}
          <section aria-labelledby="score-heading" className="flex flex-col gap-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <h3 id="score-heading" className="text-[13px] font-semibold text-ink">
                Priority score
              </h3>
              <span
                className={`text-[18px] font-semibold tabular-nums ${getScoreTextClass(
                  item.tier
                )}`}
              >
                {item.score} / 100
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-lg bg-surface-low border border-outline-variant">
              {factorBars.map((bar) => (
                <div key={bar.key} className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2 text-[12px]">
                    <span className="font-medium text-ink-secondary">{bar.label}</span>
                    <span className="font-medium text-ink tabular-nums">
                      {bar.value} · {bar.weight}%
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-surface-high overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-200 ${bar.barClass}`}
                      style={{ width: `${bar.value}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            {item.liveRisk && item.status !== 'done' && (
              <p className="text-[12px] text-on-critical-container bg-critical-container border border-outline-variant rounded px-3 py-1.5">
                {item.liveRiskBoostApplied
                  ? `liveRisk active: score floored at 90 until Mark Done (raw weighted score: ${item.rawScore}).`
                  : 'liveRisk active: stays floored at least 90 until Mark Done.'}
              </p>
            )}

            {item.managerOverride && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-on-primary-container bg-primary-container border border-outline-variant rounded px-3 py-2">
                <span>
                  <strong>Manager override:</strong>{' '}
                  {item.managerOverride.action === 'pin'
                    ? 'Pinned to top'
                    : item.managerOverride.action === 'up'
                      ? `Boosted ${item.managerOverride.previousTier} → ${item.managerOverride.resultingTier}`
                      : `Lowered ${item.managerOverride.previousTier} → ${item.managerOverride.resultingTier}`}{' '}
                  · {item.managerOverride.reason}
                </span>
                <button
                  type="button"
                  onClick={() => onOverride(item.id, null)}
                  className="inline-flex items-center gap-1 font-medium text-primary hover:underline whitespace-nowrap"
                >
                  <Undo2 className="w-3 h-3" aria-hidden="true" />
                  <span>Clear</span>
                </button>
              </div>
            )}

            {/* Inline Override Panel */}
            {showOverride && (
              <div className="p-4 rounded-lg border border-outline bg-surface-low flex flex-col gap-3">
                <span className="text-[13px] font-semibold text-ink">
                  Override priority
                </span>

                <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Override action">
                  {(
                    [
                      { id: 'up', label: 'Up', icon: ArrowUp },
                      { id: 'down', label: 'Down', icon: ArrowDown },
                      { id: 'pin', label: 'Pin', icon: Pin },
                    ] as const
                  ).map(({ id, label, icon: Icon }) => {
                    const selected = overrideAction === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setOverrideAction(id)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded border text-[12px] font-medium transition-colors duration-150 ${
                          selected
                            ? 'bg-primary-container border-primary text-on-primary-container'
                            : 'bg-surface-card border-outline-variant text-ink hover:bg-surface-subtle'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>

                <label className="flex flex-col gap-1 text-[12px]">
                  <span className="font-medium text-ink-secondary">Reason</span>
                  <select
                    value={overrideReason}
                    onChange={(e) => setOverrideReason(e.target.value as OverrideReason)}
                    className="rounded border border-outline-variant bg-surface-card text-[12px] text-ink py-1.5 pl-2.5 pr-7"
                  >
                    {OVERRIDE_REASONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowOverride(false)}
                    className="px-3 py-1.5 rounded border border-outline-variant bg-surface-card text-[12px] font-medium text-ink-secondary hover:bg-surface-subtle"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleApplyOverride}
                    className="px-3 py-1.5 rounded bg-primary text-on-primary text-[12px] font-medium hover:bg-primary-hover"
                  >
                    Apply override
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Source Evidence */}
          <section aria-labelledby="evidence-heading" className="flex flex-col gap-2.5">
            <h3 id="evidence-heading" className="text-[13px] font-semibold text-ink">
              Evidence across sources
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {item.evidence.map((ev) => (
                <div
                  key={ev.id}
                  className="p-3 rounded-lg border border-outline-variant bg-surface-card flex flex-col gap-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-ink min-w-0">
                      <SourceIcon source={ev.source} className="w-3.5 h-3.5 text-primary shrink-0" />
                      <span className="text-[12px] font-semibold truncate">{ev.label}</span>
                    </div>
                    <span className="text-[11px] text-ink-muted shrink-0 whitespace-nowrap">
                      {ev.meta}
                    </span>
                  </div>
                  <p className="text-[12px] leading-[18px] text-ink-secondary">{ev.body}</p>
                </div>
              ))}
            </div>
          </section>

          {/* What AI is not sure about */}
          <section
            aria-labelledby="uncertainty-heading"
            className="p-3.5 rounded-lg bg-high-container border border-outline-variant flex items-start gap-2.5"
          >
            <HelpCircle className="w-4 h-4 text-high mt-0.5 shrink-0" aria-hidden="true" />
            <div className="flex flex-col gap-0.5">
              <h3 id="uncertainty-heading" className="text-[13px] font-semibold text-on-high-container">
                What AI is not sure about
              </h3>
              <p className="text-[13px] leading-[19px] text-on-high-container">
                {item.aiUncertainty}
              </p>
            </div>
          </section>

          {/* Decisions with confirm step */}
          {item.decisionOptions && item.decisionOptions.length > 0 && (
            <section aria-labelledby="options-heading" className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 id="options-heading" className="text-[13px] font-semibold text-ink">
                  Decisions
                </h3>
                {chosenOption && (
                  <span className="inline-flex items-center gap-1 text-[12px] font-medium text-success">
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Option {chosenOption.code} confirmed</span>
                  </span>
                )}
              </div>

              <div className="flex flex-col gap-2">
                {item.decisionOptions.map((opt) => {
                  const isChosen = item.selectedDecisionId === opt.id;
                  const isPending = pendingDecisionId === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPendingDecisionId(opt.id)}
                      className={`w-full p-3 rounded-lg border text-left transition-colors duration-150 ${
                        isPending
                          ? 'border-primary bg-primary-container'
                          : isChosen
                            ? 'border-success bg-success-container'
                            : 'border-outline-variant bg-surface-card hover:border-outline hover:bg-surface-low'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-[13px] font-semibold ${
                            isPending
                              ? 'text-on-primary-container'
                              : isChosen
                                ? 'text-on-success-container'
                                : 'text-ink'
                          }`}
                        >
                          {opt.label}
                        </span>
                        <span className="font-mono text-[11px] font-medium text-ink-muted shrink-0">
                          B={opt.nextBlockerFactor}
                        </span>
                      </div>
                      <span
                        className={`block text-[12px] mt-0.5 ${
                          isPending
                            ? 'text-on-primary-container/90'
                            : isChosen
                              ? 'text-on-success-container'
                              : 'text-ink-secondary'
                        }`}
                      >
                        {opt.summary}
                      </span>
                    </button>
                  );
                })}
              </div>

              {pendingOption && (
                <div
                  role="region"
                  aria-label="Confirm decision"
                  className="p-3.5 rounded-lg border border-primary bg-primary-container flex flex-col gap-2"
                >
                  <span className="text-[12px] font-semibold text-on-primary-container">
                    Confirm {pendingOption.label}?
                  </span>
                  <p className="text-[12px] leading-[17px] text-on-primary-container/90">
                    {pendingOption.tradeoff} {pendingOption.effectNote}
                  </p>
                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setPendingDecisionId(null)}
                      className="px-3 py-1.5 rounded border border-outline-variant bg-surface-card text-[12px] font-medium text-ink hover:bg-surface-subtle"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onDecision(item.id, pendingOption.id);
                        setPendingDecisionId(null);
                      }}
                      className="px-3 py-1.5 rounded bg-primary text-on-primary text-[12px] font-medium hover:bg-primary-hover"
                    >
                      Confirm decision
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Draft nudge */}
          {item.nudge && (
            <section aria-labelledby="nudge-heading" className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 id="nudge-heading" className="text-[13px] font-semibold text-ink">
                  Draft nudge to {recipient?.name ?? 'teammate'}
                </h3>
                {!nudgeOpen && (
                  <button
                    type="button"
                    onClick={() => setNudgeOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-outline-variant bg-surface-card text-[12px] font-medium text-ink hover:bg-surface-subtle transition-colors duration-150"
                  >
                    <MessageSquarePlus className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                    <span>Draft nudge</span>
                  </button>
                )}
              </div>

              {nudgeOpen ? (
                <div className="p-3.5 rounded-lg border border-outline-variant bg-surface-low flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-[12px] text-ink-secondary">
                        {item.nudge.channel} (simulated)
                      </span>
                      {nudgeLoading ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-muted whitespace-nowrap">
                          <RefreshCw className="w-3 h-3 animate-spin text-primary" aria-hidden="true" />
                          <span>Drafting...</span>
                        </span>
                      ) : (
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-medium whitespace-nowrap ${
                            nudgeSourceLabel === 'AI generated'
                              ? 'bg-primary-container border-outline-variant text-on-primary-container'
                              : 'bg-high-container border-outline-variant text-on-high-container'
                          }`}
                        >
                          {nudgeSourceLabel}
                        </span>
                      )}
                    </div>
                    <div
                      role="tablist"
                      aria-label="Nudge tone"
                      className="inline-flex items-center gap-0.5 p-0.5 rounded bg-surface-subtle border border-outline-variant"
                    >
                      <button
                        role="tab"
                        type="button"
                        aria-selected={tone === 'direct'}
                        onClick={() => handleToneChange('direct')}
                        className={`px-2.5 py-1 rounded text-[12px] font-medium transition-colors duration-150 ${
                          tone === 'direct'
                            ? 'bg-surface-card text-ink shadow-xs'
                            : 'text-ink-secondary hover:text-ink'
                        }`}
                      >
                        Direct
                      </button>
                      <button
                        role="tab"
                        type="button"
                        aria-selected={tone === 'collaborative'}
                        onClick={() => handleToneChange('collaborative')}
                        className={`px-2.5 py-1 rounded text-[12px] font-medium transition-colors duration-150 ${
                          tone === 'collaborative'
                            ? 'bg-surface-card text-ink shadow-xs'
                            : 'text-ink-secondary hover:text-ink'
                        }`}
                      >
                        Collaborative
                      </button>
                    </div>
                  </div>

                  {nudgeError && !nudgeLoading && (
                    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded bg-high-container border border-outline-variant text-[12px] text-on-high-container">
                      <span>{nudgeError}</span>
                      {!isGuest && (() => {
                        const cooldownSecs =
                          quotaCooldownUntilMs > nowMs
                            ? Math.ceil((quotaCooldownUntilMs - nowMs) / 1000)
                            : 0;
                        return (
                          <button
                            type="button"
                            disabled={cooldownSecs > 0}
                            onClick={() => setNudgeReqSeq((n) => n + 1)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-outline-variant bg-surface-card text-ink font-medium hover:bg-surface-subtle shrink-0 disabled:opacity-60 disabled:cursor-not-allowed"
                          >
                            <RefreshCw className="w-3 h-3" aria-hidden="true" />
                            <span className="tabular-nums">
                              {cooldownSecs > 0
                                ? `Retry (${formatRemainingCooldown(cooldownSecs)})`
                                : 'Retry'}
                            </span>
                          </button>
                        );
                      })()}
                    </div>
                  )}

                  <label htmlFor="nudge-textarea" className="sr-only">
                    Nudge message
                  </label>
                  <textarea
                    id="nudge-textarea"
                    rows={3}
                    value={nudgeLoading ? '' : nudgeText}
                    placeholder={nudgeLoading ? 'Drafting nudge from item facts...' : undefined}
                    disabled={nudgeLoading}
                    onChange={(e) => setNudgeText(e.target.value)}
                    className="w-full rounded-lg border border-outline-variant bg-surface-card text-[13px] leading-[19px] text-ink p-3 focus:border-primary disabled:opacity-70"
                  />

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={handleCancelNudge}
                      className="px-3 py-1.5 rounded border border-outline-variant bg-surface-card text-[12px] font-medium text-ink-secondary hover:bg-surface-subtle"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleSend}
                      disabled={nudgeLoading || !nudgeText.trim()}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded bg-primary text-on-primary text-[12px] font-medium hover:bg-primary-hover transition-colors duration-150 disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Approve and send</span>
                    </button>
                  </div>
                </div>
              ) : (
                <p className="text-[12px] text-ink-muted">
                  {item.nudgeSentAt
                    ? `Last sent at ${item.nudgeSentAt} via ${item.nudge.channel}: "${item.lastSentNudgeText}"`
                    : `No nudge sent yet. Click "Draft nudge" to review and edit before sending.`}
                </p>
              )}
            </section>
          )}

          {/* Feedback Log */}
          <section aria-labelledby="feedback-log-heading" className="flex flex-col gap-2">
            <h3 id="feedback-log-heading" className="text-[13px] font-semibold text-ink">
              Feedback log ({itemLogs.length})
            </h3>
            {itemLogs.length === 0 ? (
              <p className="text-[12px] text-ink-muted">
                Overrides, sent nudges, decisions, and status changes for this item appear here.
              </p>
            ) : (
              <div className="bg-surface-low border border-outline-variant rounded-lg divide-y divide-outline-variant">
                {itemLogs.map((entry) => (
                  <div
                    key={entry.id}
                    className="px-3.5 py-2.5 flex flex-col gap-0.5 text-[12px]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-ink">{entry.summary}</span>
                      <span className="text-ink-muted shrink-0 tabular-nums">
                        {entry.timestamp}
                      </span>
                    </div>
                    {(entry.reason || entry.detail) && (
                      <span className="text-ink-secondary">
                        {entry.reason ? `Reason: ${entry.reason}` : ''}
                        {entry.reason && entry.detail ? ' · ' : ''}
                        {entry.detail ?? ''}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Footer Actions */}
        <footer className="p-4 sm:px-6 border-t border-outline-variant bg-surface-low flex flex-wrap items-center justify-between gap-2 shrink-0 relative">
          <button
            type="button"
            onClick={() => {
              setShowOverride((prev) => !prev);
              setShowAssign(false);
              setShowSnooze(false);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-outline-variant bg-surface-card text-[12px] font-medium text-ink hover:bg-surface-subtle transition-colors duration-150 whitespace-nowrap"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Override priority</span>
          </button>

          <div className="flex items-center gap-1.5 relative">
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowAssign((prev) => !prev);
                  setShowSnooze(false);
                }}
                className="inline-flex items-center justify-center px-3 py-1.5 rounded border border-outline-variant bg-surface-card text-[12px] font-medium text-ink hover:bg-surface-subtle transition-colors duration-150 whitespace-nowrap"
              >
                Assign
              </button>

              {showAssign && (
                <div
                  role="menu"
                  aria-label="Reassign owner"
                  className="absolute right-0 bottom-10 z-20 w-48 rounded-lg bg-surface-card border border-outline-variant shadow-lg py-1"
                >
                  {team.map((member) => (
                    <button
                      key={member.id}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onAssign(item.id, member.id);
                        setShowAssign(false);
                      }}
                      className={`w-full px-3 py-1.5 text-left text-[12px] flex items-center justify-between hover:bg-surface-subtle ${
                        member.id === item.ownerId ? 'font-semibold text-primary' : 'text-ink'
                      }`}
                    >
                      <span>{member.name}</span>
                      <span className="text-ink-muted">{member.role}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() =>
                onSetStatus(item.id, item.status === 'done' ? 'active' : 'done')
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-outline-variant bg-surface-card text-[12px] font-medium text-ink hover:bg-surface-subtle transition-colors duration-150 whitespace-nowrap"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-success" aria-hidden="true" />
              <span>{item.status === 'done' ? 'Reopen' : 'Mark Done'}</span>
            </button>

            <div className="relative">
              {item.status === 'snoozed' ? (
                <button
                  type="button"
                  onClick={() => onSetStatus(item.id, 'active')}
                  className="inline-flex items-center justify-center px-2.5 py-1.5 rounded text-[12px] font-medium text-ink-secondary hover:bg-surface-subtle hover:text-ink transition-colors duration-150 whitespace-nowrap"
                >
                  Unsnooze
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setShowSnooze((prev) => !prev);
                    setShowAssign(false);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded text-[12px] font-medium text-ink-secondary hover:bg-surface-subtle hover:text-ink transition-colors duration-150 whitespace-nowrap"
                >
                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Snooze</span>
                </button>
              )}

              {showSnooze && (
                <div
                  role="menu"
                  aria-label="Snooze duration"
                  className="absolute right-0 bottom-10 z-20 w-36 rounded-lg bg-surface-card border border-outline-variant shadow-lg py-1"
                >
                  {SNOOZE_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onSetStatus(item.id, 'snoozed', opt.value);
                        setShowSnooze(false);
                      }}
                      className="w-full px-3 py-1.5 text-left text-[12px] text-ink hover:bg-surface-subtle"
                    >
                      Snooze {opt.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </footer>
      </aside>
    </div>
  );
}
