/**
 * Which rows each content check covers.
 *
 * A kind's check job (`check-unchecked-*.ts`) picks its rows from this
 * population, the moderation queue (`flaggedContentSource`) lists the flagged
 * ones among it, and `/admin/content-checks` counts it. All three read the
 * condition here, so a row the job never judges cannot sit in the queue or
 * inflate the "waiting" count, and a change to what is checked reaches all
 * three at once.
 *
 * Game comments are not here: their population depends on the parent game
 * being public, which the job states as a join and the queue as `exists()`
 * (the queue's condition must also fit an UPDATE's WHERE). Chunk edit
 * requests depend on their chunk in the same way and are here, stated once
 * as an `exists()` that all three use, and so are the rows of a problem's
 * edit history, which depend on their problem.
 */
import { type SQL, and, inArray, isNotNull, isNull, ne, sql } from 'drizzle-orm';
import 'server-only';

import { CHUNK_EDIT_REQUEST_STATUS_REMOVED } from '@/lib/chunk-edit-requests/constants';
import {
  articles,
  chunkEditRequests,
  chunks,
  games,
  positionContentRevisions,
  positionEditRequestTextSql,
  positionEditRequests,
  positions,
  problemRevisionTextSql,
  profiles,
  topicPosts,
} from '@/lib/db';
import { publiclyVisibleMemberArticle } from '@/lib/db/articles-visibility';
import { publiclyVisible } from '@/lib/db/games-visibility';
import { isLiveProfile } from '@/lib/db/profile-select';
import { POSITION_EDIT_REQUEST_STATUS_REMOVED } from '@/lib/position-edit-requests/constants';
import { POSITION_KINDS } from '@/lib/positions/kind';

/** A member's avatar: one is set, and the account is not deleted. */
export function avatarCheckPopulation(): SQL {
  return and(isNotNull(profiles.avatarUrl), isNull(profiles.deletedAt)) as SQL;
}

/** A member's bio: one is written, and the account is neither deleted nor banned. */
export function bioCheckPopulation(): SQL {
  return and(isNotNull(profiles.bio), isLiveProfile()) as SQL;
}

/** A post or reply that is not deleted. */
export function postCheckPopulation(): SQL {
  return isNull(topicPosts.deletedAt);
}

/** A game the public can open that a member published. */
export function gameCheckPopulation(): SQL {
  return and(publiclyVisible(), isNotNull(games.authorId)) as SQL;
}

/**
 * A chunk the public can open that a member wrote: not deleted, with an
 * author account.
 *
 * Both statuses are covered. A `draft` chunk is not private: the catalogue
 * (`listChunksWithProfile`) and the detail page (`getChunkBySlug`) filter
 * only on `deleted_at`, and a draft is listed there asking for suggestions.
 * A chunk whose author's account is gone is left out for the reason an
 * account-less game is: nobody could block its author, so nothing that reads
 * verdicts would show it, and judging it would only spend the budget.
 */
export function chunkCheckPopulation(): SQL {
  return and(isNull(chunks.deletedAt), isNotNull(chunks.userId)) as SQL;
}

/**
 * An edit request other members can read: its chunk is live and still a
 * draft, and its proposer has an account.
 *
 * That is where requests are shown: the "Submitted suggestions" list on a
 * draft chunk's page (`EditRequestSection`), to every visitor, and not only
 * the pending ones: accepted, rejected and withdrawn requests stay in that
 * list with their proposed text and comment. Only one a moderator removed is
 * out of it. Once the chunk is published or deleted the list is gone
 * (the section renders nothing for a published chunk, and publishing and
 * deleting reject what is pending), and its requests leave the population.
 *
 * The chunk's state is an `exists()` rather than a join so that the one
 * condition also fits an UPDATE's WHERE (the review queue's Allow).
 */
export function chunkEditRequestCheckPopulation(): SQL {
  return and(
    isNotNull(chunkEditRequests.proposerId),
    ne(chunkEditRequests.status, CHUNK_EDIT_REQUEST_STATUS_REMOVED),
    sql`exists (select 1 from ${chunks} where ${chunks.id} = ${chunkEditRequests.chunkId} and ${chunks.deletedAt} is null and ${chunks.status} = 'draft')`
  ) as SQL;
}

/**
 * A puzzle or a position-memory problem the public can open that a member
 * wrote: not deleted, with an author account. A problem is public from the
 * moment it is submitted; its drafts are in another table. An account-less
 * one is left out for the reason an account-less chunk is, and the third
 * type of `positions`, `'sequence'`, because it has no page and no list.
 */
export function problemCheckPopulation(): SQL {
  return and(
    inArray(positions.type, POSITION_KINDS),
    isNull(positions.deletedAt),
    isNotNull(positions.userId)
  ) as SQL;
}

/**
 * An edit in a problem's history that has something to judge: the row holds
 * text (`problemRevisionTextSql()`), and its problem is one the problem check
 * covers ({@link problemCheckPopulation}: not deleted, a puzzle or a
 * position-memory problem, with an author account).
 *
 * An edit of the FEN alone, or of moves without notes, has no text. It is
 * left out rather than recorded as passed: nothing in it waits for a
 * verdict, and a call to the check would spend budget on an empty text. The
 * history of a problem nobody can open is read by nobody.
 *
 * The problem's state is an `exists()` rather than a join for the reason
 * given on {@link chunkEditRequestCheckPopulation}: the one condition also
 * fits an UPDATE's WHERE (the review queue's Allow).
 */
export function problemRevisionCheckPopulation(): SQL {
  return and(
    sql`${problemRevisionTextSql()} <> ''`,
    sql`exists (select 1 from ${positions} where ${positions.id} = ${positionContentRevisions.positionId} and ${problemCheckPopulation()})`
  ) as SQL;
}

/**
 * An edit request for a problem that has something to judge: it carries a
 * comment (`positionEditRequestTextSql()`), its proposer has an account, no
 * moderator removed it, and its problem is one the problem check covers
 * ({@link problemCheckPopulation}: not deleted, a puzzle or a position-memory
 * problem, with an author account).
 *
 * A request without a comment is left out for the reason an edit without
 * text is left out of {@link problemRevisionCheckPopulation}: its tags are
 * ids, nothing in it waits for a verdict, and a call to the check would
 * spend budget on an empty text.
 *
 * Resolved requests stay in: the problem's suggestions page lists accepted,
 * rejected and withdrawn ones with their comment, to every visitor.
 *
 * The problem's state is an `exists()` rather than a join for the reason
 * given on {@link chunkEditRequestCheckPopulation}: the one condition also
 * fits an UPDATE's WHERE (the review queue's Allow).
 */
export function positionEditRequestCheckPopulation(): SQL {
  return and(
    sql`${positionEditRequestTextSql()} <> ''`,
    isNotNull(positionEditRequests.proposerId),
    ne(positionEditRequests.status, POSITION_EDIT_REQUEST_STATUS_REMOVED),
    sql`exists (select 1 from ${positions} where ${positions.id} = ${positionEditRequests.positionId} and ${problemCheckPopulation()})`
  ) as SQL;
}

/**
 * A member article the public can open (`publiclyVisibleMemberArticle()`:
 * `origin = 'member'`, published, with a publication time) whose author has
 * an account. A draft is read by its author alone, an article a moderator
 * removed by nobody, and an editorial article is written by an admin, so
 * none of them is judged; a draft is judged when it is published.
 */
export function articleCheckPopulation(): SQL {
  return and(publiclyVisibleMemberArticle(), isNotNull(articles.authorId)) as SQL;
}
