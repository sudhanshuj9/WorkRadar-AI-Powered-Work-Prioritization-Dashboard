/**
 * Central access policy for WorkRadar.
 * Shared by both the React client and the Express server so access rules stay in sync.
 */
export const DEMO_MODE = true;

/**
 * Allowed company email domains when DEMO_MODE is false (e.g., ['edupulse.edu']).
 * Values are matched case-insensitively.
 */
export const ALLOWED_EMAIL_DOMAINS: readonly string[] = [];

/**
 * Specific manager email addresses allowed when DEMO_MODE is false.
 * Values are matched case-insensitively.
 */
export const ALLOWED_MANAGER_EMAILS: readonly string[] = [];

export interface AccessPolicyConfig {
  demoMode: boolean;
  allowedDomains: readonly string[];
  allowedEmails: readonly string[];
}

export const DEFAULT_ACCESS_POLICY: AccessPolicyConfig = {
  demoMode: DEMO_MODE,
  allowedDomains: ALLOWED_EMAIL_DOMAINS,
  allowedEmails: ALLOWED_MANAGER_EMAILS,
};
