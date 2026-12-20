import { useState } from "react";
import { ScrollView, StyleSheet } from "react-native";
import { useTranslation } from "react-i18next";

import {
  ListRow,
  ListSection,
  Screen,
  SegmentedControl,
  SkeletonListRow,
} from "../../../components";
import { GameRow } from "../../../features/game-history/GameRow";
import { MAX_SAVED_GAMES } from "../../../features/game-history/game-history";
import { ScreenNoticeSnackbar } from "../../../navigation/ScreenNoticeSnackbar";
import { useSavedGames } from "../../../features/game-history/useSavedGames";
import {
  SAVED_GAME_SORTS,
  sortSavedGames,
  type SavedGameSort,
} from "../../../features/game-history/sort-saved-games";
import { spacing } from "../../../theme";

/**
 * Every game kept on the device, the last played first or, switched above
 * the list, the last started first (`sortSavedGames`), as the web's
 * `/games` sorts. The switch is drawn from the first frame, whatever the
 * list holds, so the rows never move down when it would appear; the order
 * chosen is not remembered, as the web's is not.
 */
export default function SavedGamesScreen() {
  const { t } = useTranslation();
  const { games, reload } = useSavedGames();
  const [sort, setSort] = useState<SavedGameSort>("lastPlayed");
  return (
    <Screen edges={["bottom"]} wide>
      <ScrollView contentContainerStyle={styles.content}>
        <SegmentedControl
          // gameHistory.sort.{lastPlayed,created}
          options={SAVED_GAME_SORTS.map((value) => ({
            value,
            label: t(`gameHistory.sort.${value}`),
          }))}
          value={sort}
          onChange={setSort}
          testIDPrefix="saved-games-sort-"
        />
        <ListSection
          collection
          footer={`${t("gameHistory.note", { max: MAX_SAVED_GAMES })} ${t("gameHistory.deleteHint")}`}
        >
          {games === null ? (
            // The first read has not answered: neither the rows nor "no
            // games" yet, so the list does not flash the wrong one.
            <SkeletonListRow subtitle />
          ) : games.length > 0 ? (
            sortSavedGames(games, sort).map((game) => (
              <GameRow key={game.id} game={game} onDeleted={reload} />
            ))
          ) : (
            <ListRow title={t("gameHistory.empty")} />
          )}
        </ListSection>
      </ScrollView>
      <ScreenNoticeSnackbar />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.md,
    gap: spacing.lg,
  },
});
