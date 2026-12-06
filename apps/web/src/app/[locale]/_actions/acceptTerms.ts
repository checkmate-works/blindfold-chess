'use server';

import type { ActionResult } from '@/lib/action-types';
import { authenticateGuardAndRequireProfile } from '@/lib/auth';
import type { AuthGuardError } from '@/lib/auth';
import { TERMS_VERSION_MISMATCH_ERROR } from '@/lib/legal/terms';
import { recordTermsAcceptance } from '@/lib/legal/terms-acceptance';
import { RATE_LIMITS } from '@/lib/security/rate-limit';

export type AcceptTermsError =
  AuthGuardError | 'profileRequired' | typeof TERMS_VERSION_MISMATCH_ERROR;

/**
 * Record that the signed-in member accepted the terms version the consent
 * prompt showed them (`shownVersion`).
 *
 * A version other than the current one — the page was loaded before a new
 * version was deployed — records nothing and answers `termsVersionMismatch`,
 * so the prompt asks the member to reload and read the current text.
 *
 * Only members with a profile accept here; registration records its own
 * acceptance. A banned member is refused by the guard like every write.
 * This action is deliberately not behind `requireCurrentTermsAcceptance`:
 * it is how a member who has not accepted becomes one who has.
 */
export async function acceptTerms(
  shownVersion: string
): Promise<ActionResult<Record<never, never>, AcceptTermsError>> {
  const guardResult = await authenticateGuardAndRequireProfile(RATE_LIMITS.acceptTerms);
  if ('error' in guardResult) {
    // The guard's error is typed as `string`, but it only ever answers the
    // shared guard codes or `profileRequired`.
    return { error: guardResult.error as AuthGuardError | 'profileRequired' };
  }
  const outcome = await recordTermsAcceptance(guardResult.user.id, shownVersion, 'web');
  if (outcome === 'versionMismatch') return { error: TERMS_VERSION_MISMATCH_ERROR };
  return { success: true };
}
