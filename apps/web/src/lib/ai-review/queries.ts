/**
 * AI game review — the read side, which is all that is left of the feature.
 *
 * Generating reviews was retired in 2026-12. Nobody was using it, and it was
 * the only benefit of the paid plan, so it went when the plan gave way to the
 * support model (paying supports the site; it does not unlock features). The
 * generation path — the Server Action, the job queue and its cron sweep, the
 * OpenAI client and the prompt — was deleted outright rather than hidden
 * behind a gate that is always closed: a closed gate would have left the LLM
 * calls, the jobs and the cron in the code, unreachable but still to be
 * maintained and still one flipped condition away from spending money.
 *
 * The reviews already written are published content — they are linked from
 * the list pages' "AI reviewed" badge, from notifications, and from wherever
 * readers have shared them — so they keep being served: the
 * `game_ai_reviews` table stays, and this module only reads it. Nothing
 * inserts into it any more.
 */
import { cache } from 'react';

import { and, asc, eq, inArray } from 'drizzle-orm';
import 'server-only';

import { db, gameAiReviews } from '@/lib/db';
import type { GameAiReviewRecord } from '@/lib/db/schema';

import type { AiReview } from './types';

function toAiReview(row: GameAiReviewRecord): AiReview {
  return {
    locale: row.locale,
    content: row.content,
    moments: row.moments,
    summaryStats: row.summaryStats,
    model: row.model,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * The stored review for exactly (game, locale), or null. RSC-serializable.
 * `React.cache`-wrapped so repeated lookups in one request share a query.
 */
export const getAiReview = cache(
  async (gameId: string, locale: string): Promise<AiReview | null> => {
    const [row] = await db
      .select()
      .from(gameAiReviews)
      .where(and(eq(gameAiReviews.gameId, gameId), eq(gameAiReviews.locale, locale)))
      .limit(1);
    return row ? toAiReview(row) : null;
  }
);

/**
 * The review to SHOW a viewer reading this game in `preferredLocale`: that
 * locale's review when it exists, otherwise the game's oldest review in any
 * language (labelled by the UI).
 *
 * The fallback is what makes one review serve every visitor. Each review was
 * generated once, in the language its author picked, so without it a game
 * reviewed in Japanese would offer nothing at all to its `/en` and `/es`
 * readers. The rows are keyed per locale, but in practice a game has one
 * review, and that is the game's review in every language.
 */
export const getAiReviewForViewer = cache(
  async (gameId: string, preferredLocale: string): Promise<AiReview | null> => {
    const rows = await db
      .select()
      .from(gameAiReviews)
      .where(eq(gameAiReviews.gameId, gameId))
      // Oldest first, so the fallback is stable as later languages appear.
      .orderBy(asc(gameAiReviews.createdAt));
    if (rows.length === 0) return null;
    const exact = rows.find((row) => row.locale === preferredLocale);
    return toAiReview(exact ?? rows[0]);
  }
);

/**
 * Which of `gameIds` already carry a review, in ANY language — the list
 * pages' "AI reviewed" badge.
 *
 * @design Language-agnostic, matching what the detail page will show
 * A review exists per (game, locale), but `getAiReviewForViewer` falls back to
 * the game's oldest review when the viewer's language has none. So a game with
 * only a Japanese review does show one to an `/en` reader, and the badge would
 * be lying if it appeared only for an exact locale match. `selectDistinct`
 * collapses a game's several rows to the one bit the caller needs.
 *
 * @design One query per page, never per card
 * Mirrors `getLikeMetaMap` / `getGameCommentMetaMap`: the list resolves every
 * card's badge in a single `IN (...)`, served by the `(game_id, locale)`
 * unique index. Do not "simplify" this into a per-card lookup.
 */
export async function getReviewedGameIdSet(gameIds: string[]): Promise<ReadonlySet<string>> {
  // An empty `IN ()` is a query with no possible rows — skip the round-trip.
  if (gameIds.length === 0) return new Set();
  const rows = await db
    .selectDistinct({ gameId: gameAiReviews.gameId })
    .from(gameAiReviews)
    .where(inArray(gameAiReviews.gameId, gameIds));
  return new Set(rows.map((row) => row.gameId));
}
