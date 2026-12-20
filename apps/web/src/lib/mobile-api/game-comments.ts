/**
 * Game Comments for the App (アプリ向け対局コメント)
 *
 * The comments on a published game as the app is sent them
 * (`GET /api/mobile/v1/games/shared/[id]/comments`), and the same judgement
 * for the routes that act on one comment (a like). Like the comments under
 * an announcement, this is text a member wrote, shown to other members, so
 * it keeps the rules of every place the app shows another member: never
 * open signed out (the routes), the viewer's blocks applied, and each
 * member it names reportable and blockable from the row itself. A comment
 * is sent only when all of these hold:
 *
 * - **(a) Its current text passed the text check**
 *   (`gameCommentTextPassedSql`: the verdict `passed`, recorded for the very
 *   body the row now holds). A comment never checked, flagged, or edited
 *   since its check is not sent to anyone else until the check passes it.
 * - **(b) Its author can be named**: an account, a public profile with a
 *   username, and no suspension. A comment whose author cannot be named
 *   cannot have that author blocked from the row, so it is not sent rather
 *   than sent anonymous; a suspension is how a moderator takes a member's
 *   words out of the app at once. A comment whose author deleted their
 *   account is therefore never sent.
 * - **(c) The viewer and the author are not in a block relationship**,
 *   either way.
 * - **(d) The viewer has no open report on it**: a comment the viewer
 *   reported stays hidden from them until a moderator resolves the report.
 * - **(e) A reply's parent is sent too.** When a parent drops out by any
 *   rule here (or is deleted, or is past the rows read), its whole subtree
 *   goes with it, so the app never draws a reply under a comment it hid.
 * - **(f) The game itself may be shown to the viewer**, by the rules of a
 *   published game's page (`isMobileSharedGameShown`); otherwise the whole
 *   answer is "not found", as the game's page is.
 *
 * These are the announcement comments' five rules (`announcement-comments.ts`)
 * with (f) added. A deleted comment is not sent as a tombstone, unlike on
 * the web, which keeps one so that live replies stay anchored: the app's
 * rule is not to draw a reply under a comment it hid, and a deleted comment
 * is one more hidden comment.
 *
 * @design The viewer's own comment is sent before its check
 * The viewer's own comment is exempt from (a), and from (b) and (c), which
 * are about naming another member: it is sent with `self: true`, no
 * `author`, and `checked` its real verdict, so the app labels it as waiting
 * for the check. Others see it once the check passes it, which normally
 * takes seconds: a write judges its comment right after it is answered, and
 * only when that fails (an error, a timeout, a spent daily budget) does the
 * comment wait for the periodic check, up to ten minutes. Hiding it until
 * then would make a comment the member has just written look as if sending
 * it failed. Announcement comments do hide the viewer's own until checked,
 * but the app cannot write those; a published game's own unchecked title is
 * treated the same way as here.
 *
 * @design Filtered in SQL, and again on the row
 * (a)–(d) are the `WHERE` of the read ({@link gameCommentShownOnItsOwnSql}),
 * so the rows read are rows the viewer may see and the read's limit counts
 * only those. Each row also carries the facts the rules read, and
 * {@link shownGameCommentsInOrder} applies the same rules again before (e),
 * so a query change that loosens the `WHERE` cannot put a comment on the
 * wire.
 */
import type {
  MobileGameComment,
  MobileGameCommentsResponse,
} from '@blindfold-chess/features/mobile-api';
import { type SQL, and, asc, eq, isNotNull, isNull, not, notInArray, or, sql } from 'drizzle-orm';
import 'server-only';

import { db } from '@/lib/db';
import { GAME_COMMENT_LIKE_TARGET } from '@/lib/db/game-comments';
import { type LikeMeta, getLikeMetaMap } from '@/lib/db/like-queries';
import { checkedAvatarUrlOrNull, presentableProfileJoinOn } from '@/lib/db/profile-select';
import { contentReports, gameCommentTextPassedSql, gameComments, profiles } from '@/lib/db/schema';
import { getBlockedUserIds } from '@/lib/moderation/block';
import { UUID_RE } from '@/lib/validations/uuid';

import { isMobileSharedGameShown } from './shared-games';

/**
 * How many comments one read takes, oldest first. Comments on one game are
 * few, so this is a guard against an unbounded read rather than a page
 * size: past it, the newest comments are not sent (nor can they be liked
 * from the app), and with them any reply whose parent is no longer among
 * the rows read. Oldest first so that a thread's start, which the replies
 * hang from, is what is kept.
 */
export const MOBILE_GAME_COMMENTS_MAX_ROWS = 500;

/** One comment as the query hands it back, before the viewer is applied. */
export type GameCommentRow = {
  id: string;
  /** `null` once the author's account was deleted. */
  authorId: string | null;
  /** The comment this one answers; `null` for a top-level comment. */
  parentId: string | null;
  /** The move it is about; `null` for the game as a whole. A reply has its parent's. */
  ply: number | null;
  body: string;
  createdAt: Date;
  updatedAt: Date;
  /** `null` when the profile is private or deleted, or there is none. */
  username: string | null;
  displayName: string | null;
  /** The avatar only when the image check passed the URL the profile holds. */
  checkedAvatarUrl: string | null;
  /** The author's account is suspended. */
  banned: boolean;
  /** The text check passed the current body (rule (a)). */
  textPassed: boolean;
  /** The viewer has an open report on this comment (rule (d)). */
  reportedByViewer: boolean;
};

/** A comment the viewer may be shown, with the top-level comment of its thread. */
export type ShownGameComment = { row: GameCommentRow; threadId: string | null };

/**
 * Whether the row may be shown to `viewerId` on its own merits, before its
 * parent is considered: rules (a)–(d), with the viewer's own comment exempt
 * from all but (d).
 */
function isShowableOnItsOwn(
  row: GameCommentRow,
  viewerId: string,
  blocked: ReadonlySet<string>
): boolean {
  if (row.reportedByViewer) return false;
  if (row.authorId === viewerId) return true;
  return (
    row.textPassed &&
    row.authorId !== null &&
    row.username !== null &&
    !row.banned &&
    !blocked.has(row.authorId)
  );
}

function byCreatedAtThenId(a: GameCommentRow, b: GameCommentRow): number {
  const diff = a.createdAt.getTime() - b.createdAt.getTime();
  if (diff !== 0) return diff;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * The comments of `rows` that `viewerId` may be shown (the module TSDoc's
 * rules (a)–(e); (f) is the caller's), in reading order: top-level comments
 * oldest first, each followed by every reply in its thread oldest first.
 * A reply is kept only when every comment above it, up to the top of its
 * thread, is among `rows` and kept too. `blockedIds` is everyone in a block
 * relationship with the viewer.
 *
 * `game_comments` stores no thread root, so it is found by walking up the
 * parents among `rows`; a kept reply's whole chain is among them.
 */
export function shownGameCommentsInOrder(
  rows: readonly GameCommentRow[],
  viewerId: string,
  blockedIds: readonly string[]
): ShownGameComment[] {
  const blocked = new Set(blockedIds);
  const byId = new Map(rows.map((row) => [row.id, row]));
  const decided = new Map<string, boolean>();
  const roots = new Map<string, string>();

  const isShown = (row: GameCommentRow, visiting: Set<string>): boolean => {
    const known = decided.get(row.id);
    if (known !== undefined) return known;
    // A parent chain that loops back is not a thread; drop it rather than recurse forever.
    if (visiting.has(row.id)) return false;
    visiting.add(row.id);
    let shown = isShowableOnItsOwn(row, viewerId, blocked);
    if (shown && row.parentId === null) {
      roots.set(row.id, row.id);
    } else if (shown && row.parentId !== null) {
      const parent = byId.get(row.parentId);
      shown = parent !== undefined && isShown(parent, visiting);
      const root = shown && parent ? roots.get(parent.id) : undefined;
      if (root !== undefined) roots.set(row.id, root);
    }
    decided.set(row.id, shown);
    return shown;
  };

  const shown = rows.filter((row) => isShown(row, new Set()));
  const topLevel = shown.filter((row) => row.parentId === null).sort(byCreatedAtThenId);
  const repliesByThread = new Map<string, GameCommentRow[]>();
  for (const row of shown) {
    if (row.parentId === null) continue;
    const threadId = roots.get(row.id);
    if (threadId === undefined) continue;
    const replies = repliesByThread.get(threadId);
    if (replies) replies.push(row);
    else repliesByThread.set(threadId, [row]);
  }

  return topLevel.flatMap((top) => [
    { row: top, threadId: null },
    ...(repliesByThread.get(top.id) ?? [])
      .sort(byCreatedAtThenId)
      .map((reply) => ({ row: reply, threadId: top.id })),
  ]);
}

/**
 * The comment the app is sent, built field by field from an allow-list as a
 * leaderboard row is: a row may carry more columns at run time than its
 * type declares, and spreading it would put them on the wire.
 */
export function toMobileGameComment(
  { row, threadId }: ShownGameComment,
  viewerId: string,
  like: LikeMeta | undefined
): MobileGameComment {
  const self = row.authorId === viewerId;
  return {
    id: row.id,
    ply: row.ply,
    parentId: row.parentId,
    threadId,
    body: row.body,
    createdAt: row.createdAt.toISOString(),
    edited: row.updatedAt.getTime() > row.createdAt.getTime(),
    likeCount: like?.likeCount ?? 0,
    liked: like?.likedByMe ?? false,
    author:
      self || row.authorId === null || row.username === null
        ? null
        : {
            userId: row.authorId,
            username: row.username,
            displayName: row.displayName,
            avatarUrl: row.checkedAvatarUrl,
          },
    self,
    checked: row.textPassed,
  };
}

/**
 * SQL: the viewer has an open report on the comment (rule (d)). Resolved
 * reports do not count: once a moderator dismisses one, the comment comes
 * back for the reporter as for everyone else.
 */
function viewerOpenReportSql(viewerId: string): SQL<boolean> {
  return sql<boolean>`exists (select 1 from ${contentReports} where ${and(
    eq(contentReports.reporterId, viewerId),
    eq(contentReports.status, 'open'),
    eq(contentReports.targetType, 'game_comment'),
    eq(contentReports.targetId, gameComments.id)
  )})`;
}

/**
 * SQL: a live comment `viewerId` may be shown on its own merits, rules
 * (a)–(d) of the module TSDoc (the parent and the game are not looked at).
 * Needs `profiles` left-joined on `presentableProfileJoinOn(gameComments.authorId)`,
 * so that a private or deleted profile joins as no profile and fails (b)
 * through its missing username. The notifications use it too, so that a
 * notification about a comment the app would hide is not sent.
 */
export function gameCommentShownOnItsOwnSql(viewerId: string, blockedIds: readonly string[]): SQL {
  return and(
    isNull(gameComments.deletedAt),
    not(viewerOpenReportSql(viewerId)),
    or(
      eq(gameComments.authorId, viewerId),
      and(
        gameCommentTextPassedSql(),
        isNotNull(gameComments.authorId),
        isNotNull(profiles.username),
        isNull(profiles.bannedAt),
        blockedIds.length > 0 ? notInArray(gameComments.authorId, [...blockedIds]) : undefined
      )
    )
  ) as SQL;
}

/**
 * The comments on the game `gameId` that `viewerId` may be shown, in reading
 * order, or `undefined` when the game itself may not be shown to them (rule
 * (f)) or `gameId` is not a UUID.
 *
 * A failed read of the viewer's blocks is thrown, not degraded, as on the
 * leaderboard: an answer that could not apply them would show the viewer a
 * member they blocked.
 */
export async function readShownGameComments(
  viewerId: string,
  gameId: string
): Promise<ShownGameComment[] | undefined> {
  if (!UUID_RE.test(gameId)) return undefined;
  const blockedIds = await getBlockedUserIds(viewerId);
  const [gameShown, rows] = await Promise.all([
    isMobileSharedGameShown(viewerId, gameId, blockedIds),
    db
      .select({
        id: gameComments.id,
        authorId: gameComments.authorId,
        parentId: gameComments.parentId,
        ply: gameComments.ply,
        body: gameComments.body,
        createdAt: gameComments.createdAt,
        updatedAt: gameComments.updatedAt,
        username: profiles.username,
        displayName: profiles.displayName,
        checkedAvatarUrl: checkedAvatarUrlOrNull(),
        bannedAt: profiles.bannedAt,
        textPassed: gameCommentTextPassedSql(),
        reportedByViewer: viewerOpenReportSql(viewerId),
      })
      .from(gameComments)
      .leftJoin(profiles, presentableProfileJoinOn(gameComments.authorId))
      .where(
        and(eq(gameComments.gameId, gameId), gameCommentShownOnItsOwnSql(viewerId, blockedIds))
      )
      .orderBy(asc(gameComments.createdAt), asc(gameComments.id))
      .limit(MOBILE_GAME_COMMENTS_MAX_ROWS),
  ]);
  if (!gameShown) return undefined;
  return shownGameCommentsInOrder(
    rows.map((row) => ({
      id: row.id,
      authorId: row.authorId,
      parentId: row.parentId,
      ply: row.ply,
      body: row.body,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      username: row.username,
      displayName: row.displayName,
      checkedAvatarUrl: row.checkedAvatarUrl,
      banned: row.bannedAt !== null,
      // SQL NULL (no verdict yet) is not a pass.
      textPassed: row.textPassed === true,
      reportedByViewer: row.reportedByViewer === true,
    })),
    viewerId,
    blockedIds
  );
}

/**
 * The comments on the game `gameId` for a signed-in viewer, with their likes,
 * or `undefined` when the game may not be shown to them, whatever the reason,
 * so the answer never tells a viewer that a member blocked them.
 */
export async function loadMobileGameComments(
  viewerId: string,
  gameId: string
): Promise<MobileGameCommentsResponse | undefined> {
  const shown = await readShownGameComments(viewerId, gameId);
  if (shown === undefined) return undefined;
  const likes = await getLikeMetaMap(
    GAME_COMMENT_LIKE_TARGET,
    shown.map(({ row }) => row.id),
    viewerId
  );
  return {
    comments: shown.map((comment) =>
      toMobileGameComment(comment, viewerId, likes.get(comment.row.id))
    ),
  };
}

/**
 * Whether the comment `commentId` on the game `gameId` is one the comment
 * list would send `viewerId`: the same read, so a route that acts on one
 * comment (a like) cannot reach a comment the app never showed, or tell the
 * viewer that a hidden one exists.
 */
export async function isMobileGameCommentShown(
  viewerId: string,
  gameId: string,
  commentId: string
): Promise<boolean> {
  if (!UUID_RE.test(commentId)) return false;
  const shown = await readShownGameComments(viewerId, gameId);
  return shown?.some(({ row }) => row.id === commentId) ?? false;
}
