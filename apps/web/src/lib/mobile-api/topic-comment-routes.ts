/**
 * Topic Comment Routes for the App (アプリ向けトピックコメントのルート)
 *
 * The route handlers of a topic's comment thread, built once for every kind
 * of topic: list and write (`…/comments`), edit and delete one's own
 * (`…/comments/[commentId]`), like (`…/comments/[commentId]/like`). A topic's
 * three `route.ts` files are a resolver and three lines each; the
 * announcement's are the model
 * (`app/api/mobile/v1/announcements/[slug]/comments/`).
 *
 * @design What a topic supplies, and what it cannot change
 * A topic supplies only a {@link ResolveMobileTopic}: given the request, the
 * route's params and the signed-in member, the topic as that member may
 * write to it, or `null` when the app does not show it to them (answered
 * 404 `notFound`). Everything else is fixed here for all topics, so a new
 * surface cannot open looser than the others:
 *
 * - every handler requires a signed-in member with a username who is not
 *   suspended (`authorizeMobileMember`), since anyone else could neither
 *   report nor block the members a thread shows;
 * - the list is `loadMobileTopicComments`, with its rules for which comments
 *   are sent;
 * - the rate limits are the web's: a reply `createReply` (a top-level
 *   comment is charged its topic's own limit by the shared core), an edit
 *   `editPost`, a deletion `deletePost`, a like `toggleLike`;
 * - a comment that is missing, in another topic, someone else's, or not
 *   shown to the member is 404 `commentNotFound` alike.
 */
import type { NextResponse } from 'next/server';

import 'server-only';

import { RATE_LIMITS } from '@/lib/security/rate-limit';

import { authorizeLiker, likeToggleResponse } from './likes';
import { authorizeMobileMember } from './member-auth';
import {
  mobileError,
  mobileJson,
  mobilePreflight,
  readJsonBody,
  withMobileErrors,
} from './response';
import {
  type MobileWritableTopic,
  commentTopicOf,
  createMobileTopicComment,
  deleteMobileTopicComment,
  editMobileTopicComment,
  readCommentEditRequest,
  readCommentRequest,
  setMobileTopicCommentLike,
} from './topic-comment-write';
import { loadMobileTopicComments } from './topic-comments';

/**
 * The topic a request names, as `viewerId` may read and write it, or `null`
 * when the app does not show that topic to them (unpublished, deleted,
 * private, by a member in a block relationship: whatever the topic's own
 * page would answer "not found" for).
 */
export type ResolveMobileTopic<Params> = (
  request: Request,
  params: Params,
  viewerId: string
) => Promise<MobileWritableTopic | null>;

type Context<Params> = { params: Promise<Params> };
/** The segment the routes of one comment add to their topic's params. */
type CommentParams = { commentId: string };
type Handler<Params> = (request: Request, context: Context<Params>) => Promise<NextResponse>;

/**
 * `GET` and `POST` of `…/comments`: the thread's comments, and a new comment
 * or reply (201 `{ id }`). `label` names the route in error reports.
 */
export function topicCommentsRoutes<Params>(
  label: string,
  resolve: ResolveMobileTopic<Params>
): { GET: Handler<Params>; POST: Handler<Params>; OPTIONS: typeof mobilePreflight } {
  return {
    GET: (request, { params }) =>
      withMobileErrors(label, async () => {
        const auth = await authorizeMobileMember(request);
        if (!auth.ok) return auth.response;

        const topic = await resolve(request, await params, auth.user.id);
        if (!topic) return mobileError('notFound', 404);

        return mobileJson(await loadMobileTopicComments(auth.user.id, commentTopicOf(topic)));
      }),
    POST: (request, { params }) =>
      withMobileErrors(label, async () => {
        const body = readCommentRequest(await readJsonBody(request));
        const auth = await authorizeMobileMember(
          request,
          body?.replyTo ? { rateLimit: RATE_LIMITS.createReply } : {}
        );
        if (!auth.ok) return auth.response;
        if (!body) return mobileError('invalidInput', 400);

        const topic = await resolve(request, await params, auth.user.id);
        if (!topic) return mobileError('notFound', 404);

        const result = await createMobileTopicComment(auth.user.id, topic, body);
        if ('error' in result) return mobileError(result.error, result.status);
        return mobileJson({ id: result.id }, { status: 201 });
      }),
    OPTIONS: mobilePreflight,
  };
}

/**
 * `PATCH` and `DELETE` of `…/comments/[commentId]`: the member's edit of
 * their own comment's text (`{ body }`), and its deletion.
 */
export function topicCommentRoutes<TopicParams>(
  label: string,
  resolve: ResolveMobileTopic<TopicParams>
): {
  PATCH: Handler<TopicParams & CommentParams>;
  DELETE: Handler<TopicParams & CommentParams>;
  OPTIONS: typeof mobilePreflight;
} {
  return {
    PATCH: (request, { params }) =>
      withMobileErrors(label, async () => {
        const body = readCommentEditRequest(await readJsonBody(request));
        const auth = await authorizeMobileMember(request, { rateLimit: RATE_LIMITS.editPost });
        if (!auth.ok) return auth.response;
        if (!body) return mobileError('invalidInput', 400);

        const routeParams = await params;
        const topic = await resolve(request, routeParams, auth.user.id);
        if (!topic) return mobileError('notFound', 404);

        const result = await editMobileTopicComment(
          auth.user.id,
          commentTopicOf(topic),
          routeParams.commentId,
          body
        );
        if ('error' in result) return mobileError(result.error, result.status);
        return mobileJson({ success: true });
      }),
    DELETE: (request, { params }) =>
      withMobileErrors(label, async () => {
        const auth = await authorizeMobileMember(request, { rateLimit: RATE_LIMITS.deletePost });
        if (!auth.ok) return auth.response;

        const routeParams = await params;
        const topic = await resolve(request, routeParams, auth.user.id);
        if (!topic) return mobileError('notFound', 404);

        const result = await deleteMobileTopicComment(
          auth.user.id,
          commentTopicOf(topic),
          routeParams.commentId
        );
        if ('error' in result) return mobileError(result.error, result.status);
        return mobileJson({ success: true });
      }),
    OPTIONS: mobilePreflight,
  };
}

/**
 * `POST` and `DELETE` of `…/comments/[commentId]/like`: set and clear the
 * member's like (200 `{ liked, likeCount }`). Each names the state it wants,
 * so a retried request cannot undo itself.
 */
export function topicCommentLikeRoutes<TopicParams>(
  label: string,
  resolve: ResolveMobileTopic<TopicParams>
): {
  POST: Handler<TopicParams & CommentParams>;
  DELETE: Handler<TopicParams & CommentParams>;
  OPTIONS: typeof mobilePreflight;
} {
  const setLike =
    (liked: boolean): Handler<TopicParams & CommentParams> =>
    (request, { params }) =>
      withMobileErrors(label, async () => {
        const liker = await authorizeLiker(request);
        if (!liker.ok) return liker.response;

        const routeParams = await params;
        const topic = await resolve(request, routeParams, liker.userId);
        if (!topic) return mobileError('notFound', 404);

        return likeToggleResponse(
          await setMobileTopicCommentLike(
            liker.userId,
            commentTopicOf(topic),
            routeParams.commentId,
            liked
          )
        );
      });
  return { POST: setLike(true), DELETE: setLike(false), OPTIONS: mobilePreflight };
}
