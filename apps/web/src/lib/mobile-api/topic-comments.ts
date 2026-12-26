/**
 * Topic Comments for the App (アプリ向けトピックコメント)
 *
 * The comments of one topic (`topic_posts` of one `topic_type` and
 * `topic_key`) as the app is sent them: the comments under an announcement
 * (`announcement-comments.ts`), and those of every other topic the app comes
 * to show. One read for all of them, so that no topic can be shown under
 * looser rules than another.
 *
 * The app may show only member content that something filters, and every
 * surface that shows another member keeps the same three conditions: it is
 * never open signed out, it applies the viewer's blocks, and each member it
 * names can be reported and blocked from the row itself. A comment is sent
 * only when all of these hold:
 *
 * - **Its current text passed the content check** (`topicPostContentPassedSql`:
 *   the verdict `passed`, recorded for the very text the row now holds). A
 *   comment that was never checked, was flagged, or was edited after its
 *   check (its hash no longer matches) is left out in SQL until the periodic
 *   check passes it. The viewer's own comments are the exception: they are
 *   sent whatever their verdict, marked `checked: false` until it passes, so
 *   a comment written in the app is in the list the moment it is stored.
 *   Its text is the viewer's own, so showing it back to them shows nobody
 *   anything another member wrote; other members' apps still wait for the
 *   check.
 * - **Its author can be named**: another member's comment needs an account,
 *   a public profile with a username, and no suspension. A comment whose
 *   author cannot be named cannot have that author blocked from the row, so
 *   it is not sent rather than sent anonymous; a suspension is how a
 *   moderator takes a member's words out of the app at once.
 * - **The viewer and the author are not in a block relationship**, either way.
 * - **The viewer has no open report on it**: a comment the viewer reported
 *   stays hidden from them until a moderator resolves the report.
 * - **A reply's parent is sent too.** When a parent drops out by any rule
 *   above (or is deleted, or older than the rows read), its whole subtree
 *   goes with it, so the app never draws a reply under a comment it hid.
 *
 * Of a comment's attachments only what `post-attachments.ts` verifies as
 * chess data is sent (a position, a game's moves); images, videos, embeds
 * and every text a member typed beside an attachment pass no content check
 * and stay on the server.
 *
 * Whether the topic itself may be shown to the viewer (an announcement that
 * is public, a chunk that is published) is the caller's to decide before
 * calling: this module knows a topic only as its type and key.
 */
import type {
  MobileTopicComment,
  MobileTopicCommentsResponse,
} from '@blindfold-chess/features/mobile-api';
import { and, count, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import 'server-only';

import { db } from '@/lib/db';
import { type LikeMeta, getLikeMetaMap } from '@/lib/db/like-queries';
import { checkedAvatarUrlOrNull, presentableProfileJoinOn } from '@/lib/db/profile-select';
import { contentReports, profiles, topicPostContentPassedSql, topicPosts } from '@/lib/db/schema';
import { getBlockedUserIds } from '@/lib/moderation/block';
import { TOPIC_POST_LIKE_TARGET } from '@/lib/topic-posts/topic-post-writes';
import { UUID_RE } from '@/lib/validations/uuid';

import { shownThreadsInOrder } from './comment-threads';
import { isNameableMember } from './nameable-member';
import { toMobilePlayer } from './player';
import { type MobilePostAttachmentMap, loadMobilePostAttachments } from './post-attachments';

/**
 * Which thread: the `topic_posts.topic_type` and `topic_key` its comments
 * carry.
 *
 * With `threadRootId` the thread is the replies under one top-level post of
 * that topic instead of the whole topic: a square's or an opening's post has
 * a page of its own, and its replies are that page's comments. The post
 * itself is then not among the comments; a reply straight to it is a
 * top-level comment (`threadId: null`), and a reply further down belongs to
 * the thread of the direct reply it descends from. Nothing is sent unless
 * the post itself may be shown to the viewer.
 */
export type MobileCommentTopic = {
  topicType: string;
  topicKey: string;
  threadRootId?: string;
};

/**
 * How many comments one read takes, newest first. A topic's thread is short,
 * so this is a guard against an unbounded read rather than a page size: past
 * it, the oldest comments drop out, and with them any reply whose parent is
 * no longer among the rows read.
 */
export const MOBILE_COMMENTS_MAX_ROWS = 200;

/** One comment as the query hands it back, before the viewer is applied. */
export type TopicCommentRow = {
  id: string;
  /** `null` once the author's account was deleted. */
  userId: string | null;
  /** The comment this one answers; `null` for a top-level comment. */
  parentId: string | null;
  content: string;
  createdAt: Date;
  updatedAt: Date;
  /** `null` when the profile is private or deleted, or there is none. */
  username: string | null;
  displayName: string | null;
  /** The avatar only when the image check passed the URL the profile holds. */
  checkedAvatarUrl: string | null;
  /** The author's account is suspended. */
  banned: boolean;
  /** The text check passed the current content. */
  textPassed: boolean;
  /** The author marked it as giving the solution away (a puzzle's comments only). */
  isSpoiler: boolean;
};

/** A comment the viewer may be shown, with the top-level comment of its thread. */
export type ShownTopicComment = { row: TopicCommentRow; threadId: string | null };

/**
 * Whether the row may be shown to `viewerId` on its own merits, before its
 * parent is considered. The viewer's own comment ignores the check and the
 * author rules: the app names the viewer from the account it already holds.
 * The check is the query's `WHERE` too; it is asked again here so that a
 * query change that loosens the `WHERE` cannot put an unchecked comment on
 * the wire.
 */
function isShowableOnItsOwn(
  row: TopicCommentRow,
  viewerId: string,
  blocked: ReadonlySet<string>,
  reported: ReadonlySet<string>
): boolean {
  if (reported.has(row.id)) return false;
  if (row.userId === viewerId) return true;
  return row.textPassed && isNameableMember(row, blocked);
}

/**
 * The comments of `rows` that `viewerId` may be shown, in reading order:
 * top-level comments oldest first, each followed by its replies oldest
 * first. The module TSDoc gives the rules.
 *
 * `blockedIds` is everyone in a block relationship with the viewer and
 * `reportedIds` the comments the viewer has an open report on. A reply is
 * kept only when every comment above it, up to the top of its thread, is
 * among `rows` and kept too.
 */
export function shownTopicCommentsInOrder(
  rows: readonly TopicCommentRow[],
  viewerId: string,
  blockedIds: readonly string[],
  reportedIds: readonly string[],
  threadRootId?: string
): ShownTopicComment[] {
  const blocked = new Set(blockedIds);
  const reported = new Set(reportedIds);
  const isShowable = (row: TopicCommentRow) => isShowableOnItsOwn(row, viewerId, blocked, reported);
  if (threadRootId === undefined) return shownThreadsInOrder(rows, isShowable);

  // The replies under one post: nothing when the post itself is not shown,
  // and otherwise the same order with the post taken out, so that a reply
  // straight to it stands where a top-level comment does.
  const root = rows.find((row) => row.id === threadRootId);
  if (!root || root.parentId !== null || !isShowable(root)) return [];
  const replies = rows
    .filter((row) => row.id !== threadRootId)
    .map((row) => (row.parentId === threadRootId ? { ...row, parentId: null } : row));
  return shownThreadsInOrder(replies, isShowable);
}

/**
 * The comment the app is sent, built field by field from an allow-list, as
 * a leaderboard row is (`toMobileLeaderboardEntry`): a row may carry more
 * columns at run time than its type declares, and spreading it would put
 * them on the wire.
 */
export function toMobileTopicComment(
  { row, threadId }: ShownTopicComment,
  viewerId: string,
  like: LikeMeta | undefined,
  attachments: MobilePostAttachmentMap
): MobileTopicComment {
  const self = row.userId === viewerId;
  const attached = attachments.get(row.id);
  return {
    id: row.id,
    threadId,
    body: row.content,
    createdAt: row.createdAt.toISOString(),
    edited: row.updatedAt.getTime() > row.createdAt.getTime(),
    author: self ? null : toMobilePlayer(row),
    self,
    likeCount: like?.likeCount ?? 0,
    liked: like?.likedByMe ?? false,
    checked: row.textPassed,
    ...(attached ? { attachments: attached } : {}),
    ...(row.isSpoiler ? { spoiler: true } : {}),
  };
}

/** SQL: the row is the post `topic.threadRootId` or under it; no condition for a whole topic. */
function withinThread(topic: MobileCommentTopic) {
  if (topic.threadRootId === undefined) return undefined;
  return or(eq(topicPosts.id, topic.threadRootId), eq(topicPosts.rootPostId, topic.threadRootId));
}

/**
 * The ids of the comments of `topic` that `viewerId` has an open report on.
 * Resolved reports do not count: once a moderator dismisses one, the comment
 * comes back for the reporter as for everyone else.
 */
async function readViewerOpenReportIds(
  viewerId: string,
  topic: MobileCommentTopic
): Promise<string[]> {
  const rows = await db
    .select({ targetId: contentReports.targetId })
    .from(contentReports)
    .innerJoin(topicPosts, eq(topicPosts.id, contentReports.targetId))
    .where(
      and(
        eq(contentReports.reporterId, viewerId),
        eq(contentReports.status, 'open'),
        eq(contentReports.targetType, 'topic_post'),
        eq(topicPosts.topicType, topic.topicType),
        eq(topicPosts.topicKey, topic.topicKey),
        withinThread(topic)
      )
    );
  return rows.map((row) => row.targetId);
}

/**
 * The comments of `topic` that `viewerId` may be shown, in reading order.
 *
 * A failed read of the viewer's blocks or open reports is thrown, not
 * degraded, as on the leaderboard: an answer that could not apply them
 * would show the viewer a member they blocked or a comment they reported.
 */
export async function readShownTopicComments(
  viewerId: string,
  topic: MobileCommentTopic
): Promise<ShownTopicComment[]> {
  // A post id from a URL: anything but a UUID names no post, and would fail
  // the query instead of finding nothing.
  if (topic.threadRootId !== undefined && !UUID_RE.test(topic.threadRootId)) return [];
  const [rows, blockedIds, reportedIds] = await Promise.all([
    db
      .select({
        id: topicPosts.id,
        userId: topicPosts.userId,
        parentId: topicPosts.parentId,
        content: topicPosts.content,
        createdAt: topicPosts.createdAt,
        updatedAt: topicPosts.updatedAt,
        username: profiles.username,
        displayName: profiles.displayName,
        checkedAvatarUrl: checkedAvatarUrlOrNull(),
        bannedAt: profiles.bannedAt,
        textPassed: topicPostContentPassedSql(),
        isSpoiler: topicPosts.isSpoiler,
      })
      .from(topicPosts)
      // A private or deleted profile joins as no profile at all, so its
      // names never leave the query.
      .leftJoin(profiles, presentableProfileJoinOn(topicPosts.userId))
      .where(
        and(
          eq(topicPosts.topicType, topic.topicType),
          eq(topicPosts.topicKey, topic.topicKey),
          withinThread(topic),
          isNull(topicPosts.deletedAt),
          or(topicPostContentPassedSql(), eq(topicPosts.userId, viewerId))
        )
      )
      .orderBy(
        // A thread's post first: it is the oldest row, and without it among
        // the rows read none of its replies would be sent.
        ...(topic.threadRootId !== undefined
          ? [sql`${topicPosts.id} = ${topic.threadRootId} desc`]
          : []),
        desc(topicPosts.createdAt),
        desc(topicPosts.id)
      )
      .limit(MOBILE_COMMENTS_MAX_ROWS),
    getBlockedUserIds(viewerId),
    readViewerOpenReportIds(viewerId, topic),
  ]);
  return shownTopicCommentsInOrder(
    rows.map((row) => ({
      id: row.id,
      userId: row.userId,
      parentId: row.parentId,
      content: row.content,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      username: row.username,
      displayName: row.displayName,
      checkedAvatarUrl: row.checkedAvatarUrl,
      banned: row.bannedAt !== null,
      // SQL NULL (no verdict yet) is not a pass.
      textPassed: row.textPassed === true,
      isSpoiler: row.isSpoiler,
    })),
    viewerId,
    blockedIds,
    reportedIds,
    topic.threadRootId
  );
}

/**
 * The comments of `topic` for a signed-in viewer, with their likes and what
 * of their attachments the app may have. The caller has already checked
 * that the topic is one the app shows this viewer.
 */
export async function loadMobileTopicComments(
  viewerId: string,
  topic: MobileCommentTopic
): Promise<MobileTopicCommentsResponse> {
  const shown = await readShownTopicComments(viewerId, topic);
  const ids = shown.map(({ row }) => row.id);
  const [likes, attachments] = await Promise.all([
    getLikeMetaMap(TOPIC_POST_LIKE_TARGET, ids, viewerId),
    loadMobilePostAttachments(ids),
  ]);
  return {
    comments: shown.map((comment) =>
      toMobileTopicComment(comment, viewerId, likes.get(comment.row.id), attachments)
    ),
  };
}

/**
 * How many comments each topic of `topicKeys` shows as its count, replies
 * included: the live ones whose current text passed the check. A topic with
 * none is absent from the map.
 *
 * Counted once for everyone, as a published game's comment count is: counting
 * per viewer would apply each viewer's blocks and reports to every topic of a
 * page. So the number can differ by a few from the comments the viewer is
 * sent.
 */
export async function countMobileTopicComments(
  topicType: string,
  topicKeys: readonly string[]
): Promise<ReadonlyMap<string, number>> {
  if (topicKeys.length === 0) return new Map();
  const rows = await db
    .select({ topicKey: topicPosts.topicKey, comments: count() })
    .from(topicPosts)
    .where(
      and(
        eq(topicPosts.topicType, topicType),
        inArray(topicPosts.topicKey, [...topicKeys]),
        isNull(topicPosts.deletedAt),
        topicPostContentPassedSql()
      )
    )
    .groupBy(topicPosts.topicKey);
  return new Map(rows.map((row) => [row.topicKey, row.comments]));
}

/**
 * Whether the comment `commentId` is one the list of `topic` would send
 * `viewerId`: the same read, so a route that acts on one comment (a like, a
 * reply) cannot reach a comment the app never showed, or tell the viewer
 * that a hidden one exists.
 */
export async function isMobileTopicCommentShown(
  viewerId: string,
  topic: MobileCommentTopic,
  commentId: string
): Promise<boolean> {
  if (!UUID_RE.test(commentId)) return false;
  const shown = await readShownTopicComments(viewerId, topic);
  return shown.some(({ row }) => row.id === commentId);
}
