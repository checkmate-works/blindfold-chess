import { View, StyleSheet } from "react-native";
import { useTranslation } from "react-i18next";
import type { Side } from "@blindfold-chess/types";
import { formatSkillLevelElo } from "@blindfold-chess/features/ai-game";

import { ListRow, ListSection } from "../../../components";
import { StreakFlame } from "../../streak/StreakLabel";
import { useStreakNote } from "../../streak/use-streak-note";
import { spacing } from "../../../theme";
import type { GameTermination } from "../hooks/useGameSession";
import type { PlayerResult, SkillLevel } from "../lib/types";
import { ResultHeadline } from "./ResultHeadline";

type ResultCardProps = {
  result: PlayerResult;
  termination: GameTermination;
  playerColor: Side;
  skillLevel: SkillLevel;
  moveCount: number;
  /** Exp granted for the game, once the server has answered. */
  earnedExp?: number;
};

/**
 * How a finished AI game went: the outcome and how it came about, then who
 * it was played against. Presentational only; the finish sheet owns what to
 * do next.
 *
 * The Exp row waits for the streak (連続練習日数) too, which it carries as a
 * quiet subtitle from two days up: the streak is read once the grant is in,
 * since the grant is what counted today, and holding the row until both
 * have answered keeps the row from growing a line after it appears.
 */
export function ResultCard({
  result,
  termination,
  playerColor,
  skillLevel,
  moveCount,
  earnedExp,
}: ResultCardProps) {
  const { t } = useTranslation();
  const streak = useStreakNote(earnedExp !== undefined);

  return (
    <View style={styles.container}>
      <ResultHeadline result={result} termination={termination} />
      <ListSection>
        <ListRow
          title={t("aiGame.result.playerColor")}
          // aiGame.setup.<Side>: aiGame.setup.white, aiGame.setup.black
          value={t(`aiGame.setup.${playerColor}`)}
          accessory="none"
        />
        <ListRow
          title={t("aiGame.result.skillLevel")}
          value={t("aiGame.setup.levelWithElo", {
            level: skillLevel,
            elo: formatSkillLevelElo(skillLevel),
          })}
          accessory="none"
        />
        <ListRow
          title={t("aiGame.result.moveCount")}
          value={String(moveCount)}
          accessory="none"
        />
        {earnedExp !== undefined && streak.settled ? (
          <ListRow
            title={t("aiGame.result.expEarned")}
            subtitle={
              streak.days !== null
                ? t("streak.note", { days: streak.days })
                : undefined
            }
            subtitleLeading={<StreakFlame />}
            value={`+${earnedExp}`}
            accessory="none"
          />
        ) : null}
      </ListSection>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.lg,
  },
});
