import { useCallback, useRef, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { Stack, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";

import {
  AboveFloatingActionButton,
  BottomBar,
  Button,
  ListRow,
  ListSection,
  Screen,
  SkeletonListRow,
  useFloatingActionButtonClearance,
} from "../../../components";
import { NewGameButton } from "../../../features/ai-game/components/NewGameButton";
import { GameRow } from "../../../features/game-history/GameRow";
import {
  deleteSavedGames,
  MAX_SAVED_GAMES,
} from "../../../features/game-history/game-history";
import { HeaderTapGuard } from "../../../navigation/HeaderTapGuard";
import { postScreenNotice } from "../../../navigation/screen-notice";
import { ScreenNoticeSnackbar } from "../../../navigation/ScreenNoticeSnackbar";
import { SavedGameSortChips } from "../../../features/game-history/SavedGameSortChips";
import { useSavedGames } from "../../../features/game-history/useSavedGames";
import {
  SAVED_GAME_SORTS,
  sortSavedGames,
  type SavedGameSort,
} from "../../../features/game-history/sort-saved-games";
import { spacing, useTheme } from "../../../theme";

const NONE_SELECTED: ReadonlySet<string> = new Set();

/**
 * Every game kept on the device, the last played first or, chosen above
 * the list, the last started first (`sortSavedGames`), as the web's
 * `/games` sorts. The chips are drawn from the first frame, whatever the
 * list holds, so the rows never move down when they would appear; the order
 * chosen is not remembered, as the web's is not. `?sort=` opens the list in
 * the order the play tab's own list was in.
 *
 * @description
 * The "+" that starts a new game (`NewGameButton`) floats over the list, as
 * on the play tab, and is put away while games are being picked.
 *
 * **Deleting several at once.** The header's Select turns the rows into
 * things to pick, a game in progress as well as a finished one, and a bar at
 * the bottom deletes the picked ones together. It does not ask first: the
 * app asks only before what Undo cannot take back, and the notice that
 * follows (`gamesDeleted`) brings every one of them back, as it does for a
 * single deletion. The web confirms its bulk delete because there it is
 * final, and gives it a page of its own (`/games/bulk-delete`); for a list
 * of at most ten games (`MAX_SAVED_GAMES`) that would only be one more
 * screen, so here it is a mode of this one.
 *
 * The mode ends with the deletion, with Done, and when the screen is left,
 * so nobody comes back to rows that no longer open. A deletion that failed
 * keeps it, with the choice still made, to try again.
 */
export default function SavedGamesScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { games, reload } = useSavedGames();
  const params = useLocalSearchParams<{ sort?: string }>();
  const [sort, setSort] = useState<SavedGameSort>(
    () => SAVED_GAME_SORTS.find((s) => s === params.sort) ?? "lastPlayed",
  );
  const [selectMode, setSelectMode] = useState(false);
  const [picked, setPicked] = useState(NONE_SELECTED);
  // A second press before the first deletion is written must not post a
  // second notice.
  const deleting = useRef(false);

  const leaveSelectMode = useCallback(() => {
    setSelectMode(false);
    setPicked(NONE_SELECTED);
  }, []);
  useFocusEffect(useCallback(() => leaveSelectMode, [leaveSelectMode]));

  const hasGames = games !== null && games.length > 0;
  const selecting = selectMode && hasGames;
  // Read off the list as it is now, so a picked game that has gone from it
  // meanwhile is neither counted nor "restored" by Undo.
  const selected = (games ?? []).filter((game) => picked.has(game.id));
  const allSelected = hasGames && selected.length === games.length;

  const toggle = (id: string) => {
    setPicked((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  };

  const deleteSelected = () => {
    if (deleting.current) return;
    deleting.current = true;
    void deleteSavedGames(selected.map((game) => game.id))
      .then(
        () => {
          leaveSelectMode();
          postScreenNotice({ kind: "gamesDeleted", games: selected });
        },
        () => postScreenNotice({ kind: "gameDeleteFailed" }),
      )
      .finally(() => {
        deleting.current = false;
      });
  };

  const buttonClearance = useFloatingActionButtonClearance();
  const note = t("gameHistory.note", { max: MAX_SAVED_GAMES });
  return (
    <Screen edges={[]} wide>
      <Stack.Screen
        options={{
          headerRight: hasGames
            ? () => (
                <HeaderTapGuard>
                  <Button
                    title={t(
                      selecting
                        ? "gameHistory.selectDone"
                        : "gameHistory.select",
                    )}
                    variant="ghost"
                    size="sm"
                    onPress={
                      selecting ? leaveSelectMode : () => setSelectMode(true)
                    }
                    testID="saved-games-select"
                  />
                </HeaderTapGuard>
              )
            : undefined,
        }}
      />
      <View style={styles.body}>
        <ScrollView
          contentContainerStyle={[
            styles.content,
            !selecting && { paddingBottom: buttonClearance + spacing.md },
          ]}
        >
          <SavedGameSortChips value={sort} onChange={setSort} />
          {selecting ? (
            <Button
              title={t(
                allSelected
                  ? "gameHistory.deselectAll"
                  : "gameHistory.selectAll",
              )}
              variant="ghost"
              size="sm"
              style={styles.selectAll}
              onPress={() =>
                setPicked(
                  allSelected
                    ? NONE_SELECTED
                    : new Set(games.map((game) => game.id)),
                )
              }
              testID="saved-games-select-all"
            />
          ) : null}
          <ListSection
            collection
            // The hint is about the swipe and the hold, which are off while
            // games are being picked.
            footer={selecting ? note : `${note} ${t("gameHistory.deleteHint")}`}
          >
            {games === null ? (
              // The first read has not answered: neither the rows nor "no
              // games" yet, so the list does not flash the wrong one.
              <SkeletonListRow subtitle />
            ) : games.length > 0 ? (
              sortSavedGames(games, sort).map((game) => (
                <GameRow
                  key={game.id}
                  game={game}
                  onDeleted={reload}
                  selection={
                    selecting
                      ? {
                          selected: picked.has(game.id),
                          onToggle: () => toggle(game.id),
                        }
                      : undefined
                  }
                />
              ))
            ) : (
              <ListRow title={t("gameHistory.empty")} />
            )}
          </ListSection>
        </ScrollView>
        {selecting ? null : <NewGameButton />}
        {/* In the same place with and without the button: the deletion's
            notice arrives as the select mode ends, and a snackbar mounted
            anew for that would lose it, with its Undo. */}
        <AboveFloatingActionButton>
          <ScreenNoticeSnackbar />
        </AboveFloatingActionButton>
      </View>
      {selecting ? (
        <BottomBar>
          <Button
            title={t("gameHistory.deleteSelected", { count: selected.length })}
            // Red as the delete on a game's page is, not the `destructive`
            // variant, which is kept for what cannot be undone.
            variant="outline"
            size="lg"
            fullWidth
            disabled={selected.length === 0}
            textStyle={
              selected.length > 0 ? { color: colors.destructive } : undefined
            }
            onPress={deleteSelected}
            testID="saved-games-delete-selected"
          />
        </BottomBar>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: {
    flex: 1,
  },
  content: {
    padding: spacing.md,
    gap: spacing.lg,
  },
  selectAll: {
    alignSelf: "flex-start",
  },
});
