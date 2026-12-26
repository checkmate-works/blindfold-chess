import { isNonNegativeInteger } from "@blindfold-chess/features/common";
import {
  normalizePlaySettings,
  type GamePlaySettings,
} from "@blindfold-chess/features/game-record";
import {
  isMobileProblemKind,
  type MobileLeaderboardPlayer,
  type MobileProblemKind,
} from "@blindfold-chess/features/mobile-api";

import { callMobileApi } from "../../auth/api-client";
import {
  isPageWithMore,
  isRecord,
  isTitledPositionSummary,
  parseMobilePlayer,
} from "../../auth/json-guards";
import {
  asMemberArticleSummary,
  type MemberArticleSummary,
} from "../articles/articles-api";
import { asChunkSummary, type ChunkSummary } from "../chunks/chunks-api";
import {
  writeLike,
  type LikeState,
  type LikeWriteResult,
} from "../likes/likes-api";
import { slugOfModule } from "../records/records-api";
import {
  asSharedGameSummary,
  type SharedGameSummary,
} from "../shared-games/shared-games-api";
import { asTopicPost, type TopicPost } from "../topics/topics-api";

/**
 * The home timeline (タイムライン): reading a page of what members posted,
 * shared and achieved (`GET /api/mobile/v1/feed`), and the like of the items
 * that are liked by their feed row.
 *
 * The server sends only what the viewer may be shown, under the rules each
 * kind's own list has. Every call resolves, never rejects.
 */

/** What every item has: whose it is and when. */
type FeedItemBase = {
  /** The feed row's id, which a like on a problem, a rank update or an arrival names. */
  readonly id: string;
  readonly createdAt: string;
  /** Null only on the viewer's own item, when their profile is private. */
  readonly actor: MobileLeaderboardPlayer | null;
  readonly self: boolean;
};

export type FeedProblem = {
  readonly id: string;
  readonly title: string;
  readonly fen: string;
  /** Absent from a server older than a problem's like on the timeline. */
  readonly like?: LikeState;
  /** How many comments its page has; absent from a server older than the count. */
  readonly commentCount?: number;
};

type FeedItemContent =
  | {
      readonly kind: "topicPost";
      readonly post: TopicPost;
      /** The opening's position; absent for a square, or an older server. */
      readonly openingFen?: string;
    }
  | {
      readonly kind: "sharedGame";
      readonly game: SharedGameSummary;
      /** Absent when the server could not replay it, or is older than it. */
      readonly finalFen?: string;
      /** Absent when the game has none that can be read, or the server is older. */
      readonly playSettings?: GamePlaySettings;
    }
  | {
      readonly kind: "chunk";
      readonly event: "created" | "published";
      readonly chunk: ChunkSummary;
      /** Absent from a server older than the count. */
      readonly commentCount?: number;
    }
  | {
      readonly kind: "problem";
      readonly problemType: MobileProblemKind;
      readonly problem: FeedProblem;
    }
  | { readonly kind: "article"; readonly article: MemberArticleSummary }
  | ({
      readonly kind: "rankUpdate";
      /** The registry module (`square_colors`), as the board's route takes. */
      readonly module: string;
      readonly leaderboardKey: string;
      readonly rank: number;
      /** Null for a first entry on the board. */
      readonly previousRank: number | null;
    } & Readonly<LikeState>)
  | ({ readonly kind: "memberJoined" } & Readonly<LikeState>);

/** One item of the timeline (`MobileFeedItem`), its content read. */
export type FeedItem = FeedItemBase & FeedItemContent;

export type FeedPage = {
  readonly items: FeedItem[];
  readonly page: number;
  readonly hasMore: boolean;
};

function asLike(v: Record<string, unknown>): LikeState | null {
  return typeof v.liked === "boolean" && typeof v.likeCount === "number"
    ? { liked: v.liked, likeCount: v.likeCount }
    : null;
}

/** `{ [key]: value }`, or nothing when the server sent no text there. */
function optionalText<K extends string>(
  v: unknown,
  key: K,
): { readonly [P in K]?: string } {
  const value = isRecord(v) ? v[key] : undefined;
  return typeof value === "string"
    ? ({ [key]: value } as { readonly [P in K]?: string })
    : {};
}

/** How the game was played, or nothing: the board is then drawn plain. */
function optionalPlaySettings(v: unknown): {
  readonly playSettings?: GamePlaySettings;
} {
  const playSettings = isRecord(v)
    ? normalizePlaySettings(v.playSettings)
    : null;
  return playSettings ? { playSettings } : {};
}

/** The count, or nothing: no figure is drawn then, rather than a 0 not known to be true. */
function optionalCommentCount(v: unknown): { readonly commentCount?: number } {
  return isRecord(v) && isNonNegativeInteger(v.commentCount)
    ? { commentCount: v.commentCount }
    : {};
}

/** What the item is about, or `null` for a kind or a shape not known here. */
function asContent(v: Record<string, unknown>): FeedItemContent | null {
  switch (v.kind) {
    case "topicPost": {
      const post = asTopicPost(v.post);
      return (
        post && {
          kind: "topicPost",
          post,
          ...optionalText(v.post, "openingFen"),
        }
      );
    }
    case "sharedGame": {
      const game = asSharedGameSummary(v.game);
      return (
        game && {
          kind: "sharedGame",
          game,
          ...optionalText(v.game, "finalFen"),
          ...optionalPlaySettings(v.game),
        }
      );
    }
    case "chunk": {
      const chunk = asChunkSummary(v.chunk);
      if (!chunk || (v.event !== "created" && v.event !== "published")) {
        return null;
      }
      return {
        kind: "chunk",
        event: v.event,
        chunk,
        ...optionalCommentCount(v.chunk),
      };
    }
    case "problem": {
      const { problem, problemType } = v;
      if (
        !isTitledPositionSummary(problem) ||
        !isMobileProblemKind(problemType)
      ) {
        return null;
      }
      const { id, title, fen } = problem;
      const like = asLike(v.problem as Record<string, unknown>);
      return {
        kind: "problem",
        problemType,
        problem: {
          id,
          title,
          fen,
          ...(like ? { like } : {}),
          ...optionalCommentCount(v.problem),
        },
      };
    }
    case "article": {
      const article = asMemberArticleSummary(v.article);
      return article && { kind: "article", article };
    }
    case "rankUpdate": {
      const like = asLike(v);
      const { module, leaderboardKey, rank, previousRank } = v;
      if (
        !like ||
        typeof module !== "string" ||
        // A practice this build does not have: no name and no board for it.
        slugOfModule(module) === undefined ||
        typeof leaderboardKey !== "string" ||
        typeof rank !== "number" ||
        (previousRank !== null && typeof previousRank !== "number")
      ) {
        return null;
      }
      return {
        kind: "rankUpdate",
        module,
        leaderboardKey,
        rank,
        previousRank,
        ...like,
      };
    }
    case "memberJoined": {
      const like = asLike(v);
      return like && { kind: "memberJoined", ...like };
    }
    default:
      return null;
  }
}

/**
 * One item of an answer, or `null` when this build cannot draw it: a field
 * missing, a kind or a practice added since, or another member's item that
 * names nobody (there would be no one to report or block).
 *
 * Rebuilt field by field, its content by the check its own list uses, so
 * nothing of another member reaches a component but what was checked.
 */
export function asFeedItem(value: unknown): FeedItem | null {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    typeof value.createdAt !== "string" ||
    typeof value.self !== "boolean"
  ) {
    return null;
  }
  const actor = parseMobilePlayer(value.actor) ?? null;
  if (!value.self && actor === null) return null;
  const content = asContent(value);
  if (content === null) return null;
  return {
    id: value.id,
    createdAt: value.createdAt,
    actor,
    self: value.self,
    ...content,
  };
}

/**
 * One page of the timeline, newest first, the opening names in `locale`.
 *
 * - `"signUp"`: the server does not show the timeline to this viewer (401
 *   signed out, 403 without a username or suspended). Home then draws what
 *   it draws for a player without an account.
 * - `"failed"`: anything else, a body of the wrong shape included.
 *
 * An item this build cannot draw is dropped alone; the page stands, and
 * `hasMore` still says whether another follows.
 */
export async function fetchFeedPage(
  page: number,
  locale: string,
): Promise<FeedPage | "signUp" | "failed"> {
  const query = new URLSearchParams({ page: String(page), locale });
  const response = await callMobileApi(`/feed?${query.toString()}`);
  if (response === "signedOut") return "signUp";
  if (typeof response === "string") return "failed";
  if (response.status === 401 || response.status === 403) return "signUp";
  if (!response.ok) return "failed";
  const body: unknown = await response.json().catch(() => undefined);
  if (!isPageWithMore(body, "items")) {
    return "failed";
  }
  return {
    items: body.items.flatMap((item) => asFeedItem(item) ?? []),
    page: body.page,
    hasMore: body.hasMore,
  };
}

/**
 * Likes (`liked` true) or unlikes a problem, a rank update or an arrival, by
 * the feed row's id. The route has no toggle: the caller says which way the press
 * goes, from the heart it drew, so a retried request never flips it.
 */
export function likeFeedItem(
  id: string,
  liked: boolean,
): Promise<LikeWriteResult> {
  return writeLike(
    `/feed/${encodeURIComponent(id)}/like`,
    liked ? "POST" : "DELETE",
  );
}
