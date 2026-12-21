import type { PriorityTier } from '../types';

interface PriorityBadgeProps {
  tier: PriorityTier;
  size?: 'sm' | 'md';
}

const TIER_STYLES: Record<PriorityTier, { bg: string; text: string; dot: string }> = {
  Critical: {
    bg: 'bg-critical-container',
    text: 'text-on-critical-container',
    dot: 'bg-critical',
  },
  High: {
    bg: 'bg-high-container',
    text: 'text-on-high-container',
    dot: 'bg-high',
  },
  Normal: {
    bg: 'bg-normal-container',
    text: 'text-on-normal-container',
    dot: 'bg-normal',
  },
};

export function PriorityBadge({ tier, size = 'sm' }: PriorityBadgeProps) {
  const style = TIER_STYLES[tier];
  return (
    <span
      role="status"
      className={`inline-flex items-center gap-1.5 rounded-full border border-outline-variant font-medium whitespace-nowrap shrink-0 ${style.bg} ${style.text} ${
        size === 'sm' ? 'px-2.5 py-0.5 text-[12px] leading-[14px]' : 'px-3 py-1 text-[12px] leading-[16px]'
      }`}
    >
      <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${style.dot}`} aria-hidden="true" />
      <span>{tier}</span>
    </span>
  );
}

export function getScoreTileClass(tier: PriorityTier): string {
  if (tier === 'Critical') return 'bg-critical-container text-on-critical-container';
  if (tier === 'High') return 'bg-high-container text-on-high-container';
  return 'bg-normal-container text-on-normal-container';
}

export function getScoreTextClass(tier: PriorityTier): string {
  if (tier === 'Critical') return 'text-critical';
  if (tier === 'High') return 'text-high';
  return 'text-normal';
}
