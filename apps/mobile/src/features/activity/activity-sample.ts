import { getRecentDays } from "@blindfold-chess/features/exp";

import type { ExpActivity } from "./activity-api";
import { ACTIVITY_DAYS } from "./activity-week";

/**
 * A made-up week, oldest day first, split between two practices. The
 * shape matters more than the figures: some days high, one day empty, so
 * the sample reads as a real week rather than a flat row of bars.
 */
const SAMPLE_WEEK: readonly Readonly<Record<string, number>>[] = [
  { coordinate_quiz: 80, legal_moves: 40 },
  {},
  { coordinate_quiz: 140, legal_moves: 120 },
  { coordinate_quiz: 60, legal_moves: 120 },
  { coordinate_quiz: 200, legal_moves: 140 },
  { coordinate_quiz: 90 },
  { coordinate_quiz: 100, legal_moves: 120 },
];

/**
 * The week a guest sees under mypage's sign-up card: `SAMPLE_WEEK` laid on
 * the last `ACTIVITY_DAYS` UTC days up to `asOf`, so the bars carry
 * this week's dates, as the real chart's do.
 */
export function sampleExpActivity(asOf: Date): ExpActivity {
  const days = getRecentDays(asOf, ACTIVITY_DAYS);
  const dailyByModule: Record<string, Record<string, number>> = {};
  const daily: Record<string, number> = {};
  days.forEach((day, i) => {
    const modules = SAMPLE_WEEK[i % SAMPLE_WEEK.length] ?? {};
    const total = Object.values(modules).reduce((sum, exp) => sum + exp, 0);
    if (total === 0) return;
    dailyByModule[day] = { ...modules };
    daily[day] = total;
  });
  return { daily, dailyByModule, asOf };
}
