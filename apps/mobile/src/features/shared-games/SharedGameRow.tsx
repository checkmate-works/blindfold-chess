import { Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";

import { SkeletonBlock, SkeletonText } from "../../components";
import { MemberAvatar } from "../../components/MemberAvatar";
import {
  borderRadius,
  fontSize,
  fontWeight,
  spacing,
  touchTarget,
  useTheme,
} from "../../theme";
import { playedMoveCount } from "../ai-game/lib/start-params";
import { SideMark } from "../game-history/SideMark";
import { MemberLink } from "../members/MemberLink";
import type { ModeratedPlayer } from "../moderation";
import { engineDisplayName, type SharedGameSummary } from "./shared-games-api";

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
  return author ? author.displayName || author.username : t("leaderboard.you");
}

type Props = {
  game: SharedGameSummary;
  /**
   * The account's own avatar, drawn on the viewer's own game; not needed
   * when the author is not drawn.
   */
  selfAvatarUrl?: string | null;
  /** Another member's "⋯" was tapped: open `PlayerActionsSheet` for them. */
  onActions: (player: ModeratedPlayer) => void;
  /**
   * `false` on a list of one member's games, whose rows would all repeat the
   * member and link to the profile the player came from. The "⋯" stays: a
   * report names the game, which nothing else on such a list does.
   */
  showAuthor?: boolean;
};

/**
 * One published game in a list: what was played and how it went, the
 * counts of its likes and comments, and its author.
 *
 * @description
 * The web's gallery card brought over as what it says, not as it looks:
 * no board thumbnail (a phone list of boards reads as a grid of pictures
 * that all look alike at that size; the side, result and opening say more),
 * and no card chrome, only a row of the grouped list. The opening's name
 * arrives in the app's language, translated by the server, which holds the
 * opening book's names. The title and description are drawn as plain text,
 * exactly as written: no Markdown, no link detection, so an address a member
 * wrote cannot be tapped.
 *
 * The row is three things a screen reader reaches apart, so it is not one
 * `ListRow`: the game (title, description and facts), which opens its page;
 * the author (`MemberLink`), which opens their profile; and, on another
 * member's game, the "⋯" that opens `PlayerActionsSheet`, where Report names
 * the game (its title and description are the evidence) and Block its
 * author, as on a comment. The viewer's own game has no "⋯" and says
 * "In review" until the server's text check has passed it: until then
 * nobody else sees it.
 */
export function SharedGameRow({
  game,
  selfAvatarUrl,
  onActions,
  showAuthor = true,
}: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const author = game.author;
  const name = sharedGameAuthorName(t, game);
  const avatarUrl = author ? author.avatarUrl : selfAvatarUrl;
  const inReview = game.self && !game.checked;
  // gameHistory.result.{win,loss,draw}, gameHistory.side.{white,black}
  const result = t(`gameHistory.result.${game.result}`);
  const side = t(`gameHistory.side.${game.playerColor}`);
  const facts = t("sharedGames.list.rowFacts", {
    result,
    opponent: sharedGameOpponent(t, game),
    moves: playedMoveCount({
      total: game.moveCount,
      setupPlies: game.setupPlies,
    }),
  });
  const likes = t("sharedGames.list.likes", { count: game.likeCount });
  // The comments that passed the text check and are not deleted, as the
  // web's list counts them: one total for everyone, not counted again for
  // each viewer, so it can run higher than what this viewer sees on the
  // game's page by the comments of members either side blocked. Counting
  // per viewer would cost a query per row for a figure that only says how
  // lively a game is. A server from before comments sends none, and the row
  // then shows no count rather than a 0 that is not known to be true.
  const comments =
    game.commentCount === undefined
      ? null
      : t("sharedGames.list.comments", { count: game.commentCount });

  const reviewBadge = inReview ? (
    <Text
      style={[
        styles.badge,
        {
          color: colors.mutedForeground,
          borderColor: colors.panelBorder,
        },
      ]}
      maxFontSizeMultiplier={1.5}
      testID={`shared-game-${game.id}-in-review`}
    >
      {t("sharedGames.list.inReview")}
    </Text>
  ) : null;

  return (
    <View style={styles.row} testID={`shared-game-${game.id}`}>
      <Pressable
        onPress={() =>
          router.push({
            pathname: "/play/shared/[id]",
            params: { id: game.id },
          })
        }
        accessibilityRole="button"
        accessibilityLabel={[
          game.title,
          game.description,
          `${facts}, ${side}`,
          game.openingName,
          likes,
          comments,
          inReview ? t("sharedGames.list.inReview") : null,
        ]
          .filter(Boolean)
          .join(". ")}
        testID={`shared-game-${game.id}-open`}
        style={({ pressed }) => [
          styles.game,
          pressed && { backgroundColor: colors.muted },
        ]}
      >
        <Text
          style={[styles.title, { color: colors.foreground }]}
          numberOfLines={2}
        >
          {game.title}
        </Text>
        {game.description ? (
          <Text
            style={[styles.description, { color: colors.mutedForeground }]}
            numberOfLines={2}
          >
            {game.description}
          </Text>
        ) : null}
        <View style={styles.facts}>
          <SideMark side={game.playerColor} />
          <Text
            style={[styles.factText, { color: colors.foreground }]}
            numberOfLines={2}
          >
            {facts}
          </Text>
        </View>
        {game.openingName ? (
          <Text
            style={[styles.opening, { color: colors.mutedForeground }]}
            numberOfLines={1}
          >
            {game.openingName}
          </Text>
        ) : null}
      </Pressable>

      <View style={styles.footer}>
        {showAuthor ? (
          <MemberLink
            username={author ? author.username : null}
            name={name}
            style={styles.author}
            testID={author ? `shared-game-${game.id}-author` : undefined}
          >
            {/* Keyed by the URL so that a new picture gets another try after
                an earlier one failed to load. */}
            <MemberAvatar
              key={avatarUrl ?? ""}
              url={avatarUrl}
              size={AVATAR_SIZE}
            />
            <Text
              style={[styles.name, { color: colors.foreground }]}
              numberOfLines={1}
            >
              {name}
            </Text>
            {reviewBadge}
          </MemberLink>
        ) : (
          <View style={styles.author}>{reviewBadge}</View>
        )}
        <View
          style={styles.likes}
          accessible
          accessibilityLabel={likes}
          testID={`shared-game-${game.id}-likes`}
        >
          <Ionicons
            name={game.liked ? "heart" : "heart-outline"}
            size={16}
            color={game.liked ? colors.like : colors.mutedForeground}
          />
          <Text style={[styles.likeCount, { color: colors.mutedForeground }]}>
            {game.likeCount}
          </Text>
        </View>
        {comments !== null ? (
          <View
            style={styles.likes}
            accessible
            accessibilityLabel={comments}
            testID={`shared-game-${game.id}-comments`}
          >
            <Ionicons
              name="chatbubble-outline"
              size={16}
              color={colors.mutedForeground}
            />
            <Text style={[styles.likeCount, { color: colors.mutedForeground }]}>
              {game.commentCount}
            </Text>
          </View>
        ) : null}
        {author ? (
          <Pressable
            onPress={() =>
              onActions({
                userId: author.userId,
                name,
                reportTarget: { targetType: "game", targetId: game.id },
              })
            }
            accessibilityRole="button"
            accessibilityLabel={t("leaderboard.actionsFor", { name })}
            testID={`shared-game-${game.id}-actions`}
            style={({ pressed }) => [
              styles.actions,
              { backgroundColor: pressed ? colors.muted : "transparent" },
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
    </View>
  );
}

/** The title and description bars' widths of the placeholder rows. */
const SKELETON_WIDTHS = [
  ["72%", "90%"],
  ["54%", "76%"],
  ["64%", "84%"],
] as const;

/**
 * A game row's shape while the list loads, at the row's own padding and line
 * heights, so the rows arrive in its place. `showAuthor` as the row's.
 */
export function SharedGameRowSkeleton({
  index,
  showAuthor = true,
}: {
  index: number;
  showAuthor?: boolean;
}) {
  const [titleWidth, bodyWidth] =
    SKELETON_WIDTHS[index % SKELETON_WIDTHS.length] ?? SKELETON_WIDTHS[0];
  return (
    <View
      style={styles.row}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={styles.game}>
        <SkeletonText width={titleWidth} lineHeight={TITLE_LINE} />
        <SkeletonText width={bodyWidth} lineHeight={BODY_LINE} />
        <SkeletonText width="58%" lineHeight={BODY_LINE} />
      </View>
      <View style={styles.footer}>
        {showAuthor ? (
          <View style={styles.author}>
            <SkeletonBlock
              width={AVATAR_SIZE}
              height={AVATAR_SIZE}
              radius={AVATAR_SIZE / 2}
            />
            <SkeletonText width={96} lineHeight={BODY_LINE} />
          </View>
        ) : null}
      </View>
    </View>
  );
}

const AVATAR_SIZE = 24;
const TITLE_LINE = 22;
const BODY_LINE = 20;

const styles = StyleSheet.create({
  row: {
    paddingVertical: spacing.xs,
  },
  // The game's own part: the whole width, padded as a list row is.
  game: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: spacing.xs,
  },
  title: {
    fontSize: fontSize.md,
    lineHeight: TITLE_LINE,
    fontWeight: fontWeight.semibold,
  },
  description: {
    fontSize: fontSize.sm,
    lineHeight: BODY_LINE,
  },
  facts: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  factText: {
    flexShrink: 1,
    fontSize: fontSize.sm,
    lineHeight: BODY_LINE,
  },
  opening: {
    fontSize: fontSize.sm,
    lineHeight: BODY_LINE,
  },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingLeft: spacing.sm,
    paddingRight: spacing.sm,
    minHeight: touchTarget.actionSize,
  },
  // The avatar and name: one button that opens the author's profile. It
  // shrinks before the likes and the "⋯" do. Without an author it is the
  // room that keeps those two at the row's end.
  author: {
    flexShrink: 1,
    flexGrow: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: touchTarget.actionSize,
    paddingHorizontal: spacing.sm,
    borderRadius: borderRadius.md,
  },
  name: {
    flexShrink: 1,
    fontSize: fontSize.sm,
    lineHeight: BODY_LINE,
    fontWeight: fontWeight.medium,
  },
  badge: {
    fontSize: fontSize.xs,
    lineHeight: 18,
    paddingHorizontal: spacing.sm,
    borderWidth: 1,
    borderRadius: borderRadius.full,
    overflow: "hidden",
  },
  likes: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    paddingHorizontal: spacing.xs,
  },
  likeCount: {
    fontSize: fontSize.sm,
    fontVariant: ["tabular-nums"],
  },
  actions: {
    width: touchTarget.actionSize,
    height: touchTarget.actionSize,
    borderRadius: borderRadius.full,
    alignItems: "center",
    justifyContent: "center",
  },
});
