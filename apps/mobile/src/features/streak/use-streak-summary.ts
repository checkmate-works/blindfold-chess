import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import {
  type StreakSummary,
  streakSummary,
} from "@blindfold-chess/features/streak";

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
  const [summary, setSummary] = useState<StreakSummary | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void fetchStreak().then((result) => {
        if (!active || "error" in result) return;
        setSummary(streakSummary(result.streak));
      });
      return () => {
        active = false;
      };
    }, []),
  );

  return summary;
}
