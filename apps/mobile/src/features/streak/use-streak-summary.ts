import {
  type StreakDisplay,
  type StreakSummary,
  streakSummary,
} from "@blindfold-chess/features/streak";

import { useFocusedRead } from "../../lib/use-focused-read";
import { fetchStreak } from "./streak-api";

/**
 * The streak (連続練習日数) figures for mypage's activity section, or null
 * for none (`streakSummary` decides which figures are worth showing).
 *
 * Read again whenever the screen comes back into view, like the activity
 * beside it, so a practice finished in between shows on return. A failed
 * read keeps what was already shown: a missing line is harmless, and one
 * that blinks out on a bad connection would read as a lost streak.
 */
export function useStreakSummary(): StreakSummary | null {
  const { result } = useFocusedRead<{ streak: StreakDisplay }>(
    "streak",
    async () => {
      const answer = await fetchStreak();
      return "error" in answer ? "failed" : answer;
    },
  );
  return result !== null && typeof result === "object"
    ? streakSummary(result.streak)
    : null;
}
