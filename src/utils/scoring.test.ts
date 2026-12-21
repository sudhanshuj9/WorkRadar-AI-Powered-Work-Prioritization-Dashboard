import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyDecisionToItem,
  computeEffectiveScore,
  computeRawScore,
  createManagerOverride,
  getPriorityTier,
  scoreWorkItem,
  sortByPriority,
  buildRuleBasedSummary,
} from './scoring';
import { INITIAL_WORK_ITEMS } from '../data/mockData';

test('computeRawScore computes exact weighted scores for all 5 WorkRadar items', () => {
  const expected: Record<string, number> = {
    'item-login-bug': 100, // (35*100 + 25*100 + 20*100 + 20*100)/100 = 100
    'item-slide-deck': 88, // (35*100 + 25*70 + 20*100 + 20*75)/100 = 87.5 -> 88
    'item-certificates': 77, // (35*80 + 25*70 + 20*80 + 20*75)/100 = 76.5 -> 77
    'item-checkout-retry': 44, // (35*60 + 25*30 + 20*50 + 20*25)/100 = 43.5 -> 44
    'item-leaderboard': 18, // (35*40 + 25*0 + 20*20 + 20*0)/100 = 18
  };

  for (const item of INITIAL_WORK_ITEMS) {
    assert.equal(computeRawScore(item.factors), expected[item.id], item.title);
  }
});

test('getPriorityTier classifies Critical >= 80, High 60-79, Normal < 60', () => {
  assert.equal(getPriorityTier(100), 'Critical');
  assert.equal(getPriorityTier(88), 'Critical');
  assert.equal(getPriorityTier(80), 'Critical');
  assert.equal(getPriorityTier(79), 'High');
  assert.equal(getPriorityTier(77), 'High');
  assert.equal(getPriorityTier(60), 'High');
  assert.equal(getPriorityTier(59), 'Normal');
  assert.equal(getPriorityTier(44), 'Normal');
  assert.equal(getPriorityTier(18), 'Normal');
  assert.equal(getPriorityTier(0), 'Normal');
});

test('liveRisk floors score at 90 when active and stops flooring when done', () => {
  const lowFactors = { L: 20, B: 20, D: 20, E: 20 }; // raw = 20

  const active = computeEffectiveScore(lowFactors, true, false);
  assert.equal(active.rawScore, 20);
  assert.equal(active.score, 90);
  assert.equal(active.liveRiskBoostApplied, true);

  const done = computeEffectiveScore(lowFactors, true, true);
  assert.equal(done.rawScore, 20);
  assert.equal(done.score, 20);
  assert.equal(done.liveRiskBoostApplied, false);
});

test('Login bug decisions A/B/C set B=30, keep liveRisk=true until Mark Done, and floor score at 90', () => {
  const login = INITIAL_WORK_ITEMS.find((i) => i.id === 'item-login-bug')!;
  assert.equal(login.decisionOptions?.length, 3);

  for (const opt of login.decisionOptions!) {
    // Ensure no decision ever offers to skip a security check
    assert.equal(/skip.*security/i.test(`${opt.label} ${opt.summary} ${opt.tradeoff}`), false);

    const updated = applyDecisionToItem(login, opt.id, 'Tuesday 10:30 AM');
    assert.equal(updated.factors.B, 30);
    assert.equal(updated.liveRisk, true);
    assert.equal(updated.isBlocked, false);

    const scoredActive = scoreWorkItem(updated);
    assert.equal(scoredActive.rawScore, 83); // (3500 + 750 + 2000 + 2000)/100 = 82.5 -> 83
    assert.equal(scoredActive.score, 90); // floored by liveRisk while not done
    assert.equal(scoredActive.liveRiskBoostApplied, true);
    assert.equal(scoredActive.tier, 'Critical');

    const scoredDone = scoreWorkItem({ ...updated, status: 'done' });
    assert.equal(scoredDone.score, 83);
    assert.equal(scoredDone.liveRiskBoostApplied, false);
  }
});

test('Slide deck decisions A/B set B=0, drop score from 88 Critical to 70 High, and reorder below Certificate generator', () => {
  const deck = INITIAL_WORK_ITEMS.find((i) => i.id === 'item-slide-deck')!;
  assert.equal(deck.decisionOptions?.length, 2);

  for (const opt of deck.decisionOptions!) {
    const updated = applyDecisionToItem(deck, opt.id, 'Tuesday 10:30 AM');
    assert.equal(updated.factors.B, 0);
    assert.equal(updated.isBlocked, false);

    const scored = scoreWorkItem(updated);
    assert.equal(scored.rawScore, 70); // (3500 + 0 + 2000 + 1500)/100 = 70
    assert.equal(scored.score, 70);
    assert.equal(scored.tier, 'High');

    const reordered = sortByPriority(
      INITIAL_WORK_ITEMS.map((i) => (i.id === deck.id ? scored : scoreWorkItem(i)))
    );
    assert.deepEqual(
      reordered.map((i) => i.id),
      [
        'item-login-bug',
        'item-certificates',
        'item-slide-deck',
        'item-checkout-retry',
        'item-leaderboard',
      ]
    );
  }
});

test('Manager override supports up, down, and pin with reasons', () => {
  const cert = INITIAL_WORK_ITEMS.find((i) => i.id === 'item-certificates')!; // 77 High
  const leader = INITIAL_WORK_ITEMS.find((i) => i.id === 'item-leaderboard')!; // 18 Normal

  const upOverride = createManagerOverride(cert, 'up', 'Offline context', 'Tuesday 10:30 AM');
  assert.equal(upOverride.resultingTier, 'Critical');
  const upItem = scoreWorkItem({ ...cert, managerOverride: upOverride });
  assert.equal(upItem.tier, 'Critical');

  const downOverride = createManagerOverride(cert, 'down', 'False positive', 'Tuesday 10:30 AM');
  assert.equal(downOverride.resultingTier, 'Normal');
  const downItem = scoreWorkItem({ ...cert, managerOverride: downOverride });
  assert.equal(downItem.tier, 'Normal');

  const pinOverride = createManagerOverride(
    leader,
    'pin',
    'Stakeholder reprioritised',
    'Tuesday 10:30 AM'
  );
  const pinnedItem = scoreWorkItem({ ...leader, managerOverride: pinOverride });
  assert.equal(pinnedItem.isPinned, true);

  const sorted = sortByPriority(
    INITIAL_WORK_ITEMS.map((i) => (i.id === leader.id ? pinnedItem : scoreWorkItem(i)))
  );
  assert.equal(sorted[0].id, 'item-leaderboard');
});

test('buildRuleBasedSummary summarizes counts accurately', () => {
  const scored = INITIAL_WORK_ITEMS.map(scoreWorkItem);
  const lines = buildRuleBasedSummary(scored);
  assert.ok(lines[0].includes('2 Critical items'));
  assert.ok(lines[1].includes('1 High item'));
  assert.ok(lines[2].includes('2 Normal items'));
});
