import type { MobileBlockResult } from '@blindfold-chess/features/mobile-api';

import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import {
  mobileError,
  mobileJson,
  mobilePreflight,
  withMobileErrors,
} from '@/lib/mobile-api/response';
import { unblockUser } from '@/lib/moderation/block-write';
import { RATE_LIMITS } from '@/lib/security/rate-limit';
import { isValidUUID } from '@/lib/validations/uuid';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ userId: string }> };

/**
 * Lifts the signed-in member's block on `userId`, the counterpart of
 * `POST /blocks`, with the same rate limit. Idempotent: lifting a block that
 * does not exist (never made, already lifted, or naming the member
 * themselves) answers 200 and changes nothing, so a retried undo cannot
 * re-block. Follows cut by the block stay cut.
 *
 * - 400 `invalidInput` — `userId` is not a UUID.
 * - 429 `rateLimited` — the block rate limit.
 * - 200 `{ blocked: false }`.
 */
export async function DELETE(request: Request, { params }: Params) {
  return withMobileErrors('blocks/[userId]', async () => {
    const auth = await authorizeMobileRequest(request, { rateLimit: RATE_LIMITS.toggleBlock });
    if (!auth.ok) return auth.response;

    const { userId } = await params;
    if (!isValidUUID(userId)) return mobileError('invalidInput', 400);

    await unblockUser(auth.user.id, userId.toLowerCase());
    const result: MobileBlockResult = { blocked: false };
    return mobileJson(result);
  });
}

export const OPTIONS = mobilePreflight;
