import { authenticateGuardAndRequireProfile, isAuthUnavailable } from '@/lib/auth';
import { RATE_LIMITS } from '@/lib/security/rate-limit';
import { guardByIpRateLimit } from '@/lib/security/rate-limit-ip';

import { ensureVisitorHash } from './visitor';

/**
 * Who is pressing a like: a signed-in member, or a signed-out visitor known
 * only by the hash of their `bfc_visitor` cookie token.
 */
export type LikeActor = { kind: 'user'; userId: string } | { kind: 'visitor'; visitorHash: string };

/**
 * Decide who a like from this request belongs to — the single entry point
 * for every like Server Action in the browser.
 *
 * @design One entry point for all nine browser like targets (`topic_post`,
 *   `position`, `chunk`, `repertoire`, `game`, `game_comment`,
 *   `member_joined`, `challenge_rank_update`, `announcement`). If some hearts
 *   took a visitor's like and others did not, the same heart would behave
 *   differently depending on where it sits — the reason the member's profile
 *   requirement was already made uniform across targets.
 *
 * @design A session always wins. When someone is signed in they like as that
 *   member, and the visitor cookie is not looked at. A provisional member (no
 *   `profiles` row yet) still gets `profileRequired` and is sent to finish
 *   registration, as before; so do `banned` and `rateLimited` — none of
 *   these falls through to a visitor like. Exactly one identity per like
 *   keeps notifications, blocks and the activity log explainable: a
 *   signed-in user liking "anonymously" would get none of them, for no
 *   reason they could see.
 *
 * @design Signed-out likes are limited per IP, 30 per day
 *   (`IP_RATE_LIMITS.anonymousLike`). The visitor's id is a cookie they can
 *   clear, so limiting by id would stop nothing. The limit is checked before
 *   the cookie is issued, so a refused visitor is given no cookie.
 *
 * @design An Auth server outage is not a visitor. When the session lookup
 *   failed rather than found nobody (`isAuthUnavailable`), the answer is
 *   `signInRequired`: recording a member's like as a visitor's would split
 *   their likes between two identities with no way to join them.
 *
 * @design Visitor likes are not carried over when the visitor signs up or
 *   signs in. There are several sign-in paths (password, email link, OAuth
 *   callback) that would each need the hand-over, plus a merge for targets
 *   liked both ways. What that costs instead: a new member's "liked" lists
 *   start empty, and they can like as a member something they already liked
 *   as a visitor, so it counts twice.
 */
export async function resolveLikeActor(): Promise<{ actor: LikeActor } | { error: string }> {
  const guardResult = await authenticateGuardAndRequireProfile(RATE_LIMITS.toggleLike);
  if (!('error' in guardResult)) {
    return { actor: { kind: 'user', userId: guardResult.user.id } };
  }
  if (guardResult.error !== 'signInRequired') return { error: guardResult.error };

  if (await isAuthUnavailable()) return { error: 'signInRequired' };

  const limited = await guardByIpRateLimit('anonymousLike');
  if (limited) return limited;

  return { actor: { kind: 'visitor', visitorHash: await ensureVisitorHash() } };
}
