import { after } from 'next/server';

import { checkChunkTextNow } from '@/lib/content/check-unchecked-chunk-texts';
import {
  deleteMobileChunk,
  readChunkWriteRequest,
  updateMobileChunk,
} from '@/lib/mobile-api/chunk-writes';
import { getMobileChunk } from '@/lib/mobile-api/chunks';
import { authorizeMobileMember } from '@/lib/mobile-api/member-auth';
import {
  mobileError,
  mobileJson,
  mobilePreflight,
  readJsonBody,
  withMobileErrors,
} from '@/lib/mobile-api/response';
import { mobileSharedGamesLocale } from '@/lib/mobile-api/shared-games';
import { RATE_LIMITS } from '@/lib/security/rate-limit';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ slug: string }> };

/**
 * One chunk's page for the signed-in member (`MobileChunkDetail`;
 * `?locale=` the language of the linked games' opening names). 404
 * `notFound` for every chunk the member may not be shown, whatever the
 * reason, so the answer cannot tell them that its author blocked them.
 */
export async function GET(request: Request, { params }: Params) {
  return withMobileErrors('chunks/[slug]', async () => {
    const auth = await authorizeMobileMember(request);
    if (!auth.ok) return auth.response;

    const { slug } = await params;
    const locale = mobileSharedGamesLocale(new URL(request.url).searchParams.get('locale'));
    const chunk = await getMobileChunk(auth.user.id, slug, locale);
    return chunk ? mobileJson(chunk) : mobileError('notFound', 404);
  });
}

/**
 * The author's edit of their draft (`MobileChunkWriteRequest`): 200
 * `MobileChunkWritten`, whose slug is the new one after a rename. 409
 * `cannotEditPublished` once published, 409 `slugTaken`, 404 for a chunk
 * that is not the member's. The edited text is sent to the text check again
 * once the response is out.
 */
export async function PATCH(request: Request, { params }: Params) {
  return withMobileErrors('chunks/[slug]', async () => {
    const auth = await authorizeMobileMember(request, { rateLimit: RATE_LIMITS.updateChunk });
    if (!auth.ok) return auth.response;

    const write = readChunkWriteRequest(await readJsonBody(request), 'update');
    if ('error' in write) return mobileError(write.error, write.status);

    const { slug } = await params;
    const result = await updateMobileChunk(auth.user.id, slug, write);
    if ('error' in result) return mobileError(result.error, result.status);
    after(() => checkChunkTextNow(result.id));
    return mobileJson(result);
  });
}

/** The author's deletion of their chunk, in either status: 200 `{ success: true }`. */
export async function DELETE(request: Request, { params }: Params) {
  return withMobileErrors('chunks/[slug]', async () => {
    const auth = await authorizeMobileMember(request, { rateLimit: RATE_LIMITS.deleteChunk });
    if (!auth.ok) return auth.response;

    const { slug } = await params;
    const result = await deleteMobileChunk(auth.user.id, slug);
    if ('error' in result) return mobileError(result.error, result.status);
    return mobileJson(result);
  });
}

export const OPTIONS = mobilePreflight;
