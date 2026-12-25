import type { NextResponse } from 'next/server';

import { authorizeLiker, likeToggleResponse } from '@/lib/mobile-api/likes';
import { mobileError, mobilePreflight, withMobileErrors } from '@/lib/mobile-api/response';
import { setMobileTopicPostLike } from '@/lib/mobile-api/topic-post-write';
import { resolveMobilePostTopic } from '@/lib/mobile-api/topic-posts';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ kind: string; key: string; postId: string }> };

/**
 * `POST` and `DELETE` of `/api/mobile/v1/topics/[kind]/[key]/posts/[postId]/like`:
 * set and clear the member's like on a post (200 `{ liked, likeCount }`).
 * Each names the state it wants, so a retried request cannot undo itself.
 * 404 `notFound` for a post its page would not show the member.
 */
const setLike =
  (liked: boolean) =>
  (request: Request, { params }: Context): Promise<NextResponse> =>
    withMobileErrors('topics/[kind]/[key]/posts/[postId]/like', async () => {
      const liker = await authorizeLiker(request);
      if (!liker.ok) return liker.response;

      const { kind, key, postId } = await params;
      const topic = await resolveMobilePostTopic(kind, key);
      if (!topic) return mobileError('notFound', 404);

      return likeToggleResponse(await setMobileTopicPostLike(liker.userId, topic, postId, liked));
    });

export const POST = setLike(true);
export const DELETE = setLike(false);
export const OPTIONS = mobilePreflight;
