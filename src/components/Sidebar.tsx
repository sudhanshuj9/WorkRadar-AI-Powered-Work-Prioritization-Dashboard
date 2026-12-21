import { LayoutDashboard, ListOrdered, Radar, Search, X } from 'lucide-react';
import type { ActiveRoute } from '../types';
import { APP_CONTEXT } from '../data/mockData';
import { Avatar } from './Avatar';

interface SidebarProps {
  activeRoute: ActiveRoute;
  activeCount: number;
  onNavigate: (route: ActiveRoute) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  activeRoute,
  activeCount,
  onNavigate,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const handleNav = (route: ActiveRoute) => {
    onNavigate(route);
    onCloseMobile();
  };

  const navContent = (
    <div className="h-full flex flex-col justify-between p-4 bg-surface-card border-r border-outline-variant w-56 shrink-0">
      <div className="flex flex-col gap-6">
        {/* Brand */}
        <div className="flex items-center justify-between gap-2 px-2 py-1">
          <button
            type="button"
            onClick={() => handleNav('dashboard')}
            className="flex items-center gap-2.5 text-left rounded focus-visible:outline-primary"
          >
            <div className="w-7 h-7 rounded bg-primary text-on-primary flex items-center justify-center shrink-0">
              <Radar className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="flex flex-col leading-tight">
              <span className="text-[13px] font-semibold text-ink">
                {APP_CONTEXT.productName}
              </span>
              <span className="text-[12px] font-medium text-ink-muted">
                {APP_CONTEXT.workspaceLabel}
              </span>
            </div>
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="md:hidden inline-flex items-center justify-center w-8 h-8 rounded text-ink-secondary hover:bg-surface-subtle"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Navigation */}
        <nav aria-label="Primary" className="flex flex-col gap-1">
          <button
            type="button"
            onClick={() => handleNav('dashboard')}
            aria-current={activeRoute === 'dashboard' ? 'page' : undefined}
            className={`w-full flex items-center justify-between px-2.5 py-2 rounded text-[13px] font-medium transition-colors duration-150 whitespace-nowrap ${
              activeRoute === 'dashboard'
                ? 'bg-primary-container text-on-primary-container'
                : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink'
            }`}
          >
            <span className="flex items-center gap-2">
              <LayoutDashboard className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Dashboard</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleNav('feed')}
            aria-current={activeRoute === 'feed' ? 'page' : undefined}
            className={`w-full flex items-center justify-between px-2.5 py-2 rounded text-[13px] font-medium transition-colors duration-150 whitespace-nowrap ${
              activeRoute === 'feed'
                ? 'bg-primary-container text-on-primary-container'
                : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink'
            }`}
          >
            <span className="flex items-center gap-2">
              <ListOrdered className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Priority Feed</span>
            </span>
            <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-primary-container text-on-primary-container text-[12px] font-medium tabular-nums">
              {activeCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleNav('search')}
            aria-current={activeRoute === 'search' ? 'page' : undefined}
            className={`w-full flex items-center justify-between px-2.5 py-2 rounded text-[13px] font-medium transition-colors duration-150 whitespace-nowrap ${
              activeRoute === 'search'
                ? 'bg-primary-container text-on-primary-container'
                : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink'
            }`}
          >
            <span className="flex items-center gap-2">
              <Search className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Search</span>
            </span>
            <span
              className={`font-mono text-[11px] font-medium ${
                activeRoute === 'search' ? 'text-on-primary-container' : 'text-ink-muted'
              }`}
            >
              ⌘K
            </span>
          </button>
        </nav>
      </div>

      {/* Manager Profile Footer */}
      <div className="flex flex-col gap-2 pt-4 border-t border-outline-variant">
        <div className="flex items-center gap-2 px-2">
          <Avatar initials={APP_CONTEXT.manager.initials} tone="primary" size="sm" />
          <div className="flex flex-col min-w-0 leading-tight">
            <span className="text-[12px] font-medium text-ink truncate">
              {APP_CONTEXT.manager.name}
            </span>
            <span className="text-[12px] text-ink-muted truncate">
              {APP_CONTEXT.manager.role}
            </span>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent left rail */}
      <aside className="hidden md:block w-56 shrink-0 sticky top-0 h-screen">
        {navContent}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
          className="fixed inset-0 z-40 md:hidden flex"
        >
          <div
            className="fixed inset-0 bg-ink/25"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-50 h-full">{navContent}</div>
        </div>
      )}
    </>
  );
}
