/**
 * The home timeline (タイムライン) as it crosses the wire between the app and
 * `/api/mobile/v1/feed`: what members posted, shared and achieved, newest
 * first. It is read from `feed_items`, the same table the web's home shows,
 * under the app's own rules on what may be shown of another member.
 *
 * An item carries what every kind has in common (who, when, whether it is the
 * viewer's own) and, per kind, the summary that kind's own list already
 * sends, so the app reads an item with the checks it has for those lists. The
 * `MobileFeed…` types add to a summary only what the timeline draws and that
 * list does not. Every such field is optional: a server older than the field
 * leaves it out, and the app then draws the item without it.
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
import type { MobileProblemKind } from "./problem-kinds";

/** A post, with what draws the board of an opening it is under. */
export type MobileFeedTopicPost = MobileTopicPost & {
  /** The position the opening reaches; absent for a post under a square. */
  openingFen?: string;
};

/** A published game, with the position it ended in and how it was played. */
export type MobileFeedSharedGame = MobileSharedGameSummary & {
  /** Absent when the stored moves cannot be replayed to the end. */
  finalFen?: string;
  /**
   * The start-of-game blindfold settings as stored, which the thumbnail is
   * drawn with; absent for a game that has none. The app validates them
   * (`normalizePlaySettings`), as it does on the game's page.
   */
  playSettings?: unknown;
};

export type MobileFeedChunk = MobileChunkSummary & { commentCount?: number };

/** A problem, with its like and how many comments its page has. */
export type MobileFeedProblem = MobileTitledPositionSummary &
  Partial<MobileLikeState> & { commentCount?: number };

export type MobileFeedItem = {
  /**
   * The feed row's id: what a like on a problem, a rank update or an arrival
   * names.
   */
  id: string;
  createdAt: string;
  /** Null only on the viewer's own item, when their profile is private. */
  actor: MobileLeaderboardPlayer | null;
  self: boolean;
} & (
  | { kind: "topicPost"; post: MobileFeedTopicPost }
  | { kind: "sharedGame"; game: MobileFeedSharedGame }
  | {
      kind: "chunk";
      event: "created" | "published";
      chunk: MobileFeedChunk;
    }
  | {
      kind: "problem";
      problemType: MobileProblemKind;
      problem: MobileFeedProblem;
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
