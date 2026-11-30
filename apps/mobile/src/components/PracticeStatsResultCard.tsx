import { useTranslation } from "react-i18next";
import type { BasePracticeResult } from "@blindfold-chess/features/common";
import { PracticeResultCard } from "./PracticeResultCard";

type PracticeStatsResultCardProps = {
  result: BasePracticeResult;
  /**
   * The score of a module scored on something other than right answers —
   * the coordinate quiz's points — shown as a stat tile under the accuracy
   * graph.
   */
  score?: { label: string; value: string };
  /**
   * Leaves the average time per answer out of the stat lines, for a module
   * whose web result does (quadrants).
   */
  hideAverageTime?: boolean;
};

/**
 * A practice result as the accuracy graph plus small stat lines under it, as
 * the web's result: "Accuracy: 75.0% (3/4)" and "Avg. Time: 6.7s".
 *
 * The exact count and rate are a different kind of information from the graph
 * (a figure to compare with the last session, not a picture of this one), so
 * they are kept, but in the same quiet line as the pace instead of in large
 * type beside the graph's caption. The elapsed time is left out: a timed
 * session always runs its full length, so it only repeats the time limit the
 * player chose.
 */
export function PracticeStatsResultCard({
  result,
  score,
  hideAverageTime = false,
}: PracticeStatsResultCardProps) {
  const { t } = useTranslation();

  const statLines = [
    `${t("practiceResult.accuracy")}: ${result.accuracy.toFixed(1)}% (${result.correctAnswers}/${result.totalQuestions})`,
    ...(hideAverageTime
      ? []
      : [
          `${t("practiceResult.averageTime")}: ${result.averageTime.toFixed(1)}s`,
        ]),
  ];

  return (
    <PracticeResultCard
      scoreLabel={score?.label ?? t("practiceResult.correctAnswers")}
      scoreValue={
        score?.value ?? `${result.correctAnswers} / ${result.totalQuestions}`
      }
      statItems={score ? [score] : []}
      statLines={statLines}
      accuracy={{
        correct: result.correctAnswers,
        total: result.totalQuestions,
      }}
    />
  );
}
