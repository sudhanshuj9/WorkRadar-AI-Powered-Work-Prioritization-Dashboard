import { ClipboardList, GitPullRequest, Mail, MessageSquare } from 'lucide-react';
import type { SourceKind } from '../types';

export const SOURCE_META: Record<SourceKind, { label: string }> = {
  email: { label: 'Email' },
  slack: { label: 'Slack' },
  jira: { label: 'Jira' },
  github: { label: 'GitHub' },
};

interface SourceIconProps {
  source: SourceKind;
  className?: string;
}

export function SourceIcon({ source, className = 'w-4 h-4' }: SourceIconProps) {
  switch (source) {
    case 'email':
      return <Mail className={className} aria-hidden="true" />;
    case 'slack':
      return <MessageSquare className={className} aria-hidden="true" />;
    case 'jira':
      return <ClipboardList className={className} aria-hidden="true" />;
    case 'github':
      return <GitPullRequest className={className} aria-hidden="true" />;
  }
}
