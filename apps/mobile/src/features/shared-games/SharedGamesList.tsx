import { useMemo, useState, type ReactNode } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { mayHaveUsername } from "../../auth/membership";
import { useAuth } from "../../auth/use-auth";
import {
  BottomSheet,
  Button,
  Card,
  FilterChips,
  ListIcon,
  ListRow,
  ListSection,
} from "../../components";
import { fontSize, fontWeight, spacing, useTheme } from "../../theme";
import { playedMoveCount } from "../ai-game/lib/start-params";
import type { SavedGame } from "../game-history/game-history";
import { SideMark } from "../game-history/SideMark";
import { useSavedGames } from "../game-history/useSavedGames";
import { PlayerActionsSheet, type ModeratedPlayer } from "../moderation";
import { canPublishGame } from "./publish-api";
import { SharedGameRow, SharedGameRowSkeleton } from "./SharedGameRow";
import { SHARED_GAMES_SORTS, type SharedGamesSort } from "./shared-games-api";
import {
  useSharedGames,
  type SharedGamesSource,
  type UseSharedGames,
} from "./use-shared-games";

/** Placeholder rows while the first page loads. */
const SKELETON_ROWS = 4;

/**
 * Shared Games (みんなの対局): every member's published games, on the play
 * tab's second side — the web's `/games/shared` gallery. Above the list, the
 * way to the viewer's own published games and to publishing one of the
 * games on this device; then the order and the games, a page at a time.
 *
 * @description
 * Open only to a signed-in member with a username, as the leaderboards are:
 * the list shows other members, and a screen that shows another member is
 * closed to whoever could neither report nor block them. A signed-out
 * player, or one who has not chosen a username, sees the offer of what is
 * missing in place of the list, and the games are not even asked for.
 *
 * The games come from an endpoint that drops the members either side has
 * blocked and the games the viewer has reported, and sends another member's
 * game only once its title and description have passed the text check
 * (`shared-games-api.ts`). Each row has its "⋯" for Report and Block
 * (`SharedGameRow`, `PlayerActionsSheet`); a report takes the game off at
 * once and a block every game of its author, and the list is read again
 * behind it. The screen renders `ModerationSnackbar` as the last child of
 * its outermost view, where the block's notice and its Undo come up.
 *
 * The first read holds the list's room with rows of a game row's shape; a
 * list shown before in this run is drawn from its last answer at once and
 * refreshed behind it (`useSharedGames`). "Load more" is the list's last
 * row, as the web's button under the gallery.
 */
export function SharedGamesList() {
  const { t } = useTranslation();
  const auth = useAuth();
  const isMember = mayHaveUsername(auth);
  const [sort, setSort] = useState<SharedGamesSort>("new");
  const source = useMemo<SharedGamesSource>(
    () => ({ kind: "all", sort }),
    [sort],
  );
  const list = useSharedGames(source, isMember);
  const [actionsFor, setActionsFor] = useState<ModeratedPlayer | null>(null);
  const selfAvatarUrl =
    auth.status === "signedIn" ? auth.account?.avatarUrl : null;

  if (auth.status === "unavailable") return null;
  if (auth.status === "loading") {
    return (
      <ListSection>
        {Array.from({ length: SKELETON_ROWS }, (_, i) => (
          <SharedGameRowSkeleton key={i} index={i} />
        ))}
      </ListSection>
    );
  }
  if (!isMember || list.state.status === "signUp") {
    return <SharedGamesSignUpOffer />;
  }

  return (
    <View style={styles.root}>
      <OwnGamesSection />

      <View style={styles.chips}>
        <FilterChips
          // sharedGames.list.sorts.{new,clean,strong}
          options={SHARED_GAMES_SORTS.map((s) => ({
            value: s,
            label: t(`sharedGames.list.sorts.${s}`),
          }))}
          selected={sort}
          onSelect={(value) => {
            const next = SHARED_GAMES_SORTS.find((s) => s === value);
            if (next) setSort(next);
          }}
          accessibilityLabel={t("sharedGames.list.sortLabel")}
          testID="shared-games-sort"
        />
      </View>

      <SharedGamesRows
        list={list}
        emptyTitle={t("sharedGames.list.empty")}
        selfAvatarUrl={selfAvatarUrl}
        onActions={setActionsFor}
      />

      <PlayerActionsSheet
        player={actionsFor}
        onClose={() => setActionsFor(null)}
        onBlocked={(userId) => {
          list.hideAuthor(userId);
          void list.reload();
        }}
        onUnblocked={() => void list.reload()}
        onReported={(gameId) => {
          list.hideGame(gameId);
          void list.reload();
        }}
      />
    </View>
  );
}

/**
 * The rows of a list of published games in their panel: skeleton rows until
 * the first answer, then the games, "Load more" while there are more, and a
 * line for an empty list or a failure.
 */
export function SharedGamesRows({
  list,
  emptyTitle,
  selfAvatarUrl,
  onActions,
  showAuthor = true,
}: {
  list: UseSharedGames;
  emptyTitle: string;
  selfAvatarUrl?: string | null;
  onActions: (player: ModeratedPlayer) => void;
  /** `false` on a list of one member's games (`SharedGameRow`). */
  showAuthor?: boolean;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { state } = list;

  let rows: ReactNode;
  if (state.status === "loading") {
    rows = Array.from({ length: SKELETON_ROWS }, (_, i) => (
      <SharedGameRowSkeleton key={i} index={i} showAuthor={showAuthor} />
    ));
  } else if (state.status !== "loaded") {
    rows = (
      <ListRow
        title={t("sharedGames.list.loadFailed")}
        subtitle={t("sharedGames.list.tapToRetry")}
        onPress={() => void list.reload()}
        testID="shared-games-failed"
      />
    );
  } else {
    const items: ReactNode[] = state.games.map((game) => (
      <SharedGameRow
        key={game.id}
        game={game}
        selfAvatarUrl={selfAvatarUrl}
        onActions={onActions}
        showAuthor={showAuthor}
      />
    ));
    if (items.length === 0) {
      items.push(
        <ListRow key="empty" title={emptyTitle} testID="shared-games-empty" />,
      );
    }
    if (state.hasMore) {
      items.push(
        <ListRow
          key="more"
          title={
            state.more === "failed"
              ? t("sharedGames.list.loadMoreFailed")
              : t("sharedGames.list.loadMore")
          }
          accessory="none"
          // The row keeps its words and size while the next page loads,
          // with the spinner in its trailing slot: nothing moves.
          trailing={
            state.more === "loading" ? (
              <ActivityIndicator color={colors.mutedForeground} />
            ) : undefined
          }
          disabled={state.more === "loading"}
          onPress={list.loadMore}
          testID="shared-games-load-more"
        />,
      );
    }
    rows = items;
  }
  return <ListSection>{rows}</ListSection>;
}

/**
 * The way to the viewer's own published games (`/play/shared/mine`), and
 * to publishing a game kept on this device: a sheet of the finished games
 * not yet published, one of which opens the publish form.
 */
function OwnGamesSection() {
  const { t } = useTranslation();
  const router = useRouter();
  const { games } = useSavedGames();
  const [picking, setPicking] = useState(false);
  const publishable = useMemo(
    () => (games ?? []).filter(canPublishGame),
    [games],
  );

  return (
    <>
      <ListSection>
        <ListRow
          title={t("sharedGames.list.mine")}
          leading={<ListIcon ionicon="person" />}
          onPress={() => router.push("/play/shared/mine")}
          testID="shared-games-mine"
        />
        {publishable.length > 0 ? (
          <ListRow
            title={t("sharedGames.list.publish")}
            subtitle={t("sharedGames.list.publishDescription")}
            leading={<ListIcon ionicon="share-social" />}
            accessory="none"
            onPress={() => setPicking(true)}
            testID="shared-games-publish"
          />
        ) : null}
      </ListSection>
      <BottomSheet
        visible={picking}
        onClose={() => setPicking(false)}
        title={t("sharedGames.list.pickTitle")}
      >
        <ListSection>
          {publishable.map((game) => (
            <PublishableGameRow
              key={game.id}
              game={game}
              onPress={() => {
                // Closed in the same step as the push, as a sheet that leads
                // to another screen does: the sheet is this tab's, not a
                // modal screen, so the form opens over the tab.
                setPicking(false);
                router.push({
                  pathname: "/play/games/publish",
                  params: { gameId: game.id },
                });
              }}
            />
          ))}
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
    date: new Date(game.finishedAt).toLocaleDateString(i18n.language),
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

/**
 * What a player who may not see the list is offered in its place: signing
 * up (or in) when signed out, choosing a username when signed in without
 * one. The words say what the account opens here, the other members' games;
 * the buttons are the account offer's own (`RecordCtaCard`).
 */
export function SharedGamesSignUpOffer() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const auth = useAuth();
  const needsUsername = auth.status === "signedIn";

  return (
    <Card style={styles.offer}>
      <Text style={[styles.offerMessage, { color: colors.foreground }]}>
        {needsUsername
          ? t("sharedGames.list.usernameMessage")
          : t("sharedGames.list.signUpMessage")}
      </Text>
      <View style={styles.offerActions}>
        {needsUsername ? (
          <Button
            title={t("recordCta.usernameButton")}
            size="lg"
            fullWidth
            onPress={() => router.push("/setup-username")}
            testID="shared-games-username-cta"
          />
        ) : (
          <>
            <Button
              title={t("recordCta.signUpButton")}
              size="lg"
              fullWidth
              onPress={() => router.push("/sign-up")}
              testID="shared-games-sign-up-cta"
            />
            <Button
              title={t("recordCta.signIn")}
              variant="ghost"
              size="sm"
              onPress={() => router.push("/sign-in")}
              testID="shared-games-sign-in-cta"
            />
          </>
        )}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: spacing.lg,
  },
  // Cancels the tab's side padding: the chips scroll under the screen's
  // edges and line up with the content at rest (`FilterChips`).
  chips: {
    marginHorizontal: -spacing.md,
  },
  offer: {
    gap: spacing.md,
  },
  offerMessage: {
    fontSize: fontSize.md,
    lineHeight: 22,
    fontWeight: fontWeight.semibold,
  },
  offerActions: {
    gap: spacing.xs,
    alignItems: "center",
  },
});
