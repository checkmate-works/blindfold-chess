import { useCallback, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import {
  Stack,
  useFocusEffect,
  useLocalSearchParams,
  useRouter,
} from "expo-router";
import { useTranslation } from "react-i18next";

import { useAuth } from "../../../auth/use-auth";
import { Button, ListRow, Screen } from "../../../components";
import { MemberAvatar } from "../../../components/MemberAvatar";
import { GameReview } from "../../../features/game-history/GameReview";
import { NewGameFromPosition } from "../../../features/game-history/NewGameFromPosition";
import {
  reviewedGameOfShared,
  reviewedGamePgn,
} from "../../../features/game-history/reviewed-game";
import { LikeToggle } from "../../../features/likes/LikeButton";
import { MemberLink } from "../../../features/members/MemberLink";
import {
  ModerationSnackbar,
  PlayerActionsSheet,
  type ModeratedPlayer,
} from "../../../features/moderation";
import { useGameComments } from "../../../features/shared-games/GameComments";
import { boardPlyOfCommentPly } from "../../../features/shared-games/game-comment-thread";
import { confirmSharedGameWithdrawal } from "../../../features/shared-games/PublishGameForm";
import { withdrawSharedGame } from "../../../features/shared-games/publish-api";
import {
  sharedGameAuthorName,
  sharedGameOpponent,
} from "../../../features/shared-games/SharedGameRow";
import { SharedGamesSignUpOffer } from "../../../features/shared-games/SharedGamesList";
import {
  fetchSharedGame,
  sharedGameWebUrl,
  type SharedGameDetail,
} from "../../../features/shared-games/shared-games-api";
import { notifySharedGamesChanged } from "../../../features/shared-games/use-shared-games";
import { postScreenNotice } from "../../../navigation/screen-notice";
import { ScreenNoticeSnackbar } from "../../../navigation/ScreenNoticeSnackbar";
import {
  borderRadius,
  fontSize,
  fontWeight,
  spacing,
  touchTarget,
  useTheme,
} from "../../../theme";

/**
 * Shared Game (公開された対局): one game a member published, replayed, with
 * its title, description and author, its like, Share, and Report and Block
 * on the author's line (or, on the viewer's own game, editing and
 * withdrawing it). Pushed on the root stack, never as a modal: it leads on
 * to a member's profile and the publish form.
 *
 * @description
 * The game is replayed by `GameReview`, the same review a game saved on this
 * device gets: two screens drawing the board, the moves and the records
 * apart would let a fix reach only one. What only this page says comes in
 * through its slots. The opponent is put as its engine and Elo, never as a
 * level: a game published on the web may be a Maia game, which has no skill
 * level.
 *
 * The title and description are drawn as plain text, exactly as written: no
 * Markdown and no link detection, so an address a member wrote cannot be
 * tapped, which would turn a description into a way to send players to
 * spam, phishing or payment outside the app.
 *
 * Share hands the OS's share sheet the game's page on the web, because
 * whoever it goes to may not have the app. The page itself is the app's:
 * there is no button that opens the web's.
 *
 * Like other screens that show another member, it is closed to anyone who
 * is not a signed-in member with a username (the account offer stands in
 * its place). A game the server will not show this viewer (withdrawn,
 * removed, its author blocked either way, reported by the viewer) is one
 * line, "This game can't be shown". A report or a block made here takes the
 * page away, back to the list, which reads itself again without the game.
 *
 * A notification about a comment opens it as `?comment=<id>&ply=<n>`: the
 * board on the position after the comment's move, the comment scrolled into
 * sight under it and highlighted for a moment. A
 * comment on the game as a whole has no `ply` and opens on the starting
 * position, where those comments are shown. A comment that cannot be shown
 * any more leaves the page as the game on that position.
 */
export default function SharedGameScreen() {
  const { id, ply, comment } = useLocalSearchParams<{
    id: string;
    ply?: string;
    comment?: string;
  }>();
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const auth = useAuth();
  const isMember =
    auth.status === "signedIn" && auth.account?.username !== null;
  const locale = i18n.language;
  const request = isMember && id ? `${id}|${locale}` : null;

  const [answer, setAnswer] = useState<{
    request: string;
    result: SharedGameDetail | "notFound" | "failed";
  } | null>(null);
  const [attempt, setAttempt] = useState(0);

  // Read on every focus, not once: coming back from the publish form shows
  // the edited text. A failed read keeps the game already shown.
  useFocusEffect(
    useCallback(() => {
      if (request === null || !id) return;
      let active = true;
      void fetchSharedGame(id, locale).then((result) => {
        if (!active) return;
        setAnswer((prev) =>
          result === "failed" &&
          prev?.request === request &&
          typeof prev.result === "object"
            ? prev
            : { request, result },
        );
      });
      return () => {
        active = false;
      };
      // `attempt` reads it again after a failure's retry.
    }, [request, id, locale, attempt]), // eslint-disable-line react-hooks/exhaustive-deps
  );

  if (auth.status === "loading")
    return <Screen edges={["bottom"]}>{null}</Screen>;
  if (!isMember) {
    return (
      <Screen edges={["bottom"]} style={styles.message}>
        <SharedGamesSignUpOffer />
      </Screen>
    );
  }

  const result = answer?.request === request ? answer.result : null;
  if (result === null || typeof result === "string") {
    return (
      <Screen edges={["bottom"]} style={styles.center}>
        {result === null ? (
          <ActivityIndicator size="large" color={colors.primary} />
        ) : (
          <View style={styles.messageBody}>
            <Text
              style={[styles.messageText, { color: colors.foreground }]}
              testID={`shared-game-${result}`}
            >
              {result === "notFound"
                ? t("sharedGames.detail.notFound")
                : t("sharedGames.detail.loadFailed")}
            </Text>
            {result === "failed" ? (
              <Button
                title={t("sharedGames.list.retry")}
                variant="outline"
                onPress={() => setAttempt((n) => n + 1)}
              />
            ) : null}
          </View>
        )}
      </Screen>
    );
  }
  const focusCommentId = comment ? comment : undefined;
  return (
    <SharedGameReview
      game={result}
      initialPly={initialPlyOfParams(ply, focusCommentId)}
      focusCommentId={focusCommentId}
    />
  );
}

/**
 * The position a link opens the game on, from its `ply` parameter: a
 * comment's ply (the 0-based index of the move it is about) opens on the
 * position after that move. A link to a comment without one is to a
 * comment on the game as a whole, shown at the starting position. Otherwise
 * (no `ply`, or not a move index) the review opens on the final position.
 */
const MOVE_INDEX_PARAM = /^\d+$/;

function initialPlyOfParams(
  param: string | undefined,
  commentId: string | undefined,
): number | undefined {
  if (param === undefined) {
    return commentId === undefined ? undefined : boardPlyOfCommentPly(null);
  }
  if (!MOVE_INDEX_PARAM.test(param)) return undefined;
  return boardPlyOfCommentPly(Number(param));
}

function SharedGameReview({
  game,
  initialPly,
  focusCommentId,
}: {
  game: SharedGameDetail;
  initialPly: number | undefined;
  /** The comment a notification opened the page on. */
  focusCommentId: string | undefined;
}) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const auth = useAuth();
  const reviewed = useMemo(() => reviewedGameOfShared(game), [game]);
  const opponent = sharedGameOpponent(t, game);
  const authorName = sharedGameAuthorName(t, game);
  const pgn = reviewedGamePgn(reviewed, { player: authorName, opponent });
  const [actionsFor, setActionsFor] = useState<ModeratedPlayer | null>(null);
  const [withdrawing, setWithdrawing] = useState(false);
  const reported = useRef(false);
  const left = useRef(false);
  const author = game.author;
  const selfAvatarUrl =
    auth.status === "signedIn" ? auth.account?.avatarUrl : null;
  const avatarUrl = author ? author.avatarUrl : selfAvatarUrl;
  const date = new Date(game.createdAt).toLocaleDateString(i18n.language);
  const comments = useGameComments({
    game: {
      id: game.id,
      moves: reviewed.moves,
      startingFen: reviewed.startingFen,
      setupPlies: reviewed.setupPlies,
    },
    onActions: setActionsFor,
    focusCommentId,
  });

  // Once the game is reported or its author blocked, it is not this
  // viewer's to look at any more. Only once, as a report's "Block this
  // member too" does both. The page's snackbars read `left`, to leave the
  // notice of what was done here to the screen underneath.
  const leave = () => {
    if (left.current) return;
    left.current = true;
    if (router.canGoBack()) router.back();
    else router.replace("/play");
  };

  const share = () =>
    void Share.share({ message: sharedGameWebUrl(game.id, i18n.language) });

  const edit = () =>
    router.push({
      pathname: "/play/games/publish",
      params: { sharedGameId: game.id },
    });
  const withdraw = () => {
    if (withdrawing) return;
    confirmSharedGameWithdrawal(t, () => {
      setWithdrawing(true);
      void withdrawSharedGame(game.id).then((result) => {
        setWithdrawing(false);
        if ("ok" in result) {
          notifySharedGamesChanged();
          leave();
          postScreenNotice({ kind: "sharedGameWithdrawn" });
        } else {
          postScreenNotice({ kind: "sharedGameWithdrawFailed" });
        }
      });
    });
  };

  return (
    <>
      <Stack.Screen options={{ title: game.title }} />
      <GameReview
        game={reviewed}
        pgn={pgn}
        player={game.self ? "self" : "other"}
        initialPly={initialPly}
        belowBoard={(view) => (
          <>
            <NewGameFromPosition game={reviewed} ply={view.ply} />
            {comments.belowBoard(view)}
          </>
        )}
        belowMoves={comments.belowMoves}
        commentedMoveIndexes={comments.commentedMoveIndexes}
        facts={[
          <ListRow
            key="opponent"
            title={t("sharedGames.detail.opponentLabel")}
            value={opponent}
          />,
          ...(game.openingName
            ? [
                <ListRow
                  key="opening"
                  title={t("sharedGames.detail.openingLabel")}
                  value={game.openingName}
                />,
              ]
            : []),
        ]}
        actions={
          <>
            <View
              style={[
                styles.about,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.panelBorder,
                },
              ]}
              testID="shared-game-about"
            >
              {/* Plain text on purpose: no Markdown, no link detection. */}
              <Text
                accessibilityRole="header"
                style={[styles.title, { color: colors.foreground }]}
              >
                {game.title}
              </Text>
              {game.description ? (
                <Text
                  style={[styles.description, { color: colors.foreground }]}
                  testID="shared-game-description"
                >
                  {game.description}
                </Text>
              ) : null}
              {game.self && !game.checked ? (
                <Text
                  style={[styles.note, { color: colors.mutedForeground }]}
                  testID="shared-game-in-review"
                >
                  {t("sharedGames.detail.inReviewNote")}
                </Text>
              ) : null}
              <View style={styles.authorLine}>
                <MemberLink
                  username={author ? author.username : null}
                  name={authorName}
                  accessibilityLabel={`${authorName}, ${date}`}
                  style={styles.author}
                  testID={author ? "shared-game-author" : undefined}
                >
                  {/* Keyed by the URL so that a new picture gets another try
                      after an earlier one failed to load. */}
                  <MemberAvatar
                    key={avatarUrl ?? ""}
                    url={avatarUrl}
                    size={AVATAR_SIZE}
                  />
                  <View style={styles.authorText}>
                    <Text
                      style={[styles.name, { color: colors.foreground }]}
                      numberOfLines={2}
                    >
                      {authorName}
                    </Text>
                    <Text
                      style={[styles.date, { color: colors.mutedForeground }]}
                    >
                      {date}
                    </Text>
                  </View>
                </MemberLink>
                {author ? (
                  <Pressable
                    onPress={() =>
                      setActionsFor({
                        userId: author.userId,
                        name: authorName,
                        reportTarget: { targetType: "game", targetId: game.id },
                      })
                    }
                    accessibilityRole="button"
                    accessibilityLabel={t("leaderboard.actionsFor", {
                      name: authorName,
                    })}
                    testID="shared-game-actions"
                    style={({ pressed }) => [
                      styles.actions,
                      {
                        backgroundColor: pressed ? colors.muted : "transparent",
                      },
                    ]}
                  >
                    <Ionicons
                      name="ellipsis-horizontal"
                      size={20}
                      color={colors.mutedForeground}
                    />
                  </Pressable>
                ) : null}
              </View>
              <LikeToggle
                target={{ kind: "sharedGame", id: game.id }}
                likeCount={game.likeCount}
                testID="shared-game-like"
              />
            </View>
            <Button
              title={t("sharedGames.detail.share")}
              icon="share-outline"
              variant="outline"
              fullWidth
              onPress={share}
              testID="shared-game-share"
            />
            {game.self ? (
              <>
                <Button
                  title={t("sharedGames.publish.row.edit")}
                  variant="outline"
                  fullWidth
                  onPress={edit}
                  disabled={withdrawing}
                  testID="shared-game-edit"
                />
                <Button
                  title={t("sharedGames.publish.row.withdraw")}
                  variant="ghost"
                  fullWidth
                  onPress={withdraw}
                  loading={withdrawing}
                  textStyle={{ color: colors.destructive }}
                  testID="shared-game-withdraw"
                />
              </>
            ) : null}
          </>
        }
        notice={
          <>
            <PlayerActionsSheet
              player={actionsFor}
              onClose={() => {
                setActionsFor(null);
                if (reported.current) leave();
              }}
              onBlocked={(userId) => {
                notifySharedGamesChanged();
                // A commenter's block takes only their comments off.
                const blockedAuthor = userId === author?.userId;
                if (blockedAuthor) leave();
                else comments.onBlocked(userId);
              }}
              // The Undo comes up on the list once this page has gone;
              // the list reads itself again from the change.
              onUnblocked={(userId) => {
                notifySharedGamesChanged();
                comments.onUnblocked(userId);
              }}
              onReported={(targetId) => {
                if (targetId !== game.id) {
                  comments.onReported(targetId);
                  return;
                }
                reported.current = true;
                notifySharedGamesChanged();
              }}
            />
            {comments.sheet}
            <ScreenNoticeSnackbar leaving={left} />
            <ModerationSnackbar leaving={left} />
          </>
        }
      />
    </>
  );
}

const AVATAR_SIZE = 32;

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.lg,
  },
  message: {
    padding: spacing.md,
  },
  messageBody: {
    alignItems: "center",
    gap: spacing.md,
  },
  messageText: {
    fontSize: fontSize.md,
    lineHeight: 22,
    textAlign: "center",
  },
  // A flat panel like the review's own sections.
  about: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  title: {
    fontSize: fontSize.lg,
    lineHeight: 24,
    fontWeight: fontWeight.semibold,
  },
  description: {
    fontSize: fontSize.md,
    lineHeight: 22,
  },
  note: {
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
  authorLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: touchTarget.actionSize,
  },
  // The avatar, name and date: one button that opens the author's profile.
  author: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: touchTarget.actionSize,
    borderRadius: borderRadius.md,
  },
  authorText: {
    flexShrink: 1,
  },
  name: {
    fontSize: fontSize.md,
    lineHeight: 20,
    fontWeight: fontWeight.medium,
  },
  date: {
    fontSize: fontSize.sm,
    lineHeight: 18,
  },
  actions: {
    width: touchTarget.actionSize,
    height: touchTarget.actionSize,
    borderRadius: borderRadius.full,
    alignItems: "center",
    justifyContent: "center",
  },
});
