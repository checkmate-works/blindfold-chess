import { useMemo } from "react";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { ListIcon, ListRow, ListSection } from "../../components";
import {
  type GameToStartFrom,
  newGameParamsAt,
} from "../ai-game/lib/start-params";

/**
 * New Game From This Position (この局面から新しい対局): the row under a
 * reviewed game's board that takes the position shown into a new game
 * against the AI. Both reviews carry it, a game saved on the device and a
 * published one.
 *
 * @description
 * It opens the setup screen rather than a game, as the web does: the game's
 * starting position, the moves up to the one shown, and the side its player
 * had are filled in, and the player looks at them before starting. The
 * strength and the blindfold settings are not sent. The setup screen takes
 * no strength and opens with the player's own saved values, and a published
 * game's opponent may be Maia, whose strength is not one the app can play.
 *
 * It is drawn from the first move on, wherever the game is not over in the
 * position itself (`newGameParamsAt`). That includes the last position of a
 * game that was resigned, which is one worth playing on. The web leaves the
 * last position out, but only because its move navigation folds the last
 * move into "latest", not because nothing can be started there.
 *
 * The moves sheet during a game does not carry it: that list does not pick
 * a position. A game left unfinished has the row on its review.
 */
export function NewGameFromPosition({
  game,
  ply,
}: {
  game: GameToStartFrom;
  /** The ply on the board: 0 for the start, n after the n-th move. */
  ply: number;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useMemo(() => newGameParamsAt(game, ply), [game, ply]);
  if (params === null) return null;

  return (
    <ListSection>
      <ListRow
        title={t("gameHistory.newGameFromPosition")}
        leading={<ListIcon ionicon="git-branch-outline" />}
        onPress={() => router.push({ pathname: "/play/ai-game", params })}
        testID="new-game-from-position"
      />
    </ListSection>
  );
}
