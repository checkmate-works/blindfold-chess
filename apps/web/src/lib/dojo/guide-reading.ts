/**
 * Recording a page of a rank guide read on the web, for the dojo's learn
 * stage.
 *
 * @description
 * The guide routes are statically generated, so the page cannot know who is
 * reading it; a client component reports the page once it has been read
 * (`GuidePageReadMarker`), and this function records it for the signed-in
 * viewer as the `guide:<rank>:<page>` step key the app writes through
 * `POST /api/mobile/v1/dojo/steps`. Both apps then count the same pages on
 * one account.
 *
 * A signed-out visitor's read is not kept: the web holds no guest record
 * (`getJourneyInput` gives a signed-out visitor an empty one), unlike the
 * app, which keeps a guest's marks on the device.
 *
 * `page` must be one of the guide's pages as the dojo counts them
 * (`GUIDE_PAGE_COUNTS`, from the English copy), not merely within the
 * shared step-key bound, so a call cannot record pages no guide has.
 * Recording goes through `recordGuideSteps`, which takes guide keys only,
 * and shares the app's per-user rate limit (`RATE_LIMITS.dojoStep`).
 */
import { guideStepKey } from '@blindfold-chess/features/dojo-journey';
import { isRankSlug } from '@blindfold-chess/features/dojo-ranks';
import 'server-only';

import { getOptionalUser } from '@/lib/auth';
import { RATE_LIMITS, checkRateLimit } from '@/lib/security/rate-limit';

import { GUIDE_PAGE_COUNTS } from './journey-input';
import { recordGuideSteps } from './step-completions';

export type MarkGuidePageReadResult =
  | { status: 'recorded' }
  | { status: 'signedOut' }
  | { status: 'invalid' }
  | { status: 'rateLimited' };

/**
 * Records page `page` (1-based, counted over the whole guide) of `rank`'s
 * guide as read by the signed-in viewer. Idempotent: a page recorded before
 * answers `recorded` again and changes nothing.
 *
 * The arguments are typed `unknown` because a Server Action's arguments
 * come from the client and are checked here, not trusted.
 */
export async function markGuidePageRead(
  rank: unknown,
  page: unknown
): Promise<MarkGuidePageReadResult> {
  if (typeof rank !== 'string' || !isRankSlug(rank)) return { status: 'invalid' };
  const pageCount = GUIDE_PAGE_COUNTS[rank];
  if (
    pageCount === undefined ||
    typeof page !== 'number' ||
    !Number.isInteger(page) ||
    page < 1 ||
    page > pageCount
  ) {
    return { status: 'invalid' };
  }

  const user = await getOptionalUser();
  if (!user) return { status: 'signedOut' };

  const limit = await checkRateLimit(user.id, RATE_LIMITS.dojoStep);
  if ('error' in limit) return { status: 'rateLimited' };

  await recordGuideSteps(user.id, [guideStepKey(rank, page)]);
  return { status: 'recorded' };
}
