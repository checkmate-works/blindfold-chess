import { isNonNegativeInteger } from "@blindfold-chess/features/common";
import {
  MOBILE_OPENING_CATEGORIES,
  MOBILE_REPLY_PERMISSIONS,
  MOBILE_TOPIC_KINDS,
  type MobileOpening,
  type MobileOpeningRating,
  type MobileReplyPermission,
  type MobileTopicKind,
  type MobileTopicPostRequest,
  type MobileTopicPostSort,
} from "@blindfold-chess/features/mobile-api";

import { isRecord } from "../../auth/json-guards";
import {
  readMobileJson,
  readMobileRecordOrNotFound,
  requestMobileJson,
  writeMobileRecord,
} from "../../auth/read-mobile-json";
import type { LoadResult } from "../../lib/use-fetched-record";
import { writeLike, type LikeWriteResult } from "../likes/likes-api";
import {
  asTopicComment,
  type CommentTopic,
  type TopicComment,
} from "../topic-comments/topic-comments-api";

/**
 * Topics API (トピック): the posts members write under a square of the board
 * or an opening, and the operator's list of openings.
 *
 * - `GET /topics/openings` every opening (public: no member's content)
 * - `GET /topics/posts` the newest posts under every square and opening
 * - `GET / POST /topics/<kind>/<key>/posts` one topic's posts, a new post
 * - `GET / PATCH / DELETE /topics/<kind>/<key>/posts/<id>` one post
 * - `POST / DELETE /topics/<kind>/<key>/posts/<id>/like` the viewer's like
 * - `GET /members/<username>/posts`, `GET /topics/posts/liked`
 *
 * A post's replies are its thread's comments, read and written through
 * `topic-comments-api.ts` with {@link postThreadTopic}.
 *
 * Posts are other members' text: every post route answers only a signed-in
 * member with a username, leaves out members either side has blocked and the
 * posts the viewer reported, and sends another member's post only once its
 * text passed the content check. Nothing is kept on the device. Every call
 * resolves, never rejects.
 */

export type TopicKind = MobileTopicKind;
export type TopicPostSort = MobileTopicPostSort;
export type ReplyPermission = MobileReplyPermission;
export type OpeningRating = MobileOpeningRating;
export type Opening = MobileOpening;

/** A post as the app draws it: a comment of no thread, with its topic. */
export type TopicPost = Omit<TopicComment, "threadId"> & {
  readonly topicKind: TopicKind;
  /** The square (`e4`) or the opening's slug. */
  readonly topicKey: string;
  /** The opening's name; `null` for a square, whose key is its name. */
  readonly topicName: string | null;
  readonly replyCount: number;
  readonly replyPermission: ReplyPermission;
  readonly rating?: OpeningRating;
};

export type TopicPostsPage = {
  readonly posts: TopicPost[];
  readonly page: number;
  readonly hasMore: boolean;
  /** Only a topic's own list says it; `true` elsewhere. */
  readonly canPost: boolean;
};

function asRatingValue(value: unknown): number | null {
  return typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= 5
    ? value
    : null;
}

function asRating(value: unknown): OpeningRating | undefined {
  if (!isRecord(value)) return undefined;
  const rating = {
    preference: asRatingValue(value.preference),
    proficiency: asRatingValue(value.proficiency),
  };
  return rating.preference === null && rating.proficiency === null
    ? undefined
    : rating;
}

/**
 * One post of an answer, or `null` when it is not of the expected shape.
 * Rebuilt field by field, as a comment is (`asTopicComment`), so nothing of
 * another member reaches a component but what was checked here.
 */
export function asTopicPost(value: unknown): TopicPost | null {
  if (!isRecord(value)) return null;
  const comment = asTopicComment({ ...value, threadId: null });
  if (comment === null) return null;
  const { topicKey, topicName } = value;
  const topicKind = MOBILE_TOPIC_KINDS.find((k) => k === value.topicKind);
  const replyPermission =
    MOBILE_REPLY_PERMISSIONS.find((p) => p === value.replyPermission) ??
    "everyone";
  if (
    topicKind === undefined ||
    typeof topicKey !== "string" ||
    (topicName !== null && typeof topicName !== "string")
  ) {
    return null;
  }
  const { threadId: _none, ...rest } = comment;
  const rating = asRating(value.rating);
  return {
    ...rest,
    topicKind,
    topicKey,
    topicName,
    replyCount: isNonNegativeInteger(value.replyCount) ? value.replyCount : 0,
    replyPermission,
    ...(rating ? { rating } : {}),
  };
}

/** Which list of posts: what `fetchTopicPosts` reads a page of. */
export type TopicPostsSource =
  | { readonly kind: "recent" }
  | {
      readonly kind: "topic";
      readonly topicKind: TopicKind;
      readonly topicKey: string;
      readonly sort: TopicPostSort;
    }
  | { readonly kind: "member"; readonly username: string }
  | { readonly kind: "liked" };

function topicPath(kind: TopicKind, key: string): string {
  return `/topics/${kind}/${encodeURIComponent(key)}/posts`;
}

function sourcePath(source: TopicPostsSource): string {
  switch (source.kind) {
    case "recent":
      return "/topics/posts";
    case "topic":
      return topicPath(source.topicKind, source.topicKey);
    case "member":
      return `/members/${encodeURIComponent(source.username)}/posts`;
    case "liked":
      return "/topics/posts/liked";
  }
}

/** A stable name for the source: what a list's answer is kept under. */
export function topicPostsSourceKey(source: TopicPostsSource): string {
  return `${sourcePath(source)}|${source.kind === "topic" ? source.sort : ""}`;
}

/**
 * One page of `source`'s posts (`page` 1-based), opening names in `locale`.
 *
 * `notFound` is a 404: a topic that does not exist, or a member the viewer
 * may not be shown. `signUp` is the server's refusal of a viewer who is
 * signed out or has no username. `failed` is anything else, a body without
 * a post list included. A post missing a field is dropped rather than
 * failing the page.
 */
export async function fetchTopicPosts(
  source: TopicPostsSource,
  page: number,
  locale: string,
): Promise<TopicPostsPage | "notFound" | "signUp" | "failed"> {
  const query = [
    `page=${page}`,
    `locale=${encodeURIComponent(locale)}`,
    ...(source.kind === "topic" ? [`sort=${source.sort}`] : []),
  ].join("&");
  const result = await readMobileJson(`${sourcePath(source)}?${query}`);
  if ("error" in result) {
    if (result.error === "signedOut") return "signUp";
    if (result.status === 404) return "notFound";
    if (result.status === 401 || result.status === 403) return "signUp";
    return "failed";
  }
  const body = result.body;
  if (
    !isRecord(body) ||
    !Array.isArray(body.posts) ||
    typeof body.page !== "number" ||
    typeof body.hasMore !== "boolean"
  ) {
    return "failed";
  }
  return {
    posts: body.posts.flatMap((post) => asTopicPost(post) ?? []),
    page: body.page,
    hasMore: body.hasMore,
    canPost: body.canPost !== false,
  };
}

export type TopicPostDetail = {
  readonly post: TopicPost;
  /** The author's reply setting applied to the viewer. */
  readonly canReply: boolean;
};

/** One post and whether the viewer may reply in its thread. */
export function fetchTopicPost(
  kind: TopicKind,
  key: string,
  postId: string,
  locale: string,
): Promise<LoadResult<TopicPostDetail>> {
  return readMobileRecordOrNotFound(
    (body) => {
      if (!isRecord(body)) return null;
      const post = asTopicPost(body.post);
      return post ? { post, canReply: body.canReply === true } : null;
    },
    `${topicPath(kind, key)}/${encodeURIComponent(postId)}?locale=${encodeURIComponent(locale)}`,
  );
}

/** A write the server refused, with its code, or the call's own failure. */
export type TopicPostFailure = { readonly error: string };

/**
 * Writes the member's post under a topic, text only. Under an opening the
 * text may be empty when a rating is given. Resolves to the new post's id or
 * to `{ error }` with the server's code. Never retried here: a post stored
 * though its answer was lost would be stored twice.
 */
export async function createTopicPost(
  kind: TopicKind,
  key: string,
  locale: string,
  request: MobileTopicPostRequest,
): Promise<{ readonly id: string } | TopicPostFailure> {
  const result = await writeMobileRecord(
    `${topicPath(kind, key)}?locale=${encodeURIComponent(locale)}`,
    { method: "POST", body: request },
  );
  if ("error" in result) return result;
  return typeof result.body.id === "string"
    ? { id: result.body.id }
    : { error: "serverError" };
}

function postUrl(post: TopicPostRef, suffix = ""): string {
  return `${topicPath(post.topicKind, post.topicKey)}/${encodeURIComponent(post.id)}${suffix}`;
}

/** What names a post on the server: its topic and its id. */
export type TopicPostRef = Pick<TopicPost, "topicKind" | "topicKey" | "id">;

/**
 * Replaces the text of the viewer's own post. The rating and the reply
 * setting stay as written, as on the web, whose edit changes the text only.
 */
export async function editTopicPost(
  post: TopicPostRef,
  body: string,
): Promise<{ readonly ok: true } | TopicPostFailure> {
  const result = await requestMobileJson(postUrl(post), {
    method: "PATCH",
    body: { body },
  });
  return "error" in result ? result : { ok: true };
}

/** Deletes the viewer's own post; one already gone counts as deleted. */
export async function deleteTopicPost(
  post: TopicPostRef,
): Promise<{ readonly ok: true } | TopicPostFailure> {
  const result = await requestMobileJson(postUrl(post), { method: "DELETE" });
  if (
    "error" in result &&
    result.error !== "commentNotFound" &&
    result.error !== "notFound"
  ) {
    return result;
  }
  return { ok: true };
}

/**
 * Likes (`POST`) or unlikes (`DELETE`) a post. The route has no toggle: the
 * caller says which way, from the heart it drew.
 */
export function likeTopicPost(
  post: TopicPostRef,
  liked: boolean,
): Promise<LikeWriteResult> {
  return writeLike(postUrl(post, "/like"), liked ? "POST" : "DELETE");
}

/**
 * The replies under a post, as a topic of comments: what `TopicComments`
 * and its sheets read and write through.
 */
export function postThreadTopic(
  post: TopicPostRef,
  locale: string,
): CommentTopic {
  return {
    path: postUrl(post, "/comments"),
    query: `locale=${encodeURIComponent(locale)}`,
  };
}

function asOpening(value: unknown): Opening | null {
  if (!isRecord(value)) return null;
  const { slug, name, ecoCode, pgn, fen, firstMoveSquare, parentSlug } = value;
  const category = MOBILE_OPENING_CATEGORIES.find((c) => c === value.category);
  if (
    typeof slug !== "string" ||
    typeof name !== "string" ||
    typeof ecoCode !== "string" ||
    typeof pgn !== "string" ||
    typeof fen !== "string" ||
    typeof firstMoveSquare !== "string" ||
    (parentSlug !== null && typeof parentSlug !== "string") ||
    category === undefined
  ) {
    return null;
  }
  return {
    slug,
    name,
    ecoCode,
    category,
    pgn,
    fen,
    firstMoveSquare,
    parentSlug,
  };
}

/** Whether `value` is a list of openings: checks the device's copy. */
export function isOpeningList(value: unknown): value is Opening[] {
  return Array.isArray(value) && value.every((o) => asOpening(o) !== null);
}

/**
 * Every opening, in the operator's order, named in `locale`. Public: read
 * without a token, so a signed-out player gets the list too.
 */
export async function fetchOpenings(
  locale: string,
): Promise<Opening[] | "failed"> {
  const result = await readMobileJson(
    `/topics/openings?locale=${encodeURIComponent(locale)}`,
    { anonymous: true },
  );
  if ("error" in result) return "failed";
  const body = result.body;
  if (!isRecord(body) || !Array.isArray(body.openings)) return "failed";
  return body.openings.flatMap((opening) => asOpening(opening) ?? []);
}

/**
 * The error codes that have words of their own under `topics.errors.*`.
 * Anything else reads as `generic`.
 */
const POST_ERRORS_WITH_WORDS = [
  "contentRequired",
  "contentOrRatingRequired",
  "contentTooLong",
  "inappropriateContent",
  "termsAcceptanceRequired",
  "rateLimited",
  "commentNotFound",
  "notFound",
  "offline",
] as const;

export type TopicPostErrorKey =
  `topics.errors.${(typeof POST_ERRORS_WITH_WORDS)[number] | "generic"}`;

/**
 * The dictionary key of the words for a failed post.
 *
 * Produces one of topics.errors.{contentRequired,contentOrRatingRequired,
 * contentTooLong,inappropriateContent,termsAcceptanceRequired,rateLimited,
 * commentNotFound,notFound,offline,generic}.
 */
export function topicPostErrorKey(code: string): TopicPostErrorKey {
  const known = POST_ERRORS_WITH_WORDS.find((c) => c === code);
  return `topics.errors.${known ?? "generic"}`;
}

/** The squares of the board, a1 to h8: what a square topic's key may be. */
export function isSquareName(value: string): boolean {
  return /^[a-h][1-8]$/.test(value);
}
