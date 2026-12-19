import { userHasProfile } from '@/lib/auth';
import { loadMobileAnnouncementComments } from '@/lib/mobile-api/announcement-comments';
import {
  getMobileAnnouncementVariantId,
  mobileAnnouncementLocale,
} from '@/lib/mobile-api/announcements';
import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import {
  mobileError,
  mobileJson,
  mobilePreflight,
  withMobileErrors,
} from '@/lib/mobile-api/response';

export const dynamic = 'force-dynamic';

/**
 * The comments under a public announcement for the signed-in member
 * (`MobileAnnouncementCommentsResponse`; `?locale=` the app's language, which
 * only decides whether the slug is one the app shows: the thread is one per
 * slug, shared by every locale).
 *
 * Only a registered member who is not suspended may read it; signed out is
 * 401, suspended 403 `banned`, unregistered 403 `profileRequired`. The
 * comments show other members, and reporting or blocking one of them is open
 * only to registered members, as on the leaderboard. Which comments are sent
 * is decided in `loadMobileAnnouncementComments`.
 *
 * - 404 `notFound` — a slug with no public published row (a draft, a
 *   members-only one, or one taken down after the app read the list).
 * - 503 — the viewer's blocks or reports could not be read; the thread is
 *   not sent without them.
 */
export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  return withMobileErrors('announcements/[slug]/comments', async () => {
    const auth = await authorizeMobileRequest(request);
    if (!auth.ok) return auth.response;
    if (!(await userHasProfile(auth.user.id))) return mobileError('profileRequired', 403);

    const { slug } = await params;
    const locale = mobileAnnouncementLocale(new URL(request.url).searchParams.get('locale'));
    if (!(await getMobileAnnouncementVariantId(slug, locale))) {
      return mobileError('notFound', 404);
    }

    return mobileJson(await loadMobileAnnouncementComments(auth.user.id, slug));
  });
}

export const OPTIONS = mobilePreflight;
