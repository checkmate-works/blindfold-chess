import { type SQL, sql } from 'drizzle-orm';

import { ARTICLE_FEED_ENTITY_TYPE } from '@/lib/articles/constants';
import {
  articles,
  challengeResults,
  chunks,
  feedItems,
  games,
  positions,
  profiles,
  topicPosts,
} from '@/lib/db';
import { publiclyVisibleMemberArticle } from '@/lib/db/articles-visibility';
import { liveChallengeResult } from '@/lib/db/challenge-results-visibility';
import { publiclyVisible } from '@/lib/db/games-visibility';

/**
 * Highest all-time leaderboard rank a `challenge_rank_update` row is worth
 * showing. Mirrors the threshold `decideChallengeRankFeedItem` applies when
 * writing the row (`@/lib/db/challenge-rank-feed`); it is repeated here
 * because the two run at different times. Lowering the write-side threshold
 * would otherwise leave every already-written row above the new value stranded
 * in the table as an unrenderable hole.
 */
const FEED_RANK_THRESHOLD = 10;

/**
 * `feed_items` rows whose subject can actually be rendered.
 *
 * @design Why liveness belongs in the WHERE clause
 * A feed row outlives the thing it points at. Nothing deletes it when a post,
 * position or chunk is soft-deleted, or when a game goes back to private —
 * only the rank-update reaper removes rows at all — so dead rows accumulate
 * permanently and cluster (a member deletes several things at once).
 *
 * Filtering them after the fact, which is what the per-entity loaders used to
 * be left to do, is wrong in a way that compounds: a dead row still consumes
 * one of the `LIMIT n + 1` slots, so a page can come back with a live cursor
 * and nothing on it. The profile timeline then had to re-query up to six times
 * per request to find anything to show, and could still hand the client an
 * empty page — which its infinite scroll answered by asking again, forever.
 * Deciding it here makes a page of `n` mean `n` renderable items, so the
 * cursor arithmetic and the "is this feed exhausted" question are both
 * answerable from one query.
 *
 * @design Evaluated per read, not materialised
 * Liveness is a predicate over the current state of the entity, not a fact
 * about the feed row, so nothing is written back. A game the author flips from
 * private to public reappears in the timeline it was posted to, in its
 * original position — which deleting the feed row (the other obvious fix)
 * would make impossible.
 *
 * @design Why a CASE of scalar subqueries, and not EXISTS
 * The obvious spelling — `entity_type = 'x' AND EXISTS (SELECT 1 FROM x ...)`,
 * OR'd across the five types — is a trap. Postgres cannot turn an `EXISTS`
 * under an `OR` into a semi-join, so it hoists each one into a *hashed*
 * SubPlan: it sequentially scans all of `topic_posts`, `positions` and
 * `chunks` to build hash tables, on every single feed query. Measured on a
 * 200k-row feed: 84ms, against 1.5ms for the same query with no filter at all.
 * Neither `LIMIT 1` inside the subquery nor wrapping the branches in `CASE`
 * prevents it.
 *
 * A scalar subquery per branch cannot be hashed — it is evaluated per row, as
 * a primary-key index scan against the one entity the row names. That is the
 * cheapest possible check and it keeps the whole predicate inside the existing
 * `WHERE`, where a `LEFT JOIN` formulation (the other plan that avoids the
 * seq scans) would have reshaped every caller's result. Measured at 0.8ms.
 *
 * A missing row makes the subquery `NULL`, which is not `true`, so a
 * hard-deleted entity drops out along with the soft-deleted ones. `ELSE false`
 * means an entity type nobody has taught this function about is invisible
 * rather than broken — fail-closed, and the same list the loaders and the
 * orchestrator switch in `queries.ts` have to agree on.
 *
 * @design A rank update dies with the result it announces
 * A `challenge_rank_update` row names, as its `entity_id`, the
 * `challenge_results` row whose save moved the actor up the leaderboard. When
 * moderation removes that result, the row drops out here — like every other
 * branch, the row itself is kept and the decision is made per read. The
 * branch requires the result to be live (`liveChallengeResult()`) on top of
 * the live actor and the rank threshold; a result row that no longer exists
 * makes the subquery `NULL`, which is not `true` either, so it is hidden too.
 *
 * Only the removed result's own row is affected. Rank updates that *other*
 * players' saves wrote while the removed score was on the board still name
 * their own, live results, and they stay: they recorded a real change at the
 * time, and rewriting them would mean recomputing past leaderboards.
 *
 * @design A member article is shown only while it is publicly visible
 * The `article` row is written once, when the article is first published, and
 * is not deleted when the author unpublishes it or an admin sets it to
 * `removed` — only the author deleting the article removes the row. The branch
 * therefore re-checks `publiclyVisibleMemberArticle()` (published, with a
 * `published_at`, and `origin = 'member'`) on every read: unpublishing or
 * removal hides the card everywhere, and publishing again brings it back in
 * its original position instead of announcing the article a second time. A
 * hard-deleted article makes the subquery `NULL`, so it is hidden too. Like
 * the other branches it is a scalar subquery, not `EXISTS` (see above). The
 * type string is bound as a parameter from `ARTICLE_FEED_ENTITY_TYPE`, as the
 * rank threshold is, so the writer and this reader cannot spell it apart.
 */
export function liveFeedRow(): SQL {
  return sql`
    CASE ${feedItems.entityType}
      WHEN 'topic_post' THEN (
        SELECT ${topicPosts.deletedAt} IS NULL
        FROM ${topicPosts} WHERE ${topicPosts.id} = ${feedItems.entityId}
      )
      WHEN 'position' THEN (
        SELECT ${positions.deletedAt} IS NULL
        FROM ${positions} WHERE ${positions.id} = ${feedItems.entityId}
      )
      WHEN 'chunk' THEN (
        SELECT ${chunks.deletedAt} IS NULL
        FROM ${chunks} WHERE ${chunks.id} = ${feedItems.entityId}
      )
      WHEN 'game' THEN (
        SELECT ${publiclyVisible()}
        FROM ${games} WHERE ${games.id} = ${feedItems.entityId}
      )
      WHEN 'challenge_rank_update' THEN (
        SELECT true FROM ${profiles} WHERE ${profiles.id} = ${feedItems.actorId}
      )
      AND ${feedItems.metadata} -> 'rank' <= to_jsonb(${FEED_RANK_THRESHOLD}::int)
      AND (
        SELECT ${liveChallengeResult()}
        FROM ${challengeResults} WHERE ${challengeResults.id} = ${feedItems.entityId}
      )
      WHEN 'member_joined' THEN (
        SELECT ${profiles.deletedAt} IS NULL
        FROM ${profiles} WHERE ${profiles.id} = ${feedItems.actorId}
      )
      WHEN ${ARTICLE_FEED_ENTITY_TYPE} THEN (
        SELECT ${publiclyVisibleMemberArticle()}
        FROM ${articles} WHERE ${articles.id} = ${feedItems.entityId}
      )
      ELSE false
    END`;
}
