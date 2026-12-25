/**
 * The home timeline (タイムライン) as it crosses the wire between the app and
 * `/api/mobile/v1/feed`: what members posted, shared and achieved, newest
 * first. It is read from `feed_items`, the same table the web's home shows,
 * under the app's own rules on what may be shown of another member.
 *
 * An item carries what every kind has in common (who, when, whether it is the
 * viewer's own) and, per kind, the summary that kind's own list already
 * sends. No content type is defined here, so the app reads an item with the
 * checks and the row components it has for those lists.
 *
 * `actor` is sent on the viewer's own items too. Other routes send `null` for
 * the author there, because a row that says "You" needs no name; an item of
 * the timeline is a sentence about somebody ("X shared a game"), so the
 * viewer's own needs their name like anybody else's.
 *
 * Posting a chunk and publishing it are two events at two times, and each has
 * an item of its own (`event`). The first is never called a draft in the app:
 * a chunk whose author still asks for suggestions is already public, and its
 * status is shown as "Feedback wanted".
 *
 * The app drops an item whose `kind` it does not know, so a server that learns
 * a new kind does not break the versions already installed.
 */
import type { MobileChunkSummary } from "./chunks";
import type {
  MobileLeaderboardPlayer,
  MobileLikeState,
  MobileMemberArticleSummary,
  MobileSharedGameSummary,
  MobileTitledPositionSummary,
  MobileTopicPost,
} from "./index";

export type MobileFeedItem = {
  /** The feed row's id: what a like on a rank update or an arrival names. */
  id: string;
  createdAt: string;
  /** Null only on the viewer's own item, when their profile is private. */
  actor: MobileLeaderboardPlayer | null;
  self: boolean;
} & (
  | { kind: "topicPost"; post: MobileTopicPost }
  | { kind: "sharedGame"; game: MobileSharedGameSummary }
  | {
      kind: "chunk";
      event: "created" | "published";
      chunk: MobileChunkSummary;
    }
  | {
      kind: "problem";
      problemType: "puzzle" | "memoryPosition";
      problem: MobileTitledPositionSummary;
    }
  | { kind: "article"; article: MobileMemberArticleSummary }
  | ({
      kind: "rankUpdate";
      module: string;
      leaderboardKey: string;
      rank: number;
      /** Null for a first entry on the board. */
      previousRank: number | null;
    } & MobileLikeState)
  | ({ kind: "memberJoined" } & MobileLikeState)
);

/** `GET /feed`: one page, newest first. `page` is 1-based. */
export type MobileFeedPage = {
  items: MobileFeedItem[];
  page: number;
  /**
   * Whether another page follows. The only sign of it: a page may hold fewer
   * items than a full one and still be followed by another.
   */
  hasMore: boolean;
};
