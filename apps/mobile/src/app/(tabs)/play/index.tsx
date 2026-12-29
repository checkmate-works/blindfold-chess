import { useEffect, useLayoutEffect, useState } from "react";
import { StyleSheet } from "react-native";
import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { useAuth } from "../../../auth/use-auth";
import {
  AboveFloatingActionButton,
  Button,
  FLOATING_ACTION_BUTTON_ROOM,
  FloatingActionBar,
  FloatingOverTab,
  ListRow,
  ListSection,
  SegmentedControl,
  SkeletonListRow,
  TabScrollView,
} from "../../../components";
import { NewGameButton } from "../../../features/ai-game/components/NewGameButton";
import {
  MAX_SAVED_GAMES,
  type SavedGame,
} from "../../../features/game-history/game-history";
import { GameRankGoals } from "../../../features/game-history/GameRankGoals";
import { GameRow } from "../../../features/game-history/GameRow";
import { PublishNudge } from "../../../features/game-history/PublishNudge";
import { SavedGameSortChips } from "../../../features/game-history/SavedGameSortChips";
import {
  sortSavedGames,
  type SavedGameSort,
} from "../../../features/game-history/sort-saved-games";
import {
  usePickedGames,
  type PickedGames,
} from "../../../features/game-history/use-picked-games";
import { useSavedGames } from "../../../features/game-history/useSavedGames";
import { ModerationSnackbar } from "../../../features/moderation";
import { PublishGameButton } from "../../../features/shared-games/PublishGameButton";
import { SharedGamesList } from "../../../features/shared-games/SharedGamesList";
import { HeaderTapGuard } from "../../../navigation/HeaderTapGuard";
import { ScreenNoticeSnackbar } from "../../../navigation/ScreenNoticeSnackbar";
import { spacing, useTheme } from "../../../theme";

/** The tab's two sides: the games on this device, and every member's. */
const PLAY_SIDES = ["mine", "shared"] as const;
type PlaySide = (typeof PLAY_SIDES)[number];

/**
 * The play tab: two sides switched by a segmented control, the web's `/games`
 * tabs, and over each a button that adds to its list: a new game against the
 * engine (`NewGameButton`), or publishing a finished one
 * (`PublishGameButton`). The sides are the games played on this device ("Your
 * games", the web's list, which the web also keeps in the browser) and the
 * games members published ("Shared games", `SharedGamesList`). Recall is
 * reached from the practice tab only.
 *
 * @description
 * The two sides are one screen with a switch rather than two routes, as on
 * the web: a second route pushed inside the tab would make the tab's root
 * two screens deep, and a tap on the tab's icon would then pop back to the
 * first instead of doing what it does on every other tab. The side chosen
 * is not remembered: the tab opens on the player's own games each time,
 * which is what most visits are for. Another screen can open the tab on a
 * side with `/play?side=<side>` (home's "All games" does, with the player's
 * own).
 *
 * The "+" is there for everyone: unlike the lists of puzzles or chunks, what
 * it starts needs no account. Publishing does, so a signed-out player has no
 * button over the sign-up offer.
 *
 * The player's own games are all here, with no fuller list behind them: a new
 * one is refused once the device keeps `MAX_SAVED_GAMES` (ten). The header's Select turns
 * their rows into things to pick, a game in progress as well as a finished
 * one, and a wide button in the "+"'s place deletes the picked ones together
 * (`usePickedGames`).
 *
 * Without accounts in the build (no backend), there are no published games
 * to show: the switch is left out and the tab is the player's own games.
 */
export default function PlayTab() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const auth = useAuth();
  const navigation = useNavigation();
  const { games, reload } = useSavedGames();
  const picked = usePickedGames(games);
  const [side, setSide] = useState<PlaySide>("mine");
  const router = useRouter();
  const { side: sideParam } = useLocalSearchParams<{ side?: string }>();
  // The tab stays mounted after it is left, on the side it was left on.
  // Clearing the param once applied makes every `?side=` a fresh request: the
  // same value twice in a row would otherwise not run this again.
  useEffect(() => {
    const asked = PLAY_SIDES.find((value) => value === sideParam);
    if (asked === undefined) return;
    // oxlint-disable-next-line react/set-state-in-effect -- the request comes from another screen, as a param, and is used up here
    setSide(asked);
    router.setParams({ side: undefined });
  }, [sideParam, router]);
  const showsSwitch = auth.status !== "unavailable";
  const shown = showsSwitch ? side : "mine";
  const picking = shown === "mine" && picked.picking;
  const canPick = shown === "mine" && games !== null && games.length > 0;

  const { start, stop } = picked;
  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: canPick
        ? () => (
            <HeaderTapGuard>
              <Button
                title={t(
                  picking ? "gameHistory.selectDone" : "gameHistory.select",
                )}
                variant="ghost"
                size="sm"
                onPress={picking ? stop : start}
                testID="saved-games-select"
              />
            </HeaderTapGuard>
          )
        : undefined,
    });
  }, [navigation, canPick, picking, start, stop, t]);

  // What floats is the scroll view's sibling, not its child: the scroll view
  // stays the screen's first view, which the native header and the tab bar
  // look for to inset it and to collapse on scroll. The moderation snackbar
  // shows the block notice, with its Undo, that a published game's page
  // leaves here when it closes on a block of its author.
  return (
    <>
      <TabScrollView contentContainerStyle={styles.content}>
        {showsSwitch ? (
          <SegmentedControl
            // sharedGames.list.sides.{mine,shared}
            options={PLAY_SIDES.map((value) => ({
              value,
              label: t(`sharedGames.list.sides.${value}`),
            }))}
            value={side}
            onChange={(next) => {
              stop();
              setSide(next);
            }}
            testIDPrefix="play-side-"
          />
        ) : null}

        {shown === "mine" ? (
          <OwnGames games={games} reload={reload} picked={picked} />
        ) : (
          <SharedGamesList />
        )}
      </TabScrollView>
      <FloatingOverTab>
        {picking ? (
          <FloatingActionBar>
            <Button
              title={t("gameHistory.deleteSelected", { count: picked.count })}
              // Red as the delete on a game's page is, not the `destructive`
              // variant, which is kept for what cannot be undone.
              variant="outline"
              size="lg"
              fullWidth
              disabled={picked.count === 0}
              textStyle={
                picked.count > 0 ? { color: colors.destructive } : undefined
              }
              onPress={picked.deletePicked}
              testID="saved-games-delete-selected"
            />
          </FloatingActionBar>
        ) : shown === "mine" ? (
          <NewGameButton />
        ) : (
          <PublishGameButton />
        )}
        {/* In the same place with and without the bar: the deletion's notice
            arrives as the picking ends, and a snackbar mounted anew for that
            would lose it, with its Undo. */}
        <AboveFloatingActionButton>
          <ScreenNoticeSnackbar />
          <ModerationSnackbar />
        </AboveFloatingActionButton>
      </FloatingOverTab>
    </>
  );
}

/**
 * The games played on this device, every one of them: the order they are in,
 * the games, and the ranks a won game earns.
 *
 * @description
 * The list has no heading: the side switch over it already names it. The
 * order is left out once the list is known to be empty, when there is nothing
 * to put in order; until the first read answers it is drawn, so the rows do
 * not move down under it. The order chosen is not remembered, as the web's is
 * not.
 */
function OwnGames({
  games,
  reload,
  picked,
}: {
  games: readonly SavedGame[] | null;
  reload: () => void;
  picked: PickedGames;
}) {
  const { t } = useTranslation();
  const [sort, setSort] = useState<SavedGameSort>("lastPlayed");
  const { picking } = picked;
  const note = t("gameHistory.note", { max: MAX_SAVED_GAMES });

  // A fragment, so each part of this side is a child of the tab's scroll
  // view and takes its spacing; a notice for this side goes before the list.
  return (
    <>
      <PublishNudge games={games} />
      {games === null || games.length > 0 ? (
        <SavedGameSortChips value={sort} onChange={setSort} />
      ) : null}
      {picking ? (
        <Button
          title={t(
            picked.allPicked
              ? "gameHistory.deselectAll"
              : "gameHistory.selectAll",
          )}
          variant="ghost"
          size="sm"
          style={styles.selectAll}
          onPress={picked.toggleAll}
          testID="saved-games-select-all"
        />
      ) : null}
      <ListSection
        // The hint is about the swipe and the hold, which are off while games
        // are being picked, and says nothing over an empty list.
        footer={
          picking || !games?.length
            ? note
            : `${note} ${t("gameHistory.deleteHint")}`
        }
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
                picking
                  ? {
                      selected: picked.isPicked(game.id),
                      onToggle: () => picked.toggle(game.id),
                    }
                  : undefined
              }
            />
          ))
        ) : (
          <ListRow title={t("gameHistory.empty")} />
        )}
      </ListSection>
      <GameRankGoals />
    </>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingBottom: FLOATING_ACTION_BUTTON_ROOM + spacing.md,
  },
  // Takes back half the tab's gap on either side: it belongs to the list under
  // it, and moves the rows down less as the picking starts.
  selectAll: {
    alignSelf: "flex-start",
    marginVertical: -spacing.md,
  },
});
