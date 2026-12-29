import type {
  MobileNotification,
  MobileNotificationGroup,
  MobileNotificationPage,
} from '@blindfold-chess/features/mobile-api';
import { MOBILE_NOTIFICATION_GROUPS } from '@blindfold-chess/features/mobile-api';
import {
  type SQL,
  and,
  count,
  desc,
  eq,
  exists,
  inArray,
  isNotNull,
  isNull,
  ne,
  not,
  or,
  sql,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import 'server-only';

import { CHUNK_EDIT_REQUEST_STATUS_REMOVED } from '@/lib/chunk-edit-requests/constants';
import {
  announcements,
  chunkEditRequestTextPassedSql,
  chunkEditRequests,
  chunks,
  db,
  gameComments,
  games,
  notifications,
  positionEditRequestTextPassedSql,
  positionEditRequests,
  positions,
  profiles,
  topicPosts,
} from '@/lib/db';
import { ANNOUNCEMENT_COMMENT_TOPIC } from '@/lib/db/announcement-comments';
import { publiclyVisibleAnnouncement } from '@/lib/db/announcements-visibility';
import { GAME_COMMENT_LIKE_TARGET } from '@/lib/db/game-comments';
import { GAME_LIKE_TARGET } from '@/lib/db/like-queries';
import { checkedAvatarUrlOrNull, presentableProfileJoinOn } from '@/lib/db/profile-select';
import { MEMBER_JOINED_LIKE_TARGET } from '@/lib/feed-items/member-joined';
import { RANK_UPDATE_LIKE_TARGET } from '@/lib/feed-items/rank-update';
import { getBlockedUserIds } from '@/lib/moderation/block';
import { resolvePagination } from '@/lib/pagination';
import { POSITION_EDIT_REQUEST_STATUS_REMOVED } from '@/lib/position-edit-requests/constants';
import { POSITION_KIND_CONFIG, type PositionKind, isPositionKind } from '@/lib/positions/kind';
import { POSITION_LIKE_TARGET } from '@/lib/positions/like-actions';
import { CHALLENGE_MENU_TYPES } from '@/lib/practice/registry';

import { getMobileAnnouncementTitles } from './announcements';
import { chunkShownToViewerSql } from './chunks';
import { gameCommentShownOnItsOwnSql } from './game-comments';
import { nameableMemberSql } from './nameable-member';
import { offeredProblemsSql } from './offered-problem';
import { toMobilePlayer } from './player';
import { toMobileProblemKind } from './problem-kind';
import { shownToViewerSql } from './shared-games';
import {
  MOBILE_POST_TOPIC_TYPES,
  mobileTopicKindOf,
  topicPostShownOnItsOwnSql,
} from './topic-posts';
import { viewerOpenReportSql } from './viewer-open-report';

/**
 * In-app notifications (サイト内通知) as the app sees them.
 *
 * @description
 * The app lists an allow-list of what the web's notification page lists, in
 * groups the app asks for by name (`?kinds=`, `MOBILE_NOTIFICATION_GROUPS`);
 * a request that names none gets `announcement` alone, which is all an app
 * from before member notifications can draw. A type added to the web later
 * stays off the app until it is added here.
 *
 * - **`announcement`**: an announcement an admin saved with "Show as unread
 *   in members' notifications" on, shown only while it is still public and
 *   published: a members-only announcement has no page in the app, and one
 *   unpublished or deleted since would open onto "not found".
 * - **`member`**: what another member did to the player, and only what the
 *   app can open: a follow and a like on the player's arrival card (both open
 *   the actor's profile), a like on their leaderboard rank-update card (opens
 *   the board), a like on or a reply to their comment under a public
 *   announcement (opens the announcement). A fork, an edit request and the rest lead to pages the app does not have.
 * - **`game`**: what another member did to the player's published game or
 *   to their comment on one: a comment on their game, a reply to or a like
 *   on their comment, and a like on the game itself ({@link gameKinds}).
 *   Each opens the game, at the comment's move for a comment. Without these
 *   a member who comments from the app would never learn of a reply. A
 *   group of its own because an app from before game comments asks for
 *   `member`, and would count rows it cannot draw.
 *
 *   On top of the actor's conditions below, a `game` row is sent only while
 *   what it opens is something the app would show the player: the game by
 *   the rules of its page (`shownToViewerSql`), and the comment and its
 *   parent each on its own merits (`gameCommentShownOnItsOwnSql`). Comments
 *   further up a thread are not looked at, so a reply deep under a comment
 *   the player cannot see can still be notified; it opens the game at that
 *   move, where the reply is not drawn. The rows carry the ids and the move,
 *   never the comment's text or the game's title.
 * - **`chunk`**: what another member did to the player's chunk, to their
 *   comment under one or to their edit request ({@link chunkKinds}): a
 *   comment on the chunk, a reply to or a like on their comment in its
 *   thread, a like on the chunk, an edit request for it, and the acceptance
 *   of a request they sent. Each opens the chunk. A group of its own for the
 *   reason `game` is one.
 *
 *   On top of the actor's conditions below, a `chunk` row is sent only
 *   while the chunk is one the app would show the player
 *   (`chunkShownToViewerSql`), and an edit request's only while the request
 *   is one the app lists to the chunk's author (its text passed the check,
 *   and the author has no open report on its sender). The rows carry the
 *   chunk's slug and title, never a comment's or a request's text.
 *
 * - **`topic`**: what another member did to the player's post under a square
 *   or an opening, or to their reply under one ({@link topicKinds}): a reply
 *   in their post's thread, a reply to their reply, a like on either, and a
 *   new post by a member they follow. Each opens the post at the top of the
 *   thread. A group of its own for the reason `game` is: an app from before
 *   those screens could not open the rows.
 *
 *   A `topic` row is sent only while the post it opens is one the app would
 *   show the player (`topicPostShownOnItsOwnSql`: its text passed the check
 *   unless it is their own, its author can be named and is not blocked, no
 *   open report of theirs), and for a reply only while the reply itself is.
 *   So a followed member's new post reaches the bell once its text has
 *   passed, not before. The rows carry ids, never a post's text.
 *
 * - **`problem`**: what another member did to the player's problem or in the
 *   comments under one ({@link problemKinds}): a like or a comment on the
 *   player's problem, and a reply to or a like on their comment under a
 *   problem. Each opens the problem. A group of its own for the reason `game`
 *   is one.
 *
 *   A `problem` row is sent only while the problem is one the app offers the
 *   player (`offeredProblemsSql`), and, as for `topic`, a row about a comment
 *   only while the comment and the top of its thread are ones the app would
 *   show them, so a reply reaches the bell once its text has passed. The rows
 *   carry the problem's id and title, never a comment's text.
 *
 * - **`problemEditRequest`**: a tag suggestion another member sent for the
 *   player's problem, and the acceptance of one the player sent
 *   ({@link problemEditRequestKinds}). The first opens the problem's
 *   suggestions, the second the problem. A group of its own, not more
 *   `problem` kinds: an app from before the suggestions asks for `problem`
 *   and would count rows it cannot draw.
 *
 *   A row is sent only while the problem is one the app offers the player,
 *   and a suggestion's only while the app lists it to the problem's author
 *   (its reason passed the check or it has none, no moderator removed it,
 *   and the author has no open report on it or on its sender). The rows
 *   carry the problem's id and title, never the suggestion's reason.
 *
 * A member notification shows its actor the way a leaderboard row shows a
 * player, under the same three conditions App Store Guideline 1.2 asks of
 * every place the app shows another member: the actor can be named (a public
 * profile with a username, and no suspension, so a ban takes them out of
 * every player's bell at once), is not in a block relationship with the
 * viewer either way, and is drawn with an avatar only once its check passed.
 * The row's avatar opens the actor's profile, where Report and Block are. A
 * row failing any condition is not sent rather than sent anonymous.
 *
 * `rank_grant` is left out because the app already announces a new rank with
 * its own rank-up sheet, and `achievement_granted` and the AI-review results
 * lead to pages the app does not have.
 *
 * The same predicate ({@link appNotifications}) chooses what is listed,
 * counted and marked read: counting a row the app cannot show would hold the
 * bell's dot lit with nothing to clear it, and marking one read would clear
 * on the web what the player has yet to see there.
 */

const PAGE_SIZE = 20;

/**
 * The groups `param` (the `?kinds=` value) names, or `announcement` alone
 * when it names none the server knows.
 */
export function parseNotificationGroups(param: string | null): MobileNotificationGroup[] {
  const named = new Set((param ?? '').split(',').map((part) => part.trim()));
  const groups = MOBILE_NOTIFICATION_GROUPS.filter((group) => named.has(group));
  return groups.length > 0 ? groups : ['announcement'];
}

/** The `metadata` field `key` as text (`NULL` when absent). */
function metadataText(key: string): SQL<string | null> {
  return sql<string | null>`${notifications.metadata} ->> ${key}`;
}

/** There is a public, published announcement for which `condition` holds. */
function publicAnnouncementWhere(condition: SQL): SQL {
  return exists(
    db
      .select({ one: sql`1` })
      .from(announcements)
      .where(and(condition, publiclyVisibleAnnouncement()))
  );
}

type ChunkNotificationKind = Extract<MobileNotification['kind'], `chunk${string}`>;

/** The app's kind for each notification type on a comment in a chunk's thread. */
const CHUNK_COMMENT_KINDS: Readonly<Record<string, ChunkNotificationKind | undefined>> = {
  new_comment_on_topic: 'chunkComment',
  reply: 'chunkCommentReply',
  like: 'chunkCommentLike',
};

/** The app's kind for each notification type on a comment under a problem. */
const PROBLEM_COMMENT_KINDS: Readonly<
  Record<string, 'problemComment' | 'problemCommentReply' | 'problemCommentLike' | undefined>
> = {
  new_comment_on_topic: 'problemComment',
  reply: 'problemCommentReply',
  like: 'problemCommentLike',
};

/** The app's kind for each notification type on a post under a square or an opening. */
const TOPIC_POST_KINDS: Readonly<
  Record<string, 'postComment' | 'postReply' | 'postLike' | 'followedPost' | undefined>
> = {
  new_comment_on_topic: 'postComment',
  reply: 'postReply',
  like: 'postLike',
  new_post: 'followedPost',
};

/** The app's kind for each notification type on a game comment. */
const GAME_COMMENT_KINDS: Readonly<
  Record<string, 'gameComment' | 'gameCommentReply' | 'gameCommentLike' | undefined>
> = {
  new_comment_on_topic: 'gameComment',
  reply: 'gameCommentReply',
  like: 'gameCommentLike',
};

/**
 * SQL: the row's type is one `kinds` names a kind for. The tables above are
 * read by the queries and by {@link toMobileNotification} alike, so a type
 * added to one is both let through and given its kind.
 */
function typeHasKindIn(kinds: Readonly<Record<string, string | undefined>>): SQL {
  return inArray(notifications.type, Object.keys(kinds));
}

function announcementKind(): SQL {
  return and(
    eq(notifications.type, 'announcement'),
    publicAnnouncementWhere(eq(announcements.id, notifications.targetId))
  ) as SQL;
}

/** A like on, or a reply to, the player's comment under a public announcement. */
function commentKind(): SQL {
  return and(
    inArray(notifications.type, ['like', 'reply']),
    eq(notifications.targetType, 'topic_post'),
    eq(metadataText('topicType'), ANNOUNCEMENT_COMMENT_TOPIC),
    publicAnnouncementWhere(eq(announcements.slug, metadataText('topicKey')))
  ) as SQL;
}

/**
 * The notified comment's row in the `game` kinds' subquery. Aliased so that
 * the subqueries inside it, which read `game_comments` and `profiles` under
 * their own names, cannot be confused with it.
 */
const notifiedComment = alias(gameComments, 'notified_comment');

/**
 * There is a game `gameId` names that `userId` may be shown by the rules of
 * its page. Its own `profiles` join (the game's author) shadows the outer
 * one (the actor's) inside the subquery.
 */
function shownGameWhere(
  userId: string,
  blockedIds: readonly string[],
  gameId: SQL | typeof games.id | typeof notifiedComment.gameId
): SQL {
  return exists(
    db
      .select({ one: sql`1` })
      .from(games)
      .leftJoin(profiles, presentableProfileJoinOn(games.authorId))
      .where(and(eq(games.id, gameId), shownToViewerSql(userId, blockedIds, 'any')))
  );
}

/** There is a comment `commentId` names that `userId` may be shown on its own merits. */
function commentShownOnItsOwnWhere(
  userId: string,
  blockedIds: readonly string[],
  commentId: typeof notifiedComment.id | typeof notifiedComment.parentId
): SQL {
  return exists(
    db
      .select({ one: sql`1` })
      .from(gameComments)
      .leftJoin(profiles, presentableProfileJoinOn(gameComments.authorId))
      .where(and(eq(gameComments.id, commentId), gameCommentShownOnItsOwnSql(userId, blockedIds)))
  );
}

/**
 * A comment on, a reply under or a like on a game comment, while the game
 * and the comment (with its parent) are ones the app would show `userId`.
 */
function gameCommentKind(userId: string, blockedIds: readonly string[]): SQL {
  return and(
    typeHasKindIn(GAME_COMMENT_KINDS),
    eq(notifications.targetType, GAME_COMMENT_LIKE_TARGET),
    exists(
      db
        .select({ one: sql`1` })
        .from(notifiedComment)
        .where(
          and(
            eq(notifiedComment.id, notifications.targetId),
            commentShownOnItsOwnWhere(userId, blockedIds, notifiedComment.id),
            or(
              isNull(notifiedComment.parentId),
              commentShownOnItsOwnWhere(userId, blockedIds, notifiedComment.parentId)
            ),
            shownGameWhere(userId, blockedIds, notifiedComment.gameId)
          )
        )
    )
  ) as SQL;
}

/** A like on the player's published game, while the app would show them the game. */
function gameLikeKind(userId: string, blockedIds: readonly string[]): SQL {
  return and(
    eq(notifications.type, 'like'),
    eq(notifications.targetType, GAME_LIKE_TARGET),
    shownGameWhere(userId, blockedIds, sql`${notifications.targetId}`)
  ) as SQL;
}

function gameKinds(userId: string, blockedIds: readonly string[]): SQL {
  return and(
    nameableMemberSql(notifications.actorId, blockedIds),
    or(gameCommentKind(userId, blockedIds), gameLikeKind(userId, blockedIds))
  ) as SQL;
}

/**
 * SQL: the id of the chunk a `chunk` row is about, `NULL` for any other row:
 * the liked chunk itself, the chunk of an edit request, or the chunk whose
 * thread a comment is in. A comment's chunk is found through the comment's
 * current `topic_key`, not the slug stored in the notification, which a
 * rename of the draft leaves behind.
 */
function notifiedChunkId(): SQL<string | null> {
  return sql<string | null>`case
    when ${notifications.targetType} = 'chunk' then ${notifications.targetId}
    when ${notifications.targetType} = 'chunk_edit_request' then (
      select er.chunk_id from chunk_edit_requests er where er.id = ${notifications.targetId})
    when ${notifications.targetType} = 'topic_post' and ${metadataText('topicType')} = 'chunk' then (
      select c.id from chunks c
      join topic_posts tp on tp.topic_key = c.slug
      where tp.id = ${notifications.targetId} and tp.topic_type = 'chunk')
  end`;
}

/**
 * The row's chunk ({@link notifiedChunkId}) is one `userId` may be shown.
 * Its own `profiles` join (the chunk's author) shadows the outer one (the
 * actor's) inside the subquery.
 */
function shownChunkWhere(userId: string, blockedIds: readonly string[]): SQL {
  return exists(
    db
      .select({ one: sql`1` })
      .from(chunks)
      .leftJoin(profiles, presentableProfileJoinOn(chunks.userId))
      .where(and(eq(chunks.id, notifiedChunkId()), chunkShownToViewerSql(userId, blockedIds)))
  );
}

/**
 * SQL: the top-level post of the thread the notified post is in (the post
 * itself when it is top-level), read under an alias since the subquery
 * around it reads `topic_posts` too.
 */
const notifiedThreadRootSql = sql`(select coalesce(notified.root_post_id, notified.id) from topic_posts notified where notified.id = ${notifications.targetId})`;

/**
 * SQL: the reply a `reply` or `new_comment_on_topic` row is about, from its
 * metadata; `NULL` for anything that is not a UUID, so a malformed row
 * matches no post instead of failing the query.
 */
const notifiedReplyIdSql = sql`(case when ${notifications.metadata} ->> 'replyId' ~* '^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$' then (${notifications.metadata} ->> 'replyId')::uuid end)`;

/** There is a post `postId` names that `userId` may be shown on its own merits, and `condition` holds for it. */
function shownPostWhere(
  userId: string,
  blockedIds: readonly string[],
  postId: SQL,
  condition?: SQL
): SQL {
  return exists(
    db
      .select({ one: sql`1` })
      .from(topicPosts)
      .leftJoin(profiles, presentableProfileJoinOn(topicPosts.userId))
      .where(
        and(eq(topicPosts.id, postId), topicPostShownOnItsOwnSql(userId, blockedIds), condition)
      )
  );
}

/**
 * An edit request sent for the player's chunk, while it is one the app lists
 * to them: its text passed the check, no moderator removed it, and they have
 * no open report on it or on its sender (the sender is the row's actor, whose
 * own conditions `chunkKinds` applies).
 */
function chunkEditRequestSubmittedKind(userId: string): SQL {
  return and(
    eq(notifications.type, 'chunk_edit_request_submitted'),
    eq(notifications.targetType, 'chunk_edit_request'),
    exists(
      db
        .select({ one: sql`1` })
        .from(chunkEditRequests)
        .where(
          and(
            eq(chunkEditRequests.id, notifications.targetId),
            ne(chunkEditRequests.status, CHUNK_EDIT_REQUEST_STATUS_REMOVED),
            chunkEditRequestTextPassedSql(),
            sql`not ${viewerOpenReportSql(userId, 'chunk_edit_request', chunkEditRequests.id)}`,
            sql`not ${viewerOpenReportSql(userId, 'user', chunkEditRequests.proposerId)}`
          )
        )
    )
  ) as SQL;
}

function chunkKinds(userId: string, blockedIds: readonly string[]): SQL {
  return and(
    nameableMemberSql(notifications.actorId, blockedIds),
    shownChunkWhere(userId, blockedIds),
    or(
      and(eq(notifications.type, 'like'), eq(notifications.targetType, 'chunk')),
      and(typeHasKindIn(CHUNK_COMMENT_KINDS), eq(notifications.targetType, 'topic_post')),
      chunkEditRequestSubmittedKind(userId),
      and(
        eq(notifications.type, 'chunk_edit_request_accepted'),
        eq(notifications.targetType, 'chunk_edit_request')
      )
    )
  ) as SQL;
}

/**
 * What happened under a square or an opening, while the post it opens (and
 * the reply it is about) are ones the app would show `userId`.
 */
function topicKinds(userId: string, blockedIds: readonly string[]): SQL {
  const isReplyRow = inArray(notifications.type, ['reply', 'new_comment_on_topic']);
  return and(
    nameableMemberSql(notifications.actorId, blockedIds),
    typeHasKindIn(TOPIC_POST_KINDS),
    eq(notifications.targetType, 'topic_post'),
    inArray(metadataText('topicType'), MOBILE_POST_TOPIC_TYPES),
    shownPostWhere(userId, blockedIds, notifiedThreadRootSql, isNull(topicPosts.parentId)),
    or(not(isReplyRow), shownPostWhere(userId, blockedIds, notifiedReplyIdSql))
  ) as SQL;
}

const PROBLEM_KINDS = Object.keys(POSITION_KIND_CONFIG) as readonly PositionKind[];
const PROBLEM_TOPIC_TYPES = PROBLEM_KINDS.map((kind) => POSITION_KIND_CONFIG[kind].topicType);

/**
 * SQL: the id of the problem a row is about: the target of a like on the
 * problem itself, the problem of a tag suggestion, and for a comment under
 * it the topic key in the metadata.
 * `NULL` for any other row and for a key that is not a UUID, so a malformed
 * row matches no problem instead of failing the query.
 */
function notifiedProblemId(): SQL<string | null> {
  return sql<string | null>`(case
    when ${notifications.targetType} = ${POSITION_LIKE_TARGET} then ${notifications.targetId}
    when ${notifications.targetType} = 'position_edit_request' then (
      select er.position_id from position_edit_requests er where er.id = ${notifications.targetId})
    when ${notifications.targetType} = 'topic_post'
      and ${inArray(metadataText('topicType'), PROBLEM_TOPIC_TYPES)}
      and ${metadataText('topicKey')} ~* '^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$'
    then (${metadataText('topicKey')})::uuid end)`;
}

/**
 * What happened to a problem or in the comments under one, while the problem,
 * the comment and the top of its thread are ones the app would show `userId`.
 * A reply's row targets the top of the thread and names the reply in its
 * metadata; the other two about a comment target the comment itself.
 */
function problemKinds(userId: string, blockedIds: readonly string[]): SQL {
  const commentId = sql`(case when ${notifications.type} = 'reply' then ${notifiedReplyIdSql} else ${notifications.targetId} end)`;
  return and(
    nameableMemberSql(notifications.actorId, blockedIds),
    exists(
      db
        .select({ one: sql`1` })
        .from(positions)
        .where(
          and(
            eq(positions.id, notifiedProblemId()),
            or(
              ...PROBLEM_KINDS.map((kind) =>
                and(
                  or(
                    eq(notifications.targetType, POSITION_LIKE_TARGET),
                    eq(metadataText('topicType'), POSITION_KIND_CONFIG[kind].topicType)
                  ),
                  offeredProblemsSql(kind, userId)
                )
              )
            )
          )
        )
    ),
    or(
      and(eq(notifications.type, 'like'), eq(notifications.targetType, POSITION_LIKE_TARGET)),
      and(
        typeHasKindIn(PROBLEM_COMMENT_KINDS),
        eq(notifications.targetType, 'topic_post'),
        shownPostWhere(userId, blockedIds, notifiedThreadRootSql, isNull(topicPosts.parentId)),
        shownPostWhere(userId, blockedIds, commentId)
      )
    )
  ) as SQL;
}

/**
 * A tag suggestion sent for the player's problem, while it is one the app
 * lists to them: its reason passed the check or it has none, no moderator
 * removed it, and they have no open report on it or on its sender (the
 * sender is the row's actor, whose own conditions
 * {@link problemEditRequestKinds} applies).
 */
function positionEditRequestSubmittedKind(userId: string): SQL {
  return and(
    eq(notifications.type, 'position_edit_request_submitted'),
    exists(
      db
        .select({ one: sql`1` })
        .from(positionEditRequests)
        .where(
          and(
            eq(positionEditRequests.id, notifications.targetId),
            ne(positionEditRequests.status, POSITION_EDIT_REQUEST_STATUS_REMOVED),
            positionEditRequestTextPassedSql(),
            sql`not ${viewerOpenReportSql(userId, 'position_edit_request', positionEditRequests.id)}`,
            sql`not ${viewerOpenReportSql(userId, 'user', positionEditRequests.proposerId)}`
          )
        )
    )
  ) as SQL;
}

/**
 * A tag suggestion for the player's problem and the acceptance of one they
 * sent, while the problem ({@link notifiedProblemId}) is a puzzle or a
 * position-memory problem the app offers `userId`.
 */
function problemEditRequestKinds(userId: string, blockedIds: readonly string[]): SQL {
  return and(
    nameableMemberSql(notifications.actorId, blockedIds),
    eq(notifications.targetType, 'position_edit_request'),
    exists(
      db
        .select({ one: sql`1` })
        .from(positions)
        .where(
          and(
            eq(positions.id, notifiedProblemId()),
            or(...PROBLEM_KINDS.map((kind) => offeredProblemsSql(kind, userId)))
          )
        )
    ),
    or(
      positionEditRequestSubmittedKind(userId),
      eq(notifications.type, 'position_edit_request_accepted')
    )
  ) as SQL;
}

function memberKinds(blockedIds: readonly string[]): SQL {
  return and(
    nameableMemberSql(notifications.actorId, blockedIds),
    or(
      eq(notifications.type, 'follow'),
      and(eq(notifications.type, 'like'), eq(notifications.targetType, MEMBER_JOINED_LIKE_TARGET)),
      and(
        eq(notifications.type, 'like'),
        eq(notifications.targetType, RANK_UPDATE_LIKE_TARGET),
        inArray(metadataText('menuType'), [...CHALLENGE_MENU_TYPES]),
        isNotNull(metadataText('leaderboardKey'))
      ),
      commentKind()
    )
  ) as SQL;
}

/**
 * The rows of `userId` the app shows for `groups`. The query must join the
 * actor's profile with `presentableProfileJoinOn(notifications.actorId)`.
 */
export function appNotifications(
  userId: string,
  groups: readonly MobileNotificationGroup[],
  blockedIds: readonly string[],
  ...conditions: SQL[]
): SQL | undefined {
  return and(
    eq(notifications.userId, userId),
    or(
      groups.includes('announcement') ? announcementKind() : undefined,
      groups.includes('member') ? memberKinds(blockedIds) : undefined,
      groups.includes('game') ? gameKinds(userId, blockedIds) : undefined,
      groups.includes('chunk') ? chunkKinds(userId, blockedIds) : undefined,
      groups.includes('topic') ? topicKinds(userId, blockedIds) : undefined,
      groups.includes('problem') ? problemKinds(userId, blockedIds) : undefined,
      groups.includes('problemEditRequest')
        ? problemEditRequestKinds(userId, blockedIds)
        : undefined
    ),
    ...conditions
  );
}

/** The groups whose rows name another member as their actor. */
const GROUPS_WITH_AN_ACTOR: readonly MobileNotificationGroup[] = [
  'member',
  'game',
  'topic',
  'chunk',
  'problem',
  'problemEditRequest',
];

/** The viewer's blocks, read only when they can change the answer. */
function readBlockedIds(
  userId: string,
  groups: readonly MobileNotificationGroup[]
): Promise<string[]> {
  return groups.some((group) => GROUPS_WITH_AN_ACTOR.includes(group))
    ? getBlockedUserIds(userId)
    : Promise.resolve([]);
}

async function countAppNotifications(where: SQL | undefined): Promise<number> {
  const [row] = await db
    .select({ count: count() })
    .from(notifications)
    .leftJoin(profiles, presentableProfileJoinOn(notifications.actorId))
    .where(where);
  return row?.count ?? 0;
}

/** How many of the app's notifications in `groups` `userId` has not read. */
export async function getMobileUnreadNotificationCount(
  userId: string,
  groups: readonly MobileNotificationGroup[] = ['announcement']
): Promise<number> {
  const blockedIds = await readBlockedIds(userId, groups);
  return countAppNotifications(
    appNotifications(userId, groups, blockedIds, eq(notifications.isRead, false))
  );
}

/** One notification row as the list query reads it. */
export type MobileNotificationRow = {
  id: string;
  type: string;
  targetType: string | null;
  metadata: unknown;
  createdAt: Date;
  isRead: boolean;
  /** The slug of an `announcement` row's announcement. */
  announcementSlug: string | null;
  /** That announcement's title as it was sent, the fallback for its locale's. */
  announcementTitle: string | null;
  /**
   * The notified row's id: the comment of a `game_comment` row, the game of a
   * `game` like, the liked post of a `topic_post` like.
   */
  targetId: string | null;
  /** The game of a `game_comment` row's comment, read from the comment itself. */
  commentGameId: string | null;
  /** The move of a `game_comment` row's comment; `null` also for the game as a whole. */
  commentPly: number | null;
  /** The slug of a `chunk` row's chunk ({@link notifiedChunkId}). */
  chunkSlug: string | null;
  /** That chunk's title. */
  chunkTitle: string | null;
  /** The problem a `problem` row is about ({@link notifiedProblemId}). */
  problemId: string | null;
  problemTitle: string | null;
  /** Its `positions.type`: a like's metadata may not say which kind it is. */
  problemType: string | null;
  /** The top-level post of the thread a `topic_post` row's post is in. */
  postThreadRootId: string | null;
  actorId: string | null;
  actorUsername: string | null;
  actorDisplayName: string | null;
  actorAvatarUrl: string | null;
};

function readString(metadata: unknown, key: string): string | null {
  if (typeof metadata !== 'object' || metadata === null) return null;
  const value = (metadata as Record<string, unknown>)[key];
  return typeof value === 'string' ? value : null;
}

/**
 * The slug of the announcement `row` opens, before its title is looked up:
 * the notified announcement's, or the one a comment row's comment is under.
 */
export function announcementSlugOf(row: MobileNotificationRow): string | null {
  if (row.type === 'announcement') return row.announcementSlug;
  if (row.targetType === 'topic_post') return readString(row.metadata, 'topicKey');
  return null;
}

/**
 * The comment in a topic's thread a `topic_post` row is about, as the field
 * the app is sent, or nothing when there is none to name.
 *
 * A like is on the notified post itself. A reply is in the metadata as
 * `replyId`, while the row's target is the post the reply is under. A new
 * top-level comment has no `replyId`: there the target is the comment. A
 * `reply` without one does not say which comment it was, so none is named
 * rather than the player's own.
 */
function threadCommentOf(row: MobileNotificationRow): { commentId?: string } {
  if (row.targetType !== 'topic_post' || row.type === 'new_post') return {};
  const replyId = row.type === 'like' ? null : readString(row.metadata, 'replyId');
  const commentId = replyId ?? (row.type === 'reply' ? null : row.targetId);
  return commentId === null ? {} : { commentId };
}

/**
 * `row` as the app is sent it, built field by field so that no column the
 * row carries beyond its kind's reaches the wire; `undefined` for a row the
 * query should not have let through (a defence, not a rule: the rules are
 * {@link appNotifications}). `titles` maps a slug to its title in the
 * reader's locale.
 */
export function toMobileNotification(
  row: MobileNotificationRow,
  titles: ReadonlyMap<string, string>
): MobileNotification | undefined {
  const base = { id: row.id, createdAt: row.createdAt.toISOString(), read: row.isRead };
  if (row.type === 'announcement') {
    const slug = row.announcementSlug;
    const title = slug === null ? undefined : (titles.get(slug) ?? row.announcementTitle);
    if (slug === null || !title) return undefined;
    return { ...base, kind: 'announcement', slug, title };
  }
  const actor = toMobilePlayer({
    userId: row.actorId,
    username: row.actorUsername,
    displayName: row.actorDisplayName,
    checkedAvatarUrl: row.actorAvatarUrl,
  });
  if (actor === null) return undefined;
  if (row.type === 'follow') return { ...base, kind: 'follow', actor };
  if (row.type === 'like' && row.targetType === MEMBER_JOINED_LIKE_TARGET) {
    return { ...base, kind: 'joinLike', actor };
  }
  if (row.type === 'like' && row.targetType === RANK_UPDATE_LIKE_TARGET) {
    const menuType = readString(row.metadata, 'menuType');
    const leaderboardKey = readString(row.metadata, 'leaderboardKey');
    if (menuType === null || leaderboardKey === null) return undefined;
    return { ...base, kind: 'rankUpdateLike', actor, module: menuType, leaderboardKey };
  }
  if (row.chunkSlug !== null && row.chunkTitle !== null) {
    const kind = chunkKindOf(row);
    if (kind === undefined) return undefined;
    return {
      ...base,
      kind,
      actor,
      slug: row.chunkSlug,
      title: row.chunkTitle,
      ...threadCommentOf(row),
    };
  }
  if (row.problemId !== null && row.problemTitle !== null && row.problemType !== null) {
    const kind = problemKindOf(row);
    if (kind === undefined || !isPositionKind(row.problemType)) return undefined;
    return {
      ...base,
      kind,
      actor,
      problemType: toMobileProblemKind(row.problemType),
      problemId: row.problemId,
      title: row.problemTitle,
    };
  }
  const postKind = row.targetType === 'topic_post' ? TOPIC_POST_KINDS[row.type] : undefined;
  const topicKind = mobileTopicKindOf(readString(row.metadata, 'topicType') ?? '');
  if (postKind !== undefined && topicKind !== undefined) {
    const topicKey = readString(row.metadata, 'topicKey');
    if (topicKey === null || row.postThreadRootId === null) return undefined;
    // What was done to the post at the top is about the page, not a reply on it.
    const thread = threadCommentOf(row);
    const reply = thread.commentId === row.postThreadRootId ? {} : thread;
    return {
      ...base,
      kind: postKind,
      actor,
      topicKind,
      topicKey,
      postId: row.postThreadRootId,
      ...reply,
    };
  }
  if ((row.type === 'like' || row.type === 'reply') && row.targetType === 'topic_post') {
    const slug = announcementSlugOf(row);
    const title = slug === null ? undefined : titles.get(slug);
    if (slug === null || !title) return undefined;
    return {
      ...base,
      kind: row.type === 'like' ? 'commentLike' : 'commentReply',
      actor,
      slug,
      title,
      ...threadCommentOf(row),
    };
  }
  if (row.targetType === GAME_COMMENT_LIKE_TARGET) {
    const kind = GAME_COMMENT_KINDS[row.type];
    if (kind === undefined || row.targetId === null || row.commentGameId === null) {
      return undefined;
    }
    return {
      ...base,
      kind,
      actor,
      gameId: row.commentGameId,
      commentId: row.targetId,
      ply: row.commentPly,
    };
  }
  if (row.type === 'like' && row.targetType === GAME_LIKE_TARGET && row.targetId !== null) {
    return { ...base, kind: 'gameLike', actor, gameId: row.targetId };
  }
  return undefined;
}

/** The app's kind of a row that carries a chunk, or `undefined` for one it has none for. */
function chunkKindOf(row: MobileNotificationRow): ChunkNotificationKind | undefined {
  if (row.targetType === 'topic_post') return CHUNK_COMMENT_KINDS[row.type];
  if (row.targetType === 'chunk') return row.type === 'like' ? 'chunkLike' : undefined;
  if (row.targetType !== 'chunk_edit_request') return undefined;
  if (row.type === 'chunk_edit_request_submitted') return 'chunkEditRequest';
  if (row.type === 'chunk_edit_request_accepted') return 'chunkEditRequestAccepted';
  return undefined;
}

function problemKindOf(row: Pick<MobileNotificationRow, 'type' | 'targetType'>) {
  if (row.targetType === 'topic_post') return PROBLEM_COMMENT_KINDS[row.type];
  if (row.targetType === 'position_edit_request') {
    if (row.type === 'position_edit_request_submitted') return 'positionEditRequest';
    if (row.type === 'position_edit_request_accepted') return 'positionEditRequestAccepted';
    return undefined;
  }
  return row.targetType === POSITION_LIKE_TARGET && row.type === 'like' ? 'problemLike' : undefined;
}

/**
 * One page of the app's notifications in `groups`, newest first, each
 * announcement titled in `locale` where it has that translation (the
 * announcement list's rule), else with the title it was sent under.
 *
 * A failed read of the viewer's blocks is thrown, not degraded, as on the
 * leaderboard: an answer that could not apply them would name a member the
 * viewer blocked.
 */
export async function listMobileNotifications(
  userId: string,
  locale: string,
  page: number,
  groups: readonly MobileNotificationGroup[] = ['announcement']
): Promise<MobileNotificationPage> {
  const blockedIds = await readBlockedIds(userId, groups);
  const where = appNotifications(userId, groups, blockedIds);
  const [total, unreadCount] = await Promise.all([
    countAppNotifications(where),
    countAppNotifications(
      appNotifications(userId, groups, blockedIds, eq(notifications.isRead, false))
    ),
  ]);
  const { currentPage, totalPages, offset } = resolvePagination(page, total, PAGE_SIZE);
  const rows: MobileNotificationRow[] = await db
    .select({
      id: notifications.id,
      type: notifications.type,
      targetType: notifications.targetType,
      metadata: notifications.metadata,
      createdAt: notifications.createdAt,
      isRead: notifications.isRead,
      announcementSlug: sql<
        string | null
      >`case when ${notifications.type} = 'announcement' then (select a.slug from announcements a where a.id = ${notifications.targetId}) end`,
      announcementTitle: sql<
        string | null
      >`case when ${notifications.type} = 'announcement' then (select a.title from announcements a where a.id = ${notifications.targetId}) end`,
      targetId: notifications.targetId,
      commentGameId: sql<
        string | null
      >`case when ${notifications.targetType} = ${GAME_COMMENT_LIKE_TARGET} then (select gc.game_id from game_comments gc where gc.id = ${notifications.targetId}) end`,
      commentPly: sql<
        number | null
      >`case when ${notifications.targetType} = ${GAME_COMMENT_LIKE_TARGET} then (select gc.ply from game_comments gc where gc.id = ${notifications.targetId}) end`,
      chunkSlug: sql<
        string | null
      >`(select c.slug from chunks c where c.id = ${notifiedChunkId()})`,
      chunkTitle: sql<
        string | null
      >`(select c.title from chunks c where c.id = ${notifiedChunkId()})`,
      problemId: positions.id,
      problemTitle: positions.title,
      problemType: positions.type,
      postThreadRootId: sql<
        string | null
      >`case when ${notifications.targetType} = 'topic_post' then ${notifiedThreadRootSql} end`,
      actorId: profiles.id,
      actorUsername: profiles.username,
      actorDisplayName: profiles.displayName,
      actorAvatarUrl: checkedAvatarUrlOrNull(),
    })
    .from(notifications)
    .leftJoin(profiles, presentableProfileJoinOn(notifications.actorId))
    .leftJoin(positions, eq(positions.id, notifiedProblemId()))
    .where(where)
    .orderBy(desc(notifications.createdAt), desc(notifications.id))
    .limit(PAGE_SIZE)
    .offset(offset);
  const slugs = [
    ...new Set(rows.map(announcementSlugOf).filter((slug): slug is string => slug !== null)),
  ];
  const titles = await getMobileAnnouncementTitles(slugs, locale);
  const items = rows.flatMap((row) => toMobileNotification(row, titles) ?? []);
  return { items, page: currentPage, totalPages: Math.max(1, totalPages), unreadCount };
}

/** What a mark-read request names. */
export type MobileNotificationReadTarget = { slug: string } | { id: string } | 'all';

/**
 * Marks read `userId`'s notifications named by `which`, among the ones the
 * app shows for `groups`:
 *
 * - `{ slug }`: the notifications of the announcement `slug` (any of its
 *   locale variants). The app sends it when the announcement is opened,
 *   from a notification or from the announcement list alike, so a notice
 *   already read through home does not wait in the bell.
 * - `{ id }`: the one notification, which the app sends when a member
 *   notification is opened.
 * - `'all'`: every notification the app shows for `groups`.
 */
export async function markMobileNotificationsRead(
  userId: string,
  which: MobileNotificationReadTarget,
  groups: readonly MobileNotificationGroup[] = ['announcement']
): Promise<void> {
  const blockedIds = await readBlockedIds(userId, groups);
  const named =
    which === 'all'
      ? undefined
      : 'id' in which
        ? eq(notifications.id, which.id)
        : and(
            eq(notifications.type, 'announcement'),
            inArray(
              notifications.targetId,
              db
                .select({ id: announcements.id })
                .from(announcements)
                .where(eq(announcements.slug, which.slug))
            )
          );
  // UPDATE cannot join, so the shown rows are chosen by id in a subquery
  // that joins the actor's profile the way the list does.
  const shown = db
    .select({ id: notifications.id })
    .from(notifications)
    .leftJoin(profiles, presentableProfileJoinOn(notifications.actorId))
    .where(
      appNotifications(
        userId,
        groups,
        blockedIds,
        eq(notifications.isRead, false),
        ...(named ? [named] : [])
      )
    );
  await db
    .update(notifications)
    .set({ isRead: true })
    .where(and(eq(notifications.userId, userId), inArray(notifications.id, shown)));
}
