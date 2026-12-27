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
import {
  deleteMobileTopicComment,
  editMobileTopicComment,
  readCommentEditRequest,
} from '@/lib/mobile-api/topic-comment-write';
import { getMobileTopicPost, resolveMobilePostTopic } from '@/lib/mobile-api/topic-posts';
import { RATE_LIMITS } from '@/lib/security/rate-limit';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ kind: string; key: string; postId: string }> };

/**
 * `GET /api/mobile/v1/topics/[kind]/[key]/posts/[postId]`: one post and
 * whether the viewer may reply under it (`MobileTopicPostDetail`). 404
 * `notFound` for every post the viewer may not be shown, whatever the
 * reason.
 *
 * `PATCH` (`{ body }`) and `DELETE`: the member's edit and deletion of
 * their own post, a comment's (`topicCommentRoutes`): the web's rules and
 * limits, and `commentNotFound` for a post that is not theirs.
 */
export function GET(request: Request, { params }: Context): Promise<NextResponse> {
  return withMobileErrors('topics/[kind]/[key]/posts/[postId]', async () => {
    const auth = await authorizeMobileMember(request);
    if (!auth.ok) return auth.response;

    const { kind, key, postId } = await params;
    const topic = await resolveMobilePostTopic(kind, key);
    const locale = supportedLocaleOrDefault(new URL(request.url).searchParams.get('locale'));
    const detail = topic && (await getMobileTopicPost(auth.user.id, topic, postId, locale));
    return detail ? mobileJson(detail) : mobileError('notFound', 404);
  });
}

export function PATCH(request: Request, { params }: Context): Promise<NextResponse> {
  return withMobileErrors('topics/[kind]/[key]/posts/[postId]', async () => {
    const body = readCommentEditRequest(await readJsonBody(request));
    const auth = await authorizeMobileMember(request, { rateLimit: RATE_LIMITS.editPost });
    if (!auth.ok) return auth.response;
    if (!body) return mobileError('invalidInput', 400);

    const { kind, key, postId } = await params;
    const topic = await resolveMobilePostTopic(kind, key);
    if (!topic) return mobileError('notFound', 404);

    const result = await editMobileTopicComment(auth.user.id, topic, postId, body);
    if ('error' in result) return mobileError(result.error, result.status);
    return mobileJson({ success: true });
  });
}

export function DELETE(request: Request, { params }: Context): Promise<NextResponse> {
  return withMobileErrors('topics/[kind]/[key]/posts/[postId]', async () => {
    const auth = await authorizeMobileMember(request, { rateLimit: RATE_LIMITS.deletePost });
    if (!auth.ok) return auth.response;

    const { kind, key, postId } = await params;
    const topic = await resolveMobilePostTopic(kind, key);
    if (!topic) return mobileError('notFound', 404);

    const result = await deleteMobileTopicComment(auth.user.id, topic, postId);
    if ('error' in result) return mobileError(result.error, result.status);
    return mobileJson({ success: true });
  });
}

export const OPTIONS = mobilePreflight;
