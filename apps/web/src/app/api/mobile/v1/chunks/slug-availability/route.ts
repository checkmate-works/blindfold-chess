import type { MobileChunkSlugAvailability } from '@blindfold-chess/features/mobile-api';

import { findChunkBySlug } from '@/lib/chunks/queries';
import { authorizeMobileMember } from '@/lib/mobile-api/member-auth';
import { mobileJson, mobilePreflight, withMobileErrors } from '@/lib/mobile-api/response';

export const dynamic = 'force-dynamic';

/**
 * Whether `?slug=` is still free (`MobileChunkSlugAvailability`), for the
 * form's hint while the member types. A slug stays taken after its chunk is
 * deleted. Only a hint: the create and the rename decide, and answer 409
 * `slugTaken`.
 */
export async function GET(request: Request) {
  return withMobileErrors('chunks/slug-availability', async () => {
    const auth = await authorizeMobileMember(request);
    if (!auth.ok) return auth.response;
    const slug = new URL(request.url).searchParams.get('slug') ?? '';
    const body: MobileChunkSlugAvailability = { available: !(await findChunkBySlug(slug)) };
    return mobileJson(body);
  });
}

export const OPTIONS = mobilePreflight;
