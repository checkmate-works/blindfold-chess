import type { NextResponse } from 'next/server';

import { getMobileMemberArticle } from '@/lib/mobile-api/member-articles';
import { authorizeMobileMember } from '@/lib/mobile-api/member-auth';
import {
  mobileError,
  mobileJson,
  mobilePreflight,
  withMobileErrors,
} from '@/lib/mobile-api/response';

export const dynamic = 'force-dynamic';

/**
 * `GET /api/mobile/v1/member-articles/[slug]`: one published member article
 * (`MobileMemberArticle`).
 *
 * Only for a registered member who is not suspended, as every read that
 * shows another member is: signed out is 401, suspended 403 `banned`,
 * unregistered 403 `profileRequired`. 404 `notFound` for every article the
 * viewer may not be shown (unchecked or flagged text, an author who cannot
 * be named or is in a block relationship with the viewer, an open report of
 * the viewer's, a draft, one taken down), the same answer for each.
 */
export function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> }
): Promise<NextResponse> {
  return withMobileErrors('member-articles/[slug]', async () => {
    const auth = await authorizeMobileMember(request);
    if (!auth.ok) return auth.response;

    const { slug } = await params;
    const article = await getMobileMemberArticle(auth.user.id, slug);
    return article ? mobileJson(article) : mobileError('notFound', 404);
  });
}

export const OPTIONS = mobilePreflight;
