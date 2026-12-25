import { describe, expect, it } from 'vitest';

import { signupProgressOf } from './signup-progress';

const CONFIRMED = { email_confirmed_at: '2026-12-01T00:00:00Z' };

describe('signupProgressOf', () => {
  it('is completed once the profile exists', () => {
    expect(signupProgressOf(CONFIRMED, true)).toBe('completed');
  });

  it('is completed with a profile even when the confirmation date is missing', () => {
    expect(signupProgressOf({}, true)).toBe('completed');
  });

  it('is waiting for a username when the address is confirmed but there is no profile', () => {
    expect(signupProgressOf(CONFIRMED, false)).toBe('noUsername');
  });

  it.each([{}, { email_confirmed_at: null }])(
    'is unconfirmed without a confirmation date or a profile',
    (user) => {
      expect(signupProgressOf(user, false)).toBe('emailUnconfirmed');
    }
  );
});
