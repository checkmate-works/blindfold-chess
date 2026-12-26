/**
 * Timeline Feed Type Definitions
 *
 * @design Polymorphic entity pattern (entityType + entityId)
 * Feed items use a discriminated union keyed by `entityType`. Each variant
 * carries a `data` payload whose shape differs per entity type. This mirrors
 * the polymorphic target pattern used by `user_activity_log` and
 * `moderation_actions` elsewhere in the codebase.
 *
 * @design Adding a new entity type
 * 1. Define a new `data` type (e.g. `GameResultData`)
 * 2. Create a variant type extending `FeedItemBase` with a literal `entityType`
 * 3. Add the variant to the `FeedItem` union
 * 4. Add batch-fetch logic in `queries.ts` (see existing patterns)
 * 5. Add a card component and a `case` in `FeedCard.tsx`
 * 6. INSERT into `feed_items` transactionally alongside entity creation
 * Then teach `liveFeedRow()` (`feed-liveness.ts`) the new type: its `CASE`
 * ends in `ELSE false`, so a type it does not name never reaches a page.
 *
 * @design Member articles (`entityType: 'article'`)
 * Followed the steps above like the older types. The feed row is written once,
 * in the same transaction as the article's *first* publish, and never again
 * (a re-publish after unpublishing does not add a second row). Nothing deletes
 * it on unpublish or on an admin's `removed`: `liveFeedRow()` decides per read
 * that the row is shown only while the article is a published member article,
 * so the card drops out of every feed when the article is unpublished or
 * removed and comes back in its original place if it is published again. Only
 * the author deleting the article deletes the row. The row is written by the
 * publish path in `@/lib/articles`, never by the feed code.
 *
 * @design isNewEntry (challenge_rank_update)
 * `true` when the user's first-ever score for a leaderboard key is recorded;
 * `false` when an existing best score is surpassed.
 */
import type { BlindfoldDisplaySettings } from '@blindfold-chess/features/board-display';
import type { FinalGameOutcome, Side } from '@blindfold-chess/types';

import type { ARTICLE_FEED_ENTITY_TYPE } from '@/lib/articles/constants';
import type { BoardAnnotations } from '@/lib/board-annotations/types';
import type { ChunkLifecycleKind } from '@/lib/chunks/types';
import type { ChallengeRankFeedMetadata } from '@/lib/db/challenge-rank-feed';
import type { LikeMeta } from '@/lib/db/like-queries';
import type { ReplyMeta } from '@/lib/db/reply-meta-queries';
import type { PositionType } from '@/lib/positions/types';
import type { SocialAuthorProfile } from '@/lib/users/author-profile';

import type { ProfilePostWithReplyMeta } from '@/app/[locale]/(public)/topics/_lib/shared';

export type PositionFeedData = {
  id: string;
  /** Used to route the card to the correct detail page. */
  type: PositionType;
  fen: string;
  createdAt: string; // ISO 8601
  author: SocialAuthorProfile | null;
  likeMeta: LikeMeta;
  /**
   * Comments live in `topic_posts` keyed by `(topicType, topicKey)` where
   * `topicKey` is the position's id and `topicType` is `'position_memory'` or
   * `'position_puzzle'`.
   */
  replyMeta: ReplyMeta;
};

type FeedItemBase = {
  id: string;
  entityType: string;
  entityId: string;
  actorId: string;
  createdAt: string; // ISO 8601
};

export type TopicPostFeedItem = FeedItemBase & {
  entityType: 'topic_post';
  data: ProfilePostWithReplyMeta;
};

/** The stored metadata of a rank-update feed row, joined with who and its likes. */
export type ChallengeRankUpdateData = ChallengeRankFeedMetadata & {
  actor: SocialAuthorProfile;
  /** Likes on the card, keyed by its feed row id (`RANK_UPDATE_LIKE_TARGET`). */
  likeMeta: LikeMeta;
};

export type ChallengeRankUpdateFeedItem = FeedItemBase & {
  entityType: 'challenge_rank_update';
  data: ChallengeRankUpdateData;
};

export type PositionFeedItem = FeedItemBase & {
  entityType: 'position';
  data: PositionFeedData;
};

/**
 * A chunk surfaces in the feed twice during its lifecycle: once when first
 * created (typically as a draft soliciting edit requests) and once when
 * promoted to published. `kind` distinguishes the two events so the card can
 * render the right action message; the chunk itself is the same row in
 * `chunks`. Comments live in `topic_posts` keyed by
 * `(topicType='chunk', topicKey=chunk.slug)` — same pattern as positions.
 */
export type ChunkFeedData = {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  representativeFen: string;
  /**
   * Display-only arrows + circles overlaid on the thumbnail board, so the
   * feed shows the same annotated position as the detail page. Always
   * present (the DB column is non-null, defaulting to the empty shape).
   */
  annotations: BoardAnnotations;
  /** Snapshot of the lifecycle event that produced this feed item. */
  kind: ChunkLifecycleKind;
  createdAt: string; // ISO 8601
  author: SocialAuthorProfile | null;
  likeMeta: LikeMeta;
  replyMeta: ReplyMeta;
};

export type ChunkFeedItem = FeedItemBase & {
  entityType: 'chunk';
  data: ChunkFeedData;
};

/**
 * A published blindfold game shared to the public catalog. Emitted only for
 * registered authors (the feed is actor-keyed); account-less games still list
 * under `/games/shared` but never surface a feed item. The board thumbnail is
 * the position the game ended in, as on the app's home timeline: most games
 * start from the same position, so their opening boards could not be told
 * apart. Comments live in `game_comments` keyed by `game_id` (see `getGameCommentMetaMap`).
 */
export type GameFeedData = {
  id: string;
  title: string;
  /** Null when the stored moves cannot be replayed to the end. */
  finalFen: string | null;
  /**
   * How the game was played, drawn on the final position: hidden pieces as
   * ghosts, stones, a single colour. Null for a legacy or fully-sighted game
   * (plain thumbnail). See `playSettingsToThumbnailDisplay`.
   */
  thumbnailDisplay: BlindfoldDisplaySettings | null;
  /** The side the author played, which the thumbnail is seen from. */
  playerColor: Side;
  result: FinalGameOutcome;
  createdAt: string; // ISO 8601
  author: SocialAuthorProfile | null;
  likeMeta: LikeMeta;
  replyMeta: ReplyMeta;
  /** Whether an AI review of this game already exists, in any locale. */
  aiReviewed: boolean;
};

export type GameFeedItem = FeedItemBase & {
  entityType: 'game';
  data: GameFeedData;
};

/**
 * A new member's arrival announcement (see `@/lib/feed-items/member-joined`).
 * The member is both actor and subject, so the card renders `member` only.
 * Likeable (target = the feed row id) but not repliable, hence no `replyMeta`.
 */
export type MemberJoinedFeedData = {
  member: SocialAuthorProfile;
  likeMeta: LikeMeta;
  /** The viewer is the member who joined — gates the owner's delete menu. */
  isMine: boolean;
};

export type MemberJoinedFeedItem = FeedItemBase & {
  entityType: 'member_joined';
  data: MemberJoinedFeedData;
};

/**
 * A member's published article, announced once when it is first published.
 * Neither likeable nor repliable from the feed (the article page owns its own
 * interactions), hence no `likeMeta` / `replyMeta`. `author` is null when the
 * author's profile may not be shown (deleted or private), the same as for the
 * other content cards.
 */
export type ArticleFeedData = {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  author: SocialAuthorProfile | null;
};

export type ArticleFeedItem = FeedItemBase & {
  entityType: typeof ARTICLE_FEED_ENTITY_TYPE;
  data: ArticleFeedData;
};

// Discriminated union — extend with new entity types here
export type FeedItem =
  | TopicPostFeedItem
  | ChallengeRankUpdateFeedItem
  | PositionFeedItem
  | ChunkFeedItem
  | GameFeedItem
  | MemberJoinedFeedItem
  | ArticleFeedItem;

export type FeedResponse = {
  items: FeedItem[];
  nextCursor: string | null;
};
