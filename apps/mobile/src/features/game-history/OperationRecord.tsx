import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { formatChangeLogMoveLabel } from "@blindfold-chess/features/game-play";
import type { MoveOperationLog } from "@blindfold-chess/features/game-record";

import { ListRow, ListSection } from "../../components";
import { fontSize, spacing, useTheme, type AppColors } from "../../theme";
import {
  operationBreakdown,
  type AidMarker,
  type OperationCount,
  type OperationSummary,
} from "./review-operations";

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
 * A game saved before any of it was kept says so in one row.
 */
export function OperationSummarySection({
  summary,
  hasLifetimeTotals,
}: {
  summary: OperationSummary | null;
  /**
   * Whether the totals are the game's own lifetime counters, which a
   * take-back cannot lower; the footer says so only then.
   */
  hasLifetimeTotals: boolean;
}) {
  const { t } = useTranslation();
  const title = t("gameHistory.review.statsTitle");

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
            title={t("gameHistory.review.yourMoves")}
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
        hasLifetimeTotals ? t("gameHistory.review.totalsNote") : undefined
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
  const counts = log ? operationBreakdown(log) : [];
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
 * What the coloured dots in the move list stand for: only the markers the
 * game has, most severe first.
 */
export function AidMarkerLegend({ markers }: { markers: AidMarker[] }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  if (markers.length === 0) return null;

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
