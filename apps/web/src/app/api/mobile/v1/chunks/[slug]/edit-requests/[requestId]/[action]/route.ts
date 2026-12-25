import { after } from 'next/server';

import { MOBILE_CHUNK_EDIT_REQUEST_ACTIONS } from '@blindfold-chess/features/mobile-api';

import { checkChunkTextOfEditRequestNow } from '@/lib/content/check-unchecked-chunk-texts';
import { resolveMobileChunkEditRequest } from '@/lib/mobile-api/chunk-edit-requests';
import { readShownChunk } from '@/lib/mobile-api/chunks';
import { authorizeMobileMember } from '@/lib/mobile-api/member-auth';
import {
  mobileError,
  mobileJson,
  mobilePreflight,
  withMobileErrors,
} from '@/lib/mobile-api/response';
import { RATE_LIMITS } from '@/lib/security/rate-limit';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ slug: string; requestId: string; action: string }> };

/**
 * `POST …/edit-requests/<id>/accept|reject|withdraw`: 200 `{ success: true }`.
 * The chunk's author accepts (the proposed fields replace the chunk's, in
 * one transaction) or rejects; the proposer withdraws. 404 `notFound` for a
 * request the member is not listed, 409 `alreadyResolved` or
 * `chunkNotDraft`.
 *
 * Accepting changes the chunk's title or description, so the chunk is sent
 * to the text check again once the response is out: other members are not
 * shown it until the new text passes, although the request's own text had.
 */
export async function POST(request: Request, { params }: Params) {
  return withMobileErrors('chunks/[slug]/edit-requests/[requestId]/[action]', async () => {
    const auth = await authorizeMobileMember(request, {
      rateLimit: RATE_LIMITS.resolveChunkEditRequest,
    });
    if (!auth.ok) return auth.response;

    const { slug, requestId, action: named } = await params;
    const action = MOBILE_CHUNK_EDIT_REQUEST_ACTIONS.find((known) => known === named);
    if (!action) return mobileError('notFound', 404);

    const chunk = await readShownChunk(auth.user.id, slug);
    if (!chunk) return mobileError('notFound', 404);

    const result = await resolveMobileChunkEditRequest(auth.user.id, chunk, requestId, action);
    if ('error' in result) return mobileError(result.error, result.status);
    if (action === 'accept') after(() => checkChunkTextOfEditRequestNow(requestId));
    return mobileJson(result);
  });
}

export const OPTIONS = mobilePreflight;
