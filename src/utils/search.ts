import type {
  EvidenceEntry,
  ScoredWorkItem,
  SourceKind,
  TeamMember,
  TeamMemberId,
} from '../types';

export type SearchStatusFilter =
  | 'all'
  | 'Critical'
  | 'High'
  | 'Normal'
  | 'blocked'
  | 'checkin'
  | 'done'
  | 'snoozed';

export interface SearchFilters {
  query: string;
  source: 'all' | SourceKind;
  owner: 'all' | TeamMemberId;
  status: SearchStatusFilter;
}

export interface HighlightSegment {
  text: string;
  isMatch: boolean;
}

export interface MatchedSourceMessage extends EvidenceEntry {
  itemId: string;
  itemTitle: string;
  jiraKey: string;
  prNumber?: string;
}

export interface SearchResults {
  workItems: ScoredWorkItem[];
  messages: MatchedSourceMessage[];
  people: TeamMember[];
  total: number;
}

/**
 * Escapes regex metacharacters so arbitrary user-typed queries never break RegExp.
 */
export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Splits plain text into literal string segments marking case-insensitive query hits.
 * Safe for rendering directly in JSX without dangerouslySetInnerHTML.
 */
export function splitHighlightSegments(text: string, query: string): HighlightSegment[] {
  const trimmed = query.trim();
  if (!trimmed) {
    return [{ text, isMatch: false }];
  }

  const regex = new RegExp(`(${escapeRegExp(trimmed)})`, 'gi');
  const lowerQuery = trimmed.toLowerCase();
  const parts = text.split(regex);

  return parts
    .filter((part) => part.length > 0)
    .map((part) => ({
      text: part,
      isMatch: part.toLowerCase() === lowerQuery,
    }));
}

export function matchesStatusFilter(
  item: ScoredWorkItem,
  status: SearchStatusFilter
): boolean {
  if (status === 'all') return true;
  if (status === 'blocked') return item.isBlocked;
  if (status === 'checkin') return item.needsCheckIn;
  if (status === 'done') return item.status === 'done';
  if (status === 'snoozed') return item.status === 'snoozed';
  return item.tier === status;
}

/**
 * Filters work items, source evidence messages, and teammates across titles,
 * people, Jira keys, PR numbers, and source text.
 */
export function filterSearchResults(
  items: ScoredWorkItem[],
  team: TeamMember[],
  filters: SearchFilters
): SearchResults {
  const memberById = new Map(team.map((m) => [m.id, m]));
  const q = filters.query.trim().toLowerCase();

  const workItems = items.filter((item) => {
    if (filters.source !== 'all' && !item.sources.includes(filters.source)) {
      return false;
    }
    if (filters.owner !== 'all' && item.ownerId !== filters.owner) {
      return false;
    }
    if (!matchesStatusFilter(item, filters.status)) {
      return false;
    }
    if (!q) return true;

    const ownerName = memberById.get(item.ownerId)?.name ?? '';
    const waitingOnName = item.waitingOnId
      ? memberById.get(item.waitingOnId)?.name ?? ''
      : '';
    const evidenceText = item.evidence
      .map((ev) => `${ev.label} ${ev.body} ${ev.author}`)
      .join(' ');

    const haystack = [
      item.title,
      item.shortTitle,
      item.jiraKey,
      item.prNumber ?? '',
      ownerName,
      waitingOnName,
      item.learnerImpactSummary,
      item.waitingOnLabel ?? '',
      evidenceText,
    ]
      .join(' ')
      .toLowerCase();

    return haystack.includes(q);
  });

  const messages: MatchedSourceMessage[] = items.flatMap((item) =>
    item.evidence
      .filter((ev) => {
        if (filters.source !== 'all' && ev.source !== filters.source) {
          return false;
        }
        if (
          filters.owner !== 'all' &&
          ev.ownerId !== filters.owner &&
          item.ownerId !== filters.owner
        ) {
          return false;
        }
        if (!matchesStatusFilter(item, filters.status)) {
          return false;
        }
        if (!q) return true;

        return [
          ev.label,
          ev.body,
          ev.author,
          ev.meta,
          item.title,
          item.jiraKey,
          item.prNumber ?? '',
        ]
          .join(' ')
          .toLowerCase()
          .includes(q);
      })
      .map((ev) => ({
        ...ev,
        itemId: item.id,
        itemTitle: item.title,
        jiraKey: item.jiraKey,
        prNumber: item.prNumber,
      }))
  );

  const people = team.filter((member) => {
    const ownedItems = items.filter((i) => i.ownerId === member.id);
    if (filters.owner !== 'all' && member.id !== filters.owner) {
      return false;
    }
    if (filters.source !== 'all') {
      if (!ownedItems.some((i) => i.sources.includes(filters.source as SourceKind))) {
        return false;
      }
    }
    if (filters.status !== 'all') {
      if (!ownedItems.some((i) => matchesStatusFilter(i, filters.status))) {
        return false;
      }
    }
    if (!q) return true;

    const ownedText = ownedItems
      .map((i) => `${i.title} ${i.jiraKey} ${i.prNumber ?? ''}`)
      .join(' ');
    return `${member.name} ${member.role} ${member.statusLabel} ${ownedText}`
      .toLowerCase()
      .includes(q);
  });

  return {
    workItems,
    messages,
    people,
    total: workItems.length + messages.length + people.length,
  };
}

export const SUGGESTED_SEARCH_QUERIES = [
  'PR #418',
  'JIRA-429',
  'Rohan',
  'timeout',
] as const;

export function addRecentSearch(
  existing: readonly string[],
  rawQuery: string,
  maxItems = 5
): string[] {
  const trimmed = rawQuery.trim();
  if (!trimmed) return [...existing];

  const lower = trimmed.toLowerCase();
  const deduped = existing.filter((entry) => entry.toLowerCase() !== lower);
  return [trimmed, ...deduped].slice(0, maxItems);
}
