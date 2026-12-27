import { supportedLocaleOrDefault } from '@/i18n/supported-locale';

import { getMobileArticle } from '@/lib/mobile-api/articles';
import {
  mobileError,
  mobileJson,
  mobilePreflight,
  withMobileErrors,
} from '@/lib/mobile-api/response';

export const dynamic = 'force-dynamic';

/**
 * `GET /api/mobile/v1/articles/[slug]`: one editorial article with its body
 * (`MobileArticle`; `?locale=` the app's language). Public.
 *
 * 403 `memberArticle` when the slug is a published member article's: the
 * web serves both kinds under one URL, so a link in a body may lead to
 * either, and the app then knows to ask `…/member-articles/[slug]` with a
 * member's token, or to offer sign-in. Nothing of the article is in that
 * answer. 404 `notFound` for any other slug.
 */
export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  return withMobileErrors('articles/[slug]', async () => {
    const { slug } = await params;
    const locale = supportedLocaleOrDefault(new URL(request.url).searchParams.get('locale'));
    const article = await getMobileArticle(slug, locale);
    if (article === null) return mobileError('notFound', 404);
    if (article === 'memberArticle') return mobileError('memberArticle', 403);
    return mobileJson(article);
  });
}

export const OPTIONS = mobilePreflight;
