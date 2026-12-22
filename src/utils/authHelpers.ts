import {
  DEFAULT_ACCESS_POLICY,
  type AccessPolicyConfig,
} from '../config/accessPolicy';

export interface AuthIdentityInput {
  email?: string | null;
  emailVerified?: boolean;
}

export type AccessDecision =
  | { allowed: true }
  | { allowed: false; reason: 'missing_email' | 'unverified_email' | 'restricted' };

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function normalizeDomain(domain: string): string {
  return domain.trim().toLowerCase().replace(/^@+/, '');
}

/**
 * Evaluates whether a verified Google account is allowed to access WorkRadar.
 * - DEMO_MODE = true: any Google account with a verified email is allowed.
 * - DEMO_MODE = false: email must be verified AND match ALLOWED_EMAIL_DOMAINS or ALLOWED_MANAGER_EMAILS.
 */
export function evaluateAccessPolicy(
  identity: AuthIdentityInput,
  policy: AccessPolicyConfig = DEFAULT_ACCESS_POLICY
): AccessDecision {
  const email = typeof identity.email === 'string' ? normalizeEmail(identity.email) : '';
  if (!email || !email.includes('@')) {
    return { allowed: false, reason: 'missing_email' };
  }

  if (identity.emailVerified !== true) {
    return { allowed: false, reason: 'unverified_email' };
  }

  if (policy.demoMode) {
    return { allowed: true };
  }

  const domain = email.split('@').pop() ?? '';
  const allowedDomains = new Set(
    policy.allowedDomains.map(normalizeDomain).filter(Boolean)
  );
  const allowedEmails = new Set(
    policy.allowedEmails.map(normalizeEmail).filter(Boolean)
  );

  if (allowedEmails.has(email) || (domain && allowedDomains.has(domain))) {
    return { allowed: true };
  }

  return { allowed: false, reason: 'restricted' };
}

export interface FriendlyAuthError {
  message: string;
  showRetry: boolean;
}

/**
 * Maps Firebase Auth error codes to safe, plain-language messages.
 * Never exposes raw Firebase error codes to the user.
 */
export function mapAuthErrorMessage(err: unknown): FriendlyAuthError {
  const code =
    typeof (err as { code?: unknown })?.code === 'string'
      ? (err as { code: string }).code
      : '';

  if (
    code === 'auth/popup-closed-by-user' ||
    code === 'auth/cancelled-popup-request'
  ) {
    return {
      message: 'Sign-in cancelled. Try again.',
      showRetry: true,
    };
  }

  if (code === 'auth/popup-blocked') {
    return {
      message:
        'Your browser blocked the sign-in popup. Allow popups for this site using the icon in your browser address bar, then retry.',
      showRetry: true,
    };
  }

  if (code === 'auth/unauthorized-domain') {
    return {
      message: 'Sign-in is not set up for this web address yet.',
      showRetry: false,
    };
  }

  return {
    message: 'Unable to sign in with Google right now. Please try again.',
    showRetry: true,
  };
}

export function extractBearerToken(headerValue: unknown): string | null {
  if (typeof headerValue !== 'string') return null;
  const match = /^Bearer\s+(\S+)$/i.exec(headerValue.trim());
  return match ? match[1] : null;
}

export function getInitials(nameOrEmail: string): string {
  const cleaned = nameOrEmail.trim();
  if (!cleaned) return 'EM';
  const base = cleaned.includes('@') ? cleaned.split('@')[0] : cleaned;
  const parts = base.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return base.slice(0, 2).toUpperCase();
}
