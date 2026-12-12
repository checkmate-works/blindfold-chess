import type { MobileBlockResult, MobileBlocksResponse } from '@blindfold-chess/features/mobile-api';

import { userHasProfile } from '@/lib/auth';
import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import {
  mobileError,
  mobileJson,
  mobilePreflight,
  readJsonBody,
  withMobileErrors,
} from '@/lib/mobile-api/response';
import { blockTargetExists, blockUser, listBlockedPlayers } from '@/lib/moderation/block-write';
import { RATE_LIMITS } from '@/lib/security/rate-limit';
import { isValidUUID } from '@/lib/validations/uuid';

export const dynamic = 'force-dynamic';

/**
 * The members the signed-in member has blocked, newest first
 * (`MobileBlocksResponse`), for the app's blocked-players list. A member who
 * has since deleted their account or made their profile private is listed
 * with no names, so the block can still be lifted.
 */
export async function GET(request: Request) {
  return withMobileErrors('blocks', async () => {
    const auth = await authorizeMobileRequest(request);
    if (!auth.ok) return auth.response;
    const body: MobileBlocksResponse = { blocks: await listBlockedPlayers(auth.user.id) };
    return mobileJson(body);
  });
}

/**
 * Blocks a member (`MobileBlockRequest`, `{ userId }`) for the signed-in
 * member: the two disappear from each other's leaderboard rows and feeds,
 * and the follows between them are cut. The same core as the web's block
 * button on a profile page (`blockUser`), with the web's rate limit.
 *
 * Idempotent, unlike the web's toggle: the app holds "block" and "unblock"
 * as separate actions (an undo, an unblock from the list), and a toggle
 * resent by a retry would undo itself. Blocking someone already blocked
 * answers 200 and changes nothing. The member is named by `userId`, which the
 * app only receives on a row that shows a name, so only a member whose name
 * the viewer can see can be blocked from the app.
 *
 * Not gated on the current terms: blocking is one of the actions a member can
 * take without having accepted them.
 *
 * - 400 `invalidInput` — `userId` is missing or not a UUID.
 * - 403 `profileRequired` — the account has no profile yet (not registered).
 * - 422 `cannotBlockSelf` — `userId` is the signed-in member.
 * - 404 `userNotFound` — no member with that id, or the account is deleted.
 *   A suspended or private member can still be blocked.
 * - 429 `rateLimited` — the block rate limit.
 * - 200 `{ blocked: true }`.
 */
export async function POST(request: Request) {
  return withMobileErrors('blocks', async () => {
    const auth = await authorizeMobileRequest(request, { rateLimit: RATE_LIMITS.toggleBlock });
    if (!auth.ok) return auth.response;
    if (!(await userHasProfile(auth.user.id))) return mobileError('profileRequired', 403);

    const body = await readJsonBody(request);
    const raw =
      typeof body === 'object' && body !== null && 'userId' in body
        ? (body as { userId: unknown }).userId
        : undefined;
    if (typeof raw !== 'string' || !isValidUUID(raw)) return mobileError('invalidInput', 400);
    // Postgres reads a UUID in any case; lower-casing it here keeps the
    // self check below from missing an upper-case spelling of the own id.
    const userId = raw.toLowerCase();

    if (userId === auth.user.id) return mobileError('cannotBlockSelf', 422);
    if (!(await blockTargetExists(userId))) return mobileError('userNotFound', 404);

    await blockUser(auth.user.id, userId);
    const result: MobileBlockResult = { blocked: true };
    return mobileJson(result);
  });
}

export const OPTIONS = mobilePreflight;
