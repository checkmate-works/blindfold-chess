import { useEffect, useState } from "react";
import { StyleSheet } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { useAuth } from "../../../auth/use-auth";
import {
  AboveFloatingActionButton,
  FLOATING_ACTION_BUTTON_ROOM,
  FloatingOverTab,
  ListRow,
  ListSection,
  SegmentedControl,
  SkeletonListRow,
  TabScrollView,
} from "../../../components";
import { NewGameButton } from "../../../features/ai-game/components/NewGameButton";
import { GameRankGoals } from "../../../features/game-history/GameRankGoals";
import { GameRow } from "../../../features/game-history/GameRow";
import { PublishNudge } from "../../../features/game-history/PublishNudge";
import { SavedGameSortChips } from "../../../features/game-history/SavedGameSortChips";
import {
  sortSavedGames,
  type SavedGameSort,
} from "../../../features/game-history/sort-saved-games";
import { useSavedGames } from "../../../features/game-history/useSavedGames";
import { ModerationSnackbar } from "../../../features/moderation";
import { PublishGameButton } from "../../../features/shared-games/PublishGameButton";
import { SharedGamesList } from "../../../features/shared-games/SharedGamesList";
import { ScreenNoticeSnackbar } from "../../../navigation/ScreenNoticeSnackbar";
import { spacing } from "../../../theme";

/** Rows of recent games shown before "see all". */
const RECENT_COUNT = 5;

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
 * Without accounts in the build (no backend), there are no published games
 * to show: the switch is left out and the tab is the player's own games.
 */
export default function PlayTab() {
  const { t } = useTranslation();
  const auth = useAuth();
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
            onChange={setSide}
            testIDPrefix="play-side-"
          />
        ) : null}

        {shown === "mine" ? <OwnGames /> : <SharedGamesList />}
      </TabScrollView>
      <FloatingOverTab>
        {shown === "mine" ? <NewGameButton /> : <PublishGameButton />}
        <AboveFloatingActionButton>
          <ScreenNoticeSnackbar />
          <ModerationSnackbar />
        </AboveFloatingActionButton>
      </FloatingOverTab>
    </>
  );
}

/**
 * The games played on this device: the order they are in, the first few of
 * them, "See all" past those, and the ranks a won game earns.
 *
 * @description
 * The list has no heading: the side switch over it already names it. "See
 * all" opens the full list in the order chosen here. The order is left out
 * once the list is known to be empty, when there is nothing to put in order;
 * until the first read answers it is drawn, so the rows do not move down
 * under it.
 */
function OwnGames() {
  const { t } = useTranslation();
  const router = useRouter();
  const { games, reload } = useSavedGames();
  const [sort, setSort] = useState<SavedGameSort>("lastPlayed");

  // A fragment, so each part of this side is a child of the tab's scroll
  // view and takes its spacing; a notice for this side goes before the list.
  return (
    <>
      <PublishNudge games={games} />
      {games === null || games.length > 0 ? (
        <SavedGameSortChips value={sort} onChange={setSort} />
      ) : null}
      <ListSection>
        {games === null ? (
          // The first read has not answered: neither the rows nor "no
          // games" yet, so the list does not flash the wrong one.
          <SkeletonListRow subtitle />
        ) : games.length > 0 ? (
          [
            ...sortSavedGames(games, sort)
              .slice(0, RECENT_COUNT)
              .map((game) => (
                <GameRow key={game.id} game={game} onDeleted={reload} />
              )),
            ...(games.length > RECENT_COUNT
              ? [
                  <ListRow
                    key="all"
                    title={t("gameHistory.seeAll", { count: games.length })}
                    onPress={() =>
                      router.push({ pathname: "/play/games", params: { sort } })
                    }
                  />,
                ]
              : []),
          ]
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
});
