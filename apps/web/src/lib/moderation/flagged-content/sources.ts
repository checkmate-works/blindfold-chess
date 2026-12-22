import { type SQL, and, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import 'server-only';

import {
  gameCommentTextHashSql,
  gameComments,
  gameTextHashSql,
  games,
  profileBioHashSql,
  profiles,
  topicPostContentHashSql,
  topicPosts,
} from '@/lib/db';
import { publiclyVisible } from '@/lib/db/games-visibility';

import type { FlaggedContentKind } from './kinds';

/** Where one kind of flagged content is stored, in the terms every kind shares. */
export type FlaggedContentSource = {
  table: PgTable;
  id: SQL<string>;
  authorId: SQL<string | null>;
  /** The judged text; `null` for an avatar. */
  text: SQL<string | null>;
  /** The judged image's URL; `null` for a text. */
  imageUrl: SQL<string | null>;
  reasons: SQL<string[] | null>;
  /** What the verdict is bound to: the judged text's hash, or the judged avatar's URL. */
  version: SQL<string>;
  createdAt: SQL<Date>;
  /**
   * The row is flagged now: it is content the check covers, its verdict is
   * `flagged`, and the verdict is about the content as it currently is. The
   * list, the counts and the Allow write all use this one condition, so an
   * item that has left the queue can no longer be allowed.
   */
  isFlagged: SQL;
};

const NO_TEXT = sql<string | null>`null::text`;

/**
 * The source of `kind`. Each `isFlagged` covers the rows the kind's check job
 * takes (`check-unchecked-*.ts`), and for avatars, bios and posts the rows
 * `/admin/content-checks` counts as flagged, so its numbers and the queue
 * agree.
 */
export function flaggedContentSource(kind: FlaggedContentKind): FlaggedContentSource {
  switch (kind) {
    case 'avatar':
      return {
        table: profiles,
        id: sql<string>`${profiles.id}`,
        authorId: sql<string | null>`${profiles.id}`,
        text: NO_TEXT,
        imageUrl: sql<string | null>`${profiles.avatarUrl}`,
        reasons: sql<string[] | null>`${profiles.avatarCheckLabels}`.mapWith(
          profiles.avatarCheckLabels
        ),
        version: sql<string>`${profiles.avatarCheckUrl}`,
        createdAt: sql<Date>`${profiles.createdAt}`.mapWith(profiles.createdAt),
        isFlagged: all(
          isNotNull(profiles.avatarUrl),
          isNull(profiles.deletedAt),
          eq(profiles.avatarCheckVerdict, 'flagged'),
          eq(profiles.avatarCheckUrl, profiles.avatarUrl)
        ),
      };
    case 'bio':
      return {
        table: profiles,
        id: sql<string>`${profiles.id}`,
        authorId: sql<string | null>`${profiles.id}`,
        text: sql<string | null>`${profiles.bio}`,
        imageUrl: NO_TEXT,
        reasons: sql<string[] | null>`${profiles.bioCheckCategories}`.mapWith(
          profiles.bioCheckCategories
        ),
        version: sql<string>`${profiles.bioCheckHash}`,
        createdAt: sql<Date>`${profiles.createdAt}`.mapWith(profiles.createdAt),
        isFlagged: all(
          isNotNull(profiles.bio),
          isNull(profiles.deletedAt),
          isNull(profiles.bannedAt),
          eq(profiles.bioCheckVerdict, 'flagged'),
          eq(profiles.bioCheckHash, profileBioHashSql())
        ),
      };
    case 'post':
      return {
        table: topicPosts,
        id: sql<string>`${topicPosts.id}`,
        authorId: sql<string | null>`${topicPosts.userId}`,
        text: sql<string | null>`${topicPosts.content}`,
        imageUrl: NO_TEXT,
        reasons: sql<string[] | null>`${topicPosts.contentCheckCategories}`.mapWith(
          topicPosts.contentCheckCategories
        ),
        version: sql<string>`${topicPosts.contentCheckHash}`,
        createdAt: sql<Date>`${topicPosts.createdAt}`.mapWith(topicPosts.createdAt),
        isFlagged: all(
          isNull(topicPosts.deletedAt),
          eq(topicPosts.contentCheckVerdict, 'flagged'),
          eq(topicPosts.contentCheckHash, topicPostContentHashSql())
        ),
      };
    case 'game':
      return {
        table: games,
        id: sql<string>`${games.id}`,
        authorId: sql<string | null>`${games.authorId}`,
        // `concat_ws` leaves out a missing description, where the text that is
        // judged (`gameTextSql()`) ends in an empty line.
        text: sql<
          string | null
        >`concat_ws(E'\\n', ${games.title}, nullif(${games.description}, ''))`,
        imageUrl: NO_TEXT,
        reasons: sql<string[] | null>`${games.contentCheckCategories}`.mapWith(
          games.contentCheckCategories
        ),
        version: sql<string>`${games.contentCheckHash}`,
        createdAt: sql<Date>`${games.createdAt}`.mapWith(games.createdAt),
        isFlagged: all(
          publiclyVisible(),
          isNotNull(games.authorId),
          eq(games.contentCheckVerdict, 'flagged'),
          eq(games.contentCheckHash, gameTextHashSql())
        ),
      };
    case 'game_comment':
      return {
        table: gameComments,
        id: sql<string>`${gameComments.id}`,
        authorId: sql<string | null>`${gameComments.authorId}`,
        text: sql<string | null>`${gameComments.body}`,
        imageUrl: NO_TEXT,
        reasons: sql<string[] | null>`${gameComments.contentCheckCategories}`.mapWith(
          gameComments.contentCheckCategories
        ),
        version: sql<string>`${gameComments.contentCheckHash}`,
        createdAt: sql<Date>`${gameComments.createdAt}`.mapWith(gameComments.createdAt),
        isFlagged: all(
          isNull(gameComments.deletedAt),
          // Not a join, so that the condition also fits an UPDATE's WHERE.
          sql`exists (select 1 from ${games} where ${games.id} = ${gameComments.gameId} and ${publiclyVisible()})`,
          eq(gameComments.contentCheckVerdict, 'flagged'),
          eq(gameComments.contentCheckHash, gameCommentTextHashSql())
        ),
      };
  }
}

/** `and()` over conditions that are all present, whose type is then not optional. */
function all(first: SQL | undefined, ...rest: SQL[]): SQL {
  return and(first, ...rest) as SQL;
}
