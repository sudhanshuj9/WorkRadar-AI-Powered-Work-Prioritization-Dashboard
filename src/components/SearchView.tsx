import { useEffect, useRef, useState } from 'react';
import { Clock, Pin, Search, SearchX, Sparkles } from 'lucide-react';
import type {
  ScoredWorkItem,
  SourceKind,
  TeamMember,
  TeamMemberId,
} from '../types';
import {
  addRecentSearch,
  filterSearchResults,
  splitHighlightSegments,
  SUGGESTED_SEARCH_QUERIES,
  type SearchStatusFilter,
} from '../utils/search';
import { Avatar } from './Avatar';
import { EmptyFeedState } from './EmptyFeedState';
import { getScoreTileClass, PriorityBadge } from './PriorityBadge';
import { SOURCE_META, SourceIcon } from './SourceIcon';

interface SearchViewProps {
  items: ScoredWorkItem[];
  team: TeamMember[];
  onOpenItem: (itemId: string) => void;
  focusToken: number;
  emptyFeedActive?: boolean;
  onResetDemoData?: () => void;
}

function HighlightedText({ text, query }: { text: string; query: string }) {
  const segments = splitHighlightSegments(text, query);
  return (
    <>
      {segments.map((segment, idx) =>
        segment.isMatch ? (
          <mark
            key={idx}
            className="bg-primary-container text-on-primary-container px-0.5 rounded-sm"
          >
            {segment.text}
          </mark>
        ) : (
          segment.text
        )
      )}
    </>
  );
}

export function SearchView({
  items,
  team,
  onOpenItem,
  focusToken,
  emptyFeedActive = false,
  onResetDemoData,
}: SearchViewProps) {
  const [query, setQuery] = useState('');
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [sourceFilter, setSourceFilter] = useState<'all' | SourceKind>('all');
  const [ownerFilter, setOwnerFilter] = useState<'all' | TeamMemberId>('all');
  const [statusFilter, setStatusFilter] = useState<SearchStatusFilter>('all');
  const inputRef = useRef<HTMLInputElement>(null);

  const commitRecent = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    setRecentSearches((prev) => addRecentSearch(prev, trimmed, 5));
  };

  const handleOpenItemFromSearch = (itemId: string) => {
    commitRecent(query);
    onOpenItem(itemId);
  };

  const applyQuickQuery = (value: string) => {
    setQuery(value);
    inputRef.current?.focus();
  };

  useEffect(() => {
    inputRef.current?.focus();
  }, [focusToken]);

  const memberById = new Map(team.map((m) => [m.id, m]));
  const {
    workItems: matchedWorkItems,
    messages: matchedMessages,
    people: matchedPeople,
    total: totalResults,
  } = filterSearchResults(items, team, {
    query,
    source: sourceFilter,
    owner: ownerFilter,
    status: statusFilter,
  });

  const hasFilters =
    sourceFilter !== 'all' || ownerFilter !== 'all' || statusFilter !== 'all';

  const resetFilters = () => {
    setSourceFilter('all');
    setOwnerFilter('all');
    setStatusFilter('all');
  };

  if (emptyFeedActive) {
    return (
      <div className="max-w-5xl mx-auto w-full flex flex-col gap-6">
        <EmptyFeedState onRestore={onResetDemoData} />
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto flex flex-col gap-6">
      {/* Search Bar & Filters */}
      <section
        aria-label="Search query and filters"
        className="bg-surface-card border border-outline-variant rounded-xl p-4 sm:p-5 flex flex-col gap-4"
      >
        <div className="relative flex items-center">
          <Search
            className="w-5 h-5 text-ink-muted absolute left-3 pointer-events-none"
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                commitRecent(query);
              }
            }}
            aria-label="Search WorkRadar"
            placeholder="Search items, PRs, Jira keys, Slack threads, or people (e.g. certificate, JIRA-412, Rohan)"
            className="w-full pl-10 pr-24 py-2 rounded-lg border border-outline-variant bg-surface-card text-[14px] text-ink placeholder:text-ink-muted focus:border-primary"
          />
          <span className="text-[12px] font-medium text-ink-muted absolute right-3 tabular-nums pointer-events-none">
            {totalResults} {totalResults === 1 ? 'result' : 'results'}
          </span>
        </div>

        {/* Compact Recent & Suggested Chip Row (only when query is empty) */}
        {!query.trim() && (
          <div
            aria-label="Recent and suggested searches"
            className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px]"
          >
            {recentSearches.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 font-medium text-ink-muted">
                  <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Recent:</span>
                </span>
                {recentSearches.map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => applyQuickQuery(term)}
                    className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-primary-container text-on-primary-container border border-outline-variant hover:border-primary transition-colors duration-150 font-medium max-w-[180px] truncate"
                  >
                    {term}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setRecentSearches([])}
                  className="text-[11px] font-medium text-ink-muted hover:text-ink hover:underline ml-0.5"
                >
                  Clear
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 font-medium text-ink-muted">
                <Sparkles className="w-3.5 h-3.5 shrink-0 text-primary" aria-hidden="true" />
                <span>Suggested:</span>
              </span>
              {SUGGESTED_SEARCH_QUERIES.map((term) => (
                <button
                  key={term}
                  type="button"
                  onClick={() => applyQuickQuery(term)}
                  className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-surface-subtle text-ink border border-outline-variant hover:border-primary hover:bg-primary-container transition-colors duration-150 font-mono text-[11px] font-medium"
                >
                  {term}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-outline-variant">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-[12px] font-medium text-ink-secondary">Filters:</span>

            <label className="inline-flex items-center gap-1.5">
              <span className="text-[12px] text-ink-muted">Source</span>
              <select
                value={sourceFilter}
                onChange={(e) => setSourceFilter(e.target.value as 'all' | SourceKind)}
                className="rounded border border-outline-variant bg-surface-low text-[12px] font-medium text-ink py-1 pl-2.5 pr-7"
              >
                <option value="all">All sources</option>
                <option value="jira">Jira</option>
                <option value="email">Email</option>
                <option value="slack">Slack</option>
                <option value="github">GitHub</option>
              </select>
            </label>

            <label className="inline-flex items-center gap-1.5">
              <span className="text-[12px] text-ink-muted">Owner</span>
              <select
                value={ownerFilter}
                onChange={(e) => setOwnerFilter(e.target.value as 'all' | TeamMemberId)}
                className="rounded border border-outline-variant bg-surface-low text-[12px] font-medium text-ink py-1 pl-2.5 pr-7"
              >
                <option value="all">All owners</option>
                {team.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="inline-flex items-center gap-1.5">
              <span className="text-[12px] text-ink-muted">Status</span>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as SearchStatusFilter)}
                className="rounded border border-outline-variant bg-surface-low text-[12px] font-medium text-ink py-1 pl-2.5 pr-7"
              >
                <option value="all">All statuses</option>
                <option value="Critical">Critical</option>
                <option value="High">High</option>
                <option value="Normal">Normal</option>
                <option value="blocked">Blocked</option>
                <option value="checkin">Needs check-in</option>
                <option value="done">Done</option>
                <option value="snoozed">Snoozed</option>
              </select>
            </label>
          </div>

          <button
            type="button"
            onClick={resetFilters}
            disabled={!hasFilters}
            className="text-[12px] font-medium text-primary hover:underline disabled:text-ink-muted disabled:no-underline"
          >
            Reset filters
          </button>
        </div>
      </section>

      {/* No Results State (System State a) */}
      {totalResults === 0 ? (
        <section className="bg-surface-card border border-outline-variant rounded-xl px-6 py-14 flex flex-col items-center justify-center text-center gap-3">
          <div className="w-10 h-10 rounded-full bg-surface-subtle flex items-center justify-center text-ink-secondary">
            <SearchX className="w-5 h-5" aria-hidden="true" />
          </div>
          <h2 className="text-[15px] font-semibold text-ink">
            No results{query.trim() ? ` for "${query.trim()}"` : ''} with these filters
          </h2>
          <p className="text-[13px] text-ink-secondary max-w-md">
            Try removing one or more filters to see matching work items, messages, and teammates.
          </p>
          <button
            type="button"
            onClick={() => {
              resetFilters();
              setQuery('');
            }}
            className="mt-1 inline-flex items-center justify-center px-3.5 py-1.5 rounded border border-outline-variant bg-surface-card text-[12px] font-medium text-ink hover:bg-surface-subtle"
          >
            Clear filters
          </button>
        </section>
      ) : (
        <>
          {/* Group 1: Work items */}
          {matchedWorkItems.length > 0 && (
            <section aria-labelledby="group-work-heading" className="flex flex-col gap-2.5">
              <h2
                id="group-work-heading"
                className="text-[13px] font-semibold text-ink-secondary tabular-nums"
              >
                Work items ({matchedWorkItems.length})
              </h2>
              <div className="bg-surface-card border border-outline-variant rounded-xl divide-y divide-outline-variant overflow-hidden">
                {matchedWorkItems.map((item) => {
                  const owner = memberById.get(item.ownerId);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleOpenItemFromSearch(item.id)}
                      className="w-full p-4 flex items-center justify-between gap-4 hover:bg-surface-low text-left transition-colors duration-150"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <span
                          className={`w-10 text-center text-[14px] font-semibold rounded border border-outline-variant py-1 tabular-nums shrink-0 ${getScoreTileClass(
                            item.tier
                          )}`}
                        >
                          {item.score}
                        </span>
                        <div className="flex flex-col gap-0.5 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-[13px] font-semibold text-ink">
                              <HighlightedText text={item.title} query={query} />
                            </span>
                            <PriorityBadge tier={item.tier} />
                            {item.managerOverride && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-primary-container text-on-primary-container border border-outline-variant text-[11px] font-medium whitespace-nowrap">
                                {item.isPinned && <Pin className="w-3 h-3" aria-hidden="true" />}
                                <span>Manager override</span>
                              </span>
                            )}
                            <span className="font-mono text-[11px] text-ink-muted">
                              <HighlightedText text={item.jiraKey} query={query} />
                            </span>
                            {item.prNumber && (
                              <span className="font-mono text-[11px] text-ink-muted">
                                · <HighlightedText text={item.prNumber} query={query} />
                              </span>
                            )}
                          </div>
                          <span className="text-[12px] text-ink-secondary truncate">
                            Owner: <HighlightedText text={owner?.name ?? ''} query={query} /> ·{' '}
                            <HighlightedText text={item.learnerImpactSummary} query={query} />
                          </span>
                        </div>
                      </div>
                      <div className="hidden sm:flex items-center gap-1.5 shrink-0 text-ink-muted">
                        {item.sources.map((s) => (
                          <span key={s} title={SOURCE_META[s].label}>
                            <SourceIcon source={s} className="w-4 h-4" />
                          </span>
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Group 2: Source messages */}
          {matchedMessages.length > 0 && (
            <section aria-labelledby="group-messages-heading" className="flex flex-col gap-2.5">
              <h2
                id="group-messages-heading"
                className="text-[13px] font-semibold text-ink-secondary tabular-nums"
              >
                Source messages ({matchedMessages.length})
              </h2>
              <div className="bg-surface-card border border-outline-variant rounded-xl divide-y divide-outline-variant overflow-hidden">
                {matchedMessages.map((msg) => (
                  <button
                    key={msg.id}
                    type="button"
                    onClick={() => handleOpenItemFromSearch(msg.itemId)}
                    className="w-full p-4 flex items-start justify-between gap-4 hover:bg-surface-low text-left transition-colors duration-150"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <SourceIcon
                        source={msg.source}
                        className="w-4 h-4 text-primary mt-0.5 shrink-0"
                      />
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-[12px] font-medium text-ink">
                            <HighlightedText text={msg.label} query={query} />
                          </span>
                          <span className="text-[12px] text-ink-muted">
                            <HighlightedText text={msg.author} query={query} />
                          </span>
                          <span className="font-mono text-[11px] text-ink-muted">
                            · <HighlightedText text={msg.jiraKey} query={query} />
                          </span>
                        </div>
                        <p className="text-[13px] text-ink-secondary">
                          <HighlightedText text={msg.body} query={query} />
                        </p>
                      </div>
                    </div>
                    <span className="text-[12px] text-ink-muted shrink-0 whitespace-nowrap tabular-nums">
                      {msg.timestamp}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Group 3: People */}
          {matchedPeople.length > 0 && (
            <section aria-labelledby="group-people-heading" className="flex flex-col gap-2.5">
              <h2
                id="group-people-heading"
                className="text-[13px] font-semibold text-ink-secondary tabular-nums"
              >
                People ({matchedPeople.length})
              </h2>
              <div className="bg-surface-card border border-outline-variant rounded-xl divide-y divide-outline-variant overflow-hidden">
                {matchedPeople.map((member) => {
                  const primaryItem =
                    items.find((i) => i.ownerId === member.id) ??
                    items.find((i) => i.waitingOnId === member.id);
                  return (
                    <div
                      key={member.id}
                      className="p-4 flex flex-wrap items-center justify-between gap-4"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar initials={member.initials} tone={member.tone} size="lg" />
                        <div className="flex flex-col min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-[13px] font-semibold text-ink">
                              <HighlightedText text={member.name} query={query} />
                            </span>
                            <span className="text-[12px] text-ink-muted">
                              <HighlightedText text={member.role} query={query} />
                            </span>
                            <span className="text-[12px] text-ink-secondary">
                              · <HighlightedText text={member.statusLabel} query={query} />
                            </span>
                          </div>
                          <span className="text-[12px] text-ink-secondary truncate">
                            {primaryItem ? (
                              <>
                                Active on{' '}
                                <HighlightedText text={primaryItem.title} query={query} /> (
                                <HighlightedText text={primaryItem.jiraKey} query={query} />
                                {primaryItem.prNumber ? (
                                  <>
                                    {' · '}
                                    <HighlightedText text={primaryItem.prNumber} query={query} />
                                  </>
                                ) : null}
                                )
                              </>
                            ) : (
                              'No active work items'
                            )}
                            {' · '}Last active {member.lastActive}
                          </span>
                        </div>
                      </div>
                      {primaryItem && (
                        <button
                          type="button"
                          onClick={() => handleOpenItemFromSearch(primaryItem.id)}
                          className="inline-flex items-center justify-center px-3 py-1.5 rounded border border-outline-variant bg-surface-card text-[12px] font-medium text-ink hover:bg-surface-subtle whitespace-nowrap"
                        >
                          {member.id === 'meera' ? 'Send check-in' : 'Open item'}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
