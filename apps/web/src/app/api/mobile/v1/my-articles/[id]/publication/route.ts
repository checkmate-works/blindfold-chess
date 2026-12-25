import { type NextResponse, after } from 'next/server';

import {
  publishMemberArticleForUser,
  unpublishMemberArticleForUser,
} from '@/lib/articles/member-article-mutations';
import { checkArticleTextNow } from '@/lib/content/check-unchecked-article-texts';
import { authorizeMobileMember } from '@/lib/mobile-api/member-auth';
import { ownArticleRefusal } from '@/lib/mobile-api/own-articles';
import { mobileJson, mobilePreflight, withMobileErrors } from '@/lib/mobile-api/response';
import { RATE_LIMITS } from '@/lib/security/rate-limit';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

/**
 * `POST /api/mobile/v1/my-articles/[id]/publication` — publishes the saved
 * version; `{ slug }`.
 *
 * The article is published whatever the text check answers; the check runs
 * in the after-response work (a long article is several calls to the
 * service), and other members' apps show the article once it has passed.
 */
export function POST(request: Request, { params }: Context): Promise<NextResponse> {
  return withMobileErrors('my-articles/[id]/publication', async () => {
    const auth = await authorizeMobileMember(request, {
      rateLimit: RATE_LIMITS.updateMemberArticle,
    });
    if (!auth.ok) return auth.response;

    const { id } = await params;
    const result = await publishMemberArticleForUser(auth.user.id, id);
    if ('error' in result) return ownArticleRefusal(result.error);
    after(() => checkArticleTextNow(id));
    return mobileJson({ slug: result.slug });
  });
}

/** `DELETE /api/mobile/v1/my-articles/[id]/publication` — takes the article back to a draft. */
export function DELETE(request: Request, { params }: Context): Promise<NextResponse> {
  return withMobileErrors('my-articles/[id]/publication', async () => {
    const auth = await authorizeMobileMember(request, {
      rateLimit: RATE_LIMITS.updateMemberArticle,
    });
    if (!auth.ok) return auth.response;

    const result = await unpublishMemberArticleForUser(auth.user.id, (await params).id);
    if ('error' in result) return ownArticleRefusal(result.error);
    return mobileJson({ success: true });
  });
}

export const OPTIONS = mobilePreflight;
