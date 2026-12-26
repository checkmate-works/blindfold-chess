/**
 * Topic Posts for the App (アプリ向けトピック投稿)
 *
 * The top-level posts under a square and under an opening as the app is
 * sent them: a topic's own list, the recent posts across both kinds, a
 * member's posts on their profile, the posts the viewer liked, and one
 * post's page. The replies under a post are its comments
 * (`topic-comments.ts`, with `threadRootId`), and the openings themselves
 * are the operator's list (`getMobileOpenings`), which carries no member's
 * content and is public.
 *
 * @design One predicate for every list
 * A post is a `topic_posts` row like a comment under an announcement, and is
 * sent under the same conditions (`topic-comments.ts` has the reasons):
 *
 * - its current text passed the content check, unless it is the viewer's
 *   own, which comes back at once marked `checked: false`;
 * - its author can be named (an account, a public profile with a username,
 *   no suspension) and is in no block relationship with the viewer;
 * - the viewer has no open report on it.
 *
 * Here they are one SQL predicate ({@link topicPostShownOnItsOwnSql}) and
 * not a filter over rows already read, because these lists are paged: a
 * page filtered after it was read would come back short, or empty with more
 * behind it. `toMobileTopicPost` asks the same of each row again, so a query
 * that loses the predicate cannot put an unchecked post on the wire.
 *
 * Every route that reads these requires a signed-in member with a username
 * who is not suspended (`authorizeMobileMember`), since anyone else could
 * neither report nor block the members a post names.
 *
 * @design What is not sent
 * The web's own queries (`topics/_lib/queries.ts`) are not used: they apply
 * neither the text check nor the viewer's reports, and name authors the app
 * may not. The avatars of repliers the web draws beside a reply count are
 * left out for the same reason: each would be a member shown without a way
 * to report or block them from the row.
 */
import { getTranslations } from 'next-intl/server';

import { DEFAULT_LOCALE } from '@/config';
import { isValidSquare } from '@blindfold-chess/features/common';
import { isSupportedLocale } from '@blindfold-chess/features/locale';
import {
  MOBILE_REPLY_PERMISSIONS,
  MOBILE_TOPIC_KINDS,
  MOBILE_TOPIC_POST_SORTS,
  type MobileOpening,
  type MobileReplyPermission,
  type MobileTopicKind,
  type MobileTopicPost,
  type MobileTopicPostDetail,
  type MobileTopicPostSort,
  type MobileTopicPostsPage,
  type MobileTopicPostsResponse,
} from '@blindfold-chess/features/mobile-api';
import { type SQL, and, count, desc, eq, exists, inArray, isNull, not, or, sql } from 'drizzle-orm';
import 'server-only';

import { db } from '@/lib/db';
import { type LikeMeta, getLikeMetaMap } from '@/lib/db/like-queries';
import { checkedAvatarUrlOrNull, presentableProfileJoinOn } from '@/lib/db/profile-select';
import {
  likes,
  profiles,
  topicPostContentPassedSql,
  topicPostRatings,
  topicPosts,
} from '@/lib/db/schema';
import { getBlockedUserIds } from '@/lib/moderation/block';
import { getOpenings } from '@/lib/openings/master-queries';
import { createOpeningPostRateLimit, isRateLimited } from '@/lib/security/rate-limit';
import { TOPIC_POST_LIKE_TARGET } from '@/lib/topic-posts/topic-post-writes';
import { UUID_RE } from '@/lib/validations/uuid';

import { canUserReply } from '@/app/[locale]/(public)/topics/_lib/permissions';
import { classifyEcoCode } from '@/app/[locale]/(public)/topics/openings/_lib/categories';
import { getOpeningDisplayName } from '@/app/[locale]/(public)/topics/openings/_lib/get-opening-display-name';
import { isValidOpeningSlugFormat } from '@/app/[locale]/(public)/topics/openings/_lib/openings';

import { isNameableMember, nameableMemberSql } from './nameable-member';
import { toMobilePlayer } from './player';
import { type MobilePostAttachmentMap, loadMobilePostAttachments } from './post-attachments';
import { viewerOpenReportSql } from './viewer-open-report';

/** Posts per page of every list here. */
export const MOBILE_TOPIC_POSTS_PER_PAGE = 20;

/** The `topic_posts.topic_type` of each kind of topic the app shows posts of. */
const TOPIC_TYPE_OF = { squares: 'square', openings: 'opening' } as const;
type PostTopicType = (typeof TOPIC_TYPE_OF)[MobileTopicKind];

/** The `topic_posts.topic_type` values whose posts the app has screens for. */
export const MOBILE_POST_TOPIC_TYPES: readonly PostTopicType[] = Object.values(TOPIC_TYPE_OF);

function topicKindOf(topicType: string): MobileTopicKind | undefined {
  return MOBILE_TOPIC_KINDS.find((kind) => TOPIC_TYPE_OF[kind] === topicType);
}

/** One topic a route names: a square or an opening that exists. */
export type MobilePostTopic = {
  kind: MobileTopicKind;
  topicType: PostTopicType;
  /** The square (`e4`) or the opening's slug. */
  topicKey: string;
};

/**
 * The topic the route segments `kind` and `key` name, or `null` when there
 * is none: an unknown kind, a square off the board, a slug that is no
 * opening.
 */
export async function resolveMobilePostTopic(
  kind: string,
  key: string
): Promise<MobilePostTopic | null> {
  if (kind === 'squares') {
    return isValidSquare(key) ? { kind, topicType: 'square', topicKey: key } : null;
  }
  if (kind === 'openings') {
    if (!isValidOpeningSlugFormat(key)) return null;
    const known = (await getOpenings()).some((opening) => opening.slug === key);
    return known ? { kind, topicType: 'opening', topicKey: key } : null;
  }
  return null;
}

/** The request's `?locale=`, or the default for none the site has. */
export function mobileTopicLocale(value: string | null): string {
  return value !== null && isSupportedLocale(value) ? value : DEFAULT_LOCALE;
}

/** The request's `?sort=`, or `new` for none the list has. */
export function mobileTopicPostSort(value: string | null): MobileTopicPostSort {
  return MOBILE_TOPIC_POST_SORTS.find((sort) => sort === value) ?? 'new';
}

/** The display name of every opening in `locale`, by slug. */
async function openingNames(locale: string): Promise<ReadonlyMap<string, string>> {
  const [openings, nameT] = await Promise.all([
    getOpenings(),
    getTranslations({ locale, namespace: 'topics.openings.names' }),
  ]);
  return new Map(
    openings.map((opening) => [
      opening.slug,
      getOpeningDisplayName(nameT as (key: never) => string, opening.slug, opening.name),
    ])
  );
}

/**
 * The operator's list of openings, named in `locale`. No member's content:
 * the route is public.
 */
export async function getMobileOpenings(locale: string): Promise<MobileOpening[]> {
  const [openings, names] = await Promise.all([getOpenings(), openingNames(locale)]);
  return openings.map((opening) => ({
    slug: opening.slug,
    name: names.get(opening.slug) ?? opening.name,
    ecoCode: opening.ecoCode,
    category: classifyEcoCode(opening.ecoCode),
    pgn: opening.pgn,
    fen: opening.fen,
    firstMoveSquare: opening.firstMoveSquare,
    parentSlug: opening.parentSlug,
  }));
}

/**
 * SQL: a live post or reply `viewerId` may be shown on its own merits (the
 * module TSDoc's three conditions; a reply's parent is not looked at).
 * Needs `profiles` left-joined on `presentableProfileJoinOn(topicPosts.userId)`,
 * so that a private or deleted profile joins as no profile and fails through
 * its missing username.
 */
export function topicPostShownOnItsOwnSql(viewerId: string, blockedIds: readonly string[]): SQL {
  return and(
    isNull(topicPosts.deletedAt),
    not(viewerOpenReportSql(viewerId, 'topic_post', topicPosts.id)),
    or(
      eq(topicPosts.userId, viewerId),
      and(topicPostContentPassedSql(), nameableMemberSql(topicPosts.userId, blockedIds))
    )
  ) as SQL;
}

/**
 * SQL: a top-level post under a square or an opening that `viewerId` may be
 * shown. Needs `profiles` left-joined as {@link topicPostShownOnItsOwnSql} does.
 */
export function shownPostSql(viewerId: string, blockedIds: readonly string[]): SQL {
  return and(
    inArray(topicPosts.topicType, MOBILE_POST_TOPIC_TYPES),
    isNull(topicPosts.parentId),
    topicPostShownOnItsOwnSql(viewerId, blockedIds)
  ) as SQL;
}

/** One post as the query hands it back, before the viewer is applied. */
export type TopicPostRow = {
  id: string;
  /** `null` once the author's account was deleted. */
  userId: string | null;
  topicType: string;
  topicKey: string;
  content: string;
  replyPermission: string;
  createdAt: Date;
  updatedAt: Date;
  /** `null` when the profile is private or deleted, or there is none. */
  username: string | null;
  displayName: string | null;
  /** The avatar only when the image check passed the URL the profile holds. */
  checkedAvatarUrl: string | null;
  banned: boolean;
  textPassed: boolean;
  reportedByViewer: boolean;
  preferenceRating: number | null;
  proficiencyRating: number | null;
};

function postColumns(viewerId: string) {
  return {
    id: topicPosts.id,
    userId: topicPosts.userId,
    topicType: topicPosts.topicType,
    topicKey: topicPosts.topicKey,
    content: topicPosts.content,
    replyPermission: topicPosts.replyPermission,
    createdAt: topicPosts.createdAt,
    updatedAt: topicPosts.updatedAt,
    username: profiles.username,
    displayName: profiles.displayName,
    checkedAvatarUrl: checkedAvatarUrlOrNull(),
    bannedAt: profiles.bannedAt,
    textPassed: topicPostContentPassedSql(),
    reportedByViewer: viewerOpenReportSql(viewerId, 'topic_post', topicPosts.id),
    preferenceRating: topicPostRatings.preferenceRating,
    proficiencyRating: topicPostRatings.proficiencyRating,
  };
}

type PostQueryRow = Omit<TopicPostRow, 'banned' | 'textPassed' | 'reportedByViewer'> & {
  bannedAt: Date | null;
  textPassed: boolean | null;
  reportedByViewer: unknown;
};

function toPostRow(row: PostQueryRow): TopicPostRow {
  return {
    id: row.id,
    userId: row.userId,
    topicType: row.topicType,
    topicKey: row.topicKey,
    content: row.content,
    replyPermission: row.replyPermission,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    username: row.username,
    displayName: row.displayName,
    checkedAvatarUrl: row.checkedAvatarUrl,
    banned: row.bannedAt !== null,
    // SQL NULL (no verdict yet) is not a pass.
    textPassed: row.textPassed === true,
    reportedByViewer: row.reportedByViewer === true,
    preferenceRating: row.preferenceRating,
    proficiencyRating: row.proficiencyRating,
  };
}

function selectPosts(viewerId: string) {
  return (
    db
      .select(postColumns(viewerId))
      .from(topicPosts)
      // A private or deleted profile joins as no profile at all, so its
      // names never leave the query.
      .leftJoin(profiles, presentableProfileJoinOn(topicPosts.userId))
      .leftJoin(topicPostRatings, eq(topicPostRatings.postId, topicPosts.id))
  );
}

/** What a post carries beyond its own row. */
export type TopicPostExtras = {
  like: LikeMeta | undefined;
  replyCount: number;
  attachments: MobilePostAttachmentMap;
  /** The display name of each opening, by slug. */
  openingNames: ReadonlyMap<string, string>;
};

function replyPermissionOf(value: string): MobileReplyPermission {
  return MOBILE_REPLY_PERMISSIONS.find((known) => known === value) ?? 'everyone';
}

/**
 * The post the app is sent, or `undefined` for a row it may not be: the JS
 * twin of {@link shownPostSql}'s conditions on the author, the check and the
 * viewer's report, asked again of a row the query already chose. Built
 * field by field from an allow-list, as a comment is (`toMobileTopicComment`).
 */
export function toMobileTopicPost(
  row: TopicPostRow,
  viewerId: string,
  blockedIds: ReadonlySet<string>,
  extras: TopicPostExtras
): MobileTopicPost | undefined {
  const topicKind = topicKindOf(row.topicType);
  if (topicKind === undefined || row.reportedByViewer) return undefined;
  const self = row.userId === viewerId;
  if (!self && !(row.textPassed && isNameableMember(row, blockedIds))) return undefined;

  const attached = extras.attachments.get(row.id);
  const hasRating = row.preferenceRating !== null || row.proficiencyRating !== null;
  return {
    id: row.id,
    topicKind,
    topicKey: row.topicKey,
    topicName: topicKind === 'openings' ? (extras.openingNames.get(row.topicKey) ?? null) : null,
    body: row.content,
    createdAt: row.createdAt.toISOString(),
    edited: row.updatedAt.getTime() > row.createdAt.getTime(),
    author: self ? null : toMobilePlayer(row),
    self,
    likeCount: extras.like?.likeCount ?? 0,
    liked: extras.like?.likedByMe ?? false,
    checked: row.textPassed,
    replyCount: extras.replyCount,
    replyPermission: replyPermissionOf(row.replyPermission),
    ...(topicKind === 'openings' && hasRating
      ? { rating: { preference: row.preferenceRating, proficiency: row.proficiencyRating } }
      : {}),
    ...(attached ? { attachments: attached } : {}),
  };
}

/**
 * How many replies each post of `postIds` shows in its `replyCount`: the
 * live ones whose current text passed the check. Counted once for everyone,
 * as a published game's comment count is: counting per viewer would apply
 * each viewer's blocks and reports to every post of a page.
 */
async function countReplies(postIds: readonly string[]): Promise<ReadonlyMap<string, number>> {
  if (postIds.length === 0) return new Map();
  const rows = await db
    .select({ rootPostId: topicPosts.rootPostId, replies: count() })
    .from(topicPosts)
    .where(
      and(
        inArray(topicPosts.rootPostId, [...postIds]),
        isNull(topicPosts.deletedAt),
        topicPostContentPassedSql()
      )
    )
    .groupBy(topicPosts.rootPostId);
  return new Map(rows.flatMap((row) => (row.rootPostId ? [[row.rootPostId, row.replies]] : [])));
}

/** The posts the app is sent from `rows`, with their likes, reply counts and attachments. */
async function toMobilePosts(
  rows: readonly PostQueryRow[],
  viewerId: string,
  blockedIds: readonly string[],
  locale: string
): Promise<MobileTopicPost[]> {
  const ids = rows.map((row) => row.id);
  const [likeMeta, replyCounts, attachments, names] = await Promise.all([
    getLikeMetaMap(TOPIC_POST_LIKE_TARGET, ids, viewerId),
    countReplies(ids),
    loadMobilePostAttachments(ids),
    openingNames(locale),
  ]);
  const blocked = new Set(blockedIds);
  return rows.flatMap(
    (row) =>
      toMobileTopicPost(toPostRow(row), viewerId, blocked, {
        like: likeMeta.get(row.id),
        replyCount: replyCounts.get(row.id) ?? 0,
        attachments,
        openingNames: names,
      }) ?? []
  );
}

/** SQL: how many likes the post of the outer query has. */
const likeCountSql = sql`(select count(*) from ${likes} where ${likes.targetType} = ${TOPIC_POST_LIKE_TARGET} and ${likes.targetId} = ${topicPosts.id})`;

/**
 * SQL: when the post of the outer query was last replied to. The reply rows
 * are read under an alias, since they are `topic_posts` too.
 */
const latestReplyAtSql = sql`(select max(reply.created_at) from topic_posts reply where reply.root_post_id = ${topicPosts.id} and reply.deleted_at is null)`;

/**
 * The web's three orders (`post-comparators.ts`): newest; most liked, then
 * newest; latest replied to, then newest, a post without replies after
 * every post with one.
 */
function postsOrderBy(sort: MobileTopicPostSort): SQL[] {
  const newest = [desc(topicPosts.createdAt), desc(topicPosts.id)];
  if (sort === 'popular') return [sql`${likeCountSql} desc`, ...newest];
  if (sort === 'active') return [sql`${latestReplyAtSql} desc nulls last`, ...newest];
  return newest;
}

type PageOptions = { page: number; locale: string };

/**
 * Reads one page of the posts `viewerId` may be shown, narrowed by `where`
 * and in `orderBy`. One row past the page says whether there is a next one.
 *
 * A failed read of the viewer's blocks is thrown, not degraded: an answer
 * that could not apply them would show the viewer a member they blocked.
 */
async function readPage(
  viewerId: string,
  { where, orderBy, page, locale }: PageOptions & { where?: SQL; orderBy: SQL[] }
): Promise<MobileTopicPostsPage> {
  const blockedIds = await getBlockedUserIds(viewerId);
  const rows = await selectPosts(viewerId)
    .where(and(where, shownPostSql(viewerId, blockedIds)))
    .orderBy(...orderBy)
    .limit(MOBILE_TOPIC_POSTS_PER_PAGE + 1)
    .offset((page - 1) * MOBILE_TOPIC_POSTS_PER_PAGE);
  return {
    posts: await toMobilePosts(
      rows.slice(0, MOBILE_TOPIC_POSTS_PER_PAGE),
      viewerId,
      blockedIds,
      locale
    ),
    page,
    hasMore: rows.length > MOBILE_TOPIC_POSTS_PER_PAGE,
  };
}

/**
 * The posts of `ids` that `viewerId` may be shown, by id, under the rules of
 * every list here (the viewer's own checked or not). An id that names a
 * reply, another kind of topic's post or a post the viewer may not be shown
 * is absent from the map.
 *
 * `blockedIds` is the caller's own read of the viewer's blocks, so that every
 * part of the answer it builds applies the same ones.
 */
export async function readMobileTopicPostsByIds(
  viewerId: string,
  ids: readonly string[],
  { blockedIds, locale }: { blockedIds: readonly string[]; locale: string }
): Promise<ReadonlyMap<string, MobileTopicPost>> {
  if (ids.length === 0) return new Map();
  const rows = await selectPosts(viewerId).where(
    and(inArray(topicPosts.id, [...ids]), shownPostSql(viewerId, blockedIds))
  );
  const posts = await toMobilePosts(rows, viewerId, blockedIds, locale);
  return new Map(posts.map((post) => [post.id, post]));
}

/** One page of the newest posts under every square and opening. */
export function listRecentMobileTopicPosts(
  viewerId: string,
  options: PageOptions
): Promise<MobileTopicPostsPage> {
  return readPage(viewerId, { orderBy: postsOrderBy('new'), ...options });
}

/**
 * One page of the posts of `topic` in the order `sort`, and whether the
 * viewer may write one now. An opening takes a limited number of posts per
 * member in a period (the web hides its form the same way); a square has no
 * such limit, and the ordinary post limit is only found out by posting.
 */
export async function listMobileTopicPosts(
  viewerId: string,
  topic: MobilePostTopic,
  options: PageOptions & { sort: MobileTopicPostSort }
): Promise<MobileTopicPostsResponse> {
  const [page, limited] = await Promise.all([
    readPage(viewerId, {
      where: and(
        eq(topicPosts.topicType, topic.topicType),
        eq(topicPosts.topicKey, topic.topicKey)
      ),
      orderBy: postsOrderBy(options.sort),
      page: options.page,
      locale: options.locale,
    }),
    topic.kind === 'openings'
      ? isRateLimited(viewerId, createOpeningPostRateLimit(topic.topicKey))
      : false,
  ]);
  return { ...page, canPost: !limited };
}

/**
 * One page of the posts `authorId` wrote, newest first, as their profile
 * lists them to `viewerId`. The caller has already decided that the viewer
 * may be shown the member (`findMobileMemberId`). On the viewer's own
 * profile their posts are there checked or not.
 */
export function listMobileTopicPostsByAuthor(
  viewerId: string,
  authorId: string,
  options: PageOptions
): Promise<MobileTopicPostsPage> {
  return readPage(viewerId, {
    where: eq(topicPosts.userId, authorId),
    orderBy: postsOrderBy('new'),
    ...options,
  });
}

/** SQL: the viewer's like on the post of the outer query. */
function viewerLikeOnPostSql(viewerId: string): SQL {
  return and(
    eq(likes.userId, viewerId),
    eq(likes.targetType, TOPIC_POST_LIKE_TARGET),
    eq(likes.targetId, topicPosts.id)
  ) as SQL;
}

/**
 * One page of the posts the viewer liked, the latest like first. Top-level
 * posts only: a liked reply has no row of its own in the app. The rules are
 * those of every list here, so each row opens: a post the viewer may no
 * longer be shown leaves the list though the like stays.
 */
export function listLikedMobileTopicPosts(
  viewerId: string,
  options: PageOptions
): Promise<MobileTopicPostsPage> {
  const likedAt = db
    .select({ at: likes.createdAt })
    .from(likes)
    .where(viewerLikeOnPostSql(viewerId));
  return readPage(viewerId, {
    where: exists(likedAt),
    orderBy: [sql`(${likedAt}) desc`, desc(topicPosts.id)],
    ...options,
  });
}

/** When the viewer made the latest like {@link listLikedMobileTopicPosts} shows. */
export async function latestLikedTopicPostAt(viewerId: string): Promise<Date | undefined> {
  const blockedIds = await getBlockedUserIds(viewerId);
  const [row] = await db
    .select({ at: likes.createdAt })
    .from(likes)
    .innerJoin(topicPosts, viewerLikeOnPostSql(viewerId))
    .leftJoin(profiles, presentableProfileJoinOn(topicPosts.userId))
    .where(shownPostSql(viewerId, blockedIds))
    .orderBy(desc(likes.createdAt))
    .limit(1);
  return row?.at;
}

/** The post `postId` of `topic` as a row, when `viewerId` may be shown it. */
async function readShownPost(
  viewerId: string,
  topic: MobilePostTopic,
  postId: string
): Promise<{ row: PostQueryRow; blockedIds: string[] } | undefined> {
  // A URL-supplied id: anything but a UUID names no post, and would fail the
  // query instead of finding nothing.
  if (!UUID_RE.test(postId)) return undefined;
  const blockedIds = await getBlockedUserIds(viewerId);
  const [row] = await selectPosts(viewerId)
    .where(
      and(
        eq(topicPosts.id, postId),
        eq(topicPosts.topicType, topic.topicType),
        eq(topicPosts.topicKey, topic.topicKey),
        shownPostSql(viewerId, blockedIds)
      )
    )
    .limit(1);
  return row ? { row, blockedIds } : undefined;
}

/**
 * The page of the post `postId` of `topic` for `viewerId`, or `undefined`
 * for every post they may not be shown, whatever the reason (gone, a reply,
 * another topic's, unchecked, its author blocked, reported by them), so the
 * answer never tells a viewer that a member blocked them.
 */
export async function getMobileTopicPost(
  viewerId: string,
  topic: MobilePostTopic,
  postId: string,
  locale: string
): Promise<MobileTopicPostDetail | undefined> {
  const found = await readShownPost(viewerId, topic, postId);
  if (!found) return undefined;
  const [post] = await toMobilePosts([found.row], viewerId, found.blockedIds, locale);
  if (!post) return undefined;
  const canReply = await canUserReply({
    userId: viewerId,
    postUserId: found.row.userId,
    replyPermission: found.row.replyPermission,
  });
  return { post, canReply };
}

/**
 * Whether the post `postId` of `topic` is one its page would show
 * `viewerId`: what a route that acts on a post (a like, a reply in its
 * thread) asks first, so that it cannot reach a post the app never showed.
 */
export async function isMobileTopicPostShown(
  viewerId: string,
  topic: MobilePostTopic,
  postId: string
): Promise<boolean> {
  return (await readShownPost(viewerId, topic, postId)) !== undefined;
}
