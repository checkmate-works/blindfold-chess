import { latestMobileLike } from '@/lib/mobile-api/liked';
import { authorizeMobileMember } from '@/lib/mobile-api/member-auth';
import { mobileJson, mobilePreflight, withMobileErrors } from '@/lib/mobile-api/response';

export const dynamic = 'force-dynamic';

/**
 * The kind of the signed-in member's latest like (`MobileLatestLike`): which
 * of the liked lists the app opens on. The same guard as those lists.
 */
export async function GET(request: Request) {
  return withMobileErrors('likes/latest', async () => {
    const auth = await authorizeMobileMember(request);
    if (!auth.ok) return auth.response;
    return mobileJson(await latestMobileLike(auth.user.id));
  });
}

export const OPTIONS = mobilePreflight;
