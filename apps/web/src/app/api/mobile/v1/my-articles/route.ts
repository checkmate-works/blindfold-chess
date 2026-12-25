import type { NextResponse } from 'next/server';

import { authorizeMobileMember } from '@/lib/mobile-api/member-auth';
import {
  createMobileOwnArticle,
  listMobileOwnArticles,
  ownArticleRefusal,
  readOwnArticleRequest,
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

/**
 * `GET /api/mobile/v1/my-articles` — the caller's own member articles in
 * every status, and whether they may write (`MobileOwnArticles`).
 */
export function GET(request: Request): Promise<NextResponse> {
  return withMobileErrors('my-articles', async () => {
    const auth = await authorizeMobileMember(request);
    if (!auth.ok) return auth.response;
    return mobileJson(await listMobileOwnArticles(auth.user.id));
  });
}

/**
 * `POST /api/mobile/v1/my-articles` — starts a draft from the app's blocks
 * (`MobileOwnArticleRequest`); 201 `{ id }`.
 */
export function POST(request: Request): Promise<NextResponse> {
  return withMobileErrors('my-articles', async () => {
    const body = readOwnArticleRequest(await readJsonBody(request));
    const auth = await authorizeMobileMember(request, {
      rateLimit: RATE_LIMITS.createMemberArticle,
    });
    if (!auth.ok) return auth.response;
    if (!body) return mobileError('invalidInput', 400);

    const result = await createMobileOwnArticle(auth.user.id, body);
    if ('error' in result) return ownArticleRefusal(result.error);
    return mobileJson({ id: result.id }, { status: 201 });
  });
}

export const OPTIONS = mobilePreflight;
