/**
 * Home Timeline for the App (アプリ向けタイムライン) — what members posted,
 * shared and achieved, newest first, as `GET /api/mobile/v1/feed` sends it,
 * and the like on the items that are liked by the feed row
 * (`…/feed/[id]/like`): a rank update and an arrival, whose like is keyed on
 * that row, and a problem, whose own route toggles.
 *
 * @description
 * The rows are those of the web's home (`feed_items`), under the app's own
 * rules on what may be shown of another member (`docs/moderation-runbook.md`,
 * "What the mobile app shows of other members"). An item is sent only when
 * both hold ({@link feedItemShownSql}):
 *
 * - **its actor is the viewer, or a member the app may name to them**: a live
 *   public profile, no suspension, no block between the two either way;
 * - **what it points at passes the conditions of that kind's own list**: a
 *   post those of the topic posts, a game those of the shared list, a chunk
 *   those of the catalogue, an article those of a member's articles. The
 *   conditions are borrowed from those modules, not restated, so the text
 *   check, the blocks and the viewer's reports cannot come to mean something
 *   else here than on the list the item leads to.
 *
 * @design Decided before a page is cut, and asked again per item
 * All of it is the `WHERE` of the query that picks the 20 items of a page.
 * Dropping items after they were read was the alternative, and gives pages
 * with nothing on them and more behind: a member who deletes several things
 * at once, or whom the viewer blocks, leaves such a run (it happened on the
 * web). {@link toMobileFeedItem} then asks the same of each row again, and
 * the summaries come from readers that do so for the content, so a query
 * change that loosens the `WHERE` cannot put an item on the wire. An item
 * that fails there, or whose content changed between the two queries, is left
 * out, so a page can be short; `hasMore` is the only sign of another page.
 *
 * @design Page numbers, not the web's `createdAt` cursor
 * `created_at` holds microseconds and a JS `Date` milliseconds, so a cursor
 * that has been through a `Date` skips the rows sharing its millisecond. A
 * page number has no such gap, and is what every other list of the app uses,
 * so the app's list code (read again as many pages as are shown, append
 * without duplicates) works here as it is. `created_at desc, id desc` is a
 * total order, so rows of the same instant do not move between pages. The
 * cost of `OFFSET` does not matter at the size this table has.
 *
 * @design Problems: featured by an operator, or the viewer's own
 * The title and description of a puzzle or a position-memory problem pass no
 * automatic check when they are written, and the app shows of another member
 * only what does. So another member's problem is an item only once an
 * operator featured it, as everywhere in the app (`offeredProblemsSql`).
 *
 * @design A problem is liked through its feed row
 * The like is the problem's own, the one its page shows. But the routes of
 * that page (`puzzles/[id]/like`, `position-memory/[id]/like`) toggle, and the
 * app versions already installed depend on it. A heart in a list must say
 * which way it goes, or a request sent twice undoes itself, so the timeline
 * likes a problem through its own route, which takes the state wanted.
 *
 * @design The viewer's own items follow each kind's list
 * Their post, chunk and article are items at once, marked `checked: false`
 * until the check has passed them; their game only once it passed, because
 * that is how the shared list treats it. One rule for all four would make a
 * thing show up here and not on its own list, or the other way round.
 *
 * @design A member hidden from the leaderboards keeps their past rank updates
 * `hiddenFromLeaderboard` means "stop appearing from now on": the settings
 * screen says that what was already posted stays, and the web's home keeps
 * it. No rank update is written while the setting is on, so there is nothing
 * to filter here.
 *
 * @design A failed read of the viewer's blocks is thrown, not degraded
 * An answer that could not apply them would show the viewer a member they
 * blocked.
 */
import type {
  MobileFeedChunk,
  MobileFeedItem,
  MobileFeedPage,
  MobileFeedProblem,
  MobileFeedSharedGame,
  MobileFeedTopicPost,
  MobileLikeState,
  MobileMemberArticleSummary,
} from '@blindfold-chess/features/mobile-api';
import { type SQL, and, desc, eq, inArray, isNotNull, or, sql } from 'drizzle-orm';
import type { AnyPgColumn, PgTable } from 'drizzle-orm/pg-core';
import 'server-only';

import { ARTICLE_FEED_ENTITY_TYPE } from '@/lib/articles/constants';
import { db } from '@/lib/db';
import { FEED_RANK_THRESHOLD } from '@/lib/db/challenge-rank-feed';
import { liveChallengeResult } from '@/lib/db/challenge-results-visibility';
import { toggleEntityLikeForUser } from '@/lib/db/like-actions';
import { EMPTY_LIKE_META, type LikeMeta, getLikeMeta, getLikeMetaMap } from '@/lib/db/like-queries';
import { CHALLENGE_MENU_TYPES } from '@/lib/db/practice-menu-types';
import { checkedAvatarUrlOrNull, presentableProfileJoinOn } from '@/lib/db/profile-select';
import {
  articles,
  challengeResults,
  chunks,
  feedItems,
  games,
  positions,
  profiles,
  topicPosts,
} from '@/lib/db/schema';
import {
  MEMBER_JOINED_ENTITY_TYPE,
  MEMBER_JOINED_LIKE_TARGET,
} from '@/lib/feed-items/member-joined';
import { getJoinAnnouncementOwnerId } from '@/lib/feed-items/member-joined-mutations';
import { RANK_UPDATE_ENTITY_TYPE, RANK_UPDATE_LIKE_TARGET } from '@/lib/feed-items/rank-update';
import { getBlockedUserIds } from '@/lib/moderation/block';
import { getOpenings } from '@/lib/openings/master-queries';
import { POSITION_LIKE_TARGET, togglePositionLikeForUser } from '@/lib/positions/like-actions';
import { isValidUUID } from '@/lib/validations/uuid';

import { getLiveRankUpdateOwner } from '@/app/[locale]/(public)/(home)/_lib/rank-update-owner';

import { chunkShownToViewerSql, readMobileChunksByIds } from './chunks';
import { memberArticleShownToViewerSql, readMobileMemberArticlesByIds } from './member-articles';
import { isNameableMember, nameableMemberSql } from './nameable-member';
import { offeredProblemsSql } from './offered-problem';
import { toMobilePlayer } from './player';
import { readMobileSharedGamesByIds, shownToViewerSql } from './shared-games';
import { countMobileTopicComments } from './topic-comments';
import { readMobileTopicPostsByIds, shownPostSql } from './topic-posts';

/** Items per page of the timeline. */
export const MOBILE_FEED_PER_PAGE = 20;

/** One `feed_items` row with its actor, before the viewer is applied. */
export type FeedRow = {
  id: string;
  entityType: string;
  entityId: string;
  createdAt: Date;
  metadata: unknown;
  actorId: string;
  /** `null` when the actor's profile is private or deleted. */
  username: string | null;
  displayName: string | null;
  /** The avatar only when the image check passed the URL the profile holds. */
  checkedAvatarUrl: string | null;
  /** The actor's account is suspended. */
  banned: boolean;
};

type FeedProblem = {
  problemType: 'puzzle' | 'memoryPosition';
  problem: MobileFeedProblem;
};

/**
 * What the items of a page point at, each already in the shape the app is
 * sent and already refused to a viewer who may not see it. The contents are
 * keyed by `entity_id`, the likes by the feed row's own id.
 */
export type FeedContents = {
  posts: ReadonlyMap<string, MobileFeedTopicPost>;
  games: ReadonlyMap<string, MobileFeedSharedGame>;
  chunks: ReadonlyMap<string, MobileFeedChunk>;
  problems: ReadonlyMap<string, FeedProblem>;
  articles: ReadonlyMap<string, MobileMemberArticleSummary>;
  rankUpdateLikes: ReadonlyMap<string, LikeMeta>;
  memberJoinedLikes: ReadonlyMap<string, LikeMeta>;
};

function metadataText(key: string): SQL<string | null> {
  return sql<string | null>`${feedItems.metadata} ->> ${key}`;
}

/**
 * SQL: whether `shown` holds for the one row of `table` the feed row names.
 * The `profiles` joined inside is the author's and, being the inner name,
 * hides the outer query's `profiles` (the actor's) from `shown`.
 */
function contentShownSql(table: PgTable, id: AnyPgColumn, author: AnyPgColumn, shown: SQL): SQL {
  return sql`(
    SELECT ${shown}
    FROM ${table} LEFT JOIN ${profiles} ON ${presentableProfileJoinOn(author)}
    WHERE ${id} = ${feedItems.entityId}
  )`;
}

/**
 * SQL: a leaderboard rank update the app can draw and may show. The rank is
 * tested to be a number first, because `jsonb` compares across types and puts
 * every string below every number. The entity is the result that earned the
 * rank, so a score a moderator removed takes its item with it.
 */
function rankUpdateShownSql(): SQL {
  return and(
    sql`jsonb_typeof(${feedItems.metadata} -> 'rank') = 'number'`,
    sql`${feedItems.metadata} -> 'rank' <= to_jsonb(${FEED_RANK_THRESHOLD}::int)`,
    inArray(metadataText('menuType'), [...CHALLENGE_MENU_TYPES]),
    isNotNull(metadataText('leaderboardKey')),
    sql`(
      SELECT ${liveChallengeResult()}
      FROM ${challengeResults} WHERE ${challengeResults.id} = ${feedItems.entityId}
    )`
  ) as SQL;
}

/**
 * The `WHERE` of every read here: a feed row `viewerId` may be shown by the
 * module TSDoc's rules. Needs `profiles` left-joined on
 * `presentableProfileJoinOn(feedItems.actorId)`, so that a private or deleted
 * actor joins as no profile and fails through the missing username.
 *
 * @design A CASE of scalar subqueries, not EXISTS joined by OR
 * `entity_type = 'x' AND EXISTS (SELECT 1 FROM x …)`, one per kind and OR'd
 * together, is the obvious spelling and a slow one: Postgres cannot turn an
 * `EXISTS` under an `OR` into a semi-join and hashes each instead, reading
 * every table whole on every request. On the web's feed that took 84ms
 * against 0.8ms for this form (200k rows), where each branch is a
 * primary-key lookup of the one row the item names. The conditions borrowed
 * from the lists do use `exists` (an open report, a featured problem), but
 * inside a subquery already down to one row, where it costs an index lookup.
 *
 * Whatever is missing or undecided hides the item: a deleted row or a text
 * with no verdict makes its subquery `NULL`, which a `WHERE` does not take
 * for true, and `ELSE false` hides a kind this function was never taught.
 */
export function feedItemShownSql(viewerId: string, blockedIds: readonly string[]): SQL {
  return and(
    or(eq(feedItems.actorId, viewerId), nameableMemberSql(feedItems.actorId, blockedIds)),
    sql`CASE ${feedItems.entityType}
      WHEN 'topic_post' THEN ${contentShownSql(
        topicPosts,
        topicPosts.id,
        topicPosts.userId,
        shownPostSql(viewerId, blockedIds)
      )}
      WHEN 'position' THEN (
        SELECT ${or(offeredProblemsSql('puzzle', viewerId), offeredProblemsSql('memory', viewerId))}
        FROM ${positions} WHERE ${positions.id} = ${feedItems.entityId}
      )
      WHEN 'chunk' THEN ${contentShownSql(
        chunks,
        chunks.id,
        chunks.userId,
        chunkShownToViewerSql(viewerId, blockedIds)
      )}
      WHEN 'game' THEN ${contentShownSql(
        games,
        games.id,
        games.authorId,
        shownToViewerSql(viewerId, blockedIds, 'checked')
      )}
      WHEN ${ARTICLE_FEED_ENTITY_TYPE} THEN ${contentShownSql(
        articles,
        articles.id,
        articles.authorId,
        memberArticleShownToViewerSql(viewerId, blockedIds)
      )}
      WHEN ${RANK_UPDATE_ENTITY_TYPE} THEN ${rankUpdateShownSql()}
      WHEN ${MEMBER_JOINED_ENTITY_TYPE} THEN true
      ELSE false
    END`
  ) as SQL;
}

function likeStateOf(likes: ReadonlyMap<string, LikeMeta>, id: string): MobileLikeState {
  const { likedByMe, likeCount } = likes.get(id) ?? EMPTY_LIKE_META;
  return { liked: likedByMe, likeCount };
}

/**
 * The item the app is sent for `row`, or `undefined` for one it may not be:
 * an actor who is neither the viewer nor a member the app may name, a content
 * its reader did not return, a kind or metadata this code cannot draw.
 *
 * Built field by field: the row's metadata was written for the web's cards
 * and holds more than the app is sent (the score, the time), so nothing of it
 * reaches the wire by being spread.
 */
export function toMobileFeedItem(
  row: FeedRow,
  viewerId: string,
  blockedIds: ReadonlySet<string>,
  contents: FeedContents
): MobileFeedItem | undefined {
  const self = row.actorId === viewerId;
  if (!self && !isNameableMember({ ...row, userId: row.actorId }, blockedIds)) return undefined;

  const base = {
    id: row.id,
    createdAt: row.createdAt.toISOString(),
    actor: toMobilePlayer({ ...row, userId: row.actorId }),
    self,
  };
  const metadata = (row.metadata ?? {}) as Record<string, unknown>;

  switch (row.entityType) {
    case 'topic_post': {
      const post = contents.posts.get(row.entityId);
      return post && { ...base, kind: 'topicPost', post };
    }
    case 'game': {
      const game = contents.games.get(row.entityId);
      return game && { ...base, kind: 'sharedGame', game };
    }
    case 'chunk': {
      const chunk = contents.chunks.get(row.entityId);
      const event = metadata.kind;
      if (!chunk || (event !== 'created' && event !== 'published')) return undefined;
      return { ...base, kind: 'chunk', event, chunk };
    }
    case 'position': {
      const found = contents.problems.get(row.entityId);
      return (
        found && {
          ...base,
          kind: 'problem',
          problemType: found.problemType,
          problem: found.problem,
        }
      );
    }
    case ARTICLE_FEED_ENTITY_TYPE: {
      const article = contents.articles.get(row.entityId);
      return article && { ...base, kind: 'article', article };
    }
    case RANK_UPDATE_ENTITY_TYPE: {
      const { rank, previousRank, leaderboardKey } = metadata;
      const menuType = CHALLENGE_MENU_TYPES.find((known) => known === metadata.menuType);
      if (menuType === undefined || typeof leaderboardKey !== 'string') return undefined;
      if (typeof rank !== 'number' || rank > FEED_RANK_THRESHOLD) return undefined;
      return {
        ...base,
        kind: 'rankUpdate',
        module: menuType,
        leaderboardKey,
        rank,
        previousRank: typeof previousRank === 'number' ? previousRank : null,
        ...likeStateOf(contents.rankUpdateLikes, row.id),
      };
    }
    case MEMBER_JOINED_ENTITY_TYPE:
      return {
        ...base,
        kind: 'memberJoined',
        ...likeStateOf(contents.memberJoinedLikes, row.id),
      };
    default:
      return undefined;
  }
}

/** The problems of `ids` the app offers `viewerId`, by id; the others are absent. */
async function readProblemsByIds(
  viewerId: string,
  ids: readonly string[]
): Promise<ReadonlyMap<string, FeedProblem>> {
  if (ids.length === 0) return new Map();
  const rows = await db
    .select({ id: positions.id, type: positions.type, title: positions.title, fen: positions.fen })
    .from(positions)
    .where(
      and(
        inArray(positions.id, [...ids]),
        or(offeredProblemsSql('puzzle', viewerId), offeredProblemsSql('memory', viewerId))
      )
    );
  const idsOf = (puzzles: boolean) =>
    rows.filter((row) => (row.type === 'puzzle') === puzzles).map((row) => row.id);
  const [likes, puzzleComments, memoryComments] = await Promise.all([
    getLikeMetaMap(
      POSITION_LIKE_TARGET,
      rows.map((row) => row.id),
      viewerId
    ),
    countMobileTopicComments('position_puzzle', idsOf(true)),
    countMobileTopicComments('position_memory', idsOf(false)),
  ]);
  return new Map(
    rows.map(({ id, type, title, fen }): [string, FeedProblem] => [
      id,
      {
        problemType: type === 'puzzle' ? 'puzzle' : 'memoryPosition',
        problem: {
          id,
          title,
          fen,
          ...likeStateOf(likes, id),
          commentCount: (type === 'puzzle' ? puzzleComments : memoryComments).get(id) ?? 0,
        },
      },
    ])
  );
}

/** The posts of `ids` the viewer may be shown, each under an opening with that opening's position. */
async function readPostsByIds(
  viewerId: string,
  ids: readonly string[],
  options: { blockedIds: readonly string[]; locale: string }
): Promise<ReadonlyMap<string, MobileFeedTopicPost>> {
  const posts = await readMobileTopicPostsByIds(viewerId, ids, options);
  if (![...posts.values()].some((post) => post.topicKind === 'openings')) return posts;
  const fens = new Map((await getOpenings()).map((opening) => [opening.slug, opening.fen]));
  return new Map(
    [...posts].map(([id, post]): [string, MobileFeedTopicPost] => {
      const openingFen = post.topicKind === 'openings' ? fens.get(post.topicKey) : undefined;
      return [id, openingFen === undefined ? post : { ...post, openingFen }];
    })
  );
}

/** The chunks of `ids` the viewer may be shown, with how many comments each has. */
async function readChunksByIds(
  viewerId: string,
  ids: readonly string[],
  blockedIds: readonly string[]
): Promise<ReadonlyMap<string, MobileFeedChunk>> {
  const found = await readMobileChunksByIds(viewerId, ids, blockedIds);
  const counts = await countMobileTopicComments(
    'chunk',
    [...found.values()].map((chunk) => chunk.slug)
  );
  return new Map(
    [...found].map(([id, chunk]) => [id, { ...chunk, commentCount: counts.get(chunk.slug) ?? 0 }])
  );
}

async function readContents(
  rows: readonly FeedRow[],
  viewerId: string,
  blockedIds: readonly string[],
  locale: string
): Promise<FeedContents> {
  const of = (entityType: string) => rows.filter((row) => row.entityType === entityType);
  const entityIds = (entityType: string) => of(entityType).map((row) => row.entityId);
  const rowIds = (entityType: string) => of(entityType).map((row) => row.id);

  const [posts, sharedGames, chunksById, problems, articlesById, rankUpdateLikes, joinLikes] =
    await Promise.all([
      readPostsByIds(viewerId, entityIds('topic_post'), { blockedIds, locale }),
      readMobileSharedGamesByIds(viewerId, entityIds('game'), { blockedIds, locale }),
      readChunksByIds(viewerId, entityIds('chunk'), blockedIds),
      readProblemsByIds(viewerId, entityIds('position')),
      readMobileMemberArticlesByIds(viewerId, entityIds(ARTICLE_FEED_ENTITY_TYPE), blockedIds),
      getLikeMetaMap(RANK_UPDATE_LIKE_TARGET, rowIds(RANK_UPDATE_ENTITY_TYPE), viewerId),
      getLikeMetaMap(MEMBER_JOINED_LIKE_TARGET, rowIds(MEMBER_JOINED_ENTITY_TYPE), viewerId),
    ]);
  return {
    posts,
    games: sharedGames,
    chunks: chunksById,
    problems,
    articles: articlesById,
    rankUpdateLikes,
    memberJoinedLikes: joinLikes,
  };
}

/**
 * One page of the timeline for `viewerId`, newest first. A page past the end
 * is empty, `hasMore` false. `locale` is the language the opening names are
 * sent in.
 */
export async function listMobileFeed(
  viewerId: string,
  { page, locale }: { page: number; locale: string }
): Promise<MobileFeedPage> {
  const blockedIds = await getBlockedUserIds(viewerId);
  // One row past the page says whether there is a next one.
  const rows = await db
    .select({
      id: feedItems.id,
      entityType: feedItems.entityType,
      entityId: feedItems.entityId,
      createdAt: feedItems.createdAt,
      metadata: feedItems.metadata,
      actorId: feedItems.actorId,
      username: profiles.username,
      displayName: profiles.displayName,
      checkedAvatarUrl: checkedAvatarUrlOrNull(),
      bannedAt: profiles.bannedAt,
    })
    .from(feedItems)
    .leftJoin(profiles, presentableProfileJoinOn(feedItems.actorId))
    .where(feedItemShownSql(viewerId, blockedIds))
    .orderBy(desc(feedItems.createdAt), desc(feedItems.id))
    .limit(MOBILE_FEED_PER_PAGE + 1)
    .offset((page - 1) * MOBILE_FEED_PER_PAGE);

  const pageRows = rows
    .slice(0, MOBILE_FEED_PER_PAGE)
    .map(({ bannedAt, ...row }): FeedRow => ({ ...row, banned: bannedAt !== null }));
  const contents = await readContents(pageRows, viewerId, blockedIds, locale);
  const blocked = new Set(blockedIds);
  return {
    items: pageRows.flatMap((row) => toMobileFeedItem(row, viewerId, blocked, contents) ?? []),
    page,
    hasMore: rows.length > MOBILE_FEED_PER_PAGE,
  };
}

const LIKEABLE_ENTITY_TYPES = [
  RANK_UPDATE_ENTITY_TYPE,
  MEMBER_JOINED_ENTITY_TYPE,
  'position',
] as const;

/**
 * An item liked by its feed row: a rank update or an arrival, whose like is
 * keyed on that row, or a problem, whose like is its own (`entityId`).
 */
export type LikeableFeedItem = {
  id: string;
  entityId: string;
  entityType: (typeof LIKEABLE_ENTITY_TYPES)[number];
};

/**
 * The item `id` when it is liked by its feed row and the timeline would show
 * it to `viewerId`; `null` for every other id, whatever the reason, so no
 * answer built on it tells a viewer that a hidden item exists or that its
 * member blocked them.
 */
export async function readLikeableFeedItem(
  viewerId: string,
  id: string
): Promise<LikeableFeedItem | null> {
  // A URL-supplied id: anything but a UUID names no item, and would fail the
  // query instead of finding nothing.
  if (!isValidUUID(id)) return null;
  const blockedIds = await getBlockedUserIds(viewerId);
  const [row] = await db
    .select({
      id: feedItems.id,
      entityId: feedItems.entityId,
      entityType: feedItems.entityType,
    })
    .from(feedItems)
    .leftJoin(profiles, presentableProfileJoinOn(feedItems.actorId))
    .where(
      and(
        eq(feedItems.id, id),
        inArray(feedItems.entityType, [...LIKEABLE_ENTITY_TYPES]),
        feedItemShownSql(viewerId, blockedIds)
      )
    )
    .limit(1);
  const entityType = LIKEABLE_ENTITY_TYPES.find((known) => known === row?.entityType);
  return row && entityType ? { id: row.id, entityId: row.entityId, entityType } : null;
}

/**
 * Sets the member's like on `item` to `liked` and answers the result. Asking
 * for the state the like is already in changes nothing, so a retried request
 * cannot undo itself. A fresh like goes through the web's toggle with the
 * owner and the metadata the web's own actions give it, so the notification
 * is the same wherever the like was made.
 *
 * An item deleted since it was read answers `notFound` and writes nothing
 * (`missingTarget: 'reject'`): feed rows are physically deleted, and a like
 * on a missing one would never be cleaned up.
 *
 * The caller has authenticated the member, checked their profile and that the
 * item is one they may be shown ({@link readLikeableFeedItem}).
 */
export async function setMobileFeedItemLike(
  userId: string,
  item: LikeableFeedItem,
  liked: boolean
): Promise<MobileLikeState | { error: string }> {
  if (item.entityType === 'position') {
    const { likedByMe, likeCount } = await getLikeMeta(POSITION_LIKE_TARGET, item.entityId, userId);
    return likedByMe === liked
      ? { liked, likeCount }
      : togglePositionLikeForUser(userId, item.entityId);
  }
  const rankUpdate = item.entityType === RANK_UPDATE_ENTITY_TYPE;
  const targetType = rankUpdate ? RANK_UPDATE_LIKE_TARGET : MEMBER_JOINED_LIKE_TARGET;
  const current = await getLikeMeta(targetType, item.id, userId);
  if (current.likedByMe === liked) {
    return { liked: current.likedByMe, likeCount: current.likeCount };
  }
  return toggleEntityLikeForUser(userId, {
    id: item.id,
    fieldName: 'feedItemId',
    targetType,
    fetchOwner: rankUpdate ? rankUpdateOwner : joinAnnouncementOwner,
    notificationMeta: (_id, extra) => extra,
    missingTarget: 'reject',
  });
}

type LikedItemOwner = { userId: string; extra: Record<string, string> };

/** The player of a rank update, with the board the notification opens. */
async function rankUpdateOwner(id: string): Promise<LikedItemOwner | null> {
  const owner = await getLiveRankUpdateOwner(id);
  if (!owner) return null;
  const { actorId, menuType, leaderboardKey } = owner;
  return { userId: actorId, extra: { menuType, leaderboardKey } };
}

/** The member who joined; the notification opens the liker's profile and needs nothing more. */
async function joinAnnouncementOwner(id: string): Promise<LikedItemOwner | null> {
  const userId = await getJoinAnnouncementOwnerId(id);
  return userId ? { userId, extra: {} } : null;
}
