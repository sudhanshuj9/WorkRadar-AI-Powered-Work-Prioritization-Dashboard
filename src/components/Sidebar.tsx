import { useEffect, useRef, useState } from 'react';
import {
  ChevronUp,
  LayoutDashboard,
  ListOrdered,
  LogIn,
  LogOut,
  Radar,
  Search,
  X,
} from 'lucide-react';
import type { ActiveRoute } from '../types';
import { APP_CONTEXT } from '../data/mockData';
import { getInitials } from '../utils/authHelpers';
import { Avatar } from './Avatar';

export interface SidebarUser {
  displayName: string;
  email: string;
  photoURL?: string | null;
  isGuest: boolean;
}

interface SidebarProps {
  activeRoute: ActiveRoute;
  activeCount: number;
  onNavigate: (route: ActiveRoute) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  user: SidebarUser;
  demoMode: boolean;
  onSignOut: () => void;
}

export function Sidebar({
  activeRoute,
  activeCount,
  onNavigate,
  mobileOpen,
  onCloseMobile,
  user,
  demoMode,
  onSignOut,
}: SidebarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setPhotoFailed(false);
  }, [user.photoURL]);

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

  const handleNav = (route: ActiveRoute) => {
    onNavigate(route);
    onCloseMobile();
  };

  const avatarInitials = user.isGuest
    ? 'GU'
    : getInitials(user.displayName || user.email);
  const showPhoto = Boolean(!user.isGuest && user.photoURL && !photoFailed);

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

      {/* Account / Guest Profile Footer */}
      <div className="relative pt-4 border-t border-outline-variant" ref={menuRef}>
        {menuOpen && (
          <div
            role="menu"
            aria-label="Account menu"
            className="absolute left-0 right-0 bottom-14 z-30 rounded-lg bg-surface-card border border-outline-variant shadow-lg p-2 flex flex-col gap-1.5"
          >
            <div className="px-2 py-1.5 flex flex-col gap-1 border-b border-outline-variant">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-semibold text-ink truncate">
                  {user.isGuest ? 'Guest' : user.displayName}
                </span>
                {demoMode && (
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-primary-container text-on-primary-container text-[10px] font-medium whitespace-nowrap shrink-0">
                    Demo mode
                  </span>
                )}
              </div>
              <span className="text-[11px] text-ink-muted truncate">
                {user.isGuest ? 'Rule-based AI fallback active' : user.email}
              </span>
            </div>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                onCloseMobile();
                onSignOut();
              }}
              className="w-full px-2 py-1.5 rounded text-left text-[12px] font-medium text-ink hover:bg-surface-subtle flex items-center gap-2 transition-colors duration-150"
            >
              {user.isGuest ? (
                <>
                  <LogIn className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
                  <span>Sign in with Google</span>
                </>
              ) : (
                <>
                  <LogOut className="w-3.5 h-3.5 text-ink-secondary shrink-0" aria-hidden="true" />
                  <span>Sign out</span>
                </>
              )}
            </button>
          </div>
        )}

        <button
          type="button"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((prev) => !prev)}
          className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg hover:bg-surface-subtle transition-colors duration-150 text-left"
        >
          <div className="flex items-center gap-2 min-w-0">
            {showPhoto ? (
              <img
                src={user.photoURL!}
                alt={user.displayName}
                referrerPolicy="no-referrer"
                onError={() => setPhotoFailed(true)}
                className="w-7 h-7 rounded-full object-cover shrink-0 border border-outline-variant"
              />
            ) : (
              <Avatar
                initials={avatarInitials}
                tone={user.isGuest ? 'normal' : 'primary'}
                size="sm"
              />
            )}
            <div className="flex flex-col min-w-0 leading-tight">
              <span className="text-[12px] font-medium text-ink truncate">
                {user.isGuest ? 'Guest' : user.displayName}
              </span>
              <span className="text-[12px] text-ink-muted truncate">
                {user.isGuest ? 'Demo guest' : 'Eng Manager'}
              </span>
            </div>
          </div>
          <ChevronUp
            className={`w-3.5 h-3.5 text-ink-muted shrink-0 transition-transform duration-150 ${
              menuOpen ? '' : 'rotate-180'
            }`}
            aria-hidden="true"
          />
        </button>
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
