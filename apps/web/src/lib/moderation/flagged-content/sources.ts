import { type SQL, and, eq, isNull, sql } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import 'server-only';

import {
  articleCheckPopulation,
  avatarCheckPopulation,
  bioCheckPopulation,
  chunkCheckPopulation,
  chunkEditRequestCheckPopulation,
  gameCheckPopulation,
  positionEditRequestCheckPopulation,
  postCheckPopulation,
  problemCheckPopulation,
  problemRevisionCheckPopulation,
} from '@/lib/content/check-population';
import {
  articleTextHashSql,
  articles,
  chunkEditRequestTextHashSql,
  chunkEditRequests,
  chunkTextHashSql,
  chunks,
  gameCommentTextHashSql,
  gameComments,
  gameTextHashSql,
  games,
  positionContentRevisions,
  positionEditRequestTextHashSql,
  positionEditRequests,
  positions,
  problemRevisionTextSql,
  problemTextHashSql,
  problemTextSql,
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
  /**
   * What the verdict is bound to: the judged text's hash, the judged avatar's
   * URL, or, for an edit in a problem's history, the row's own id.
   */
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
          avatarCheckPopulation(),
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
          bioCheckPopulation(),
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
          postCheckPopulation(),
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
          gameCheckPopulation(),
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
    case 'chunk':
      return {
        table: chunks,
        id: sql<string>`${chunks.id}`,
        authorId: sql<string | null>`${chunks.userId}`,
        // As for a game: a missing description is left out, where the judged
        // text (`chunkTextSql()`) ends in an empty line.
        text: sql<
          string | null
        >`concat_ws(E'\\n', ${chunks.title}, nullif(${chunks.description}, ''))`,
        imageUrl: NO_TEXT,
        reasons: sql<string[] | null>`${chunks.contentCheckCategories}`.mapWith(
          chunks.contentCheckCategories
        ),
        version: sql<string>`${chunks.contentCheckHash}`,
        createdAt: sql<Date>`${chunks.createdAt}`.mapWith(chunks.createdAt),
        isFlagged: all(
          chunkCheckPopulation(),
          eq(chunks.contentCheckVerdict, 'flagged'),
          eq(chunks.contentCheckHash, chunkTextHashSql())
        ),
      };
    case 'chunk_edit_request':
      return {
        table: chunkEditRequests,
        id: sql<string>`${chunkEditRequests.id}`,
        authorId: sql<string | null>`${chunkEditRequests.proposerId}`,
        // Each field on a line of its own, named: the three are judged as one
        // text, and without the names a moderator could not tell a proposed
        // title from the comment. `concat_ws` skips a field the request does
        // not have (a prefix joined to NULL is NULL).
        text: sql<
          string | null
        >`concat_ws(E'\\n', 'Proposed title: ' || ${chunkEditRequests.proposedTitle}, 'Proposed description: ' || ${chunkEditRequests.proposedDescription}, 'Comment: ' || ${chunkEditRequests.comment})`,
        imageUrl: NO_TEXT,
        reasons: sql<string[] | null>`${chunkEditRequests.contentCheckCategories}`.mapWith(
          chunkEditRequests.contentCheckCategories
        ),
        version: sql<string>`${chunkEditRequests.contentCheckHash}`,
        createdAt: sql<Date>`${chunkEditRequests.createdAt}`.mapWith(chunkEditRequests.createdAt),
        isFlagged: all(
          chunkEditRequestCheckPopulation(),
          eq(chunkEditRequests.contentCheckVerdict, 'flagged'),
          eq(chunkEditRequests.contentCheckHash, chunkEditRequestTextHashSql())
        ),
      };
    case 'problem':
      return {
        table: positions,
        id: sql<string>`${positions.id}`,
        authorId: sql<string | null>`${positions.userId}`,
        // The judged text itself, each note on a puzzle's move on a line
        // of its own. A
        // missing description leaves the title's line break behind.
        text: sql<string | null>`rtrim(${problemTextSql()}, E'\\n')`,
        imageUrl: NO_TEXT,
        reasons: sql<string[] | null>`${positions.contentCheckCategories}`.mapWith(
          positions.contentCheckCategories
        ),
        version: sql<string>`${positions.contentCheckHash}`,
        createdAt: sql<Date>`${positions.createdAt}`.mapWith(positions.createdAt),
        isFlagged: all(
          problemCheckPopulation(),
          eq(positions.contentCheckVerdict, 'flagged'),
          eq(positions.contentCheckHash, problemTextHashSql())
        ),
      };
    /**
     * An edit in a problem's history, judged apart from the problem: the
     * words it replaced, which the problem's own check no longer covers, are
     * still read in the history.
     *
     * Both decisions are needed here. Without Allow, an edit flagged by
     * mistake would be withheld in the app for good, since a row of the
     * history is never edited and so never judged again. Without Remove, the
     * past words, which the web's history page shows whatever their verdict,
     * could only be taken down with the whole problem.
     */
    case 'problem_revision':
      return {
        table: positionContentRevisions,
        id: sql<string>`${positionContentRevisions.id}`,
        authorId: sql<string | null>`${positionContentRevisions.editorId}`,
        // The judged text itself: what the edit replaced and what it wrote,
        // each on a line of its own. The history page behind the row's link
        // shows which is which.
        text: sql<string | null>`${problemRevisionTextSql()}`,
        imageUrl: NO_TEXT,
        reasons: sql<string[] | null>`${positionContentRevisions.contentCheckCategories}`.mapWith(
          positionContentRevisions.contentCheckCategories
        ),
        // No hash: the row is written once and its text never changes, so a
        // verdict is bound to the row itself.
        version: sql<string>`${positionContentRevisions.id}::text`,
        createdAt: sql<Date>`${positionContentRevisions.createdAt}`.mapWith(
          positionContentRevisions.createdAt
        ),
        isFlagged: all(
          problemRevisionCheckPopulation(),
          eq(positionContentRevisions.contentCheckVerdict, 'flagged')
        ),
      };
    /**
     * An edit request for a problem, flagged for its comment: the only text
     * of the proposer's in it. Remove takes the whole request off every list
     * (status `removed`); the tags it proposed, if already accepted, stay on
     * the problem, which is reported and removed as the problem.
     */
    case 'position_edit_request':
      return {
        table: positionEditRequests,
        id: sql<string>`${positionEditRequests.id}`,
        authorId: sql<string | null>`${positionEditRequests.proposerId}`,
        text: sql<string | null>`${positionEditRequests.comment}`,
        imageUrl: NO_TEXT,
        reasons: sql<string[] | null>`${positionEditRequests.contentCheckCategories}`.mapWith(
          positionEditRequests.contentCheckCategories
        ),
        version: sql<string>`${positionEditRequests.contentCheckHash}`,
        createdAt: sql<Date>`${positionEditRequests.createdAt}`.mapWith(
          positionEditRequests.createdAt
        ),
        isFlagged: all(
          positionEditRequestCheckPopulation(),
          eq(positionEditRequests.contentCheckVerdict, 'flagged'),
          eq(positionEditRequests.contentCheckHash, positionEditRequestTextHashSql())
        ),
      };
    case 'article':
      return {
        table: articles,
        id: sql<string>`${articles.id}`,
        authorId: sql<string | null>`${articles.authorId}`,
        // The title and the whole body. The excerpt, which is judged too
        // (`articleTextSql()`), is left out: it is the body's first
        // characters and would only be read twice.
        text: sql<string | null>`concat_ws(E'\\n', ${articles.title}, ${articles.content})`,
        imageUrl: NO_TEXT,
        reasons: sql<string[] | null>`${articles.contentCheckCategories}`.mapWith(
          articles.contentCheckCategories
        ),
        version: sql<string>`${articles.contentCheckHash}`,
        createdAt: sql<Date>`${articles.createdAt}`.mapWith(articles.createdAt),
        isFlagged: all(
          articleCheckPopulation(),
          eq(articles.contentCheckVerdict, 'flagged'),
          eq(articles.contentCheckHash, articleTextHashSql())
        ),
      };
  }
}

/** `and()` over conditions that are all present, whose type is then not optional. */
function all(first: SQL | undefined, ...rest: SQL[]): SQL {
  return and(first, ...rest) as SQL;
}
