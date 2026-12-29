import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { mayHaveUsername } from "../../auth/membership";
import { useAuth } from "../../auth/use-auth";
import {
  BottomSheet,
  FilterChips,
  ListIcon,
  ListRow,
  ListSection,
  LoadMoreRow,
} from "../../components";
import { formatLocalDate } from "../../lib/format-local-date";
import { spacing } from "../../theme";
import { AccountOfferCard } from "../account/AccountOfferCard";
import { playedMoveCount } from "../ai-game/lib/start-params";
import type { SavedGame } from "../game-history/game-history";
import { SideMark } from "../game-history/SideMark";
import { useSavedGames } from "../game-history/useSavedGames";
import { canPublishGame } from "./publish-api";
import { SharedGameCard, SharedGameCardSkeleton } from "./SharedGameCard";
import { SHARED_GAMES_SORTS, type SharedGamesSort } from "./shared-games-api";
import {
  useSharedGames,
  type SharedGamesSource,
  type UseSharedGames,
} from "./use-shared-games";

/** Placeholder cards while the first page loads. */
const SKELETON_CARDS = 4;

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
 * (`shared-games-api.ts`). Report and Block are on a game's page and Block
 * on its author's profile, never on a card (`SharedGameCard`), so the list
 * takes nothing off itself: it is read again when the player comes back to
 * it, and the server no longer sends the reported game or the blocked
 * author's games. The screen renders `ModerationSnackbar` all the same: a
 * game's page closes as its author is blocked and leaves the notice, with
 * its Undo, to the screen underneath.
 *
 * The first read holds the list's room with cards of a game card's shape; a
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

  if (auth.status === "unavailable") return null;
  if (auth.status === "loading") {
    return (
      <View style={styles.cards}>
        {Array.from({ length: SKELETON_CARDS }, (_, i) => (
          <SharedGameCardSkeleton key={i} index={i} />
        ))}
      </View>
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

      <SharedGamesCards list={list} emptyTitle={t("sharedGames.list.empty")} />
    </View>
  );
}

/**
 * The cards of a list of published games, apart from each other as on the
 * web: skeleton cards until the first answer, then the games, "Load more"
 * while there are more, and a line for an empty list or a failure.
 */
export function SharedGamesCards({
  list,
  emptyTitle,
  showAuthor = true,
}: {
  list: UseSharedGames;
  emptyTitle: string;
  /** `false` on a list of one member's games (`SharedGameCard`). */
  showAuthor?: boolean;
}) {
  const { t } = useTranslation();
  const { state } = list;

  if (state.status === "loading") {
    return (
      <View style={styles.cards}>
        {Array.from({ length: SKELETON_CARDS }, (_, i) => (
          <SharedGameCardSkeleton key={i} index={i} showAuthor={showAuthor} />
        ))}
      </View>
    );
  }
  if (state.status !== "loaded") {
    return (
      <ListSection>
        <ListRow
          title={t("sharedGames.list.loadFailed")}
          subtitle={t("sharedGames.list.tapToRetry")}
          onPress={() => void list.reload()}
          testID="shared-games-failed"
        />
      </ListSection>
    );
  }
  return (
    <View style={styles.cards}>
      {state.games.length === 0 ? (
        <ListSection>
          <ListRow title={emptyTitle} testID="shared-games-empty" />
        </ListSection>
      ) : (
        state.games.map((game) => (
          <SharedGameCard
            key={game.id}
            game={game}
            setLike={list.setLike}
            showAuthor={showAuthor}
          />
        ))
      )}
      {state.hasMore ? (
        <ListSection>
          <LoadMoreRow
            more={state.more}
            onPress={list.loadMore}
            testID="shared-games-load-more"
          />
        </ListSection>
      ) : null}
    </View>
  );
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

/**
 * What a player who may not see the list is offered in its place: signing
 * up (or in) when signed out, choosing a username when signed in without
 * one. The words say what the account opens here, the other members' games;
 * the buttons are the account offer's own (`RecordCtaCard`).
 */
export function SharedGamesSignUpOffer({
  messages,
}: {
  /**
   * The two messages of another screen closed the same way (the chunks):
   * what signing up, and what choosing a username, opens there. Defaults
   * to the published games' own.
   */
  messages?: { readonly signUp: string; readonly username: string };
} = {}) {
  const { t } = useTranslation();
  return (
    <AccountOfferCard
      signUpMessage={messages?.signUp ?? t("sharedGames.list.signUpMessage")}
      usernameMessage={
        messages?.username ?? t("sharedGames.list.usernameMessage")
      }
      testIDPrefix="shared-games"
    />
  );
}

const styles = StyleSheet.create({
  root: {
    gap: spacing.lg,
  },
  // The web's `space-y-3`.
  cards: {
    gap: 12,
  },
  // Cancels the tab's side padding: the chips scroll under the screen's
  // edges and line up with the content at rest (`FilterChips`).
  chips: {
    marginHorizontal: -spacing.md,
  },
});
