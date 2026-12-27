import { supportedLocaleOrDefault } from '@/i18n/supported-locale';

import { listMobileArticles } from '@/lib/mobile-api/articles';
import { mobileJson, mobilePreflight, withMobileErrors } from '@/lib/mobile-api/response';
import { parsePageParam } from '@/lib/pagination';

export const dynamic = 'force-dynamic';

/**
 * `GET /api/mobile/v1/articles`: one page of the editorial articles, pinned
 * first then newest first (`MobileArticlePage`; `?page=` 1-based, `?locale=`
 * the app's language). Public: no sign-in needed, and a signed-in reader
 * gets the same list. Member articles are never in it, as on the web's
 * `/articles`.
 */
export async function GET(request: Request) {
  return withMobileErrors('articles', async () => {
    const { searchParams } = new URL(request.url);
    return mobileJson(
      await listMobileArticles(
        supportedLocaleOrDefault(searchParams.get('locale')),
        parsePageParam(searchParams.get('page'))
      )
    );
  });
}

export const OPTIONS = mobilePreflight;
