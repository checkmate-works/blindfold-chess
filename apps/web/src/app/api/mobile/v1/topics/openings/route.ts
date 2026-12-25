import { mobileJson, mobilePreflight, withMobileErrors } from '@/lib/mobile-api/response';
import { getMobileOpenings, mobileTopicLocale } from '@/lib/mobile-api/topic-posts';

export const dynamic = 'force-dynamic';

/**
 * `GET /api/mobile/v1/topics/openings`: the operator's list of openings
 * (`MobileOpeningsResponse`; `?locale=` the language of the names). Public:
 * the list carries no member's content, so the app shows it signed out too.
 * The posts under an opening are a member's to read
 * (`/topics/openings/[slug]/posts`).
 */
export function GET(request: Request) {
  return withMobileErrors('topics/openings', async () => {
    const locale = mobileTopicLocale(new URL(request.url).searchParams.get('locale'));
    return mobileJson({ openings: await getMobileOpenings(locale) });
  });
}

export const OPTIONS = mobilePreflight;
