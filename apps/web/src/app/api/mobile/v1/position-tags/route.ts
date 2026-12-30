import { supportedLocaleOrDefault } from '@/i18n/supported-locale';

import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import { getMobilePositionTags, parseChunkIds } from '@/lib/mobile-api/position-tags';
import { mobileJson, mobilePreflight, withMobileErrors } from '@/lib/mobile-api/response';

export const dynamic = 'force-dynamic';

/**
 * The tags of the puzzle form (`MobilePositionTagsResponse`): every theme in
 * `?locale=` (the app's language), and the chunks of `?chunkIds=` (comma
 * separated) the signed-in user may be shown, in that order.
 *
 * Signed out is 401, suspended 403 `banned`. No query value is refused: an
 * unknown locale reads as the default, and an id that is malformed, over the
 * limit or not to be shown is left out. Which chunks are sent is
 * `@/lib/mobile-api/position-tags`.
 */
export async function GET(request: Request) {
  return withMobileErrors('position-tags', async () => {
    const auth = await authorizeMobileRequest(request);
    if (!auth.ok) return auth.response;

    const query = new URL(request.url).searchParams;
    return mobileJson(
      await getMobilePositionTags(auth.user.id, {
        locale: supportedLocaleOrDefault(query.get('locale')),
        chunkIds: parseChunkIds(query.get('chunkIds')),
      })
    );
  });
}

export const OPTIONS = mobilePreflight;
