import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_TEAM, INITIAL_WORK_ITEMS } from '../data/mockData';
import { scoreWorkItem } from './scoring';
import {
  addRecentSearch,
  escapeRegExp,
  filterSearchResults,
  splitHighlightSegments,
} from './search';

const SCORED_ITEMS = INITIAL_WORK_ITEMS.map(scoreWorkItem);

test('escapeRegExp neutralizes regex special characters and keeps literal matching safe', () => {
  const input = 'PR #418 (test)? [v1]+.*^$\\';
  const regex = new RegExp(escapeRegExp(input), 'i');
  assert.equal(regex.test(input), true);
  assert.equal(regex.test('PR #418 other'), false);
});

test('splitHighlightSegments marks case-insensitive matches and safely handles HTML-like input', () => {
  const segments = splitHighlightSegments('Certificate generator due tomorrow', 'cert');
  assert.deepEqual(segments, [
    { text: 'Cert', isMatch: true },
    { text: 'ificate generator due tomorrow', isMatch: false },
  ]);

  const xss = '<script>alert(1)</script>';
  const safeSegments = splitHighlightSegments(`Query: ${xss}`, xss);
  assert.deepEqual(safeSegments, [
    { text: 'Query: ', isMatch: false },
    { text: xss, isMatch: true },
  ]);

  const regexChars = splitHighlightSegments('Check (PR #418)+ now', '(PR #418)+');
  assert.deepEqual(regexChars, [
    { text: 'Check ', isMatch: false },
    { text: '(PR #418)+', isMatch: true },
    { text: ' now', isMatch: false },
  ]);
});

test('filterSearchResults searches titles, people, Jira keys, PR numbers, and source text', () => {
  // Title
  const byTitle = filterSearchResults(SCORED_ITEMS, INITIAL_TEAM, {
    query: 'slide deck',
    source: 'all',
    owner: 'all',
    status: 'all',
  });
  assert.ok(byTitle.workItems.some((i) => i.id === 'item-slide-deck'));

  // PR number
  const byPr = filterSearchResults(SCORED_ITEMS, INITIAL_TEAM, {
    query: 'PR #418',
    source: 'all',
    owner: 'all',
    status: 'all',
  });
  assert.equal(byPr.workItems.length, 1);
  assert.equal(byPr.workItems[0].id, 'item-login-bug');
  assert.ok(byPr.messages.some((m) => m.label.includes('PR #418')));

  // Jira ticket
  const byTicket = filterSearchResults(SCORED_ITEMS, INITIAL_TEAM, {
    query: 'JIRA-429',
    source: 'all',
    owner: 'all',
    status: 'all',
  });
  assert.equal(byTicket.workItems[0].id, 'item-certificates');

  // Person
  const byPerson = filterSearchResults(SCORED_ITEMS, INITIAL_TEAM, {
    query: 'Siddharth',
    source: 'all',
    owner: 'all',
    status: 'all',
  });
  assert.ok(byPerson.people.some((p) => p.id === 'siddharth'));
  assert.ok(byPerson.workItems.some((i) => i.id === 'item-certificates'));

  // Source text
  const bySourceText = filterSearchResults(SCORED_ITEMS, INITIAL_TEAM, {
    query: 'token refresh',
    source: 'slack',
    owner: 'all',
    status: 'all',
  });
  assert.ok(bySourceText.workItems.some((i) => i.id === 'item-login-bug'));
  assert.ok(bySourceText.messages.every((m) => m.source === 'slack'));
});

test('filterSearchResults enforces owner, status, and returns zero for unmatched queries', () => {
  const byOwnerStatus = filterSearchResults(SCORED_ITEMS, INITIAL_TEAM, {
    query: '',
    source: 'all',
    owner: 'meera',
    status: 'checkin',
  });
  assert.equal(byOwnerStatus.workItems.length, 1);
  assert.equal(byOwnerStatus.workItems[0].id, 'item-certificates');

  const noMatch = filterSearchResults(SCORED_ITEMS, INITIAL_TEAM, {
    query: '<img src=x onerror=alert(1)>',
    source: 'all',
    owner: 'all',
    status: 'all',
  });
  assert.equal(noMatch.total, 0);

  const itemsWithDone = SCORED_ITEMS.map((item) =>
    item.id === 'item-leaderboard' ? { ...item, status: 'done' as const } : item
  );
  const doneOnly = filterSearchResults(itemsWithDone, INITIAL_TEAM, {
    query: '',
    source: 'all',
    owner: 'all',
    status: 'done',
  });
  assert.equal(doneOnly.workItems.length, 1);
  assert.equal(doneOnly.workItems[0].id, 'item-leaderboard');
});

test('addRecentSearch trims, deduplicates case-insensitively, moves newest first, and caps length', () => {
  assert.deepEqual(addRecentSearch(['Rohan'], '   '), ['Rohan']);
  assert.deepEqual(addRecentSearch(['PR #418', 'Rohan'], 'rohan'), [
    'rohan',
    'PR #418',
  ]);
  const capped = addRecentSearch(
    ['one', 'two', 'three', 'four', 'five'],
    '  six  ',
    5
  );
  assert.deepEqual(capped, ['six', 'one', 'two', 'three', 'four']);
});
