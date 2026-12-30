import { useMemo, useState } from "react";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { mayHaveUsername } from "../../auth/membership";
import { useAuth } from "../../auth/use-auth";
import {
  BottomSheet,
  FloatingActionButton,
  ListIcon,
  ListRow,
  ListSection,
  SkeletonListRow,
} from "../../components";
import { formatLocalDate } from "../../lib/format-local-date";
import { playedMoveCount } from "../ai-game/lib/start-params";
import type { SavedGame } from "../game-history/game-history";
import { SideMark } from "../game-history/SideMark";
import { useSavedGames } from "../game-history/useSavedGames";
import { canPublishGame } from "./publish-api";

/**
 * The button floating over the published games: opens a sheet of the
 * finished games on this device not yet published, one of which opens the
 * publish form.
 *
 * @description
 * It stands where the play tab's other side has the "+" of a new game
 * (`NewGameButton`), so it carries the share mark and never a "+": the two are
 * told apart by the glyph, not only by the side they are on.
 *
 * With nothing to publish the button stays and the sheet says so, with the
 * way to a new game, rather than the button coming and going with the games
 * on the device.
 *
 * Only a registered member may publish from the app, so nobody else has the
 * button: the list's place is then taken by the offer to sign up, which is
 * the one thing to do there.
 */
export function PublishGameButton() {
  const { t } = useTranslation();
  const router = useRouter();
  const isMember = mayHaveUsername(useAuth());
  const { games } = useSavedGames();
  const [picking, setPicking] = useState(false);
  const publishable = useMemo(() => games?.filter(canPublishGame), [games]);

  if (!isMember) return null;

  // Closed in the same step as the push, as a sheet that leads to another
  // screen does: the sheet is this tab's, not a modal screen, so the screen
  // opens over the tab.
  const closeAnd = (go: () => void) => () => {
    setPicking(false);
    go();
  };

  return (
    <>
      <FloatingActionButton
        icon="share-social"
        onPress={() => setPicking(true)}
        accessibilityLabel={t("sharedGames.list.publish")}
        testID="shared-games-publish"
      />
      <BottomSheet
        visible={picking}
        onClose={() => setPicking(false)}
        title={t("sharedGames.list.pickTitle")}
      >
        <ListSection>
          {publishable === undefined ? (
            <SkeletonListRow subtitle />
          ) : publishable.length > 0 ? (
            publishable.map((game) => (
              <PublishableGameRow
                key={game.id}
                game={game}
                onPress={closeAnd(() =>
                  router.push({
                    pathname: "/play/games/publish",
                    params: { gameId: game.id },
                  }),
                )}
              />
            ))
          ) : (
            [
              <ListRow
                key="empty"
                title={t("sharedGames.list.pickEmpty")}
                testID="shared-games-pick-empty"
              />,
              <ListRow
                key="new"
                title={t("aiGame.starts.newGame")}
                leading={<ListIcon ionicon="add" />}
                onPress={closeAnd(() => router.push("/play/ai-game"))}
                testID="shared-games-pick-new"
              />,
            ]
          )}
        </ListSection>
      </BottomSheet>
    </>
  );
}

/**
 * A saved game as the publish sheet offers it: the same words as its row in
 * the games list, without that row's swipe to delete, since a tap here only
 * picks it.
 */
function PublishableGameRow({
  game,
  onPress,
}: {
  game: SavedGame;
  onPress: () => void;
}) {
  const { t, i18n } = useTranslation();
  // gameHistory.result.{win,loss,draw}, gameHistory.side.{white,black}
  const resultText = game.result ? t(`gameHistory.result.${game.result}`) : "";
  const sideText = t(`gameHistory.side.${game.playerColor}`);
  const subtitle = t("gameHistory.rowDetail", {
    level: game.skillLevel,
    moves: playedMoveCount({
      total: game.moves.length,
      setupPlies: game.setupPlies,
    }),
    date: formatLocalDate(game.finishedAt, i18n.language),
  });
  return (
    <ListRow
      title={resultText}
      subtitle={subtitle}
      trailing={<SideMark side={game.playerColor} />}
      accessibilityLabel={`${resultText} · ${sideText}, ${subtitle}`}
      onPress={onPress}
      testID={`shared-games-pick-${game.id}`}
    />
  );
}
