'use server';

import { handleServerActionError } from '@/lib/server-action-error';

import type { LeaderboardPeriod } from '../../_lib/types';
import type { ExpLeaderboardRow } from '../_lib/exp-ranking';
import { getExpRanking } from '../_lib/exp-ranking';

export type ExpLeaderboardResult = {
  rows: ExpLeaderboardRow[];
};

const EMPTY_RESULT: ExpLeaderboardResult = { rows: [] };

/**
 * The web's Exp ranking for `period`; a failed read shows the empty list
 * rather than the error page.
 */
export async function getExpLeaderboard(
  period: LeaderboardPeriod = 'all-time'
): Promise<ExpLeaderboardResult> {
  try {
    return { rows: await getExpRanking(period) };
  } catch (error) {
    handleServerActionError(error, '[getExpLeaderboard]');
    return EMPTY_RESULT;
  }
}
