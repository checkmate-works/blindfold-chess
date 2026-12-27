import type { NextResponse } from 'next/server';

import { supportedLocaleOrDefault } from '@/i18n/supported-locale';

import { authorizeMobileMember } from '@/lib/mobile-api/member-auth';
import {
  mobileError,
  mobileJson,
  mobilePreflight,
  readJsonBody,
  withMobileErrors,
} from '@/lib/mobile-api/response';
import { createMobileTopicPost, readTopicPostRequest } from '@/lib/mobile-api/topic-post-write';
import {
  listMobileTopicPosts,
  mobileTopicPostSort,
  resolveMobilePostTopic,
} from '@/lib/mobile-api/topic-posts';
import { parsePageParam } from '@/lib/pagination';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ kind: string; key: string }> };

/**
 * `GET /api/mobile/v1/topics/[kind]/[key]/posts`: one page of the posts
 * under a square (`squares/e4`) or an opening (`openings/<slug>`), and
 * whether the viewer may write one now (`MobileTopicPostsResponse`;
 * `?sort=new|popular|active`, `?page=` 1-based, `?locale=`). 404 `notFound`
 * for a topic that does not exist.
 *
 * `POST`: a new post of the member (`MobileTopicPostRequest`, 201 `{ id }`),
 * through the web's own create path. Refusals carry the comment routes'
 * codes, plus `contentOrRatingRequired` for an opening's post with neither.
 *
 * Both need a signed-in member with a username who is not suspended.
 */
export function GET(request: Request, { params }: Context): Promise<NextResponse> {
  return withMobileErrors('topics/[kind]/[key]/posts', async () => {
    const auth = await authorizeMobileMember(request);
    if (!auth.ok) return auth.response;

    const { kind, key } = await params;
    const topic = await resolveMobilePostTopic(kind, key);
    if (!topic) return mobileError('notFound', 404);

    const query = new URL(request.url).searchParams;
    return mobileJson(
      await listMobileTopicPosts(auth.user.id, topic, {
        sort: mobileTopicPostSort(query.get('sort')),
        page: parsePageParam(query.get('page')),
        locale: supportedLocaleOrDefault(query.get('locale')),
      })
    );
  });
}

export function POST(request: Request, { params }: Context): Promise<NextResponse> {
  return withMobileErrors('topics/[kind]/[key]/posts', async () => {
    const body = readTopicPostRequest(await readJsonBody(request));
    const auth = await authorizeMobileMember(request);
    if (!auth.ok) return auth.response;
    if (!body) return mobileError('invalidInput', 400);

    const { kind, key } = await params;
    const topic = await resolveMobilePostTopic(kind, key);
    if (!topic) return mobileError('notFound', 404);

    const locale = supportedLocaleOrDefault(new URL(request.url).searchParams.get('locale'));
    const result = await createMobileTopicPost(auth.user.id, topic, locale, body);
    if ('error' in result) return mobileError(result.error, result.status);
    return mobileJson({ id: result.id }, { status: 201 });
  });
}

export const OPTIONS = mobilePreflight;
