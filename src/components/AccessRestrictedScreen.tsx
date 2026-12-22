import { LogOut, ShieldAlert } from 'lucide-react';
import { APP_CONTEXT } from '../data/mockData';

interface AccessRestrictedScreenProps {
  email: string;
  onSignOut: () => void;
}

export function AccessRestrictedScreen({
  email,
  onSignOut,
}: AccessRestrictedScreenProps) {
  return (
    <div className="min-h-screen bg-surface flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-[440px] bg-surface-card border border-outline-variant rounded-xl p-7 sm:p-8 flex flex-col items-center text-center gap-5">
        <div className="w-11 h-11 rounded-lg bg-critical-container text-critical flex items-center justify-center">
          <ShieldAlert className="w-6 h-6" aria-hidden="true" />
        </div>

        <div className="flex flex-col gap-1.5">
          <h1 className="text-[20px] leading-[26px] tracking-[-0.2px] font-semibold text-ink">
            Access restricted
          </h1>
          <p className="text-[14px] leading-[21px] text-ink-secondary">
            {APP_CONTEXT.productName} is limited to approved company-domain managers with
            direct reports.
          </p>
        </div>

        <div className="w-full px-3.5 py-2.5 rounded-lg bg-surface-low border border-outline-variant text-[13px] text-ink-secondary truncate">
          Signed in as <span className="font-medium text-ink">{email}</span>
        </div>

        <button
          type="button"
          onClick={onSignOut}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-outline-variant bg-surface-card text-[13px] font-medium text-ink hover:bg-surface-subtle transition-colors duration-150"
        >
          <LogOut className="w-4 h-4" aria-hidden="true" />
          <span>Sign out</span>
        </button>
      </div>
    </div>
  );
}
