import { useState } from 'react';
import { CheckCircle2, Clock, Pin, RotateCcw, X } from 'lucide-react';
import type {
  FeedTab,
  ScoredWorkItem,
  SnoozeDuration,
  TeamMember,
  TeamMemberId,
} from '../types';
import { getScoreTileClass, PriorityBadge } from './PriorityBadge';
import { SOURCE_META, SourceIcon } from './SourceIcon';

interface PriorityFeedViewProps {
  items: ScoredWorkItem[];
  team: TeamMember[];
  activeTab: FeedTab;
  onChangeTab: (tab: FeedTab) => void;
  selectedMemberId: TeamMemberId | null;
  onClearMemberFilter: () => void;
  onOpenItem: (itemId: string) => void;
  onAssign: (itemId: string, ownerId: TeamMemberId) => void;
  onSetStatus: (
    itemId: string,
    status: 'active' | 'done' | 'snoozed',
    snoozeUntil?: SnoozeDuration
  ) => void;
  onResetDemoData: () => void;
}

const SNOOZE_OPTIONS: SnoozeDuration[] = ['1h', '4h', 'tomorrow'];

export function PriorityFeedView({
  items,
  team,
  activeTab,
  onChangeTab,
  selectedMemberId,
  onClearMemberFilter,
  onOpenItem,
  onAssign,
  onSetStatus,
  onResetDemoData,
}: PriorityFeedViewProps) {
  const [assigningId, setAssigningId] = useState<string | null>(null);
  const [snoozingId, setSnoozingId] = useState<string | null>(null);
  const [showInactive, setShowInactive] = useState(false);

  const memberById = new Map(team.map((m) => [m.id, m]));
  const selectedMember = selectedMemberId ? memberById.get(selectedMemberId) : null;

  const activeItems = items.filter((item) => item.status === 'active');
  const inactiveItems = items.filter((item) => item.status !== 'active');

  const scopedActive = selectedMemberId
    ? activeItems.filter(
        (item) =>
          item.ownerId === selectedMemberId || item.waitingOnId === selectedMemberId
      )
    : activeItems;

  const counts: Record<FeedTab, number> = {
    all: scopedActive.length,
    critical: scopedActive.filter((i) => i.tier === 'Critical').length,
    blocked: scopedActive.filter((i) => i.isBlocked).length,
    checkin: scopedActive.filter((i) => i.needsCheckIn).length,
  };

  const filteredRows = scopedActive.filter((item) => {
    if (activeTab === 'critical') return item.tier === 'Critical';
    if (activeTab === 'blocked') return item.isBlocked;
    if (activeTab === 'checkin') return item.needsCheckIn;
    return true;
  });

  const tabs: Array<{ id: FeedTab; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'critical', label: 'Critical' },
    { id: 'blocked', label: 'Blocked' },
    { id: 'checkin', label: 'Needs check-in' },
  ];

  return (
    <div className="max-w-6xl mx-auto flex flex-col gap-6">
      {selectedMember && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-lg bg-primary-container border border-outline-variant">
          <span className="text-[13px] font-medium text-on-primary-container">
            Showing items for <strong>{selectedMember.name}</strong> ({selectedMember.role})
          </span>
          <button
            type="button"
            onClick={onClearMemberFilter}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-surface-card border border-outline-variant text-[12px] font-medium text-ink hover:bg-surface-subtle whitespace-nowrap"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Clear filter</span>
          </button>
        </div>
      )}

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-outline-variant">
        <div
          role="tablist"
          aria-label="Feed filters"
          className="inline-flex items-center gap-1 sm:gap-2 overflow-x-auto"
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => onChangeTab(tab.id)}
                className={`inline-flex items-center gap-2 px-3 py-2.5 border-b-2 text-[13px] font-medium transition-colors duration-150 whitespace-nowrap ${
                  active
                    ? 'border-primary text-primary'
                    : 'border-transparent text-ink-secondary hover:text-ink'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`text-[12px] px-1.5 py-0.5 rounded-full tabular-nums ${
                    active
                      ? 'bg-primary-container text-on-primary-container'
                      : 'bg-surface-subtle text-ink-secondary'
                  }`}
                >
                  {counts[tab.id]}
                </span>
              </button>
            );
          })}
        </div>

        {inactiveItems.length > 0 && (
          <button
            type="button"
            onClick={() => setShowInactive((prev) => !prev)}
            className="text-[12px] font-medium text-ink-secondary hover:text-primary pb-2 whitespace-nowrap tabular-nums"
          >
            {showInactive
              ? 'Hide done & snoozed'
              : `Show done & snoozed (${inactiveItems.length})`}
          </button>
        )}
      </div>

      {/* Priority List or Empty State */}
      {filteredRows.length === 0 ? (
        <section className="bg-surface-card border border-outline-variant rounded-xl px-6 py-14 flex flex-col items-center justify-center text-center gap-2.5">
          <div className="w-10 h-10 rounded-full bg-success-container text-on-success-container flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
          </div>
          <h2 className="text-[15px] font-semibold text-ink">
            {activeTab === 'all' && !selectedMember
              ? 'Nothing needs you right now'
              : 'No matching items in this view'}
          </h2>
          <p className="text-[13px] text-ink-secondary max-w-md">
            {activeTab === 'all' && !selectedMember
              ? 'Your priority queue is clear as of Tuesday 10:30 AM. New blockers from GitHub, Slack, Jira, or Email will surface here automatically.'
              : 'Try switching to another tab or clearing the active person filter.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 mt-2">
            {activeTab !== 'all' && (
              <button
                type="button"
                onClick={() => onChangeTab('all')}
                className="px-3 py-1.5 rounded border border-outline-variant bg-surface-card text-[12px] font-medium text-ink hover:bg-surface-subtle"
              >
                View all active items
              </button>
            )}
            {inactiveItems.length > 0 && (
              <button
                type="button"
                onClick={() => setShowInactive(true)}
                className="px-3 py-1.5 rounded border border-outline-variant bg-surface-card text-[12px] font-medium text-ink hover:bg-surface-subtle"
              >
                Show done & snoozed ({inactiveItems.length})
              </button>
            )}
            {activeItems.length === 0 && (
              <button
                type="button"
                onClick={onResetDemoData}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-primary text-on-primary text-[12px] font-medium hover:bg-primary-hover"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Restore sample data</span>
              </button>
            )}
          </div>
        </section>
      ) : (
        <section
          aria-label="Prioritized work items"
          className="bg-surface-card border border-outline-variant rounded-xl divide-y divide-outline-variant"
        >
          {filteredRows.map((item) => {
            const owner = memberById.get(item.ownerId);
            const isAssigning = assigningId === item.id;
            const isSnoozing = snoozingId === item.id;
            return (
              <div
                key={item.id}
                className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-surface-low transition-colors duration-150 first:rounded-t-xl last:rounded-b-xl"
              >
                {/* Left: Score + Details */}
                <div className="flex items-start sm:items-center gap-4 min-w-0 flex-1">
                  <div
                    className={`w-12 shrink-0 flex flex-col items-center justify-center py-1.5 rounded border border-outline-variant ${getScoreTileClass(
                      item.tier
                    )}`}
                  >
                    <span className="text-[15px] font-semibold tabular-nums leading-tight">
                      {item.score}
                    </span>
                  </div>

                  <div className="flex flex-col gap-1 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => onOpenItem(item.id)}
                        className="text-[15px] font-semibold text-ink hover:text-primary text-left"
                      >
                        {item.title}
                      </button>
                      <PriorityBadge tier={item.tier} />
                      {item.managerOverride && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-primary-container text-on-primary-container border border-outline-variant text-[12px] font-medium whitespace-nowrap">
                          {item.isPinned && <Pin className="w-3 h-3" aria-hidden="true" />}
                          <span>Manager override</span>
                        </span>
                      )}
                      {item.needsCheckIn && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-normal-container text-on-normal-container border border-outline-variant text-[12px] font-medium">
                          Needs check-in
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-x-3 gap-y-0.5 flex-wrap text-[13px] text-ink-secondary">
                      <span>Owner: {owner?.name}</span>
                      <span aria-hidden="true" className="text-ink-muted">
                        ·
                      </span>
                      <span>{item.learnerImpactSummary}</span>
                    </div>
                  </div>
                </div>

                {/* Right: Sources + Actions */}
                <div className="flex flex-wrap items-center justify-between lg:justify-end gap-4 shrink-0 pl-16 lg:pl-0">
                  <div
                    className="flex items-center gap-1.5"
                    aria-label={`Sources: ${item.sources.map((s) => SOURCE_META[s].label).join(', ')}`}
                  >
                    {item.sources.map((source) => (
                      <button
                        key={source}
                        type="button"
                        title={`Inspect ${SOURCE_META[source].label} evidence`}
                        aria-label={`Open ${item.title} ${SOURCE_META[source].label} evidence`}
                        onClick={() => onOpenItem(item.id)}
                        className="text-ink-muted hover:text-primary transition-colors duration-150"
                      >
                        <SourceIcon source={source} className="w-4 h-4" />
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1.5 relative">
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => {
                          setAssigningId(isAssigning ? null : item.id);
                          setSnoozingId(null);
                        }}
                        className="inline-flex items-center justify-center px-3 py-1.5 rounded border border-outline-variant bg-surface-card text-[12px] font-medium text-ink hover:bg-surface-subtle transition-colors duration-150 whitespace-nowrap"
                      >
                        Assign
                      </button>

                      {isAssigning && (
                        <div
                          role="menu"
                          aria-label={`Assign ${item.title}`}
                          className="absolute right-0 top-10 z-20 w-48 rounded-lg bg-surface-card border border-outline-variant shadow-lg py-1"
                        >
                          {team.map((member) => (
                            <button
                              key={member.id}
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                onAssign(item.id, member.id);
                                setAssigningId(null);
                              }}
                              className={`w-full px-3 py-1.5 text-left text-[12px] flex items-center justify-between hover:bg-surface-subtle ${
                                member.id === item.ownerId
                                  ? 'font-semibold text-primary'
                                  : 'text-ink'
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
                      onClick={() => onSetStatus(item.id, 'done')}
                      className="inline-flex items-center justify-center px-3 py-1.5 rounded border border-outline-variant bg-surface-card text-[12px] font-medium text-ink hover:bg-surface-subtle transition-colors duration-150 whitespace-nowrap"
                    >
                      Mark Done
                    </button>

                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => {
                          setSnoozingId(isSnoozing ? null : item.id);
                          setAssigningId(null);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded text-[12px] font-medium text-ink-secondary hover:bg-surface-subtle hover:text-ink transition-colors duration-150 whitespace-nowrap"
                      >
                        <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Snooze</span>
                      </button>

                      {isSnoozing && (
                        <div
                          role="menu"
                          aria-label={`Snooze ${item.title}`}
                          className="absolute right-0 top-10 z-20 w-36 rounded-lg bg-surface-card border border-outline-variant shadow-lg py-1"
                        >
                          {SNOOZE_OPTIONS.map((dur) => (
                            <button
                              key={dur}
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                onSetStatus(item.id, 'snoozed', dur);
                                setSnoozingId(null);
                              }}
                              className="w-full px-3 py-1.5 text-left text-[12px] text-ink hover:bg-surface-subtle"
                            >
                              Snooze {dur}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* Done / Snoozed list */}
      {showInactive && inactiveItems.length > 0 && (
        <section aria-labelledby="inactive-heading" className="flex flex-col gap-2.5">
          <h2 id="inactive-heading" className="text-[13px] font-semibold text-ink-secondary">
            Done & snoozed ({inactiveItems.length})
          </h2>
          <div className="bg-surface-card border border-outline-variant rounded-xl divide-y divide-outline-variant overflow-hidden">
            {inactiveItems.map((item) => {
              const owner = memberById.get(item.ownerId);
              return (
                <div
                  key={item.id}
                  className="p-4 flex items-center justify-between gap-4 bg-surface-low"
                >
                  <button
                    type="button"
                    onClick={() => onOpenItem(item.id)}
                    className="flex flex-col min-w-0 text-left hover:text-primary"
                  >
                    <span className="text-[13px] font-semibold text-ink-secondary truncate">
                      {item.title}
                    </span>
                    <span className="text-[12px] text-ink-muted">
                      {item.status === 'done'
                        ? 'Done'
                        : `Snoozed (${item.snoozeUntil ?? '1h'})`}{' '}
                      · Owner: {owner?.name} · Score{' '}
                      <span className="tabular-nums">{item.score}</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetStatus(item.id, 'active')}
                    className="px-3 py-1.5 rounded border border-outline-variant bg-surface-card text-[12px] font-medium text-ink hover:bg-surface-subtle whitespace-nowrap"
                  >
                    Reopen
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
