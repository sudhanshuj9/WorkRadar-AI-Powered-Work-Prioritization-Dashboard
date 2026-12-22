import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateAccessPolicy,
  extractBearerToken,
  getInitials,
  mapAuthErrorMessage,
} from './authHelpers';

describe('evaluateAccessPolicy', () => {
  it('allows any verified Google email when demoMode is true', () => {
    const decision = evaluateAccessPolicy(
      { email: 'manager@example.com', emailVerified: true },
      { demoMode: true, allowedDomains: [], allowedEmails: [] }
    );
    assert.deepEqual(decision, { allowed: true });
  });

  it('denies unverified or missing email even in demoMode', () => {
    assert.deepEqual(
      evaluateAccessPolicy(
        { email: 'manager@example.com', emailVerified: false },
        { demoMode: true, allowedDomains: [], allowedEmails: [] }
      ),
      { allowed: false, reason: 'unverified_email' }
    );
    assert.deepEqual(
      evaluateAccessPolicy(
        { email: '', emailVerified: true },
        { demoMode: true, allowedDomains: [], allowedEmails: [] }
      ),
      { allowed: false, reason: 'missing_email' }
    );
  });

  it('restricts access by domain and explicit manager email when demoMode is false', () => {
    const strictPolicy = {
      demoMode: false,
      allowedDomains: ['@EduPulse.edu'],
      allowedEmails: ['Contractor.Lead@Partner.com'],
    };

    assert.deepEqual(
      evaluateAccessPolicy(
        { email: 'maya@edupulse.edu', emailVerified: true },
        strictPolicy
      ),
      { allowed: true }
    );

    assert.deepEqual(
      evaluateAccessPolicy(
        { email: 'contractor.lead@partner.com', emailVerified: true },
        strictPolicy
      ),
      { allowed: true }
    );

    assert.deepEqual(
      evaluateAccessPolicy(
        { email: 'outsider@gmail.com', emailVerified: true },
        strictPolicy
      ),
      { allowed: false, reason: 'restricted' }
    );

    assert.deepEqual(
      evaluateAccessPolicy(
        { email: 'maya@edupulse.edu', emailVerified: false },
        strictPolicy
      ),
      { allowed: false, reason: 'unverified_email' }
    );
  });
});

describe('mapAuthErrorMessage', () => {
  it('returns plain-language messages and never exposes raw error codes', () => {
    const closed = mapAuthErrorMessage({ code: 'auth/popup-closed-by-user' });
    assert.equal(closed.message, 'Sign-in cancelled. Try again.');
    assert.equal(closed.message.includes('auth/'), false);

    const blocked = mapAuthErrorMessage({ code: 'auth/popup-blocked' });
    assert.ok(blocked.message.toLowerCase().includes('popup'));
    assert.equal(blocked.showRetry, true);
    assert.equal(blocked.message.includes('auth/'), false);

    const domain = mapAuthErrorMessage({ code: 'auth/unauthorized-domain' });
    assert.equal(domain.message, 'Sign-in is not set up for this web address yet.');
    assert.equal(domain.message.includes('auth/'), false);

    const unknown = mapAuthErrorMessage({ code: 'auth/internal-error' });
    assert.equal(unknown.message.includes('auth/'), false);
  });
});

describe('extractBearerToken and getInitials', () => {
  it('extracts valid Bearer tokens and rejects malformed headers', () => {
    assert.equal(extractBearerToken('Bearer abc.def.ghi'), 'abc.def.ghi');
    assert.equal(extractBearerToken('bearer tok_123'), 'tok_123');
    assert.equal(extractBearerToken('Basic abc'), null);
    assert.equal(extractBearerToken('Bearer '), null);
    assert.equal(extractBearerToken(undefined), null);
  });

  it('derives clean initials from names or emails', () => {
    assert.equal(getInitials('Maya Lin'), 'ML');
    assert.equal(getInitials('rohan@edupulse.edu'), 'RO');
    assert.equal(getInitials('ananya.rao@edupulse.edu'), 'AR');
  });
});
