import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Gavel,
  Pin,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  ActivityEntry,
  FeedTab,
  ScoredWorkItem,
  TeamMember,
  TeamMemberId,
} from '../types';
import {
  itemIdFromNumericId,
  type BriefLine,
  type NumericItemId,
} from '../utils/aiGuards';
import { formatRemainingCooldown } from '../utils/aiCache';
import { Avatar } from './Avatar';
import { EmptyFeedState } from './EmptyFeedState';
import { getScoreTextClass, PriorityBadge } from './PriorityBadge';
import { SourceIcon } from './SourceIcon';

interface DashboardViewProps {
  items: ScoredWorkItem[];
  team: TeamMember[];
  activities: ActivityEntry[];
  selectedMemberId: TeamMemberId | null;
  onSelectMember: (memberId: TeamMemberId | null) => void;
  onOpenItem: (itemId: string) => void;
  onNavigateFeed: (tab?: FeedTab) => void;
  onDecision: (itemId: string, optionId: string) => void;
  aiSummaryUnavailable: boolean;
  briefLoading: boolean;
  briefSourceLabel: 'AI generated' | 'Rule-based fallback';
  briefLines: BriefLine[];
  briefCached: boolean;
  briefError: string | null;
  retryingAi: boolean;
  onRetryAiSummary: () => void;
  isGuest?: boolean;
  regenerateCooldownSeconds?: number;
  quotaCooldownSeconds?: number;
  onRegenerateBrief?: () => void;
  emptyFeedActive?: boolean;
  onResetDemoData?: () => void;
}

export function DashboardView({
  items,
  team,
  activities,
  selectedMemberId,
  onSelectMember,
  onOpenItem,
  onNavigateFeed,
  onDecision,
  aiSummaryUnavailable,
  briefLoading,
  briefSourceLabel,
  briefLines,
  briefCached: _briefCached,
  briefError,
  retryingAi,
  onRetryAiSummary,
  isGuest = false,
  regenerateCooldownSeconds = 0,
  quotaCooldownSeconds = 0,
  onRegenerateBrief,
  emptyFeedActive = false,
  onResetDemoData,
}: DashboardViewProps) {
  const [sinceTab, setSinceTab] = useState<'shipped' | 'decisions' | 'slipped'>('shipped');
  const [pendingDecision, setPendingDecision] = useState<{
    itemId: string;
    optionId: string;
  } | null>(null);

  const memberById = new Map(team.map((m) => [m.id, m]));
  const activeItems = items.filter((item) => item.status === 'active');

  const matchesMember = (item: ScoredWorkItem) =>
    !selectedMemberId ||
    item.ownerId === selectedMemberId ||
    item.waitingOnId === selectedMemberId;

  const filteredActive = activeItems.filter(matchesMember);
  const topWork = filteredActive.slice(0, 3);

  const blockedItems = filteredActive.filter(
    (item) => item.isBlocked || item.needsCheckIn
  );

  const decisionItems = activeItems.filter(
    (item) => item.decisionOptions && item.decisionOptions.length > 0
  );
  const visibleDecisionItems = selectedMemberId
    ? decisionItems.filter(matchesMember)
    : decisionItems;
  const pendingDecisionsCount = decisionItems.filter(
    (item) => !item.selectedDecisionId
  ).length;

  const itemById = new Map(items.map((item) => [item.id, item]));
  const selectedMember = selectedMemberId ? memberById.get(selectedMemberId) : null;
  const sinceEntries = activities.filter((a) => a.category === sinceTab);

  const getTeamStatusToneClass = (tone: TeamMember['tone']) => {
    switch (tone) {
      case 'critical':
        return 'text-critical';
      case 'high':
        return 'text-high';
      case 'primary':
        return 'text-primary';
      case 'success':
        return 'text-success';
      default:
        return 'text-ink-secondary';
    }
  };

  if (emptyFeedActive || items.length === 0) {
    return (
      <div className="max-w-6xl mx-auto w-full flex flex-col gap-6">
        <EmptyFeedState onRestore={onResetDemoData} />
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto flex flex-col gap-6">
      {/* 1. AI Daily Brief (with loading state, AI generated label, and Rule-based fallback) */}
      <section aria-labelledby="brief-heading">
        <article className="bg-surface-card border border-outline-variant rounded-xl p-5 sm:p-6 flex flex-col gap-4">
          <header className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
              <h2 id="brief-heading" className="text-[15px] leading-[22px] font-semibold text-ink">
                AI daily brief
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {briefLoading ? (
                <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-ink-muted whitespace-nowrap">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-primary" aria-hidden="true" />
                  <span>Generating brief...</span>
                </span>
              ) : (
                <>
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[12px] font-medium whitespace-nowrap ${
                      briefSourceLabel === 'AI generated'
                        ? 'bg-primary-container border-outline-variant text-on-primary-container'
                        : 'bg-high-container border-outline-variant text-on-high-container'
                    }`}
                  >
                    <span>
                      {briefSourceLabel === 'AI generated'
                        ? 'AI generated · reflects the 10:30 AM state'
                        : 'Rule-based fallback'}
                    </span>
                  </span>

                  {!isGuest && onRegenerateBrief && (
                    <button
                      type="button"
                      onClick={onRegenerateBrief}
                      disabled={
                        briefLoading ||
                        retryingAi ||
                        regenerateCooldownSeconds > 0 ||
                        quotaCooldownSeconds > 0
                      }
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-outline-variant bg-surface-card text-[12px] font-medium text-ink-secondary hover:bg-surface-subtle hover:text-ink transition-colors duration-150 whitespace-nowrap disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 shrink-0 ${retryingAi ? 'animate-spin' : ''}`}
                        aria-hidden="true"
                      />
                      <span className="tabular-nums">
                        {regenerateCooldownSeconds > 0
                          ? `Regenerate (${formatRemainingCooldown(regenerateCooldownSeconds)})`
                          : quotaCooldownSeconds > 0
                            ? `Regenerate (${formatRemainingCooldown(quotaCooldownSeconds)})`
                            : 'Regenerate'}
                      </span>
                    </button>
                  )}
                </>
              )}
            </div>
          </header>

          {briefLoading ? (
            <div className="flex flex-col gap-2.5 py-1" role="status" aria-live="polite">
              <span className="sr-only">Generating AI daily brief</span>
              <div className="h-4 w-11/12 rounded bg-surface-subtle animate-pulse" />
              <div className="h-4 w-5/6 rounded bg-surface-subtle animate-pulse" />
              <div className="h-4 w-4/5 rounded bg-surface-subtle animate-pulse" />
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {aiSummaryUnavailable && (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-lg bg-high-container border border-outline-variant"
                >
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-high shrink-0" aria-hidden="true" />
                    <span className="text-[13px] font-medium text-on-high-container">
                      {retryingAi
                        ? 'Retrying AI daily brief...'
                        : briefError ??
                          'AI brief unavailable. Showing rule-based fallback — the rest of the app keeps working.'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={onRetryAiSummary}
                    disabled={retryingAi || quotaCooldownSeconds > 0}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded border border-outline-variant bg-surface-card text-[12px] font-medium text-ink hover:bg-surface-subtle transition-colors duration-150 shrink-0 disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${retryingAi ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    <span className="tabular-nums">
                      {quotaCooldownSeconds > 0
                        ? `Retry (${formatRemainingCooldown(quotaCooldownSeconds)})`
                        : 'Retry'}
                    </span>
                  </button>
                </div>
              )}

              <ul className="flex flex-col gap-2 w-full">
                {briefLines.map((line, i) => (
                  <li
                    key={`${i}-${line.text.slice(0, 12)}`}
                    className="flex items-start gap-2.5 text-[14px] leading-[21px] text-ink"
                  >
                    <span className="mt-2 w-1.5 h-1.5 rounded-full bg-primary shrink-0" aria-hidden="true" />
                    <span className="flex-1 min-w-0">
                      <span>{line.text}</span>{' '}
                      <span className="inline-flex flex-wrap items-center gap-1.5 align-baseline ml-1">
                        {line.sourceIds.map((numId: NumericItemId) => {
                          const targetId = itemIdFromNumericId(numId);
                          const targetItem = itemById.get(targetId);
                          const chipLabel = targetItem?.prNumber ?? targetItem?.jiraKey ?? `#${numId}`;
                          const chipSource = targetItem?.prNumber ? 'github' : 'jira';
                          return (
                            <button
                              key={`${i}-${numId}`}
                              type="button"
                              onClick={() => onOpenItem(targetId)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-surface-subtle text-ink border border-outline-variant hover:border-primary hover:bg-primary-container transition-colors duration-150 text-[11px] font-mono font-medium"
                            >
                              <SourceIcon source={chipSource} className="w-3 h-3 shrink-0" />
                              <span>
                                #{numId} · {chipLabel}
                              </span>
                            </button>
                          );
                        })}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </article>
      </section>

      {/* Active Person Filter Banner */}
      {selectedMember && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-lg bg-primary-container border border-outline-variant">
          <div className="flex items-center gap-2.5">
            <Avatar initials={selectedMember.initials} tone={selectedMember.tone} size="sm" />
            <span className="text-[13px] font-medium text-on-primary-container">
              Filtering Dashboard for <strong>{selectedMember.name}</strong> ({selectedMember.role})
              {selectedMember.pendingReviews
                ? ` · ${selectedMember.pendingReviews} pending reviews`
                : ''}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigateFeed('all')}
              className="text-[12px] font-medium text-primary hover:underline whitespace-nowrap"
            >
              Open in feed
            </button>
            <button
              type="button"
              onClick={() => onSelectMember(null)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-surface-card border border-outline-variant text-[12px] font-medium text-ink hover:bg-surface-subtle whitespace-nowrap"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Clear filter</span>
            </button>
          </div>
        </div>
      )}

      {/* 2. Needs Your Decision (with confirm step on every option) */}
      <section aria-labelledby="decision-heading" className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <h2 id="decision-heading" className="text-[15px] leading-[22px] font-semibold text-ink">
            Needs your decision
          </h2>
          <span className="text-[12px] font-medium text-ink-muted tabular-nums">
            {pendingDecisionsCount} pending
          </span>
        </div>

        {visibleDecisionItems.length === 0 ? (
          <div className="bg-surface-card border border-outline-variant rounded-xl px-5 py-6 text-[13px] text-ink-secondary">
            No pending decisions for {selectedMember?.name ?? 'your team'}.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
            {visibleDecisionItems.map((item) => {
              const owner = memberById.get(item.ownerId);
              const decidedOption = item.decisionOptions?.find(
                (o) => o.id === item.selectedDecisionId
              );
              const pendingOpt =
                pendingDecision?.itemId === item.id
                  ? item.decisionOptions?.find((o) => o.id === pendingDecision.optionId) ?? null
                  : null;

              return (
                <article
                  key={item.id}
                  className="h-full bg-surface-card border border-outline-variant rounded-xl p-5 sm:p-6 flex flex-col justify-between gap-4"
                >
                  <div className="flex flex-col gap-2.5">
                    <header className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2">
                        <PriorityBadge tier={item.tier} />
                        {item.managerOverride && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-primary-container text-on-primary-container border border-outline-variant text-[11px] font-medium whitespace-nowrap">
                            {item.isPinned && <Pin className="w-3 h-3" aria-hidden="true" />}
                            <span>Manager override</span>
                          </span>
                        )}
                      </div>
                      <span className="text-[12px] font-medium text-ink-muted tabular-nums">
                        Score {item.score} · {owner?.name}
                      </span>
                    </header>

                    <button
                      type="button"
                      onClick={() => onOpenItem(item.id)}
                      className="text-left text-[15px] leading-[22px] font-semibold text-ink hover:text-primary transition-colors duration-150"
                    >
                      {item.decisionTitle ?? item.title}
                    </button>

                    <div className="flex flex-col gap-2 pt-1">
                      {item.decisionOptions?.map((opt) => {
                        const isSelected = item.selectedDecisionId === opt.id;
                        const isPending = pendingOpt?.id === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              setPendingDecision({ itemId: item.id, optionId: opt.id })
                            }
                            className={`p-2.5 rounded-lg border flex items-start justify-between gap-3 text-left transition-colors duration-150 ${
                              isPending
                                ? 'bg-primary-container border-primary'
                                : isSelected
                                  ? 'bg-success-container border-success'
                                  : 'bg-surface-low border-outline-variant hover:border-outline hover:bg-surface-subtle'
                            }`}
                          >
                            <div className="flex flex-col gap-0.5 min-w-0">
                              <span
                                className={`text-[12px] font-semibold ${
                                  isPending
                                    ? 'text-on-primary-container'
                                    : isSelected
                                      ? 'text-on-success-container'
                                      : 'text-ink'
                                }`}
                              >
                                {opt.label}
                              </span>
                              <span
                                className={`text-[12px] leading-[17px] ${
                                  isPending
                                    ? 'text-on-primary-container/90'
                                    : isSelected
                                      ? 'text-on-success-container'
                                      : 'text-ink-secondary'
                                }`}
                              >
                                {opt.summary}
                              </span>
                            </div>
                            <span className="font-mono text-[11px] text-ink-muted shrink-0 pt-0.5">
                              B={opt.nextBlockerFactor}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {pendingOpt && (
                      <div className="p-3 rounded-lg border border-primary bg-primary-container flex flex-col gap-2">
                        <span className="text-[12px] font-semibold text-on-primary-container">
                          Confirm {pendingOpt.label}?
                        </span>
                        <p className="text-[12px] leading-[17px] text-on-primary-container/90">
                          {pendingOpt.tradeoff} {pendingOpt.effectNote}
                        </p>
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setPendingDecision(null)}
                            className="px-2.5 py-1 rounded border border-outline-variant bg-surface-card text-[12px] font-medium text-ink hover:bg-surface-subtle"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onDecision(item.id, pendingOpt.id);
                              setPendingDecision(null);
                            }}
                            className="px-3 py-1 rounded bg-primary text-on-primary text-[12px] font-medium hover:bg-primary-hover"
                          >
                            Confirm decision
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  <footer className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-outline-variant">
                    {decidedOption ? (
                      <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-success">
                        <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>Confirmed: Option {decidedOption.code} ({decidedOption.actionLabel})</span>
                      </span>
                    ) : (
                      <span className="text-[12px] text-ink-muted">
                        Select an option above to confirm
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenItem(item.id)}
                      className="text-[12px] font-medium text-primary hover:underline whitespace-nowrap"
                    >
                      Inspect
                    </button>
                  </footer>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* 3. Top Work Today + Who Is Blocked */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Top Work Today */}
        <section
          aria-labelledby="top-work-heading"
          className="lg:col-span-6 bg-surface-card border border-outline-variant rounded-xl p-5 sm:p-6 flex flex-col gap-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 id="top-work-heading" className="text-[15px] leading-[22px] font-semibold text-ink">
              Top work today
            </h2>
            <button
              type="button"
              onClick={() => onNavigateFeed('all')}
              className="text-[12px] font-medium text-primary hover:underline whitespace-nowrap tabular-nums"
            >
              All {activeItems.length} items
            </button>
          </div>

          {topWork.length === 0 ? (
            <div className="py-6 text-[13px] text-ink-secondary">
              {selectedMember
                ? `No active priority items assigned to or waiting on ${selectedMember.name}.`
                : 'Nothing needs you right now.'}
            </div>
          ) : (
            <div className="flex flex-col divide-y divide-outline-variant">
              {topWork.map((item) => {
                const owner = memberById.get(item.ownerId);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onOpenItem(item.id)}
                    className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-4 hover:bg-surface-low rounded px-2 -mx-2 text-left transition-colors duration-150"
                  >
                    <div className="flex items-center gap-4 min-w-0">
                      <span
                        className={`text-[16px] font-semibold tabular-nums w-9 shrink-0 ${getScoreTextClass(
                          item.tier
                        )}`}
                      >
                        {item.score}
                      </span>
                      <div className="flex flex-col min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[13px] font-semibold text-ink truncate">
                            {item.title}
                          </span>
                          {item.managerOverride && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-primary-container text-on-primary-container text-[11px] font-medium whitespace-nowrap">
                              {item.isPinned && <Pin className="w-2.5 h-2.5" aria-hidden="true" />}
                              <span>Manager override</span>
                            </span>
                          )}
                        </div>
                        <span className="text-[12px] text-ink-secondary truncate">
                          {owner?.name} · {item.affectedLabel}
                        </span>
                      </div>
                    </div>
                    <PriorityBadge tier={item.tier} />
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Who Is Blocked */}
        <section
          aria-labelledby="blocked-heading"
          className="lg:col-span-6 bg-surface-card border border-outline-variant rounded-xl p-5 sm:p-6 flex flex-col gap-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 id="blocked-heading" className="text-[15px] leading-[22px] font-semibold text-ink">
              Who is blocked
            </h2>
            <span className="text-[12px] font-medium text-ink-muted tabular-nums">
              {blockedItems.length} {blockedItems.length === 1 ? 'teammate' : 'teammates'}
            </span>
          </div>

          {blockedItems.length === 0 ? (
            <div className="py-6 text-[13px] text-ink-secondary">
              {selectedMember
                ? `${selectedMember.name} has no active blockers.`
                : 'No one is currently blocked.'}
            </div>
          ) : (
            <div className="flex flex-col divide-y divide-outline-variant">
              {blockedItems.map((item) => {
                const owner = memberById.get(item.ownerId);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onOpenItem(item.id)}
                    className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3 hover:bg-surface-low rounded px-2 -mx-2 text-left transition-colors duration-150"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {owner && (
                        <Avatar
                          initials={owner.initials}
                          tone={
                            item.tier === 'Critical'
                              ? 'critical'
                              : item.tier === 'High'
                                ? 'high'
                                : 'normal'
                          }
                        />
                      )}
                      <div className="flex flex-col min-w-0">
                        <span className="text-[13px] font-semibold text-ink truncate">
                          {owner?.name}
                        </span>
                        <span className="text-[12px] leading-[17px] text-ink-secondary tabular-nums">
                          {item.waitingOnLabel ?? 'Blocked'}
                          {item.waitingHours ? ` · ${item.waitingHours}h` : ''}
                          {item.noCommitsHours ? ` · ${item.noCommitsHours}h quiet` : ''}
                        </span>
                      </div>
                    </div>

                    {item.needsCheckIn ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-normal-container text-on-normal-container border border-outline-variant text-[12px] font-medium whitespace-nowrap shrink-0">
                        <span className="w-1.5 h-1.5 rounded-full bg-normal" aria-hidden="true" />
                        <span>Needs check-in</span>
                      </span>
                    ) : (
                      <PriorityBadge tier={item.tier} />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* 4. Team Strip (all 7 members, clickable to filter) */}
      <section
        aria-labelledby="team-heading"
        className="bg-surface-card border border-outline-variant rounded-xl p-5 sm:p-6 flex flex-col gap-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <h2 id="team-heading" className="text-[15px] leading-[22px] font-semibold text-ink">
              Team status
            </h2>
            <span className="text-[12px] text-ink-muted">Click a person to filter</span>
          </div>
          <span className="text-[12px] font-medium text-ink-muted tabular-nums">
            {team.length} people
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-7 gap-2.5">
          {team.map((member) => {
            const isSelected = selectedMemberId === member.id;
            return (
              <button
                key={member.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => onSelectMember(isSelected ? null : member.id)}
                className={`flex flex-col items-start gap-2 p-3 rounded-lg border text-left transition-colors duration-150 ${
                  isSelected
                    ? 'bg-primary-container border-primary'
                    : 'bg-surface-low border-outline-variant hover:border-outline hover:bg-surface-subtle'
                }`}
              >
                <div className="flex items-center gap-2 w-full min-w-0">
                  <Avatar initials={member.initials} tone={member.tone} size="sm" />
                  <div className="flex flex-col min-w-0 leading-tight">
                    <span className="text-[12px] font-semibold text-ink truncate">
                      {member.name}
                    </span>
                    <span className="text-[11px] text-ink-muted truncate">
                      {member.role}
                    </span>
                  </div>
                </div>
                <span
                  className={`text-[11px] font-medium leading-[15px] tabular-nums ${getTeamStatusToneClass(
                    member.tone
                  )}`}
                >
                  {member.statusLabel}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 5. Since Yesterday (Shipped / Decisions / Slipped) */}
      <section
        aria-labelledby="since-yesterday-heading"
        className="bg-surface-card border border-outline-variant rounded-xl p-5 sm:p-6 flex flex-col gap-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2
            id="since-yesterday-heading"
            className="text-[15px] leading-[22px] font-semibold text-ink"
          >
            Since yesterday
          </h2>
          <div
            role="tablist"
            aria-label="Since yesterday"
            className="inline-flex items-center gap-1 p-1 rounded-lg bg-surface-subtle border border-outline-variant"
          >
            {(['shipped', 'decisions', 'slipped'] as const).map((tab) => {
              const active = sinceTab === tab;
              const label =
                tab === 'shipped' ? 'Shipped' : tab === 'decisions' ? 'Decisions' : 'Slipped';
              const count = activities.filter((a) => a.category === tab).length;
              return (
                <button
                  key={tab}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  onClick={() => setSinceTab(tab)}
                  className={`px-3 py-1 rounded text-[12px] font-medium transition-colors duration-150 whitespace-nowrap tabular-nums ${
                    active
                      ? 'bg-surface-card text-ink shadow-xs'
                      : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  {label} ({count})
                </button>
              );
            })}
          </div>
        </div>

        <div role="tabpanel" className="flex flex-col divide-y divide-outline-variant">
          {sinceEntries.map((entry) => {
            const content = (
              <>
                <div className="flex items-center gap-2.5 min-w-0">
                  {entry.category === 'shipped' && (
                    <CheckCircle2 className="w-4 h-4 text-success shrink-0" aria-hidden="true" />
                  )}
                  {entry.category === 'decisions' && (
                    <Gavel className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
                  )}
                  {entry.category === 'slipped' && (
                    <Clock className="w-4 h-4 text-high shrink-0" aria-hidden="true" />
                  )}
                  <span className="text-[14px] text-ink text-left">{entry.title}</span>
                </div>
                <span className="font-mono text-[12px] text-ink-muted shrink-0 whitespace-nowrap tabular-nums">
                  {entry.meta}
                  {entry.ownerName ? ` · ${entry.ownerName}` : ''}
                </span>
              </>
            );

            return entry.itemId ? (
              <button
                key={entry.id}
                type="button"
                onClick={() => onOpenItem(entry.itemId!)}
                className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-4 hover:bg-surface-low rounded px-2 -mx-2 transition-colors duration-150"
              >
                {content}
              </button>
            ) : (
              <div
                key={entry.id}
                className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-4"
              >
                {content}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
