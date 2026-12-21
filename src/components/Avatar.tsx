import type { TeamMember } from '../types';

interface AvatarProps {
  initials: string;
  tone?: TeamMember['tone'];
  size?: 'sm' | 'md' | 'lg';
  label?: string;
}

const TONE_CLASSES: Record<TeamMember['tone'], string> = {
  critical: 'bg-critical-container text-on-critical-container',
  high: 'bg-high-container text-on-high-container',
  primary: 'bg-primary-container text-on-primary-container',
  normal: 'bg-normal-container text-on-normal-container',
  success: 'bg-success-container text-on-success-container',
};

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'w-7 h-7 text-[11px]',
  md: 'w-8 h-8 text-[12px]',
  lg: 'w-9 h-9 text-[12px]',
};

export function Avatar({ initials, tone = 'primary', size = 'md', label }: AvatarProps) {
  return (
    <div
      aria-label={label}
      className={`rounded-full font-semibold flex items-center justify-center shrink-0 select-none ${TONE_CLASSES[tone]} ${SIZE_CLASSES[size]}`}
    >
      {initials}
    </div>
  );
}
