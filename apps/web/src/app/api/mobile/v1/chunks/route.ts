import { after } from 'next/server';

import { MOBILE_CHUNK_FILTERS, type MobileChunkFilter } from '@blindfold-chess/features/mobile-api';

import { checkChunkTextNow } from '@/lib/content/check-unchecked-chunk-texts';
import { createMobileChunk, readChunkWriteRequest } from '@/lib/mobile-api/chunk-writes';
import { listMobileChunks } from '@/lib/mobile-api/chunks';
import { authorizeMobileMember } from '@/lib/mobile-api/member-auth';
import {
  mobileError,
  mobileJson,
  mobilePreflight,
  readJsonBody,
  withMobileErrors,
} from '@/lib/mobile-api/response';
import { parsePageParam } from '@/lib/pagination';
import { RATE_LIMITS } from '@/lib/security/rate-limit';

export const dynamic = 'force-dynamic';

/** The `?status=` the app sent, or `all` for a missing or unknown one. */
function parseFilter(value: string | null): MobileChunkFilter {
  return MOBILE_CHUNK_FILTERS.find((filter) => filter === value) ?? 'all';
}

/**
 * One page of the chunk catalogue for the signed-in member
 * (`MobileChunksPage`; `?status=all|draft|published`, `?page=`), newest
 * first.
 *
 * Signed out is 401, suspended 403 `banned`, without a username 403
 * `profileRequired`: a chunk is text a member wrote, and only a registered
 * member can report it or block its author. Which chunks are sent is
 * `@/lib/mobile-api/chunks`.
 */
export async function GET(request: Request) {
  return withMobileErrors('chunks', async () => {
    const auth = await authorizeMobileMember(request);
    if (!auth.ok) return auth.response;

    const query = new URL(request.url).searchParams;
    return mobileJson(
      await listMobileChunks(auth.user.id, {
        filter: parseFilter(query.get('status')),
        page: parsePageParam(query.get('page')),
      })
    );
  });
}

/**
 * Creates the member's chunk (`MobileChunkWriteRequest`): 201
 * `MobileChunkWritten`. 422 with the field's code for what the form got
 * wrong, 409 `slugTaken`, 403 `termsAcceptanceRequired`. The new text is
 * sent to the text check once the response is out; until it passes, only
 * the author is shown the chunk.
 */
export async function POST(request: Request) {
  return withMobileErrors('chunks', async () => {
    const auth = await authorizeMobileMember(request, { rateLimit: RATE_LIMITS.createChunk });
    if (!auth.ok) return auth.response;

    const write = readChunkWriteRequest(await readJsonBody(request), 'create');
    if ('error' in write) return mobileError(write.error, write.status);

    const result = await createMobileChunk(auth.user.id, write);
    if ('error' in result) return mobileError(result.error, result.status);
    after(() => checkChunkTextNow(result.id));
    return mobileJson(result, { status: 201 });
  });
}

export const OPTIONS = mobilePreflight;
