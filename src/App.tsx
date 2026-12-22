import { useCallback, useEffect, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { AlertTriangle, CheckCircle2, RefreshCw, Undo2, X } from 'lucide-react';
import { auth, googleProvider } from './firebase';
import { DEMO_MODE } from './config/accessPolicy';
import {
  evaluateAccessPolicy,
  mapAuthErrorMessage,
  type FriendlyAuthError,
} from './utils/authHelpers';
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
  buildFallbackBriefLines,
  numericIdFromItemId,
  type BriefLine,
} from './utils/aiGuards';
import {
  formatRemainingCooldown,
  REGENERATE_COOLDOWN_MS,
} from './utils/aiCache';
import {
  clearUserAiSessionCache,
  loadCachedBrief,
  loadQuotaCooldownUntil,
  loadRegenerateCooldownUntil,
  saveCachedBrief,
  saveQuotaCooldownUntil,
  saveRegenerateCooldownUntil,
} from './utils/sessionAiCache';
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
import { Sidebar, type SidebarUser } from './components/Sidebar';
import { TopHeader } from './components/TopHeader';
import { DashboardView } from './components/DashboardView';
import { PriorityFeedView } from './components/PriorityFeedView';
import { SearchView } from './components/SearchView';
import { ItemDetailsDrawer } from './components/ItemDetailsDrawer';
import { SignInScreen } from './components/SignInScreen';
import { AccessRestrictedScreen } from './components/AccessRestrictedScreen';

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
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [isGuest, setIsGuest] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<FriendlyAuthError | null>(null);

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
  const [regenerateCooldownUntilMs, setRegenerateCooldownUntilMs] = useState(0);
  const [quotaCooldownUntilMs, setQuotaCooldownUntilMs] = useState(() =>
    loadQuotaCooldownUntil()
  );
  const [cooldownNowMs, setCooldownNowMs] = useState(() => Date.now());
  const briefLoadedForUidRef = useRef<string | null>(null);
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

  const accessDecision = firebaseUser
    ? evaluateAccessPolicy({
        email: firebaseUser.email,
        emailVerified: firebaseUser.emailVerified,
      })
    : null;
  const canAccessDashboard = Boolean(
    isGuest || (firebaseUser && accessDecision?.allowed)
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      if (user) {
        setIsGuest(false);
        setAuthError(null);
      }
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  const resetLocalState = useCallback(() => {
    const resetItems = sortByPriority(INITIAL_WORK_ITEMS.map(scoreWorkItem));
    setItems(resetItems);
    setTeam(INITIAL_TEAM);
    setActivities(INITIAL_ACTIVITIES);
    setFeedbackLog(INITIAL_FEEDBACK_LOG);
    setSelectedMemberId(null);
    setFeedTab('all');
    setOpenItemId(null);
    setRoute('dashboard');
    setDemoEmptyFeed(false);
    setDemoAiFailure(false);
    setBriefLines(null);
    setBriefError(null);
    setBriefSourceLabel('Rule-based fallback');
    setBriefCached(false);
    setBriefLoading(false);
    setRetryingAi(false);
    setToast(null);
    setMobileMenuOpen(false);
    return resetItems;
  }, []);

  const handleGoogleSignIn = useCallback(async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
      setIsGuest(false);
    } catch (err) {
      setAuthError(mapAuthErrorMessage(err));
    } finally {
      setSigningIn(false);
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    const hadUser = Boolean(firebaseUser);
    if (hadUser) {
      try {
        await signOut(auth);
      } catch {
        // Proceed with local reset even if remote sign-out throws
      }
    }
    if (hadUser) {
      if (firebaseUser) {
        clearUserAiSessionCache(firebaseUser.uid);
      }
      try {
        await fetch('/api/reset', { method: 'POST' });
      } catch {
        // Local reset still clears demo state
      }
    }
    briefLoadedForUidRef.current = null;
    setRegenerateCooldownUntilMs(0);
    resetLocalState();
    setWorkspaceLoaded(false);
    setIsGuest(false);
    setAuthError(null);
  }, [firebaseUser, resetLocalState]);

  const handleSetQuotaCooldown = useCallback((untilMs: number) => {
    const safeUntil = untilMs > Date.now() ? untilMs : 0;
    setQuotaCooldownUntilMs(safeUntil);
    saveQuotaCooldownUntil(safeUntil);
    setCooldownNowMs(Date.now());
  }, []);

  useEffect(() => {
    if (firebaseUser) {
      setRegenerateCooldownUntilMs(loadRegenerateCooldownUntil(firebaseUser.uid));
    } else {
      setRegenerateCooldownUntilMs(0);
    }
  }, [firebaseUser]);

  // Run a 1s countdown ticker only while either cooldown is active
  useEffect(() => {
    const maxUntil = Math.max(regenerateCooldownUntilMs, quotaCooldownUntilMs);
    if (maxUntil <= Date.now()) return;
    setCooldownNowMs(Date.now());
    const id = window.setInterval(() => {
      const now = Date.now();
      setCooldownNowMs(now);
      if (regenerateCooldownUntilMs > 0 && now >= regenerateCooldownUntilMs) {
        setRegenerateCooldownUntilMs(0);
      }
      if (quotaCooldownUntilMs > 0 && now >= quotaCooldownUntilMs) {
        setQuotaCooldownUntilMs(0);
        saveQuotaCooldownUntil(0);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [regenerateCooldownUntilMs, quotaCooldownUntilMs]);

  const getAuthToken = useCallback(async (): Promise<string | null> => {
    if (!firebaseUser) return null;
    try {
      return await firebaseUser.getIdToken();
    } catch {
      return null;
    }
  }, [firebaseUser]);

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

  // Hydrate from Node server in-memory workspace state once allowed to view dashboard
  useEffect(() => {
    if (!canAccessDashboard) return;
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
  }, [canAccessDashboard]);

  const fetchBrief = useCallback(
    async (targetItems: ScoredWorkItem[], signal?: AbortSignal) => {
      if (isGuest || !firebaseUser) {
        if (!signal?.aborted) {
          setBriefLines(buildFallbackBriefLines(targetItems));
          setBriefSourceLabel('Rule-based fallback');
          setBriefCached(false);
          setBriefError(null);
          setBriefLoading(false);
        }
        return false;
      }

      if (quotaCooldownUntilMs > Date.now()) {
        if (!signal?.aborted) {
          setBriefLines(buildFallbackBriefLines(targetItems));
          setBriefSourceLabel('Rule-based fallback');
          setBriefCached(false);
          setBriefError('AI quota cooldown active. Showing rule-based fallback.');
          setBriefLoading(false);
        }
        return false;
      }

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
      let timeoutId: number | undefined;
      const onExternalAbort = () => controller.abort();
      signal?.addEventListener('abort', onExternalAbort);

      setBriefLoading(true);
      try {
        // Retrieve ID token before starting the 8s AI request timeout budget
        const token = await firebaseUser.getIdToken();
        if (signal?.aborted) return false;
        timeoutId = window.setTimeout(() => controller.abort(), 8000);

        const res = await fetch('/api/brief', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ items: payloadItems }),
          signal: controller.signal,
        });

        const data = (await res.json().catch(() => null)) as {
          label?: string;
          lines?: BriefLine[];
          generatedAt?: string;
          cached?: boolean;
          error?: string;
          retryAfterSeconds?: number;
          cooldownUntilMs?: number;
        } | null;

        if (res.status === 429 && (data?.cooldownUntilMs || data?.retryAfterSeconds)) {
          const until =
            typeof data.cooldownUntilMs === 'number' && data.cooldownUntilMs > Date.now()
              ? data.cooldownUntilMs
              : Date.now() + (data.retryAfterSeconds ?? 600) * 1000;
          handleSetQuotaCooldown(until);
        }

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
          saveCachedBrief(firebaseUser.uid, {
            lines: data.lines,
            generatedAt: data.generatedAt ?? 'Tuesday 10:30 AM',
            cached: Boolean(data.cached),
          });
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
        if (timeoutId !== undefined) window.clearTimeout(timeoutId);
        signal?.removeEventListener('abort', onExternalAbort);
        if (!signal?.aborted) {
          setBriefLoading(false);
        }
      }
    },
    [firebaseUser, isGuest, quotaCooldownUntilMs, handleSetQuotaCooldown]
  );

  // Request AI brief at most ONCE per signed-in session (sessionStorage prevents reload calls)
  useEffect(() => {
    if (!canAccessDashboard || !workspaceLoaded || demoAiFailure) return;
    if (isGuest || !firebaseUser) {
      if (briefLoadedForUidRef.current !== 'guest') {
        briefLoadedForUidRef.current = 'guest';
        setBriefLines(buildFallbackBriefLines(items));
        setBriefSourceLabel('Rule-based fallback');
        setBriefCached(false);
        setBriefError(null);
      }
      return;
    }

    if (briefLoadedForUidRef.current === firebaseUser.uid) return;
    briefLoadedForUidRef.current = firebaseUser.uid;

    const cached = loadCachedBrief(firebaseUser.uid);
    if (cached) {
      setBriefLines(cached.lines);
      setBriefSourceLabel('AI generated');
      setBriefCached(true);
      setBriefError(null);
      setBriefLoading(false);
      return;
    }

    const controller = new AbortController();
    void fetchBrief(items, controller.signal);
    return () => controller.abort();
  }, [canAccessDashboard, workspaceLoaded, demoAiFailure, isGuest, firebaseUser, fetchBrief, items]);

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

  const handleRegenerateBrief = async () => {
    if (isGuest || !firebaseUser) return;
    const now = Date.now();
    if (quotaCooldownUntilMs > now || regenerateCooldownUntilMs > now || briefLoading) {
      return;
    }
    const nextUntil = now + REGENERATE_COOLDOWN_MS;
    setRegenerateCooldownUntilMs(nextUntil);
    saveRegenerateCooldownUntil(firebaseUser.uid, nextUntil);
    setCooldownNowMs(now);

    setRetryingAi(true);
    setDemoAiFailure(false);
    const ok = await fetchBrief(items);
    if (ok) {
      setToast({ message: 'AI daily brief updated' });
    }
    window.setTimeout(() => setRetryingAi(false), 200);
  };

  const handleRetryAiSummary = async () => {
    if (quotaCooldownUntilMs > Date.now()) return;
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
      setOpenItemId(null);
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
  };

  if (!authReady) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="min-h-screen bg-surface flex items-center justify-center p-6"
      >
        <div className="flex items-center gap-2.5 text-[13px] font-medium text-ink-secondary">
          <span
            aria-hidden="true"
            className="w-4 h-4 rounded-full border-2 border-outline-variant border-t-primary animate-spin"
          />
          <span>Loading WorkRadar...</span>
        </div>
      </div>
    );
  }

  if (!firebaseUser && !isGuest) {
    return (
      <SignInScreen
        signingIn={signingIn}
        error={authError}
        onSignIn={handleGoogleSignIn}
        onExploreGuest={() => {
          setAuthError(null);
          setIsGuest(true);
        }}
      />
    );
  }

  if (firebaseUser && accessDecision && !accessDecision.allowed) {
    return (
      <AccessRestrictedScreen
        email={firebaseUser.email ?? 'Signed-in account'}
        onSignOut={handleSignOut}
      />
    );
  }

  const sidebarUser: SidebarUser = isGuest || !firebaseUser
    ? {
        displayName: 'Guest',
        email: 'Exploring demo without signing in',
        photoURL: null,
        isGuest: true,
      }
    : {
        displayName: firebaseUser.displayName ?? firebaseUser.email ?? 'Eng Manager',
        email: firebaseUser.email ?? '',
        photoURL: firebaseUser.photoURL,
        isGuest: false,
      };

  const regenerateCooldownSeconds =
    regenerateCooldownUntilMs > cooldownNowMs
      ? Math.ceil((regenerateCooldownUntilMs - cooldownNowMs) / 1000)
      : 0;
  const quotaCooldownSeconds =
    quotaCooldownUntilMs > cooldownNowMs
      ? Math.ceil((quotaCooldownUntilMs - cooldownNowMs) / 1000)
      : 0;

  const aiSummaryUnavailable =
    demoAiFailure || (!briefLoading && briefError !== null && briefSourceLabel === 'Rule-based fallback');
  const visibleItems = demoEmptyFeed ? [] : items;
  const activeCount = visibleItems.filter((item) => item.status === 'active').length;
  const openItem = openItemId ? visibleItems.find((i) => i.id === openItemId) ?? null : null;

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
        user={sidebarUser}
        demoMode={DEMO_MODE}
        onSignOut={handleSignOut}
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
          {aiSummaryUnavailable && (route !== 'dashboard' || demoEmptyFeed) && (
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
                disabled={retryingAi || quotaCooldownSeconds > 0}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded border border-outline-variant bg-surface-card text-[12px] font-medium text-ink hover:bg-surface-subtle transition-colors duration-150 shrink-0 disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${retryingAi ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>
                  {quotaCooldownSeconds > 0
                    ? `Retry (${formatRemainingCooldown(quotaCooldownSeconds)})`
                    : 'Retry'}
                </span>
              </button>
            </div>
          )}

          {route === 'dashboard' && (
            <DashboardView
              items={visibleItems}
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
              briefLines={briefLines ?? buildFallbackBriefLines(visibleItems)}
              briefCached={briefCached}
              briefError={briefError}
              retryingAi={retryingAi}
              onRetryAiSummary={handleRetryAiSummary}
              isGuest={isGuest || !firebaseUser}
              regenerateCooldownSeconds={regenerateCooldownSeconds}
              quotaCooldownSeconds={quotaCooldownSeconds}
              onRegenerateBrief={handleRegenerateBrief}
              emptyFeedActive={demoEmptyFeed}
              onResetDemoData={handleResetDemoData}
            />
          )}

          {route === 'feed' && (
            <PriorityFeedView
              items={visibleItems}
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
              items={visibleItems}
              team={team}
              onOpenItem={setOpenItemId}
              focusToken={searchFocusToken}
              emptyFeedActive={demoEmptyFeed}
              onResetDemoData={handleResetDemoData}
            />
          )}
        </main>
      </div>

      <ItemDetailsDrawer
        item={openItem}
        team={team}
        feedbackLog={feedbackLog}
        isGuest={isGuest || !firebaseUser}
        userId={firebaseUser?.uid ?? null}
        getAuthToken={firebaseUser ? getAuthToken : null}
        quotaCooldownUntilMs={quotaCooldownUntilMs}
        onQuotaCooldown={handleSetQuotaCooldown}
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
