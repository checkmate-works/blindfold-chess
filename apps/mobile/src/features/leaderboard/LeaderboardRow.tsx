import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { formatTime } from "@blindfold-chess/features/common";

import { SkeletonBlock, SkeletonText } from "../../components";
import {
  borderRadius,
  fontSize,
  fontWeight,
  touchTarget,
  useTheme,
} from "../../theme";
import type { LeaderboardEntry } from "./leaderboard-api";

type Props = {
  entry: LeaderboardEntry;
  /** Opens the report-or-block sheet for the row's member. */
  onActions: (player: { userId: string; name: string }) => void;
};

/**
 * The name a row shows: "You" on the viewer's own row (the server sends no
 * player for it), "Anonymous player" for a member whose profile is private,
 * and otherwise the display name, or the username when there is none.
 */
export function useEntryName(): (entry: LeaderboardEntry) => string {
  const { t } = useTranslation();
  return (entry) =>
    entry.self
      ? t("leaderboard.you")
      : entry.player
        ? entry.player.displayName || entry.player.username
        : t("leaderboard.anonymous");
}

/**
 * One row of a challenge leaderboard: the rank, the member's name, the
 * wrong answers and time under it, the score, and on another member's row a
 * "⋯" button that opens `PlayerActionsSheet` (report or block).
 *
 * @description
 * The name is the only thing of another member the app draws: the username
 * and display name both pass a check when they are written, which nothing
 * else of a profile does. The app has no profile pages, so this row is the
 * one place a player meets another member, and the way to report or block
 * is a button visible on the row rather than a tap or long press on the
 * whole row, so that a player and an App Store reviewer find it without
 * looking for it. Only a row with a member on it has the button: the
 * viewer's own row and an anonymous row (a private profile, sent without an
 * id) name no one to report or block. Their slot stays empty so the scores
 * line up down the list.
 *
 * The row is not one `ListRow`: a row is one accessibility element, and a
 * screen reader could not reach a button inside it. The rank, name and
 * numbers are read as one element, the button as another. The viewer's own
 * row is tinted with the soft blue the app already uses for its accent
 * tiles, as the web tints the signed-in member's row; `primary` would be a
 * warm white in dark mode.
 *
 * Every row is as tall as the button's touch target plus padding, with or
 * without the button, and `LeaderboardRowSkeleton` takes the same room, so
 * rows arriving do not move the list.
 */
export function LeaderboardRow({ entry, onActions }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const nameOf = useEntryName();
  const name = nameOf(entry);
  const rank = t("ownRanks.rank", { rank: entry.rank });
  const details = `${t("leaderboard.incorrect", {
    count: entry.incorrectAnswers,
  })} · ${formatTime(Math.round(entry.timeTaken))}`;
  const player = entry.player;

  return (
    <View
      style={[
        styles.row,
        entry.self && { backgroundColor: colors.accentBlueSoft },
      ]}
      testID={entry.self ? "leaderboard-row-self" : undefined}
    >
      <View
        style={styles.info}
        accessible
        accessibilityLabel={[rank, name, String(entry.score), details].join(
          ", ",
        )}
      >
        <Text
          style={[styles.rank, { color: colors.mutedForeground }]}
          maxFontSizeMultiplier={1.5}
        >
          {rank}
        </Text>
        <View style={styles.texts}>
          <Text
            style={[
              styles.name,
              entry.self && styles.nameSelf,
              { color: colors.foreground },
            ]}
          >
            {name}
          </Text>
          <Text style={[styles.details, { color: colors.mutedForeground }]}>
            {details}
          </Text>
        </View>
        <Text style={[styles.score, { color: colors.foreground }]}>
          {entry.score}
        </Text>
      </View>
      {player ? (
        <Pressable
          onPress={() => onActions({ userId: player.userId, name })}
          accessibilityRole="button"
          accessibilityLabel={t("leaderboard.actionsFor", { name })}
          testID={`leaderboard-actions-${player.userId}`}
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
      ) : (
        <View style={styles.actions} />
      )}
    </View>
  );
}

/** A placeholder of `LeaderboardRow`'s shape and height. */
export function LeaderboardRowSkeleton({ index = 0 }: { index?: number }) {
  return (
    <View style={styles.row}>
      <View style={styles.info}>
        <View style={styles.rankSlot}>
          <SkeletonBlock width={24} height={12} />
        </View>
        <View style={styles.texts}>
          <SkeletonText
            width={index % 2 === 0 ? "60%" : "45%"}
            lineHeight={NAME_LINE}
          />
          <SkeletonText width="35%" lineHeight={DETAILS_LINE} />
        </View>
        <SkeletonBlock width={28} height={12} />
      </View>
      <View style={styles.actions} />
    </View>
  );
}

/** The name's and the details' line heights, which the skeleton copies. */
const NAME_LINE = 20;
const DETAILS_LINE = 18;
/** Wide enough for "#999" beside the names, so they line up. */
const RANK_WIDTH = 40;
const ROW_PADDING = 8;

const styles = StyleSheet.create({
  // `ListRow`'s left padding; the button brings its own room on the right.
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: 16,
    paddingRight: 4,
    paddingVertical: ROW_PADDING,
    minHeight: touchTarget.actionSize + ROW_PADDING * 2,
  },
  info: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  rank: {
    minWidth: RANK_WIDTH,
    fontSize: 15,
    fontWeight: fontWeight.semibold,
    fontVariant: ["tabular-nums"],
  },
  rankSlot: {
    width: RANK_WIDTH,
  },
  texts: {
    flex: 1,
    gap: 2,
  },
  name: {
    fontSize: 15,
    lineHeight: NAME_LINE,
    fontWeight: fontWeight.medium,
  },
  nameSelf: {
    fontWeight: fontWeight.bold,
  },
  details: {
    fontSize: 13,
    lineHeight: DETAILS_LINE,
  },
  score: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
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
