import { AlertCircle, Radar, RefreshCw } from 'lucide-react';
import { APP_CONTEXT } from '../data/mockData';
import type { FriendlyAuthError } from '../utils/authHelpers';

interface SignInScreenProps {
  signingIn: boolean;
  error: FriendlyAuthError | null;
  onSignIn: () => void;
  onExploreGuest: () => void;
}

function GoogleGlyph() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.52 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.58-5.17 3.58-8.83z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.94-2.9l-3.88-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.28v3.11A12 12 0 0 0 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.29 14.3a7.2 7.2 0 0 1 0-4.6V6.59H1.28a12 12 0 0 0 0 10.82l4.01-3.11z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.59L5.29 9.7c.94-2.84 3.59-4.95 6.71-4.95z"
      />
    </svg>
  );
}

export function SignInScreen({
  signingIn,
  error,
  onSignIn,
  onExploreGuest,
}: SignInScreenProps) {
  return (
    <div className="min-h-screen bg-surface flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-[440px] bg-surface-card border border-outline-variant rounded-xl p-7 sm:p-8 flex flex-col items-center text-center gap-6">
        {/* WorkRadar Brand */}
        <div className="flex flex-col items-center gap-3">
          <div className="w-11 h-11 rounded-lg bg-primary text-on-primary flex items-center justify-center">
            <Radar className="w-6 h-6" aria-hidden="true" />
          </div>
          <div className="flex flex-col gap-1">
            <h1 className="text-[22px] leading-[28px] tracking-[-0.3px] font-semibold text-ink">
              {APP_CONTEXT.productName}
            </h1>
            <p className="text-[14px] leading-[21px] text-ink-secondary">
              Your AI chief-of-staff for the engineering day
            </p>
          </div>
        </div>

        {/* Auth Error Notice (plain language only, never raw codes) */}
        {error && (
          <div
            role="alert"
            className="w-full p-3.5 rounded-lg bg-high-container border border-outline-variant text-left flex flex-col gap-2.5"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-high mt-0.5 shrink-0" aria-hidden="true" />
              <p className="text-[13px] leading-[19px] font-medium text-on-high-container">
                {error.message}
              </p>
            </div>
            {error.showRetry && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={onSignIn}
                  disabled={signingIn}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded border border-outline-variant bg-surface-card text-[12px] font-medium text-ink hover:bg-surface-subtle transition-colors duration-150 disabled:opacity-60"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Retry</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Sign in CTA */}
        <div className="w-full flex flex-col gap-3">
          <button
            type="button"
            onClick={onSignIn}
            disabled={signingIn}
            className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-lg border border-outline-variant bg-surface-card text-[14px] font-medium text-ink hover:bg-surface-subtle hover:border-outline transition-colors duration-150 disabled:opacity-60"
          >
            {signingIn ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin text-primary shrink-0" aria-hidden="true" />
                <span>Signing in...</span>
              </>
            ) : (
              <>
                <GoogleGlyph />
                <span>Sign in with Google</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onExploreGuest}
            disabled={signingIn}
            className="text-[13px] font-medium text-primary hover:underline py-1 disabled:opacity-60"
          >
            Explore demo without signing in
          </button>
        </div>

        {/* Access Note */}
        <p className="w-full pt-4 border-t border-outline-variant text-[12px] leading-[18px] text-ink-muted">
          Demo mode: any Google account can sign in. Production access is limited to
          company-domain managers with direct reports.
        </p>
      </div>
    </div>
  );
}
