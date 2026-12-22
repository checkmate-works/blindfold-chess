import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { useAuth } from "../../../auth/use-auth";
import {
  Button,
  ListRow,
  ListSection,
  SegmentedControl,
  SkeletonListRow,
  TabScrollView,
} from "../../../components";
import { OtherStartsSheet } from "../../../features/ai-game/components/OtherStartsSheet";
import { GameRow } from "../../../features/game-history/GameRow";
import { PublishNudge } from "../../../features/game-history/PublishNudge";
import { useSavedGames } from "../../../features/game-history/useSavedGames";
import { ModerationSnackbar } from "../../../features/moderation";
import { SharedGamesList } from "../../../features/shared-games/SharedGamesList";
import { ScreenNoticeSnackbar } from "../../../navigation/ScreenNoticeSnackbar";
import { spacing } from "../../../theme";

/** Rows of recent games shown before "see all". */
const RECENT_COUNT = 5;

/** The tab's two sides: the games on this device, and every member's. */
const PLAY_SIDES = ["mine", "shared"] as const;
type PlaySide = (typeof PLAY_SIDES)[number];

/**
 * The play tab: a new game against the engine, then two sides switched by
 * a segmented control, the web's `/games` tabs: the games played on this
 * device ("Your games", the web's list, which the web also keeps in the
 * browser) and the games members published ("Shared games",
 * `SharedGamesList`). Recall is reached from the practice tab only.
 *
 * @description
 * The two sides are one screen with a switch rather than two routes, as on
 * the web: a second route pushed inside the tab would make the tab's root
 * two screens deep, and a tap on the tab's icon would then pop back to the
 * first instead of doing what it does on every other tab. The side chosen
 * is not remembered: the tab opens on the player's own games each time,
 * which is what most visits are for.
 *
 * "Start a game" is the same button in the same place on both sides, at
 * the top under nothing that loads: below the list it would sit under a
 * long list on one side and a few rows on the other. It is
 * drawn from the first frame, so it never moves. Right under it, a quiet
 * text button, "Other ways to start", opens a sheet (`OtherStartsSheet`) of
 * the starts that do not begin from the standard position: a choice most
 * games never use, so it stays one line and leaves the standard game one
 * tap away. It is not stopped when the device's game limit is reached: the
 * setup screen every start ends on stops the game and says why.
 *
 * Without accounts in the build (no backend), there are no published games
 * to show: the switch is left out and the tab is the player's own games.
 */
export default function PlayTab() {
  const { t } = useTranslation();
  const router = useRouter();
  const auth = useAuth();
  const [side, setSide] = useState<PlaySide>("mine");
  const [otherStartsOpen, setOtherStartsOpen] = useState(false);
  const showsSwitch = auth.status !== "unavailable";
  const shown = showsSwitch ? side : "mine";

  // The snackbars are the scroll view's siblings, not its children: the
  // scroll view stays the screen's first view, which the native header and
  // the tab bar look for to inset it and to collapse on scroll. The
  // moderation one shows the block notice, with its Undo, that a published
  // game's page leaves here when it closes on a block of its author.
  return (
    <>
      <TabScrollView>
        {/* One block, so the quiet button sits right under the one it is an
          alternative to rather than a section's gap away. */}
        <View style={styles.starts}>
          <Button
            title={t("aiGame.setup.startGame")}
            onPress={() => router.push("/play/ai-game")}
            size="lg"
            fullWidth
            testID="play-start-game"
          />
          <Button
            title={t("aiGame.starts.otherStarts")}
            variant="ghost"
            onPress={() => setOtherStartsOpen(true)}
            fullWidth
            testID="play-other-starts"
          />
        </View>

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
      <ScreenNoticeSnackbar />
      <ModerationSnackbar />
      <OtherStartsSheet
        visible={otherStartsOpen}
        onClose={() => setOtherStartsOpen(false)}
      />
    </>
  );
}

/**
 * The games played on this device, the newest first, and "See all" past
 * the first few.
 */
function OwnGames() {
  const { t } = useTranslation();
  const router = useRouter();
  const { games, reload } = useSavedGames();

  // A fragment, so each part of this side is a child of the tab's scroll
  // view and takes its spacing; a notice for this side goes before the list.
  return (
    <>
      <PublishNudge games={games} />
      <ListSection title={t("gameHistory.title")}>
        {games === null ? (
          // The first read has not answered: neither the rows nor "no
          // games" yet, so the list does not flash the wrong one.
          <SkeletonListRow subtitle />
        ) : games.length > 0 ? (
          [
            ...games
              .slice(0, RECENT_COUNT)
              .map((game) => (
                <GameRow key={game.id} game={game} onDeleted={reload} />
              )),
            ...(games.length > RECENT_COUNT
              ? [
                  <ListRow
                    key="all"
                    title={t("gameHistory.seeAll", { count: games.length })}
                    onPress={() => router.push("/play/games")}
                  />,
                ]
              : []),
          ]
        ) : (
          <ListRow title={t("gameHistory.empty")} />
        )}
      </ListSection>
    </>
  );
}

const styles = StyleSheet.create({
  starts: {
    gap: spacing.xs,
  },
});
