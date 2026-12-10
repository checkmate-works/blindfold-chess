import { ScrollView, StyleSheet } from "react-native";
import { useTranslation } from "react-i18next";

import {
  ListRow,
  ListSection,
  Screen,
  SkeletonListRow,
} from "../../../components";
import { GameRow } from "../../../features/game-history/GameRow";
import { MAX_SAVED_GAMES } from "../../../features/game-history/game-history";
import { ScreenNoticeSnackbar } from "../../../navigation/ScreenNoticeSnackbar";
import { useSavedGames } from "../../../features/game-history/useSavedGames";
import { spacing } from "../../../theme";

/** Every game kept on the device, newest first. */
export default function SavedGamesScreen() {
  const { t } = useTranslation();
  const { games, reload } = useSavedGames();
  return (
    <Screen edges={["bottom"]} wide>
      <ScrollView contentContainerStyle={styles.content}>
        <ListSection
          collection
          footer={`${t("gameHistory.note", { max: MAX_SAVED_GAMES })} ${t("gameHistory.deleteHint")}`}
        >
          {games === null ? (
            // The first read has not answered: neither the rows nor "no
            // games" yet, so the list does not flash the wrong one.
            <SkeletonListRow subtitle />
          ) : games.length > 0 ? (
            games.map((game) => (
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
  },
});
