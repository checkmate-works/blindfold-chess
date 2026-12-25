import { after } from 'next/server';

import { checkChunkEditRequestTextNow } from '@/lib/content/check-unchecked-chunk-edit-request-texts';
import {
  listMobileChunkEditRequests,
  readEditRequestSubmit,
  submitMobileChunkEditRequest,
} from '@/lib/mobile-api/chunk-edit-requests';
import { readShownChunk } from '@/lib/mobile-api/chunks';
import { authorizeMobileMember } from '@/lib/mobile-api/member-auth';
import {
  mobileError,
  mobileJson,
  mobilePreflight,
  readJsonBody,
  withMobileErrors,
} from '@/lib/mobile-api/response';
import { RATE_LIMITS } from '@/lib/security/rate-limit';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ slug: string }> };

/**
 * The chunk's pending edit requests as the member is shown them
 * (`MobileChunkEditRequestsResponse`): other members' for the chunk's
 * author, the member's own for anyone else. 404 `notFound` for a chunk the
 * app does not show them. The rules are `@/lib/mobile-api/chunk-edit-requests`.
 */
export async function GET(request: Request, { params }: Params) {
  return withMobileErrors('chunks/[slug]/edit-requests', async () => {
    const auth = await authorizeMobileMember(request);
    if (!auth.ok) return auth.response;

    const { slug } = await params;
    const chunk = await readShownChunk(auth.user.id, slug);
    if (!chunk) return mobileError('notFound', 404);
    return mobileJson(await listMobileChunkEditRequests(auth.user.id, chunk));
  });
}

/**
 * Sends the member's edit request (`MobileChunkEditRequestSubmit`): 201
 * `{ id }`. 403 `ownerCannotPropose` on one's own chunk, 409 `chunkNotDraft`
 * once published, 409 `alreadyHasPending`, 422 with the field's code. Its
 * text is sent to the text check once the response is out; until it passes,
 * the chunk's author is not shown the request.
 */
export async function POST(request: Request, { params }: Params) {
  return withMobileErrors('chunks/[slug]/edit-requests', async () => {
    const auth = await authorizeMobileMember(request, {
      rateLimit: RATE_LIMITS.submitChunkEditRequest,
    });
    if (!auth.ok) return auth.response;

    const body = readEditRequestSubmit(await readJsonBody(request));
    if (!body) return mobileError('invalidInput', 400);

    const { slug } = await params;
    const chunk = await readShownChunk(auth.user.id, slug);
    if (!chunk) return mobileError('notFound', 404);

    const result = await submitMobileChunkEditRequest(auth.user.id, chunk, body);
    if ('error' in result) return mobileError(result.error, result.status);
    after(() => checkChunkEditRequestTextNow(result.id));
    return mobileJson({ id: result.id }, { status: 201 });
  });
}

export const OPTIONS = mobilePreflight;
