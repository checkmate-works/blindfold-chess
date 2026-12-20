'use server';

import { eq } from 'drizzle-orm';

import { getOptionalUser } from '@/lib/auth';
import { db, profiles } from '@/lib/db';
import { getBlockedUserIds } from '@/lib/moderation/block';
import { handleServerActionError } from '@/lib/server-action-error';

import { getPublicLeaderboard } from '../_lib/get-public-leaderboard';
import { getQueriesForPeriod } from '../_lib/period-queries';
import type {
  LeaderboardModule,
  LeaderboardPeriod,
  LeaderboardResult,
  LeaderboardRow,
} from '../_lib/types';

// ---------------------------------------------------------------------------
// Auth helper
// ---------------------------------------------------------------------------

async function getCurrentUserId(): Promise<string | null> {
  try {
    const user = await getOptionalUser();
    return user?.id ?? null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Main entry point
// ---------------------------------------------------------------------------

/**
 * Viewer-aware leaderboard page: the shared public ranking (see
 * `getPublicLeaderboard` in `../_lib/get-public-leaderboard.ts` — validation
 * and caching live there) plus the current user's own ranked row when they
 * are signed in and not on the requested page.
 *
 * Rows of members in a block with the viewer (either direction, the set
 * `getBlockedUserIds` gives) are left out, as the app's leaderboard leaves
 * them out (`loadMobileLeaderboardPage`): the filter runs here, on the page
 * already read from the shared cache, so the cached ranking stays the same
 * for every viewer and never holds anyone's blocks. Ranks and the total
 * count stay the board's own, so a page can show fewer than `PAGE_SIZE`
 * rows. A signed-out visitor, and so a crawler, sees every row. A failed
 * read of the blocks degrades to the unfiltered page, as the other
 * per-viewer reads here do: blocking hides a member from the viewer's own
 * screens and is not a privacy boundary.
 *
 * This is a Server Action because the interactive leaderboard UI pages it
 * from the client. It reads the auth cookie, so calling it from a Server
 * Component forces the route dynamic — static/ISR routes must call
 * `getPublicLeaderboard` directly instead.
 */
export async function getLeaderboard(
  module: LeaderboardModule,
  key: string,
  period: LeaderboardPeriod,
  page: number
): Promise<LeaderboardResult> {
  const { rows, totalCount } = await getPublicLeaderboard(module, key, period, page);
  if (rows.length === 0 && totalCount === 0) {
    return { rows, totalCount, currentUserRank: null, viewerHidden: false };
  }

  const currentUserId = await getCurrentUserId();

  // A failed per-viewer lookup degrades to "no own-rank row" rather than
  // discarding the already-fetched public ranking.
  let currentUserRank: LeaderboardRow | null = null;
  let viewerHidden = false;
  if (currentUserId) {
    try {
      // A hidden viewer's ranked-row lookup would return null anyway (the
      // score source filters them out); reading the flag lets the UI say
      // "hidden by your settings" instead of silently showing nothing.
      const [profile] = await db
        .select({ hiddenFromLeaderboard: profiles.hiddenFromLeaderboard })
        .from(profiles)
        .where(eq(profiles.id, currentUserId))
        .limit(1);
      viewerHidden = profile?.hiddenFromLeaderboard ?? false;

      if (!viewerHidden && !rows.some((r) => r.userId === currentUserId)) {
        const { getUserRankedRow } = getQueriesForPeriod(period);
        currentUserRank = await getUserRankedRow(currentUserId, module, key);
      }
    } catch (error) {
      handleServerActionError(error, '[getLeaderboard]');
    }
  }

  return {
    rows: await withoutBlockedRows(rows, currentUserId),
    totalCount,
    currentUserRank,
    viewerHidden,
  };
}

async function withoutBlockedRows(
  rows: LeaderboardRow[],
  viewerId: string | null
): Promise<LeaderboardRow[]> {
  if (!viewerId) return rows;
  try {
    const blocked = new Set(await getBlockedUserIds(viewerId));
    return blocked.size === 0 ? rows : rows.filter((row) => !blocked.has(row.userId));
  } catch (error) {
    handleServerActionError(error, '[getLeaderboard] blocks');
    return rows;
  }
}
