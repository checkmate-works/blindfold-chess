import { type NextResponse, after } from 'next/server';

import { deleteMemberArticleForUser } from '@/lib/articles/member-article-mutations';
import { checkArticleTextNow } from '@/lib/content/check-unchecked-article-texts';
import { authorizeMobileMember } from '@/lib/mobile-api/member-auth';
import {
  getMobileOwnArticle,
  ownArticleRefusal,
  readOwnArticleRequest,
  saveMobileOwnArticle,
} from '@/lib/mobile-api/own-articles';
import {
  mobileError,
  mobileJson,
  mobilePreflight,
  readJsonBody,
  withMobileErrors,
} from '@/lib/mobile-api/response';
import { RATE_LIMITS } from '@/lib/security/rate-limit';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

/** `GET /api/mobile/v1/my-articles/[id]` — one of the caller's own articles for the editor (`MobileOwnArticle`). */
export function GET(request: Request, { params }: Context): Promise<NextResponse> {
  return withMobileErrors('my-articles/[id]', async () => {
    const auth = await authorizeMobileMember(request);
    if (!auth.ok) return auth.response;

    const article = await getMobileOwnArticle(auth.user.id, (await params).id);
    return article ? mobileJson(article) : mobileError('notFound', 404);
  });
}

/**
 * `PATCH /api/mobile/v1/my-articles/[id]` — saves the title and body
 * (`MobileOwnArticleRequest`).
 *
 * After a successful save the article goes to the text check in the
 * after-response work, which judges it only when it is published and its
 * text changed, so saving a draft calls nothing.
 */
export function PATCH(request: Request, { params }: Context): Promise<NextResponse> {
  return withMobileErrors('my-articles/[id]', async () => {
    const body = readOwnArticleRequest(await readJsonBody(request));
    const auth = await authorizeMobileMember(request, {
      rateLimit: RATE_LIMITS.updateMemberArticle,
    });
    if (!auth.ok) return auth.response;
    if (!body) return mobileError('invalidInput', 400);

    const { id } = await params;
    const result = await saveMobileOwnArticle(auth.user.id, id, body);
    if ('error' in result) return ownArticleRefusal(result.error);
    after(() => checkArticleTextNow(id));
    return mobileJson({ success: true });
  });
}

/** `DELETE /api/mobile/v1/my-articles/[id]` — deletes the caller's own article for good, in any status. */
export function DELETE(request: Request, { params }: Context): Promise<NextResponse> {
  return withMobileErrors('my-articles/[id]', async () => {
    const auth = await authorizeMobileMember(request, {
      rateLimit: RATE_LIMITS.deleteMemberArticle,
    });
    if (!auth.ok) return auth.response;

    const result = await deleteMemberArticleForUser(auth.user.id, (await params).id);
    if ('error' in result) return ownArticleRefusal(result.error);
    return mobileJson({ success: true });
  });
}

export const OPTIONS = mobilePreflight;
