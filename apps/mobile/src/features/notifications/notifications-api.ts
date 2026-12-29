import { isNonNegativeInteger } from "@blindfold-chess/features/common";
import {
  MOBILE_TOPIC_KINDS,
  isMobileProblemKind,
} from "@blindfold-chess/features/mobile-api";
import type {
  MobileNotification,
  MobileNotificationGroup,
  MobileNotificationPage,
} from "@blindfold-chess/features/mobile-api";

import {
  isNumberedPage,
  isRecord,
  parseMobilePlayer,
} from "../../auth/json-guards";
import { readMobileJson } from "../../auth/read-mobile-json";

/**
 * In-app notifications (サイト内通知): the announcements the operators chose
 * to show as unread, and what another member did to the player that the app
 * can open (a follow, a like, a reply). Which notifications reach the app,
 * and why the others stay on the web, is decided on the server (the module
 * TSDoc of the web's `lib/mobile-api/notifications.ts`); the app shows what
 * it is given.
 *
 * The screen has two tabs ({@link NotificationTab}), and each asks for its
 * own groups alone, so its page, its unread count and its "mark all as
 * read" never touch the other's. Only the bell counts both together.
 *
 * The rule is that a kind reaches the app only once the app has a screen to
 * open it on. The published games' page is one, so the `game` group is
 * drawn: what was done to the player's published game or to their comment
 * on one. Without them a player who commented in the app would never learn that
 * someone answered. A post under a square or an opening has its page too, so
 * the `topic` group is drawn: a reply in the player's post's thread, a reply
 * to their reply there, a like on their post or reply, and a new post by a
 * member they follow. Each opens the post's page.
 * A chunk's page is another, so the `chunk` group is drawn too: a comment, a
 * like or an edit request on the player's chunk, a reply to or a like of
 * their comment under one, and their own edit request accepted.
 * A problem's page has its comments, so the `problem` group is drawn: a
 * like or a comment on the player's problem, a reply to or a like on their
 * comment under one. Each opens the problem.
 * The pattern suggestions for a problem have their list, so the
 * `problemEditRequest` group is drawn: a suggestion another member sent for
 * the player's problem, which opens that list, and the player's own
 * suggestion accepted, which opens the problem. They are a group of their
 * own, not more `problem` kinds, so that a version from before them, which
 * asks for `problem` and could not draw these, does not count them unread.
 *
 * Every call names the groups it is about (`?kinds=`), among those this
 * version draws: the server
 * answers a call without them for announcements alone, which keeps the
 * bell's count right in an older app that cannot draw member notifications.
 * The game notifications are a group of their own rather than more `member`
 * kinds for the same reason: an app from before them asks for
 * `announcement,member`, drops the kinds it cannot draw, and would still
 * count them in the bell's dot with nothing to clear it.
 *
 * Every call needs a signed-in user. As in `announcements-api.ts`, a 2xx is
 * not proof of a JSON body from our API, so every body is checked for the
 * fields the screens use, and anything else becomes "failed".
 */

export type AppNotification = MobileNotification;
export type NotificationPage = MobileNotificationPage;

/**
 * The two sides of the notifications' screen.
 *
 * - `personal` (あなた宛て, "Activity"): everything addressed to the player,
 *   which is every kind but an announcement. It is not named after other
 *   members ("Social"): on the web it also holds an achievement, a rank and
 *   an AI review's result, which would then have no tab. In English it is
 *   not "For you", which reads as a feed of recommendations.
 * - `announcements` (お知らせ): what the operators tell everyone.
 */
export type NotificationTab = "personal" | "announcements";

/** The groups this version of the app draws, by the tab they belong to. */
const TAB_GROUPS: Record<NotificationTab, readonly MobileNotificationGroup[]> =
  {
    personal: [
      "member",
      "game",
      "topic",
      "chunk",
      "problem",
      "problemEditRequest",
    ],
    announcements: ["announcement"],
  };

function kindsQuery(groups: readonly MobileNotificationGroup[]): string {
  return `kinds=${groups.join(",")}`;
}

/**
 * The notification `v` describes, rebuilt field by field for its kind, or
 * `undefined` for one malformed or of a kind this version does not know.
 */
export function readNotification(v: unknown): AppNotification | undefined {
  if (
    !isRecord(v) ||
    typeof v.id !== "string" ||
    typeof v.createdAt !== "string" ||
    typeof v.read !== "boolean"
  ) {
    return undefined;
  }
  const base = { id: v.id, createdAt: v.createdAt, read: v.read };
  if (v.kind === "announcement") {
    return typeof v.slug === "string" && typeof v.title === "string"
      ? { ...base, kind: "announcement", slug: v.slug, title: v.title }
      : undefined;
  }
  const actor = parseMobilePlayer(v.actor);
  if (actor === undefined) return undefined;
  // Without the comment the page still opens, at its top, so a missing or
  // malformed id does not drop the notification.
  const comment =
    typeof v.commentId === "string" ? { commentId: v.commentId } : {};
  switch (v.kind) {
    case "follow":
    case "joinLike":
      return { ...base, kind: v.kind, actor };
    case "rankUpdateLike":
      return typeof v.module === "string" &&
        typeof v.leaderboardKey === "string"
        ? {
            ...base,
            kind: "rankUpdateLike",
            actor,
            module: v.module,
            leaderboardKey: v.leaderboardKey,
          }
        : undefined;
    case "commentLike":
    case "commentReply":
      return typeof v.slug === "string" && typeof v.title === "string"
        ? {
            ...base,
            kind: v.kind,
            actor,
            slug: v.slug,
            title: v.title,
            ...comment,
          }
        : undefined;
    case "gameComment":
    case "gameCommentReply":
    case "gameCommentLike":
      return typeof v.gameId === "string" &&
        typeof v.commentId === "string" &&
        (v.ply === null || isNonNegativeInteger(v.ply))
        ? {
            ...base,
            kind: v.kind,
            actor,
            gameId: v.gameId,
            commentId: v.commentId,
            ply: v.ply,
          }
        : undefined;
    case "chunkComment":
    case "chunkCommentReply":
    case "chunkCommentLike":
    case "chunkLike":
    case "chunkEditRequest":
    case "chunkEditRequestAccepted":
      return typeof v.slug === "string" && typeof v.title === "string"
        ? {
            ...base,
            kind: v.kind,
            actor,
            slug: v.slug,
            title: v.title,
            ...comment,
          }
        : undefined;
    case "problemComment":
    case "problemCommentReply":
    case "problemCommentLike":
    case "problemLike":
    case "positionEditRequest":
    case "positionEditRequestAccepted":
      return isMobileProblemKind(v.problemType) &&
        typeof v.problemId === "string" &&
        typeof v.title === "string"
        ? {
            ...base,
            kind: v.kind,
            actor,
            problemType: v.problemType,
            problemId: v.problemId,
            title: v.title,
          }
        : undefined;
    case "gameLike":
      return typeof v.gameId === "string"
        ? { ...base, kind: "gameLike", actor, gameId: v.gameId }
        : undefined;
    case "postComment":
    case "postReply":
    case "postLike":
    case "followedPost": {
      const topicKind = MOBILE_TOPIC_KINDS.find((k) => k === v.topicKind);
      return topicKind !== undefined &&
        typeof v.topicKey === "string" &&
        typeof v.postId === "string"
        ? {
            ...base,
            kind: v.kind,
            actor,
            topicKind,
            topicKey: v.topicKey,
            postId: v.postId,
            ...comment,
          }
        : undefined;
    }
    default:
      return undefined;
  }
}

function readUnreadCount(body: unknown): number | "failed" {
  return isRecord(body) && typeof body.unreadCount === "number"
    ? body.unreadCount
    : "failed";
}

/**
 * One page of the signed-in user's notifications of `tab`, newest first,
 * titled in `locale` where the announcement has that translation. Its
 * `unreadCount` is the tab's, over every page.
 *
 * Never rejects. "failed" covers signed out, no response, a non-2xx, and a
 * 2xx whose body lacks the page numbers, the count or the item list. Items
 * of a kind this version does not know are dropped rather than failing the
 * page, so a kind added on the server later does not break an older app.
 */
export async function fetchNotificationPage(
  tab: NotificationTab,
  page: number,
  locale: string,
): Promise<NotificationPage | "failed"> {
  const query = `page=${page}&locale=${encodeURIComponent(locale)}&${kindsQuery(TAB_GROUPS[tab])}`;
  const result = await readMobileJson(`/notifications?${query}`);
  if ("error" in result) return "failed";
  const body = result.body;
  if (!isNumberedPage(body, "items") || typeof body.unreadCount !== "number") {
    return "failed";
  }
  return {
    items: body.items.flatMap((item) => readNotification(item) ?? []),
    page: body.page,
    totalPages: body.totalPages,
    unreadCount: body.unreadCount,
  };
}

/**
 * How many notifications are unread in both tabs together, for the bell, or
 * "failed". Never rejects.
 */
export async function fetchUnreadNotificationCount(): Promise<
  number | "failed"
> {
  const groups = [...TAB_GROUPS.announcements, ...TAB_GROUPS.personal];
  const result = await readMobileJson(
    `/notifications/unread-count?${kindsQuery(groups)}`,
  );
  return "error" in result ? "failed" : readUnreadCount(result.body);
}

/**
 * Marks read the notifications of the announcement `slug`, the one personal
 * notification `id`, or `all` of one tab, and resolves to the unread count
 * left in that tab. Never rejects; "failed" leaves them as they were, to be
 * marked the next time.
 *
 * `all` names a tab because "Mark all as read" is pressed looking at one:
 * clearing the other side too would take away what the player has not seen.
 */
export async function markNotificationsRead(
  which: { slug: string } | { id: string } | { all: NotificationTab },
): Promise<number | "failed"> {
  const tab =
    "all" in which ? which.all : "slug" in which ? "announcements" : "personal";
  const result = await readMobileJson(
    `/notifications/read?${kindsQuery(TAB_GROUPS[tab])}`,
    { method: "POST", body: "all" in which ? { all: true } : which },
  );
  return "error" in result ? "failed" : readUnreadCount(result.body);
}
