import { userHasProfile } from '@/lib/auth';
import {
  createMobileAnnouncementComment,
  readCommentRequest,
} from '@/lib/mobile-api/announcement-comment-write';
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
  readJsonBody,
  withMobileErrors,
} from '@/lib/mobile-api/response';
import { RATE_LIMITS } from '@/lib/security/rate-limit';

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

/**
 * Writes a comment, or a reply to one (`MobileAnnouncementCommentRequest`,
 * `?locale=` as for `GET`), as the web's form does without an attachment:
 * 201 `{ id }` (`MobileAnnouncementCommentCreated`). The rules are in
 * `announcement-comment-write.ts`.
 *
 * - 401, 403 `banned`, 403 `profileRequired` — as for `GET`.
 * - 400 `invalidInput` — a body that is not `{ body, replyTo? }`.
 * - 422 `contentRequired`, `contentTooLong`, `inappropriateContent` — the
 *   text, which the app keeps for the member to change.
 * - 403 `termsAcceptanceRequired`, `blocked`, `repliesDisabled`,
 *   `followRequired`; 429 `rateLimited`.
 * - 404 `notFound` — the announcement is not one the app shows;
 *   `commentNotFound` — the comment answered is gone.
 *
 * Not idempotent: a 503 may come after the comment was stored, so the app
 * never resends on its own; the member sees the list read again first.
 */
export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  return withMobileErrors('announcements/[slug]/comments', async () => {
    const body = readCommentRequest(await readJsonBody(request));
    // A reply is charged its rate limit with the sign-in, as on the web; a
    // top-level comment after its text passed, inside the shared core.
    const auth = await authorizeMobileRequest(
      request,
      body?.replyTo ? { rateLimit: RATE_LIMITS.createReply } : {}
    );
    if (!auth.ok) return auth.response;
    if (!(await userHasProfile(auth.user.id))) return mobileError('profileRequired', 403);
    if (!body) return mobileError('invalidInput', 400);

    const { slug } = await params;
    const locale = mobileAnnouncementLocale(new URL(request.url).searchParams.get('locale'));
    if (!(await getMobileAnnouncementVariantId(slug, locale))) {
      return mobileError('notFound', 404);
    }

    const result = await createMobileAnnouncementComment(auth.user.id, slug, locale, body);
    if ('error' in result) return mobileError(result.error, result.status);
    return mobileJson({ id: result.id }, { status: 201 });
  });
}

export const OPTIONS = mobilePreflight;
