import { useCallback, useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { Button, FormError, Screen } from "../../../components";
import { refreshAccount, useAuth } from "../../../auth/use-auth";
import { syncDojoProgress } from "../../../features/dojo/progress-sync";
import { rankUpHeadline } from "../../../features/dojo/rank-up";
import { RankUpSheet } from "../../../features/dojo/RankUpSheet";
import {
  loadSavedGame,
  markGamePublished,
  type SavedGame,
} from "../../../features/game-history/game-history";
import {
  canPublishGame,
  publishErrorKey,
  publishGame,
  readSharedGameText,
  type SharedGameText,
  updateSharedGame,
} from "../../../features/shared-games/publish-api";
import {
  PublishGameForm,
  PublishGameFormSkeleton,
} from "../../../features/shared-games/PublishGameForm";
import {
  postScreenNotice,
  type ScreenNoticeKind,
} from "../../../navigation/screen-notice";
import { spacing } from "../../../theme";

const EMPTY_TEXT: SharedGameText = { title: "", description: "" };
const NO_RANKS: readonly string[] = [];

/**
 * Publish a saved game (`?gameId=`, the device's game id), or edit what a
 * published game says (`?sharedGameId=`): the title and description, in
 * `PublishGameForm`. Either ends by going back to the screen it was opened
 * from, which says so (`gamePublished` / `sharedGameUpdated`).
 *
 * Opened only for a registered member: the entries (a saved game's page,
 * the finish sheet) lead a signed-out player, or one without a username, to
 * registration instead, because a game published without an account is
 * never shown in the app and its manage token would need a storage and
 * claim flow the app does not have.
 *
 * A published game's id is recorded on the saved game
 * (`markGamePublished`), which is what marks it published. A publication
 * that grants a rank (a win that meets the 1kyu / 1dan game requirement and
 * was never reported, as when it was played signed out) is announced with
 * `RankUpSheet`, as a reported game's rank is, and the dojo's progress and
 * the account are read again; the screen goes back once the sheet is
 * closed.
 *
 * Pushed on the root stack, never from inside the session modal: the
 * finish sheet closes the session first (`closeAndPush`).
 */
export default function PublishGameScreen() {
  const { gameId, sharedGameId } = useLocalSearchParams<{
    gameId?: string;
    sharedGameId?: string;
  }>();
  const { t } = useTranslation();

  return (
    <Screen edges={["bottom"]}>
      <Stack.Screen
        options={{
          title: t(
            sharedGameId
              ? "sharedGames.publish.editTitle"
              : "sharedGames.publish.title",
          ),
        }}
      />
      {sharedGameId ? (
        <EditSharedGame sharedGameId={sharedGameId} />
      ) : (
        <PublishSavedGame gameId={gameId ?? ""} />
      )}
    </Screen>
  );
}

/** Back to the screen the form was opened from, saying what it did. */
function useLeave() {
  const router = useRouter();
  return useCallback(
    (notice: ScreenNoticeKind) => {
      if (router.canGoBack()) router.back();
      else router.replace("/play/games");
      postScreenNotice(notice);
    },
    [router],
  );
}

function PublishSavedGame({ gameId }: { gameId: string }) {
  const { t } = useTranslation();
  const auth = useAuth();
  const userId = auth.account?.userId;
  const leave = useLeave();
  // The game as it stood when the form opened, read once: after the writes
  // still queued (the finish sheet opens this a moment after the game's last
  // move was saved), and not again, so that the game reading as published
  // once the server has taken it cannot swap the form for "can't be
  // published" while the screen leaves. Null when it is not on the device.
  const [game, setGame] = useState<SavedGame | null | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    void loadSavedGame(gameId).then(
      (loaded) => {
        if (!cancelled) setGame(loaded);
      },
      () => {
        if (!cancelled) setGame(null);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [gameId]);
  const [grantedRanks, setGrantedRanks] = useState<readonly string[]>(NO_RANKS);

  if (game === undefined) return <PublishGameFormSkeleton />;
  if (!game || !canPublishGame(game)) {
    return (
      <View style={styles.message}>
        <FormError message={t("sharedGames.publish.gameUnavailable")} />
      </View>
    );
  }

  const submit = async (text: SharedGameText) => {
    const answer = await publishGame(game, text);
    if ("error" in answer) return answer.error;
    // Published even if this write fails; the page then still offers to
    // publish it, which the player can see and the server would take as a
    // second game, so it is worth one more try rather than none.
    await markGamePublished(game.id, answer.id).catch(() =>
      markGamePublished(game.id, answer.id).catch(() => undefined),
    );
    setGrantedRanks(answer.grantedRanks);
    if (answer.grantedRanks.length > 0) {
      void refreshAccount();
      if (userId !== undefined) void syncDojoProgress(userId);
    }
    // No rank the sheet can name (none, or only slugs this build does not
    // know): nothing to announce, and a sheet that never opens would never
    // close either, so the screen leaves at once.
    if (rankUpHeadline(answer.grantedRanks) === undefined) {
      leave({ kind: "gamePublished" });
    }
    return null;
  };

  return (
    <>
      <PublishGameForm
        initial={EMPTY_TEXT}
        submitTitle={t("sharedGames.publish.submit")}
        onSubmit={submit}
      />
      <RankUpSheet
        granted={grantedRanks}
        onClose={() => leave({ kind: "gamePublished" })}
      />
    </>
  );
}

type LoadedText =
  | { readonly kind: "loading" }
  | { readonly kind: "loaded"; readonly text: SharedGameText }
  | { readonly kind: "failed"; readonly error: string };

function EditSharedGame({ sharedGameId }: { sharedGameId: string }) {
  const { t } = useTranslation();
  const leave = useLeave();
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<LoadedText>({ kind: "loading" });

  useEffect(() => {
    let cancelled = false;
    void readSharedGameText(sharedGameId).then((answer) => {
      if (cancelled) return;
      setLoaded(
        "error" in answer
          ? { kind: "failed", error: answer.error }
          : { kind: "loaded", text: answer },
      );
    });
    return () => {
      cancelled = true;
    };
  }, [sharedGameId, attempt]);

  if (loaded.kind === "loading") return <PublishGameFormSkeleton />;
  if (loaded.kind === "failed") {
    return (
      <View style={styles.message}>
        <FormError
          message={
            loaded.error === "notFound"
              ? t(publishErrorKey("notFound"))
              : t("sharedGames.publish.loadFailed")
          }
        />
        {loaded.error === "notFound" ? null : (
          <Button
            title={t("sharedGames.publish.retry")}
            variant="outline"
            fullWidth
            onPress={() => {
              setLoaded({ kind: "loading" });
              setAttempt((n) => n + 1);
            }}
          />
        )}
      </View>
    );
  }

  const submit = async (text: SharedGameText) => {
    const answer = await updateSharedGame(sharedGameId, text);
    if ("error" in answer) return answer.error;
    leave({ kind: "sharedGameUpdated" });
    return null;
  };

  return (
    <PublishGameForm
      initial={loaded.text}
      submitTitle={t("sharedGames.publish.save")}
      onSubmit={submit}
    />
  );
}

const styles = StyleSheet.create({
  message: {
    padding: spacing.lg,
    gap: spacing.lg,
  },
});
