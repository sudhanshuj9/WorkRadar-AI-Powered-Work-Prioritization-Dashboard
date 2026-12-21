export type PriorityTier = 'Critical' | 'High' | 'Normal';

export type WorkItemStatus = 'active' | 'done' | 'snoozed';

export type SnoozeDuration = '1h' | '4h' | 'tomorrow';

export type SourceKind = 'email' | 'slack' | 'jira' | 'github';

export type OverrideAction = 'up' | 'down' | 'pin';

export type OverrideReason =
  | 'Offline context'
  | 'Stakeholder reprioritised'
  | 'False positive';

export type TeamMemberId =
  | 'ananya'
  | 'rohan'
  | 'kabir'
  | 'meera'
  | 'dev'
  | 'priya'
  | 'siddharth';

export interface ScoreFactors {
  /** Learner impact (0-100), weight 35% */
  L: number;
  /** Blocker severity (0-100), weight 25% */
  B: number;
  /** Deadline urgency (0-100), weight 20% */
  D: number;
  /** Escalation level (0-100), weight 20% */
  E: number;
}

export interface EvidenceEntry {
  id: string;
  source: SourceKind;
  label: string;
  meta: string;
  body: string;
  author: string;
  ownerId: TeamMemberId;
  timestamp: string;
}

export interface DecisionOption {
  id: string;
  code: 'A' | 'B' | 'C';
  label: string;
  actionLabel: string;
  summary: string;
  tradeoff: string;
  nextBlockerFactor: number;
  nextWaitingLabel: string;
  effectNote: string;
}

export interface NudgeDraft {
  recipientId: TeamMemberId;
  channel: string;
  direct: string;
  collaborative: string;
}

export interface ManagerOverride {
  action: OverrideAction;
  reason: OverrideReason;
  previousTier: PriorityTier;
  resultingTier: PriorityTier;
  pinned: boolean;
  timestamp: string;
}

export interface FeedbackLogEntry {
  id: string;
  itemId: string;
  itemTitle: string;
  type: 'override' | 'nudge' | 'decision' | 'status' | 'assign';
  summary: string;
  detail?: string;
  reason?: OverrideReason;
  tone?: 'direct' | 'collaborative';
  timestamp: string;
}

export interface WorkItem {
  id: string;
  title: string;
  shortTitle: string;
  jiraKey: string;
  prNumber?: string;
  factors: ScoreFactors;
  liveRisk: boolean;
  status: WorkItemStatus;
  snoozeUntil?: SnoozeDuration;
  ownerId: TeamMemberId;
  waitingOnId?: TeamMemberId;
  waitingOnLabel?: string;
  waitingHours?: number;
  isBlocked: boolean;
  needsCheckIn: boolean;
  noCommitsHours?: number;
  dueLabel?: string;
  learnerImpactSummary: string;
  affectedLabel: string;
  sources: SourceKind[];
  evidence: EvidenceEntry[];
  aiUncertainty: string;
  decisionTitle?: string;
  decisionOptions?: DecisionOption[];
  selectedDecisionId?: string;
  decidedAt?: string;
  nudge?: NudgeDraft;
  nudgeSentAt?: string;
  lastSentNudgeText?: string;
  managerOverride?: ManagerOverride;
  briefLine: string;
}

export interface TeamMember {
  id: TeamMemberId;
  name: string;
  initials: string;
  role: string;
  statusLabel: string;
  tone: 'critical' | 'high' | 'normal' | 'primary' | 'success';
  pendingReviews?: number;
  workloadLabel?: string;
  lastActive: string;
}

export interface ActivityEntry {
  id: string;
  category: 'shipped' | 'decisions' | 'slipped';
  title: string;
  meta: string;
  ownerName?: string;
  timestamp: string;
  itemId?: string;
}

export interface ScoredWorkItem extends WorkItem {
  rawScore: number;
  score: number;
  liveRiskBoostApplied: boolean;
  computedTier: PriorityTier;
  tier: PriorityTier;
  isPinned: boolean;
}

export interface WorkspaceSnapshot {
  team: TeamMember[];
  items: WorkItem[];
  activities: ActivityEntry[];
  feedbackLog: FeedbackLogEntry[];
}

export type ActiveRoute = 'dashboard' | 'feed' | 'search';

export type FeedTab = 'all' | 'critical' | 'blocked' | 'checkin';
