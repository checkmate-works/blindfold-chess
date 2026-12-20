import type { LeaderboardRow } from '../_lib/types';

/**
 * The score `<td>` for a leaderboard row. The wrong answers and the time sit
 * under the player's name ({@link PlayerCell}'s `details`), as the mobile
 * app's row has them.
 */
export function ScoreCell({ row }: { row: LeaderboardRow }) {
  return (
    <td className="py-3 px-3 text-right tabular-nums font-semibold text-foreground w-20">
      {row.score}
    </td>
  );
}
