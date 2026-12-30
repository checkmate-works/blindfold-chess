import { useMemo, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import {
  getStartingFen,
  isBlackToMoveFromFen,
} from "@blindfold-chess/features/chess-core";
import {
  normalizePlaySettings,
  playSettingsToThumbnailDisplay,
} from "@blindfold-chess/features/game-record";
import { truncateContent } from "@blindfold-chess/features/utils";
import { ChessPieceIcon } from "@blindfold-chess/icons";

import { useAuth } from "../../auth/use-auth";
import { formatTimelineAge } from "../../lib/format-timeline-age";
import { memberName } from "../../lib/member-name";
import {
  borderRadius,
  fontSize,
  fontWeight,
  spacing,
  useTheme,
} from "../../theme";
import { ActivityAuthor, ActivityCard } from "../feed/ActivityCard";
import { PositionThumbnail } from "../feed/ActivityThumbnail";
import { FeedRowSkeleton } from "../feed/FeedRowSkeleton";
import { TimelineActions } from "../feed/TimelineActions";
import { setContentLike } from "../likes/likes-api";
import { useLikePress } from "../likes/use-like-press";
import { engineDisplayName, type SharedGameSummary } from "./shared-games-api";

/** How much of the description a card shows at most, as the web's. */
const DESCRIPTION_EXCERPT_LENGTH = 80;

/**
 * "Stockfish (Elo 1500)": the opponent as a published game names it, by its
 * engine and approximate Elo, comparable across engines. Never a skill
 * level: a game published on the web may be a Maia game, which has none.
 */
export function sharedGameOpponent(
  t: TFunction,
  game: Pick<SharedGameSummary, "engineKind" | "engineElo">,
): string {
  return t("sharedGames.list.opponent", {
    engine: engineDisplayName(game.engineKind),
    elo: Math.round(game.engineElo),
  });
}

/** The author's name as a row draws it: "You" on the viewer's own game. */
export function sharedGameAuthorName(
  t: TFunction,
  game: Pick<SharedGameSummary, "author">,
): string {
  const author = game.author;
  return author ? memberName(author) : t("leaderboard.you");
}

type Props = {
  game: SharedGameSummary;
  /** Puts the game's new like in the list the card is drawn from. */
  setLike: (id: string, liked: boolean, likeCount: number) => void;
  /**
   * `false` on a list of one member's games, whose cards would all repeat the
   * member and link to the profile the player came from.
   */
  showAuthor?: boolean;
};

/**
 * One published game in a list, drawn as the web's gallery draws it
 * (`SharedGameListCard`): the board at the leading edge and, beside it, the
 * author, how long ago, the title, the player's colour with the opening, an
 * excerpt of the description, and the heart and the comments under a line.
 * Change the two together.
 *
 * @description
 * The board is the position the game started at, its pieces as the player's
 * blindfold settings had them. Against a server that does not send the
 * position the card has no board.
 *
 * Left out of the web's card: its "AI reviewed" badge, as the app has no
 * review to show on the game's page; the commenters' avatars, which would name
 * members the viewer may have blocked; and the opening's link, whose pill is
 * too low to be a touch target of its own.
 *
 * The title and description are plain text, exactly as written: no Markdown,
 * no link detection, so an address a member wrote cannot be tapped.
 *
 * The whole card opens the game's page and the name its author's profile.
 * Reporting the game and blocking its author are on that page, behind its
 * "⋯". The viewer's own game says "In review" until the server's text check
 * has passed it: until then nobody else sees it.
 */
export function SharedGameCard({ game, setLike, showAuthor = true }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const { account } = useAuth();
  const pressLike = useLikePress();
  const { id, author, self, commentCount, playerColor, playSettings } = game;
  const testID = `shared-game-${id}`;

  const display = useMemo(
    () =>
      playSettingsToThumbnailDisplay(
        normalizePlaySettings(playSettings),
        playerColor,
      ),
    [playSettings, playerColor],
  );
  const fen = game.startingFen === null ? getStartingFen() : game.startingFen;
  const name = author
    ? memberName(author)
    : (account?.username ?? t("leaderboard.you"));
  const time = [
    formatTimelineAge(t, game.createdAt),
    ...(self && !game.checked ? [t("sharedGames.list.inReview")] : []),
  ].join(" · ");
  // gameHistory.side.{white,black}
  const side = t(`gameHistory.side.${playerColor}`);
  const open = () =>
    router.push({ pathname: "/play/shared/[id]", params: { id } });

  return (
    <CardPanel>
      <ActivityCard
        thumbnail={
          fen === undefined ? undefined : (
            <PositionThumbnail
              fen={fen}
              flipped={isBlackToMoveFromFen(fen)}
              display={display}
            />
          )
        }
        author={
          showAuthor ? (
            <ActivityAuthor
              username={author?.username ?? null}
              name={name}
              avatarUrl={self ? account?.avatarUrl : author?.avatarUrl}
              testID={`${testID}-author`}
            />
          ) : undefined
        }
        footer={
          <TimelineActions
            heart={{
              liked: game.liked,
              likeCount: game.likeCount,
              onPress: () =>
                pressLike(
                  game,
                  (want) => setContentLike({ kind: "sharedGame", id }, want),
                  (liked, likeCount) => setLike(id, liked, likeCount),
                ),
              testID: `${testID}-like`,
            }}
            // One total for everyone, not counted again for each viewer, so
            // it can run higher than what the game's page shows this one. A
            // server from before comments sends none, and the card then has
            // no comments button rather than a 0 not known to be true.
            comments={
              commentCount === undefined
                ? undefined
                : {
                    count: commentCount,
                    accessibilityLabel: t("sharedGames.list.comments", {
                      count: commentCount,
                    }),
                    onPress: open,
                    testID: `${testID}-comments`,
                  }
            }
          />
        }
        onPress={open}
        accessibilityLabel={[
          game.title,
          side,
          game.openingName,
          showAuthor ? name : null,
          time,
          game.description,
        ]
          .filter(Boolean)
          .join(", ")}
        testID={testID}
        openTestID={`${testID}-open`}
      >
        <Text style={[styles.time, { color: colors.mutedForeground }]}>
          {time}
        </Text>
        <Text
          style={[styles.title, { color: colors.foreground }]}
          numberOfLines={1}
        >
          {game.title}
        </Text>
        <View style={styles.meta}>
          <View style={styles.side}>
            <View
              style={[
                styles.king,
                {
                  backgroundColor:
                    playerColor === "white"
                      ? colors.sideWhite
                      : colors.sideBlack,
                  borderColor: colors.border,
                },
              ]}
            >
              {/* The disc says the side; the king on it is the other shade,
                  to be seen at all. */}
              <ChessPieceIcon
                type="k"
                color={playerColor === "white" ? "b" : "w"}
                size={14}
              />
            </View>
            <Text style={[styles.small, { color: colors.mutedForeground }]}>
              {side}
            </Text>
          </View>
          {game.openingName ? (
            <View style={[styles.opening, { borderColor: colors.border }]}>
              <Text
                style={[
                  styles.small,
                  styles.openingName,
                  { color: colors.mutedForeground },
                ]}
                numberOfLines={1}
              >
                {[game.openingEcoCode, game.openingName]
                  .filter(Boolean)
                  .join(" ")}
              </Text>
            </View>
          ) : null}
        </View>
        {game.description ? (
          <Text
            style={[styles.description, { color: colors.mutedForeground }]}
            numberOfLines={2}
          >
            {truncateContent(game.description, DESCRIPTION_EXCERPT_LENGTH)}
          </Text>
        ) : null}
      </ActivityCard>
    </CardPanel>
  );
}

/** A card's shape while the list loads. `showAuthor` as the card's. */
export function SharedGameCardSkeleton({
  index,
  showAuthor = true,
}: {
  index: number;
  showAuthor?: boolean;
}) {
  return (
    <CardPanel>
      <FeedRowSkeleton index={index} showAuthor={showAuthor} />
    </CardPanel>
  );
}

/** The frame the web puts around each card of its gallery. */
function CardPanel({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.panel,
        { backgroundColor: colors.card, borderColor: colors.border },
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    overflow: "hidden",
  },
  time: {
    fontSize: fontSize.xs,
    lineHeight: 16,
  },
  title: {
    marginTop: spacing.xs,
    fontSize: fontSize.md,
    lineHeight: 24,
    fontWeight: fontWeight.medium,
  },
  meta: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing.sm,
  },
  side: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  king: {
    width: 20,
    height: 20,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderRadius: borderRadius.full,
  },
  small: {
    fontSize: fontSize.xs,
    lineHeight: 16,
  },
  opening: {
    maxWidth: "100%",
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderWidth: 1,
    borderRadius: borderRadius.full,
  },
  openingName: {
    maxWidth: 200,
  },
  description: {
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
});
