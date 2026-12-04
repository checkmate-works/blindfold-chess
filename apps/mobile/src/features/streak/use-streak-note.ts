import { useEffect, useState } from "react";

import { fetchStreak } from "./streak-api";
import { streakNoteDays } from "./streak-guards";

export type StreakNote = {
  /** The answer is in, note or no note; lets a caller hold a row until then. */
  settled: boolean;
  days: number | null;
};

/**
 * The streak (連続練習日数) note for a result screen, read once `ready`
 * turns true. Pass true only after the save that granted the result's Exp
 * has come back: that grant is what records today as a practice day, so
 * reading earlier would count without today.
 */
export function useStreakNote(ready: boolean): StreakNote {
  const [note, setNote] = useState<StreakNote>({ settled: false, days: null });

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    void fetchStreak().then((result) => {
      if (!cancelled) setNote({ settled: true, days: streakNoteDays(result) });
    });
    return () => {
      cancelled = true;
    };
  }, [ready]);

  return note;
}
