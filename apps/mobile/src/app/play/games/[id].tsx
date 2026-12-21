import { useMemo, useState } from "react";
import { Share } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { useAuth } from "../../../auth/use-auth";
import { Button, ListRow, ModeButtonRow, Screen } from "../../../components";
import { showAuthPrompt } from "../../../features/account/auth-prompt";
import {
  deleteSavedGame,
  type SavedGame,
} from "../../../features/game-history/game-history";
import { GameReview } from "../../../features/game-history/GameReview";
import { NewGameFromPosition } from "../../../features/game-history/NewGameFromPosition";
import {
  reviewedGameOfSaved,
  reviewedGamePgn,
} from "../../../features/game-history/reviewed-game";
import { useSavedGames } from "../../../features/game-history/useSavedGames";
import {
  canPublishGame,
  withdrawSharedGame,
} from "../../../features/shared-games/publish-api";
import { confirmSharedGameWithdrawal } from "../../../features/shared-games/PublishGameForm";
import { postScreenNotice } from "../../../navigation/screen-notice";
import { ScreenNoticeSnackbar } from "../../../navigation/ScreenNoticeSnackbar";
import { useTheme } from "../../../theme";

/**
 * One saved game, reviewed (`GameReview`), with the ways to use it: the
 * main one pinned under the page, the rarer ones ending it.
 *
 * A finished game with moves can be published for other members. Once it
 * is, the game's facts say "Published" and Publish gives way to editing
 * what was published and withdrawing it (asked first: it cannot be
 * undone). Publishing is for registered members
 * only — a game published without an account is never shown in the app —
 * so a signed-out player, or one without a username, is led to
 * registration instead.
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
  const auth = useAuth();
  const [withdrawing, setWithdrawing] = useState(false);
  const hasBackend = auth.status !== "unavailable";
  const isPublished = game.sharedGameId !== undefined;
  // A published game keeps its rows whoever is signed in.
  const publishOffered = hasBackend && (canPublishGame(game) || isPublished);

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
  /**
   * Whether a publishing action may go ahead: a registered member is
   * signed in. Otherwise registration is offered, and nothing more.
   */
  const memberOrPrompt = () => {
    if (auth.status === "signedOut") {
      showAuthPrompt("signedOut", t, router);
      return false;
    }
    if (auth.status !== "signedIn") return false;
    if (auth.account?.username === null) {
      showAuthPrompt("username", t, router);
      return false;
    }
    return true;
  };
  const publish = () => {
    if (!memberOrPrompt()) return;
    router.push({
      pathname: "/play/games/publish",
      params: { gameId: game.id },
    });
  };
  const sharedGameId = game.sharedGameId;
  const editPublished = () => {
    if (!sharedGameId || !memberOrPrompt()) return;
    router.push({ pathname: "/play/games/publish", params: { sharedGameId } });
  };
  const withdraw = () => {
    if (!sharedGameId || withdrawing || !memberOrPrompt()) return;
    confirmSharedGameWithdrawal(t, () => {
      setWithdrawing(true);
      // The page stays: the saved game loses its shared id, which flips its
      // rows back to Publish, and the notice says why.
      void withdrawSharedGame(sharedGameId).then((result) => {
        setWithdrawing(false);
        postScreenNotice({
          kind:
            "ok" in result ? "sharedGameWithdrawn" : "sharedGameWithdrawFailed",
        });
      });
    });
  };

  const recall = () =>
    router.push({
      pathname: "/practice/recall/session",
      params: { pgn, color: game.playerColor },
    });

  return (
    <GameReview
      game={reviewed}
      pgn={pgn}
      belowBoard={({ ply }) => (
        <NewGameFromPosition game={reviewed} ply={ply} />
      )}
      facts={
        <>
          <ListRow
            title={t("gameHistory.levelLabel")}
            value={String(game.skillLevel)}
          />
          {publishOffered && sharedGameId ? (
            <ListRow
              title={t("sharedGames.publish.row.statusLabel")}
              value={t("sharedGames.publish.row.published")}
              testID="game-published"
            />
          ) : null}
        </>
      }
      actions={
        <>
          {publishOffered && !sharedGameId ? (
            <Button
              title={t("sharedGames.publish.row.publish")}
              variant="outline"
              fullWidth
              onPress={publish}
              testID="publish-game"
            />
          ) : null}
          {publishOffered && sharedGameId ? (
            <>
              <Button
                title={t("sharedGames.publish.row.edit")}
                variant="outline"
                fullWidth
                onPress={editPublished}
                disabled={withdrawing}
                testID="edit-published-game"
              />
              <Button
                title={t("sharedGames.publish.row.withdraw")}
                variant="ghost"
                fullWidth
                onPress={withdraw}
                loading={withdrawing}
                textStyle={{ color: colors.destructive }}
                testID="withdraw-published-game"
              />
            </>
          ) : null}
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
