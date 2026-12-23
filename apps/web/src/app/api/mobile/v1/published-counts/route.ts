import { authorizeMobileMember } from '@/lib/mobile-api/member-auth';
import { countOwnPublished } from '@/lib/mobile-api/own-problems';
import { mobileJson, mobilePreflight, withMobileErrors } from '@/lib/mobile-api/response';

export const dynamic = 'force-dynamic';

/**
 * How many puzzles, position-memory problems and games the signed-in member
 * has published (`MobilePublishedCounts`), for the rows of the app's My Page.
 * The same guard as the lists behind those rows.
 */
export async function GET(request: Request) {
  return withMobileErrors('published-counts', async () => {
    const auth = await authorizeMobileMember(request);
    if (!auth.ok) return auth.response;
    return mobileJson(await countOwnPublished(auth.user.id));
  });
}

export const OPTIONS = mobilePreflight;
