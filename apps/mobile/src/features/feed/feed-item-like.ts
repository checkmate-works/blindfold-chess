import {
  setContentLike,
  type LikeState,
  type LikeWriteResult,
} from "../likes/likes-api";
import { likeTopicPost } from "../topics/topics-api";
import { likeFeedItem, type FeedItem } from "./feed-api";

export type { FeedItem };

/** The items the server sends a like with, which the timeline draws a heart on. */
export type LikedFeedItem = Exclude<FeedItem, { kind: "problem" | "article" }>;

export function isLikable(item: FeedItem): item is LikedFeedItem {
  return item.kind !== "problem" && item.kind !== "article";
}

/**
 * The like an item shows. A post's, a game's and a chunk's is the content's
 * own, the same one its page shows; a rank update and an arrival, which have
 * no page, carry theirs themselves.
 */
export function likeOf(item: LikedFeedItem): LikeState {
  switch (item.kind) {
    case "topicPost":
      return item.post;
    case "sharedGame":
      return item.game;
    case "chunk":
      return item.chunk;
    case "rankUpdate":
    case "memberJoined":
      return item;
  }
}

/** Sends the like of {@link likeOf} the way the press went. Never rejects. */
export function sendLikeOf(
  item: LikedFeedItem,
  liked: boolean,
): Promise<LikeWriteResult> {
  switch (item.kind) {
    case "topicPost":
      return likeTopicPost(item.post, liked);
    case "sharedGame":
      return setContentLike({ kind: "sharedGame", id: item.game.id }, liked);
    case "chunk":
      return setContentLike({ kind: "chunk", slug: item.chunk.slug }, liked);
    case "rankUpdate":
    case "memberJoined":
      return likeFeedItem(item.id, liked);
  }
}
