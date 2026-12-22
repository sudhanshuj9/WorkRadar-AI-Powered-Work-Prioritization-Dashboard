import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Clock,
  Inbox,
  Menu,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import { APP_CONTEXT } from '../data/mockData';
import type { ActiveRoute } from '../types';

interface TopHeaderProps {
  activeRoute: ActiveRoute;
  onOpenMobileMenu: () => void;
  demoEmptyFeed: boolean;
  aiSummaryUnavailable: boolean;
  onToggleDemoEmptyFeed: (next: boolean) => void;
  onToggleAiFailure: (next: boolean) => void;
  onClearDemoStates: () => void;
  onResetDemo: () => void;
}

const HEADER_META: Record<ActiveRoute, { title: string; subtitle: string }> = {
  dashboard: {
    title: 'Dashboard',
    subtitle: APP_CONTEXT.platformLabel,
  },
  feed: {
    title: 'Priority Feed',
    subtitle: 'Ranked by impact score',
  },
  search: {
    title: 'Search',
    subtitle: 'Work items, source messages, and people',
  },
};

function formatLocalDayTime(date: Date): { label: string; tooltip: string } {
  const day = new Intl.DateTimeFormat(undefined, { weekday: 'long' }).format(date);
  const time = new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const fullDate = new Intl.DateTimeFormat(undefined, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(date);

  return {
    label: `${day} ${time}`,
    tooltip: tz ? `${fullDate} (${tz})` : fullDate,
  };
}

export function TopHeader({
  activeRoute,
  onOpenMobileMenu,
  demoEmptyFeed,
  aiSummaryUnavailable,
  onToggleDemoEmptyFeed,
  onToggleAiFailure,
  onClearDemoStates,
  onResetDemo,
}: TopHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [clock, setClock] = useState(() => formatLocalDayTime(new Date()));
  const menuRef = useRef<HTMLDivElement>(null);
  const meta = HEADER_META[activeRoute];
  const hasActiveDemoState = demoEmptyFeed || aiSummaryUnavailable;

  useEffect(() => {
    let timeoutId: number | undefined;

    const tick = () => {
      const now = new Date();
      setClock(formatLocalDayTime(now));
      const msUntilNextMinute = (60 - now.getSeconds()) * 1000 - now.getMilliseconds() + 50;
      timeoutId = window.setTimeout(tick, Math.max(1000, msUntilNextMinute));
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        if (timeoutId !== undefined) window.clearTimeout(timeoutId);
        tick();
      }
    };

    tick();
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [menuOpen]);

  return (
    <header className="bg-surface-card border-b border-outline-variant px-4 sm:px-8 py-3.5 flex flex-wrap items-center justify-between gap-3 sticky top-0 z-20">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="md:hidden inline-flex items-center justify-center w-9 h-9 rounded border border-outline-variant text-ink-secondary hover:bg-surface-subtle shrink-0"
        >
          <Menu className="w-4 h-4" aria-hidden="true" />
        </button>
        <div className="flex items-baseline gap-3 min-w-0">
          <h1 className="text-[18px] leading-[24px] tracking-[-0.2px] font-semibold text-ink whitespace-nowrap">
            {meta.title}
          </h1>
          <span className="hidden lg:inline text-[12px] font-medium text-ink-muted truncate">
            {meta.subtitle}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <div className="relative" ref={menuRef}>
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border text-[12px] font-medium transition-colors duration-150 whitespace-nowrap ${
              hasActiveDemoState
                ? 'bg-high-container border-outline text-on-high-container'
                : 'bg-surface-card border-outline-variant text-ink-secondary hover:bg-surface-subtle hover:text-ink'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Demo states</span>
            <ChevronDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          </button>

          {menuOpen && (
            <div
              role="menu"
              aria-label="Demo states"
              className="absolute right-0 top-10 z-30 w-60 rounded-lg bg-surface-card border border-outline-variant shadow-lg py-1"
            >
              <button
                type="button"
                role="menuitemcheckbox"
                aria-checked={demoEmptyFeed}
                onClick={() => {
                  onToggleDemoEmptyFeed(!demoEmptyFeed);
                  setMenuOpen(false);
                }}
                className="w-full px-3 py-2 text-left text-[12px] text-ink hover:bg-surface-subtle flex items-center justify-between gap-2"
              >
                <span className="inline-flex items-center gap-2">
                  <Inbox className="w-3.5 h-3.5 text-ink-secondary" aria-hidden="true" />
                  <span>Empty feed state</span>
                </span>
                {demoEmptyFeed && (
                  <Check className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                role="menuitemcheckbox"
                aria-checked={aiSummaryUnavailable}
                onClick={() => {
                  onToggleAiFailure(!aiSummaryUnavailable);
                  setMenuOpen(false);
                }}
                className="w-full px-3 py-2 text-left text-[12px] text-ink hover:bg-surface-subtle flex items-center justify-between gap-2"
              >
                <span className="inline-flex items-center gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 text-high" aria-hidden="true" />
                  <span>AI failure state</span>
                </span>
                {aiSummaryUnavailable && (
                  <Check className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
                )}
              </button>

              {hasActiveDemoState && (
                <div className="mt-1 pt-1 border-t border-outline-variant">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onClearDemoStates();
                      setMenuOpen(false);
                    }}
                    className="w-full px-3 py-1.5 text-left text-[12px] font-medium text-primary hover:bg-surface-subtle"
                  >
                    Back to normal state
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onResetDemo}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-outline-variant bg-surface-card text-[12px] font-medium text-ink-secondary hover:bg-surface-subtle hover:text-ink transition-colors duration-150 whitespace-nowrap"
        >
          <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">Reset demo</span>
          <span className="sm:hidden">Reset</span>
        </button>

        <span
          title={clock.tooltip}
          aria-label={`Current local time: ${clock.tooltip}`}
          className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-subtle border border-outline-variant text-ink-secondary whitespace-nowrap"
        >
          <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span className="text-[12px] font-medium tabular-nums">
            {clock.label}
          </span>
        </span>
      </div>
    </header>
  );
}
