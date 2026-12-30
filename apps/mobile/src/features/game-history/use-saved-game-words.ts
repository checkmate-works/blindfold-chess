import { useTranslation } from "react-i18next";

import { playedMoveCount } from "@blindfold-chess/features/game-record";

import { formatLocalDate } from "../../lib/format-local-date";
import type { SavedGame } from "./game-history";

/**
 * What a row says of a saved game: its result as the title (a game in
 * progress says so instead), then the level, the moves played and the date.
 * The row shows the player's side as a mark (`SideMark`), so only the label
 * a screen reader hears says it in words.
 */
export function useSavedGameWords(game: SavedGame): {
  readonly title: string;
  readonly subtitle: string;
  readonly label: string;
} {
  const { t, i18n } = useTranslation();
  // gameHistory.result.{win,loss,draw}, gameHistory.side.{white,black}
  const title = game.result
    ? t(`gameHistory.result.${game.result}`)
    : t("gameHistory.inProgress");
  const side = t(`gameHistory.side.${game.playerColor}`);
  const subtitle = t("gameHistory.rowDetail", {
    level: game.skillLevel,
    moves: playedMoveCount({
      total: game.moves.length,
      setupPlies: game.setupPlies,
    }),
    date: formatLocalDate(game.finishedAt, i18n.language),
  });
  return { title, subtitle, label: `${title} · ${side}, ${subtitle}` };
}
