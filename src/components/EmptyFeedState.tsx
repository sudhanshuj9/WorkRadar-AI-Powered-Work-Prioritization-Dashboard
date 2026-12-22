import { CheckCircle2, RotateCcw } from 'lucide-react';

interface EmptyFeedStateProps {
  title?: string;
  description?: string;
  onRestore?: () => void;
  restoreLabel?: string;
}

export function EmptyFeedState({
  title = 'Nothing needs you right now',
  description = 'Your priority queue is clear. New blockers from GitHub, Slack, Jira, or Email will surface here automatically.',
  onRestore,
  restoreLabel = 'Restore sample data',
}: EmptyFeedStateProps) {
  return (
    <section className="bg-surface-card border border-outline-variant rounded-xl px-6 py-14 flex flex-col items-center justify-center text-center gap-2.5">
      <div className="w-10 h-10 rounded-full bg-success-container text-on-success-container flex items-center justify-center">
        <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
      </div>
      <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
      <p className="text-[13px] text-ink-secondary max-w-md">{description}</p>
      {onRestore && (
        <div className="flex flex-wrap items-center justify-center gap-2 mt-2">
          <button
            type="button"
            onClick={onRestore}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-primary text-on-primary text-[12px] font-medium hover:bg-primary-hover transition-colors duration-150"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{restoreLabel}</span>
          </button>
        </div>
      )}
    </section>
  );
}
