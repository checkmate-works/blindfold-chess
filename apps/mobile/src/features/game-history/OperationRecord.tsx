import { StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { formatChangeLogMoveLabel } from "@blindfold-chess/features/game-play";
import {
  operationCounts,
  type MoveOperationLog,
  type OperationCount,
} from "@blindfold-chess/features/game-record";

import { ListRow, ListSection } from "../../components";
import type { MoveMark } from "../ai-game/components/MoveHistory";
import { fontSize, spacing, useTheme, type AppColors } from "../../theme";
import type { AidMarker, OperationSummary } from "./review-operations";

/** Whose game a review shows: the viewer's own, or another member's. */
export type ReviewPlayer = "self" | "other";

/**
 * The mark after a move in the list that has comments (`MoveHistory`'s
 * `moveMark`), and the legend's sample of it.
 *
 * A speech-bubble glyph after the move, unlike the aid markers' coloured
 * dots before it: a different shape in a different place, so the two never
 * read as one another, which another colour of dot would. Grey, because
 * every aid colour (red, amber, blue, violet) already means an aid. An
 * Ionicons glyph rather than the 💬 emoji, which each platform draws in its
 * own colours and which a screen reader announces as "speech balloon"; the
 * move is read out with "has comments" instead.
 */
export function commentMoveMark(colors: AppColors, t: TFunction): MoveMark {
  return {
    icon: COMMENT_MARK_ICON,
    color: colors.mutedForeground,
    label: t("sharedGames.comments.hasComments"),
  };
}

const COMMENT_MARK_ICON = "chatbubble-outline";
/** The legend's sample of the comment mark, the size it has in the list. */
const COMMENT_MARK_SIZE = 14;

/**
 * Each marker's colour, as the web's per-move strip colours it: red for an
 * illegal attempt, amber for a take-back, blue for a peek, violet for a
 * hint.
 */
export function aidMarkerColor(colors: AppColors, marker: AidMarker): string {
  switch (marker) {
    case "illegal":
      return colors.destructive;
    case "takeback":
      return colors.warning;
    case "peek":
      return colors.info;
    case "hint":
      return colors.accentPurple;
  }
}

/**
 * The summary of how the game was played: the player's moves with and
 * without aid, then every peek, take-back, hint and illegal attempt.
 * A game saved before any of it was kept says so in one row. On another
 * member's game the rows speak of the player, not of "you".
 */
export function OperationSummarySection({
  player = "self",
  summary,
  hasLifetimeTotals,
}: {
  /** Whose game it is: the words say "you" only for the viewer's own. */
  player?: ReviewPlayer;
  summary: OperationSummary | null;
  /**
   * Whether the totals are the game's own lifetime counters, which a
   * take-back cannot lower; the footer says so only then.
   */
  hasLifetimeTotals: boolean;
}) {
  const { t } = useTranslation();
  const own = player === "self";
  const title = own
    ? t("gameHistory.review.statsTitle")
    : t("sharedGames.detail.statsTitle");

  if (!summary) {
    return (
      <ListSection title={title}>
        <ListRow title={t("gameHistory.review.notRecorded")} />
      </ListSection>
    );
  }

  const { moves, totals } = summary;
  const rows = [
    ...(moves
      ? [
          <ListRow
            key="played"
            title={
              own
                ? t("gameHistory.review.yourMoves")
                : t("sharedGames.detail.playerMoves")
            }
            value={String(moves.played)}
          />,
          <ListRow
            key="unaided"
            title={t("gameHistory.review.unaidedMoves")}
            value={String(moves.unaided)}
          />,
          <ListRow
            key="aided"
            title={t("gameHistory.review.aidedMoves")}
            value={String(moves.aided)}
          />,
        ]
      : []),
    <ListRow
      key="peeks"
      title={t("gameHistory.review.peeks")}
      value={String(totals.peeks)}
    />,
    <ListRow
      key="undos"
      title={t("gameHistory.review.undos")}
      value={String(totals.undos)}
    />,
    <ListRow
      key="hints"
      title={t("gameHistory.review.hints")}
      value={String(totals.movePeeks)}
    />,
    <ListRow
      key="illegal"
      title={t("gameHistory.review.illegalAttempts")}
      value={String(totals.invalidMoves)}
    />,
  ];

  return (
    <ListSection
      title={title}
      footer={
        !hasLifetimeTotals
          ? undefined
          : own
            ? t("gameHistory.review.totalsNote")
            : t("sharedGames.detail.totalsNote")
      }
    >
      {rows}
    </ListSection>
  );
}

/** One counter of a move's breakdown, in words. */
function countText(t: TFunction, count: OperationCount): string {
  switch (count.kind) {
    case "peek":
      return t("gameHistory.review.moveOps.peek", { count: count.count });
    case "undo":
      return t("gameHistory.review.moveOps.undo", { count: count.count });
    case "hint":
      return t("gameHistory.review.moveOps.hint", { count: count.count });
    case "invalid":
      return count.attempts.length > 0
        ? t("gameHistory.review.moveOps.invalidTried", {
            count: count.count,
            moves: count.attempts.join(", "),
          })
        : t("gameHistory.review.moveOps.invalid", { count: count.count });
  }
}

/**
 * The line under the review board about the position shown: the move that
 * led to it and, for the player's own move, what went into it — each peek,
 * take-back, hint and illegal attempt (with the moves tried), or that it
 * took none. This is the breakdown a move's marker in the list stands for,
 * shown when that move is tapped or stepped to.
 */
export function PositionCaption({
  ply,
  san,
  startingFen,
  log,
}: {
  ply: number;
  /** The move that led to the position; undefined at the start. */
  san: string | undefined;
  startingFen: string | undefined;
  /**
   * The move's record: given for the player's own move when the game kept
   * one, absent for the engine's moves and for games saved before.
   */
  log: MoveOperationLog | undefined;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();

  if (ply === 0 || san === undefined) {
    return (
      <Text style={[styles.caption, { color: colors.mutedForeground }]}>
        {t("gameHistory.review.startPosition")}
      </Text>
    );
  }

  const move = `${formatChangeLogMoveLabel(ply, startingFen) ?? ""} ${san}`;
  const counts = log ? operationCounts(log) : [];
  const detail = !log
    ? null
    : counts.length > 0
      ? counts.map((c) => countText(t, c)).join(" · ")
      : t("gameHistory.review.moveOps.none");

  return (
    <View style={styles.captionRow}>
      <Text style={[styles.caption, { color: colors.foreground }]}>
        {move}
        {detail ? (
          <Text style={{ color: colors.mutedForeground }}>
            {"  "}
            {detail}
          </Text>
        ) : null}
      </Text>
    </View>
  );
}

/**
 * What the marks in the move list stand for: the coloured dots of only the
 * markers the game has, most severe first, then the comment mark when a
 * move has comments.
 */
export function AidMarkerLegend({
  markers,
  comments = false,
}: {
  markers: AidMarker[];
  /** Some move carries the comment mark (`commentMoveMark`). */
  comments?: boolean;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  if (markers.length === 0 && !comments) return null;

  return (
    <View style={styles.legend}>
      {markers.map((marker) => (
        <View key={marker} style={styles.legendItem}>
          <View
            style={[
              styles.legendDot,
              { backgroundColor: aidMarkerColor(colors, marker) },
            ]}
          />
          <Text style={[styles.legendText, { color: colors.mutedForeground }]}>
            {/* gameHistory.review.marker.{illegal,takeback,peek,hint} */}
            {t(`gameHistory.review.marker.${marker}`)}
          </Text>
        </View>
      ))}
      {comments ? (
        <View style={styles.legendItem}>
          {/* The mark itself is not read out: the words say it. */}
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            <Ionicons
              name={COMMENT_MARK_ICON}
              size={COMMENT_MARK_SIZE}
              color={commentMoveMark(colors, t).color}
            />
          </View>
          <Text style={[styles.legendText, { color: colors.mutedForeground }]}>
            {t("sharedGames.comments.legend")}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  captionRow: {
    flexDirection: "row",
  },
  caption: {
    flexShrink: 1,
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
  legend: {
    flexDirection: "row",
    flexWrap: "wrap",
    columnGap: spacing.md,
    rowGap: spacing.xs,
    marginTop: spacing.sm,
  },
  legendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  // The move list's own dot.
  legendDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  legendText: {
    fontSize: fontSize.xs,
  },
});
