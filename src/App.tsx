import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, RefreshCw, Undo2, X } from 'lucide-react';
import {
  INITIAL_ACTIVITIES,
  INITIAL_FEEDBACK_LOG,
  INITIAL_TEAM,
  INITIAL_WORK_ITEMS,
} from './data/mockData';
import {
  applyDecisionToItem,
  createManagerOverride,
  scoreWorkItem,
  sortByPriority,
} from './utils/scoring';
import {
  buildBriefCacheKey,
  buildFallbackBriefLines,
  numericIdFromItemId,
  type BriefLine,
} from './utils/aiGuards';
import type {
  ActiveRoute,
  ActivityEntry,
  FeedbackLogEntry,
  FeedTab,
  OverrideAction,
  OverrideReason,
  ScoredWorkItem,
  SnoozeDuration,
  TeamMember,
  TeamMemberId,
} from './types';
import { Sidebar } from './components/Sidebar';
import { TopHeader } from './components/TopHeader';
import { DashboardView } from './components/DashboardView';
import { PriorityFeedView } from './components/PriorityFeedView';
import { SearchView } from './components/SearchView';
import { ItemDetailsDrawer } from './components/ItemDetailsDrawer';

interface WorkspacePayload {
  team: TeamMember[];
  items: ScoredWorkItem[];
  activities: ActivityEntry[];
  feedbackLog: FeedbackLogEntry[];
  undoId?: string;
}

interface ToastState {
  message: string;
  undoSnapshot?: {
    team: TeamMember[];
    items: ScoredWorkItem[];
    activities: ActivityEntry[];
    feedbackLog: FeedbackLogEntry[];
  };
  undoId?: string;
}

export default function App() {
  const [route, setRoute] = useState<ActiveRoute>('dashboard');
  const [feedTab, setFeedTab] = useState<FeedTab>('all');
  const [selectedMemberId, setSelectedMemberId] = useState<TeamMemberId | null>(null);
  const [openItemId, setOpenItemId] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [demoAiFailure, setDemoAiFailure] = useState(false);
  const [briefLoading, setBriefLoading] = useState(false);
  const [briefError, setBriefError] = useState<string | null>(null);
  const [briefSourceLabel, setBriefSourceLabel] = useState<'AI generated' | 'Rule-based fallback'>(
    'Rule-based fallback'
  );
  const [briefLines, setBriefLines] = useState<BriefLine[] | null>(null);
  const [briefCached, setBriefCached] = useState(false);
  const [retryingAi, setRetryingAi] = useState(false);
  const [demoEmptyFeed, setDemoEmptyFeed] = useState(false);
  const [searchFocusToken, setSearchFocusToken] = useState(0);
  const [toast, setToast] = useState<ToastState | null>(null);

  const [team, setTeam] = useState<TeamMember[]>(INITIAL_TEAM);
  const [items, setItems] = useState<ScoredWorkItem[]>(() =>
    sortByPriority(INITIAL_WORK_ITEMS.map(scoreWorkItem))
  );
  const [activities, setActivities] = useState<ActivityEntry[]>(INITIAL_ACTIVITIES);
  const [feedbackLog, setFeedbackLog] = useState<FeedbackLogEntry[]>(INITIAL_FEEDBACK_LOG);
  const [workspaceLoaded, setWorkspaceLoaded] = useState(false);

  const captureSnapshot = useCallback(
    () => ({
      team: team.map((m) => ({ ...m })),
      items: items.map((i) => ({ ...i, factors: { ...i.factors } })),
      activities: activities.map((a) => ({ ...a })),
      feedbackLog: feedbackLog.map((f) => ({ ...f })),
    }),
    [team, items, activities, feedbackLog]
  );

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 6500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Hydrate from Node server in-memory workspace state
  useEffect(() => {
    let active = true;
    fetch('/api/workspace')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: WorkspacePayload | null) => {
        if (!active || !data) return;
        setTeam(data.team);
        setItems(data.items);
        setActivities(data.activities);
        setFeedbackLog(data.feedbackLog ?? []);
      })
      .catch(() => {
        // Keep bundled mock state if API is unreachable
      })
      .finally(() => {
        if (active) setWorkspaceLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const briefStatusKey = buildBriefCacheKey(items);

  const fetchBrief = useCallback(
    async (targetItems: ScoredWorkItem[], signal?: AbortSignal) => {
      const payloadItems = targetItems
        .map((item) => {
          const numId = numericIdFromItemId(item.id);
          if (!numId) return null;
          return {
            id: numId,
            score: item.score,
            owner: item.ownerId,
            status: item.status,
          };
        })
        .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 8000);
      const onExternalAbort = () => controller.abort();
      signal?.addEventListener('abort', onExternalAbort);

      setBriefLoading(true);
      try {
        const res = await fetch('/api/brief', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items: payloadItems }),
          signal: controller.signal,
        });

        const data = (await res.json().catch(() => null)) as {
          label?: string;
          lines?: BriefLine[];
          cached?: boolean;
          error?: string;
        } | null;

        if (!res.ok || !data?.lines || data.lines.length !== 3) {
          throw new Error(
            data?.error ?? 'AI brief unavailable. Showing rule-based fallback.'
          );
        }

        if (!signal?.aborted) {
          setBriefLines(data.lines);
          setBriefSourceLabel('AI generated');
          setBriefCached(Boolean(data.cached));
          setBriefError(null);
        }
        return true;
      } catch (err) {
        if (signal?.aborted) return false;
        const message =
          err instanceof DOMException && err.name === 'AbortError'
            ? 'AI brief timed out after 8s. Showing rule-based fallback.'
            : err instanceof Error
              ? err.message
              : 'AI brief unavailable. Showing rule-based fallback.';
        setBriefLines(buildFallbackBriefLines(targetItems));
        setBriefSourceLabel('Rule-based fallback');
        setBriefCached(false);
        setBriefError(message);
        return false;
      } finally {
        window.clearTimeout(timeoutId);
        signal?.removeEventListener('abort', onExternalAbort);
        if (!signal?.aborted) {
          setBriefLoading(false);
        }
      }
    },
    []
  );

  // Fetch AI brief after hydration and whenever any item status changes
  useEffect(() => {
    if (!workspaceLoaded || demoAiFailure) return;
    const controller = new AbortController();
    void fetchBrief(items, controller.signal);
    return () => controller.abort();
  }, [workspaceLoaded, briefStatusKey, demoAiFailure, fetchBrief]);

  // Global Cmd/Ctrl+K shortcut to jump to Search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setRoute('search');
        setSearchFocusToken((t) => t + 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const applyServerPayload = (data: WorkspacePayload) => {
    setTeam(data.team);
    setItems(data.items);
    setActivities(data.activities);
    setFeedbackLog(data.feedbackLog ?? []);
  };

  const handleUndo = async () => {
    if (!toast) return;
    const { undoSnapshot, undoId } = toast;
    setToast(null);

    if (undoSnapshot) {
      setTeam(undoSnapshot.team);
      setItems(undoSnapshot.items);
      setActivities(undoSnapshot.activities);
      setFeedbackLog(undoSnapshot.feedbackLog);
    }

    if (undoId) {
      try {
        const res = await fetch('/api/undo', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ undoId }),
        });
        if (res.ok) applyServerPayload((await res.json()) as WorkspacePayload);
      } catch {
        // Client snapshot already restored
      }
    }
  };

  const handleAssign = async (itemId: string, ownerId: TeamMemberId) => {
    const snapshot = captureSnapshot();
    const target = items.find((i) => i.id === itemId);
    const prevName = team.find((m) => m.id === target?.ownerId)?.name ?? '';
    const nextName = team.find((m) => m.id === ownerId)?.name ?? ownerId;

    setItems((prev) =>
      sortByPriority(
        prev.map((item) => (item.id === itemId ? scoreWorkItem({ ...item, ownerId }) : item))
      )
    );
    if (target) {
      setFeedbackLog((prev) => [
        {
          id: `fb-local-${Date.now()}`,
          itemId,
          itemTitle: target.title,
          type: 'assign',
          summary: `Assigned from ${prevName} to ${nextName}`,
          timestamp: 'Tuesday 10:30 AM',
        },
        ...prev,
      ]);
    }
    setToast({
      message: `Assigned "${target?.title ?? 'item'}" to ${nextName}`,
      undoSnapshot: snapshot,
    });

    try {
      const res = await fetch(`/api/items/${itemId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ownerId }),
      });
      if (res.ok) {
        const data = (await res.json()) as WorkspacePayload;
        applyServerPayload(data);
        setToast((prev) => (prev ? { ...prev, undoId: data.undoId } : prev));
      }
    } catch {
      // Optimistic state kept
    }
  };

  const handleSetStatus = async (
    itemId: string,
    status: 'active' | 'done' | 'snoozed',
    snoozeUntil?: SnoozeDuration
  ) => {
    const snapshot = captureSnapshot();
    const target = items.find((i) => i.id === itemId);

    setItems((prev) =>
      sortByPriority(
        prev.map((item) =>
          item.id === itemId
            ? scoreWorkItem({
                ...item,
                status,
                snoozeUntil: status === 'snoozed' ? snoozeUntil ?? '1h' : undefined,
              })
            : item
        )
      )
    );

    if (target && status === 'done') {
      setActivities((prev) =>
        prev.some((a) => a.category === 'shipped' && a.itemId === target.id)
          ? prev
          : [
              {
                id: `act-ship-${target.id}-${Date.now()}`,
                category: 'shipped',
                title: `${target.title} (${target.jiraKey})`,
                meta: 'Marked done',
                ownerName: team.find((m) => m.id === target.ownerId)?.name,
                timestamp: 'Tuesday 10:30 AM',
                itemId: target.id,
              },
              ...prev,
            ]
      );
    } else if (target && status === 'active') {
      setActivities((prev) =>
        prev.filter((a) => !(a.category === 'shipped' && a.itemId === target.id))
      );
    }

    const message = target
      ? status === 'done'
        ? `Marked "${target.title}" as done`
        : status === 'snoozed'
          ? `Snoozed "${target.title}" for ${snoozeUntil ?? '1h'}`
          : `Reopened "${target.title}"`
      : 'Status updated';

    setToast({ message, undoSnapshot: snapshot });

    try {
      const res = await fetch(`/api/items/${itemId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, snoozeUntil }),
      });
      if (res.ok) {
        const data = (await res.json()) as WorkspacePayload;
        applyServerPayload(data);
        setToast((prev) => (prev ? { ...prev, undoId: data.undoId } : prev));
      }
    } catch {
      // Optimistic state kept
    }
  };

  const handleOverride = async (
    itemId: string,
    action: OverrideAction | null,
    reason?: OverrideReason
  ) => {
    const snapshot = captureSnapshot();
    const target = items.find((i) => i.id === itemId);

    if (target) {
      if (action === null) {
        setItems((prev) =>
          sortByPriority(
            prev.map((item) =>
              item.id === itemId
                ? scoreWorkItem({ ...item, managerOverride: undefined })
                : item
            )
          )
        );
        setToast({
          message: `Cleared override on "${target.title}"`,
          undoSnapshot: snapshot,
        });
      } else if (reason) {
        const override = createManagerOverride(target, action, reason, 'Tuesday 10:30 AM');
        setItems((prev) =>
          sortByPriority(
            prev.map((item) =>
              item.id === itemId
                ? scoreWorkItem({ ...item, managerOverride: override })
                : item
            )
          )
        );
        setToast({
          message: `Manager override (${action}) applied to "${target.title}"`,
          undoSnapshot: snapshot,
        });
      }
    }

    try {
      const res = await fetch(`/api/items/${itemId}/override`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, reason }),
      });
      if (res.ok) {
        const data = (await res.json()) as WorkspacePayload;
        applyServerPayload(data);
        setToast((prev) => (prev ? { ...prev, undoId: data.undoId } : prev));
      }
    } catch {
      // Optimistic state kept
    }
  };

  const handleDecision = async (itemId: string, optionId: string) => {
    const snapshot = captureSnapshot();
    const target = items.find((i) => i.id === itemId);
    const option = target?.decisionOptions?.find((o) => o.id === optionId);
    if (!target || !option) return;

    setItems((prev) =>
      sortByPriority(
        prev.map((item) =>
          item.id === itemId
            ? scoreWorkItem(applyDecisionToItem(item, optionId, 'Tuesday 10:30 AM'))
            : item
        )
      )
    );
    setToast({
      message: `Decision confirmed: ${option.label}`,
      undoSnapshot: snapshot,
    });

    try {
      const res = await fetch(`/api/items/${itemId}/decision`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ optionId }),
      });
      if (res.ok) {
        const data = (await res.json()) as WorkspacePayload;
        applyServerPayload(data);
        setToast((prev) => (prev ? { ...prev, undoId: data.undoId } : prev));
      }
    } catch {
      // Optimistic state kept
    }
  };

  const handleSendNudge = async (
    itemId: string,
    message: string,
    tone: 'direct' | 'collaborative'
  ) => {
    const snapshot = captureSnapshot();
    const target = items.find((i) => i.id === itemId);
    const recipientName =
      team.find((m) => m.id === target?.nudge?.recipientId)?.name ?? 'teammate';

    setItems((prev) =>
      prev.map((item) =>
        item.id === itemId
          ? {
              ...item,
              nudgeSentAt: 'Tuesday 10:30 AM',
              lastSentNudgeText: message,
            }
          : item
      )
    );
    setToast({
      message: `Sent ${tone} nudge to ${recipientName} (simulated)`,
      undoSnapshot: snapshot,
    });

    try {
      const res = await fetch(`/api/items/${itemId}/nudge`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, tone }),
      });
      if (res.ok) {
        const data = (await res.json()) as WorkspacePayload;
        applyServerPayload(data);
        setToast((prev) => (prev ? { ...prev, undoId: data.undoId } : prev));
      }
    } catch {
      // Optimistic state kept
    }
  };

  const handleRetryAiSummary = async () => {
    setRetryingAi(true);
    setDemoAiFailure(false);
    const ok = await fetchBrief(items);
    if (ok) {
      setToast({ message: 'AI daily brief updated' });
    }
    window.setTimeout(() => setRetryingAi(false), 200);
  };

  const handleToggleDemoEmptyFeed = (next: boolean) => {
    setDemoEmptyFeed(next);
    if (next) {
      setSelectedMemberId(null);
      setFeedTab('all');
      setRoute('feed');
    }
  };

  const handleToggleAiFailure = (next: boolean) => {
    setDemoAiFailure(next);
    if (next) {
      setBriefLines(buildFallbackBriefLines(items));
      setBriefSourceLabel('Rule-based fallback');
      setBriefCached(false);
      setBriefError('Simulated AI failure. Showing rule-based fallback.');
    }
  };

  const handleClearDemoStates = () => {
    setDemoEmptyFeed(false);
    setDemoAiFailure(false);
    setToast({ message: 'Returned to normal state' });
  };

  const handleResetDemoData = async () => {
    const resetItems = sortByPriority(INITIAL_WORK_ITEMS.map(scoreWorkItem));
    setItems(resetItems);
    setTeam(INITIAL_TEAM);
    setActivities(INITIAL_ACTIVITIES);
    setFeedbackLog(INITIAL_FEEDBACK_LOG);
    setSelectedMemberId(null);
    setFeedTab('all');
    setDemoEmptyFeed(false);
    setDemoAiFailure(false);
    setToast({ message: 'Demo data reset' });

    try {
      const res = await fetch('/api/reset', { method: 'POST' });
      if (res.ok) applyServerPayload((await res.json()) as WorkspacePayload);
    } catch {
      // Local reset already applied
    }
    void fetchBrief(resetItems);
  };

  const aiSummaryUnavailable =
    demoAiFailure || (!briefLoading && briefError !== null && briefSourceLabel === 'Rule-based fallback');
  const feedItems = demoEmptyFeed ? [] : items;
  const activeCount = feedItems.filter((item) => item.status === 'active').length;
  const openItem = openItemId ? items.find((i) => i.id === openItemId) ?? null : null;

  return (
    <div className="min-h-screen flex bg-surface text-ink">
      <Sidebar
        activeRoute={route}
        activeCount={activeCount}
        onNavigate={(nextRoute) => {
          setRoute(nextRoute);
          if (nextRoute === 'search') setSearchFocusToken((t) => t + 1);
        }}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <TopHeader
          activeRoute={route}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          demoEmptyFeed={demoEmptyFeed}
          aiSummaryUnavailable={aiSummaryUnavailable}
          onToggleDemoEmptyFeed={handleToggleDemoEmptyFeed}
          onToggleAiFailure={handleToggleAiFailure}
          onClearDemoStates={handleClearDemoStates}
          onResetDemo={handleResetDemoData}
        />

        <main className="flex-1 p-4 sm:p-6 lg:p-8 flex flex-col gap-5">
          {aiSummaryUnavailable && route !== 'dashboard' && (
            <div
              role="alert"
              className="max-w-6xl w-full mx-auto flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-lg bg-high-container border border-outline-variant"
            >
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-high shrink-0" aria-hidden="true" />
                <span className="text-[13px] font-medium text-on-high-container">
                  {retryingAi
                    ? 'Retrying AI summary...'
                    : 'AI summary unavailable. Showing fallback — feed and search keep working.'}
                </span>
              </div>
              <button
                type="button"
                onClick={handleRetryAiSummary}
                disabled={retryingAi}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded border border-outline-variant bg-surface-card text-[12px] font-medium text-ink hover:bg-surface-subtle transition-colors duration-150 shrink-0 disabled:opacity-60"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${retryingAi ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>Retry</span>
              </button>
            </div>
          )}

          {route === 'dashboard' && (
            <DashboardView
              items={items}
              team={team}
              activities={activities}
              selectedMemberId={selectedMemberId}
              onSelectMember={setSelectedMemberId}
              onOpenItem={setOpenItemId}
              onNavigateFeed={(tab) => {
                if (tab) setFeedTab(tab);
                setRoute('feed');
              }}
              onDecision={handleDecision}
              aiSummaryUnavailable={aiSummaryUnavailable}
              briefLoading={briefLoading}
              briefSourceLabel={briefSourceLabel}
              briefLines={briefLines ?? buildFallbackBriefLines(items)}
              briefCached={briefCached}
              briefError={briefError}
              retryingAi={retryingAi}
              onRetryAiSummary={handleRetryAiSummary}
            />
          )}

          {route === 'feed' && (
            <PriorityFeedView
              items={feedItems}
              team={team}
              activeTab={feedTab}
              onChangeTab={setFeedTab}
              selectedMemberId={selectedMemberId}
              onClearMemberFilter={() => setSelectedMemberId(null)}
              onOpenItem={setOpenItemId}
              onAssign={handleAssign}
              onSetStatus={handleSetStatus}
              onResetDemoData={handleResetDemoData}
            />
          )}

          {route === 'search' && (
            <SearchView
              items={items}
              team={team}
              onOpenItem={setOpenItemId}
              focusToken={searchFocusToken}
            />
          )}
        </main>
      </div>

      <ItemDetailsDrawer
        item={openItem}
        team={team}
        feedbackLog={feedbackLog}
        onClose={() => setOpenItemId(null)}
        onAssign={handleAssign}
        onSetStatus={handleSetStatus}
        onDecision={handleDecision}
        onSendNudge={handleSendNudge}
        onOverride={handleOverride}
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-[60] flex items-center gap-3 px-4 py-2.5 rounded-lg bg-ink text-white shadow-lg text-[13px] font-medium"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
          <span>{toast.message}</span>
          {toast.undoSnapshot && (
            <button
              type="button"
              onClick={handleUndo}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/15 hover:bg-white/25 text-white text-[12px] font-medium whitespace-nowrap"
            >
              <Undo2 className="w-3 h-3" aria-hidden="true" />
              <span>Undo</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="text-white/70 hover:text-white"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
