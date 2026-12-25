import type { MobileLeaderboardPlayer } from "@blindfold-chess/features/mobile-api";

import { callMobileApi } from "../../auth/api-client";
import {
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
 * shared and achieved (`GET /api/mobile/v1/feed`), and the like of the two
 * kinds of item that have no page of their own to be liked on.
 *
 * The server sends only what the viewer may be shown, under the rules each
 * kind's own list has. Every call resolves, never rejects.
 */

/** What every item has: whose it is and when. */
type FeedItemBase = {
  /** The feed row's id, which a like on a rank update or an arrival names. */
  readonly id: string;
  readonly createdAt: string;
  /** Null only on the viewer's own item, when their profile is private. */
  readonly actor: MobileLeaderboardPlayer | null;
  readonly self: boolean;
};

type FeedItemContent =
  | { readonly kind: "topicPost"; readonly post: TopicPost }
  | { readonly kind: "sharedGame"; readonly game: SharedGameSummary }
  | {
      readonly kind: "chunk";
      readonly event: "created" | "published";
      readonly chunk: ChunkSummary;
    }
  | {
      readonly kind: "problem";
      readonly problemType: "puzzle" | "memoryPosition";
      readonly problem: {
        readonly id: string;
        readonly title: string;
        readonly fen: string;
      };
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

/** The items that carry a like of their own. */
export type LikableFeedItem = Extract<
  FeedItem,
  { kind: "rankUpdate" | "memberJoined" }
>;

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

/** What the item is about, or `null` for a kind or a shape not known here. */
function asContent(v: Record<string, unknown>): FeedItemContent | null {
  switch (v.kind) {
    case "topicPost": {
      const post = asTopicPost(v.post);
      return post && { kind: "topicPost", post };
    }
    case "sharedGame": {
      const game = asSharedGameSummary(v.game);
      return game && { kind: "sharedGame", game };
    }
    case "chunk": {
      const chunk = asChunkSummary(v.chunk);
      if (!chunk || (v.event !== "created" && v.event !== "published")) {
        return null;
      }
      return { kind: "chunk", event: v.event, chunk };
    }
    case "problem": {
      const { problem, problemType } = v;
      if (
        !isTitledPositionSummary(problem) ||
        (problemType !== "puzzle" && problemType !== "memoryPosition")
      ) {
        return null;
      }
      const { id, title, fen } = problem;
      return { kind: "problem", problemType, problem: { id, title, fen } };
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
  if (
    !isRecord(body) ||
    !Array.isArray(body.items) ||
    typeof body.page !== "number" ||
    typeof body.hasMore !== "boolean"
  ) {
    return "failed";
  }
  return {
    items: body.items.flatMap((item) => asFeedItem(item) ?? []),
    page: body.page,
    hasMore: body.hasMore,
  };
}

/**
 * Likes (`liked` true) or unlikes a rank update or an arrival, by the feed
 * row's id. The route has no toggle: the caller says which way the press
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
