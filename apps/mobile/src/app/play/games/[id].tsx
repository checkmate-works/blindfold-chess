import { useMemo } from "react";
import { Share } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { Button, ListRow, ModeButtonRow, Screen } from "../../../components";
import {
  deleteSavedGame,
  type SavedGame,
} from "../../../features/game-history/game-history";
import { GameReview } from "../../../features/game-history/GameReview";
import {
  reviewedGameOfSaved,
  reviewedGamePgn,
} from "../../../features/game-history/reviewed-game";
import { useSavedGames } from "../../../features/game-history/useSavedGames";
import { postScreenNotice } from "../../../navigation/screen-notice";
import { ScreenNoticeSnackbar } from "../../../navigation/ScreenNoticeSnackbar";
import { useTheme } from "../../../theme";

/**
 * One saved game, reviewed (`GameReview`), with the ways to use it: resume
 * a game in progress, replay it from memory in recall, share the PGN, or
 * delete it. Resume (or recall, for a finished game) is pinned under the
 * page; the rarer Share and Delete end it.
 */
export default function SavedGameScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { games } = useSavedGames();
  const game = games?.find((g) => g.id === id);

  if (!game) {
    return <Screen edges={["bottom"]}>{null}</Screen>;
  }
  return <SavedGameReview game={game} />;
}

function SavedGameReview({ game }: { game: SavedGame }) {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const reviewed = useMemo(() => reviewedGameOfSaved(game), [game]);
  const inProgress = game.result === undefined;

  const pgn = reviewedGamePgn(reviewed, {
    player: t("gameHistory.you"),
    opponent: t("gameHistory.engine", { level: game.skillLevel }),
  });

  const handleDelete = () => {
    // No confirmation: the notice the list shows carries Undo, which is
    // the cheaper safeguard for a deletion that can be taken back (HIG:
    // no alert for a common, undoable action). Deleted: the list it goes
    // back to says so. Not deleted: this page stays and says so, rather
    // than nothing happening.
    void deleteSavedGame(game.id).then(
      () => {
        router.back();
        postScreenNotice({ kind: "gameDeleted", game });
      },
      () => postScreenNotice({ kind: "gameDeleteFailed" }),
    );
  };

  const resume = () =>
    router.push({
      pathname: "/play/ai-game/session",
      params: { resume: game.id },
    });
  const recall = () =>
    router.push({
      pathname: "/practice/recall/session",
      params: { pgn, color: game.playerColor },
    });

  return (
    <GameReview
      game={reviewed}
      pgn={pgn}
      facts={
        <ListRow
          title={t("gameHistory.levelLabel")}
          value={String(game.skillLevel)}
        />
      }
      actions={
        <>
          <Button
            title={t("gameHistory.share")}
            variant="outline"
            fullWidth
            onPress={() => void Share.share({ message: pgn })}
          />
          <Button
            title={t("gameHistory.delete")}
            variant="ghost"
            fullWidth
            onPress={handleDelete}
            textStyle={{ color: colors.destructive }}
          />
        </>
      }
      notice={<ScreenNoticeSnackbar />}
      footer={
        inProgress ? (
          <ModeButtonRow
            secondary={{ title: t("gameHistory.recall"), onPress: recall }}
            primary={{
              title: t("gameHistory.resume"),
              icon: "play",
              onPress: resume,
            }}
          />
        ) : (
          <Button
            title={t("gameHistory.recall")}
            size="lg"
            fullWidth
            onPress={recall}
          />
        )
      }
    />
  );
}
