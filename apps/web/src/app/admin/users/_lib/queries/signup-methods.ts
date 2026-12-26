import type { User } from '@supabase/supabase-js';

import type { SignupMethod } from '../signup-method';

/**
 * Classify a Supabase auth user's signup provider into one of four buckets:
 * `google`, `apple`, `email`, or `unknown` (any other / missing provider).
 *
 * Reads `user.app_metadata.provider` first (the canonical field), falling back
 * to the first entry of `user.identities` for legacy rows.
 *
 * Pure function — no DB or network access. Exposed for direct import in
 * `page.tsx` (the admin users table renders each row's signup method).
 */
export function getSignupMethod(user: User): SignupMethod {
  const appMetaProvider =
    typeof user.app_metadata === 'object' && user.app_metadata !== null
      ? (user.app_metadata as Record<string, unknown>).provider
      : undefined;
  const identityProvider = user.identities?.[0]?.provider;
  const provider =
    typeof appMetaProvider === 'string' && appMetaProvider.length > 0
      ? appMetaProvider
      : typeof identityProvider === 'string' && identityProvider.length > 0
        ? identityProvider
        : '';

  if (provider === 'google') return 'google';
  if (provider === 'apple') return 'apple';
  if (provider === 'email') return 'email';
  return 'unknown';
}
