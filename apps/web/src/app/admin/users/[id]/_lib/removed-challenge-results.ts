import { and, desc, eq, inArray, isNotNull } from 'drizzle-orm';
import 'server-only';

import { challengeResults, db, moderationActions } from '@/lib/db';
import type { DbTxOrDb } from '@/lib/db/types';

/**
 * One of a member's challenge results that moderation removed, with the
 * removal's audit entry.
 *
 * The removal's audit entry targets the result (`target_type =
 * 'challenge_result'`), not the member, so it never appears among the
 * member-targeted moderation entries the user detail page lists. It is found
 * from the member's soft-deleted results instead.
 */
export type RemovedChallengeResult = {
  id: string;
  menuType: string;
  leaderboardKey: string;
  score: number;
  incorrectAnswers: number;
  /** Whole seconds. */
  timeTaken: number;
  recordedAt: Date;
  /** When the audit entry was written; the row's `deleted_at` if the entry is missing. */
  removedAt: Date;
  /** `null` when the audit entry is missing. */
  reason: string | null;
  /** The removing admin; `null` when the audit entry is missing. */
  actorId: string | null;
};

type RemovedRow = {
  id: string;
  menuType: string;
  leaderboardKey: string;
  score: number;
  incorrectAnswers: number;
  timeTaken: number;
  createdAt: Date;
  deletedAt: Date;
};

type RemovalEntry = {
  targetId: string;
  reason: string | null;
  actorId: string;
  createdAt: Date;
};

/**
 * Pairs each removed result with its latest removal entry. `entries` must be
 * newest first. A result whose entry is missing keeps its `deleted_at` as the
 * removal time, so a removal is never hidden for lack of an audit entry.
 */
export function pairRemovedResults(
  rows: readonly RemovedRow[],
  entries: readonly RemovalEntry[]
): RemovedChallengeResult[] {
  const latestByResult = new Map<string, RemovalEntry>();
  for (const entry of entries) {
    if (!latestByResult.has(entry.targetId)) latestByResult.set(entry.targetId, entry);
  }
  return rows.map((row) => {
    const entry = latestByResult.get(row.id);
    return {
      id: row.id,
      menuType: row.menuType,
      leaderboardKey: row.leaderboardKey,
      score: row.score,
      incorrectAnswers: row.incorrectAnswers,
      timeTaken: row.timeTaken,
      recordedAt: row.createdAt,
      removedAt: entry?.createdAt ?? row.deletedAt,
      reason: entry?.reason ?? null,
      actorId: entry?.actorId ?? null,
    };
  });
}

/** The member's removed challenge results, most recently removed first. */
export async function fetchRemovedChallengeResults(
  userId: string,
  executor: DbTxOrDb = db
): Promise<RemovedChallengeResult[]> {
  const rows = await executor
    .select({
      id: challengeResults.id,
      menuType: challengeResults.menuType,
      leaderboardKey: challengeResults.leaderboardKey,
      score: challengeResults.score,
      incorrectAnswers: challengeResults.incorrectAnswers,
      timeTaken: challengeResults.timeTaken,
      createdAt: challengeResults.createdAt,
      deletedAt: challengeResults.deletedAt,
    })
    .from(challengeResults)
    .where(and(eq(challengeResults.userId, userId), isNotNull(challengeResults.deletedAt)))
    .orderBy(desc(challengeResults.deletedAt));
  if (rows.length === 0) return [];

  const entries = await executor
    .select({
      targetId: moderationActions.targetId,
      reason: moderationActions.reason,
      actorId: moderationActions.actorId,
      createdAt: moderationActions.createdAt,
    })
    .from(moderationActions)
    .where(
      and(
        eq(moderationActions.targetType, 'challenge_result'),
        eq(moderationActions.action, 'delete_challenge_result'),
        inArray(
          moderationActions.targetId,
          rows.map((r) => r.id)
        )
      )
    )
    .orderBy(desc(moderationActions.createdAt));

  return pairRemovedResults(
    rows.map((r) => ({ ...r, deletedAt: r.deletedAt as Date })),
    entries
  );
}
