import { publishMobileChunk } from '@/lib/mobile-api/chunk-writes';
import { authorizeMobileMember } from '@/lib/mobile-api/member-auth';
import {
  mobileError,
  mobileJson,
  mobilePreflight,
  withMobileErrors,
} from '@/lib/mobile-api/response';
import { RATE_LIMITS } from '@/lib/security/rate-limit';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ slug: string }> };

/**
 * Publishes the author's draft: 200 `MobileChunkWritten`. One-way: after
 * it the chunk cannot be edited and its pending edit requests are rejected.
 * 422 `descriptionRequired` for a draft without a description, 404 for a
 * chunk that is not the member's. Publishing changes no text, so nothing is
 * sent to the text check.
 */
export async function POST(request: Request, { params }: Params) {
  return withMobileErrors('chunks/[slug]/publish', async () => {
    const auth = await authorizeMobileMember(request, { rateLimit: RATE_LIMITS.updateChunk });
    if (!auth.ok) return auth.response;

    const { slug } = await params;
    const result = await publishMobileChunk(auth.user.id, slug);
    if ('error' in result) return mobileError(result.error, result.status);
    return mobileJson(result);
  });
}

export const OPTIONS = mobilePreflight;
