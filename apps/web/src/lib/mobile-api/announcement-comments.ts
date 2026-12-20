/**
 * Announcement Comments for the App (アプリ向けお知らせコメント)
 *
 * The comment thread under an announcement as the app is sent it: the third
 * place, after the challenge leaderboards and the authors of featured
 * problems, where the app shows another member, and the first where it
 * shows text a member wrote.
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
 *   sent whatever their verdict, so a comment written in the app is in the
 *   list the moment it is stored. Its text is the viewer's own, so showing
 *   it back to them shows nobody anything another member wrote; other
 *   members' apps still wait for the check.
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
 * Only the text leaves the server. Attachments (images, PGN, FEN, video,
 * embeds) pass no content check, so none of them is sent.
 */
import type {
  MobileAnnouncementComment,
  MobileAnnouncementCommentsResponse,
} from '@blindfold-chess/features/mobile-api';
import { and, desc, eq, isNull, or } from 'drizzle-orm';
import 'server-only';

import { db } from '@/lib/db';
import { ANNOUNCEMENT_COMMENT_TOPIC } from '@/lib/db/announcement-comments';
import { checkedAvatarUrlOrNull, presentableProfileJoinOn } from '@/lib/db/profile-select';
import { contentReports, profiles, topicPostContentPassedSql, topicPosts } from '@/lib/db/schema';
import { getBlockedUserIds } from '@/lib/moderation/block';

/**
 * How many comments one read takes, newest first. An announcement's thread
 * is short, so this is a guard against an unbounded read rather than a page
 * size: past it, the oldest comments drop out, and with them any reply whose
 * parent is no longer among the rows read.
 */
export const MOBILE_COMMENTS_MAX_ROWS = 200;

/** One comment as the query hands it back, before the viewer is applied. */
export type AnnouncementCommentRow = {
  id: string;
  /** `null` once the author's account was deleted. */
  userId: string | null;
  /** The comment this one answers; `null` for a top-level comment. */
  parentId: string | null;
  /** The top-level comment of the thread; `null` for a top-level comment. */
  rootPostId: string | null;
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
};

/**
 * Whether the row may be shown to `viewerId` on its own merits, before its
 * parent is considered. The viewer's own comment ignores the author rules:
 * the app names the viewer from the account it already holds.
 */
function isShowableOnItsOwn(
  row: AnnouncementCommentRow,
  viewerId: string,
  blocked: ReadonlySet<string>,
  reported: ReadonlySet<string>
): boolean {
  if (reported.has(row.id)) return false;
  if (row.userId === viewerId) return true;
  return row.userId !== null && row.username !== null && !row.banned && !blocked.has(row.userId);
}

function byCreatedAtThenId(a: AnnouncementCommentRow, b: AnnouncementCommentRow): number {
  const diff = a.createdAt.getTime() - b.createdAt.getTime();
  if (diff !== 0) return diff;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Built field by field from an allow-list, as a leaderboard row is
 * (`toMobileLeaderboardEntry`): a row may carry more columns at run time
 * than its type declares, and spreading it would put them on the wire.
 */
function toWire(row: AnnouncementCommentRow, viewerId: string): MobileAnnouncementComment {
  const self = row.userId === viewerId;
  return {
    id: row.id,
    threadId: row.rootPostId ?? row.parentId,
    body: row.content,
    createdAt: row.createdAt.toISOString(),
    edited: row.updatedAt.getTime() > row.createdAt.getTime(),
    author:
      self || row.userId === null || row.username === null
        ? null
        : {
            userId: row.userId,
            username: row.username,
            displayName: row.displayName,
            avatarUrl: row.checkedAvatarUrl,
          },
    self,
  };
}

/**
 * The comments of `rows` that `viewerId` may be shown, in reading order:
 * top-level comments oldest first, each followed by its replies oldest
 * first. The module TSDoc gives the rules; the text check is applied by the
 * query, so every row here has already passed it or is the viewer's own.
 *
 * `blockedIds` is everyone in a block relationship with the viewer and
 * `reportedIds` the comments the viewer has an open report on. A reply is
 * kept only when every comment above it, up to the top of its thread, is
 * among `rows` and kept too.
 */
export function toMobileAnnouncementComments(
  rows: readonly AnnouncementCommentRow[],
  viewerId: string,
  blockedIds: readonly string[],
  reportedIds: readonly string[]
): MobileAnnouncementComment[] {
  const blocked = new Set(blockedIds);
  const reported = new Set(reportedIds);
  const byId = new Map(rows.map((row) => [row.id, row]));
  const decided = new Map<string, boolean>();

  const isShown = (row: AnnouncementCommentRow, visiting: Set<string>): boolean => {
    const known = decided.get(row.id);
    if (known !== undefined) return known;
    // A parent chain that loops back is not a thread; drop it rather than recurse forever.
    if (visiting.has(row.id)) return false;
    visiting.add(row.id);
    let shown = isShowableOnItsOwn(row, viewerId, blocked, reported);
    if (shown && row.parentId !== null) {
      const parent = byId.get(row.parentId);
      shown = parent !== undefined && isShown(parent, visiting);
    }
    decided.set(row.id, shown);
    return shown;
  };

  const shown = rows.filter((row) => isShown(row, new Set()));
  const topLevel = shown.filter((row) => row.parentId === null).sort(byCreatedAtThenId);
  const repliesByThread = new Map<string, AnnouncementCommentRow[]>();
  for (const row of shown) {
    if (row.parentId === null) continue;
    const threadId = row.rootPostId ?? row.parentId;
    const replies = repliesByThread.get(threadId);
    if (replies) replies.push(row);
    else repliesByThread.set(threadId, [row]);
  }

  return topLevel.flatMap((top) => [
    toWire(top, viewerId),
    ...(repliesByThread.get(top.id) ?? [])
      .sort(byCreatedAtThenId)
      .map((reply) => toWire(reply, viewerId)),
  ]);
}

/**
 * The ids of the comments under `slug` that `viewerId` has an open report on.
 * Resolved reports do not count: once a moderator dismisses one, the comment
 * comes back for the reporter as for everyone else.
 */
async function readViewerOpenReportIds(viewerId: string, slug: string): Promise<string[]> {
  const rows = await db
    .select({ targetId: contentReports.targetId })
    .from(contentReports)
    .innerJoin(topicPosts, eq(topicPosts.id, contentReports.targetId))
    .where(
      and(
        eq(contentReports.reporterId, viewerId),
        eq(contentReports.status, 'open'),
        eq(contentReports.targetType, 'topic_post'),
        eq(topicPosts.topicType, ANNOUNCEMENT_COMMENT_TOPIC),
        eq(topicPosts.topicKey, slug)
      )
    );
  return rows.map((row) => row.targetId);
}

/**
 * The comments under the announcement `slug` for a signed-in viewer
 * (`GET /api/mobile/v1/announcements/[slug]/comments`). The caller has
 * already checked that the slug is an announcement the app shows.
 *
 * A failed read of the viewer's blocks or open reports is thrown, not
 * degraded, as on the leaderboard: an answer that could not apply them
 * would show the viewer a member they blocked or a comment they reported.
 */
export async function loadMobileAnnouncementComments(
  viewerId: string,
  slug: string
): Promise<MobileAnnouncementCommentsResponse> {
  const [rows, blockedIds, reportedIds] = await Promise.all([
    db
      .select({
        id: topicPosts.id,
        userId: topicPosts.userId,
        parentId: topicPosts.parentId,
        rootPostId: topicPosts.rootPostId,
        content: topicPosts.content,
        createdAt: topicPosts.createdAt,
        updatedAt: topicPosts.updatedAt,
        username: profiles.username,
        displayName: profiles.displayName,
        checkedAvatarUrl: checkedAvatarUrlOrNull(),
        bannedAt: profiles.bannedAt,
      })
      .from(topicPosts)
      // A private or deleted profile joins as no profile at all, so its
      // names never leave the query.
      .leftJoin(profiles, presentableProfileJoinOn(topicPosts.userId))
      .where(
        and(
          eq(topicPosts.topicType, ANNOUNCEMENT_COMMENT_TOPIC),
          eq(topicPosts.topicKey, slug),
          isNull(topicPosts.deletedAt),
          or(topicPostContentPassedSql(), eq(topicPosts.userId, viewerId))
        )
      )
      .orderBy(desc(topicPosts.createdAt), desc(topicPosts.id))
      .limit(MOBILE_COMMENTS_MAX_ROWS),
    getBlockedUserIds(viewerId),
    readViewerOpenReportIds(viewerId, slug),
  ]);
  return {
    comments: toMobileAnnouncementComments(
      rows.map((row) => ({
        id: row.id,
        userId: row.userId,
        parentId: row.parentId,
        rootPostId: row.rootPostId,
        content: row.content,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        username: row.username,
        displayName: row.displayName,
        checkedAvatarUrl: row.checkedAvatarUrl,
        banned: row.bannedAt !== null,
      })),
      viewerId,
      blockedIds,
      reportedIds
    ),
  };
}
