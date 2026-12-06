import { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { EMPTY_BOARD_FEN } from "@blindfold-chess/features/fen-practice";
import {
  calculateSquareDifferences,
  type SquareStatus,
} from "@blindfold-chess/features/common";

import { CardCaption } from "../../../components";
import { useTheme, fontSize, fontWeight, spacing } from "../../../theme";
import { FenBoard } from "./FenBoard";
import { FenActions, RecreationFenActions } from "./FenActions";

/**
 * The colours the result reads in, one per square status, shared by
 * the board's tints and the progress bar's segments and legend so the two
 * always say the same thing: a square drawn red on the board is one of the
 * bar's "incorrect" pieces, and so on.
 *
 * Extra pieces (a piece on a square empty in the original) have their own
 * colour rather than the wrong piece's red. They are not one of the
 * original's pieces, so the bar, which splits those, has no segment for
 * them; drawn red they looked like wrong pieces the bar did not count — a
 * piece put one square off showed red on the board while the bar showed only
 * a missing piece. Their colour is on the swatch of the bar's extra line.
 *
 * Fixed values, not theme colours, except the bar's correct / incorrect
 * (`success` / `destructive`): the tints sit over the board's own squares,
 * whose colours come from the board theme, not the app theme. They are the
 * web's (`green-500/40`, `red-500/50`, `yellow-500/40`, `violet-500/45`).
 */
export const SQUARE_TINTS: Record<SquareStatus, string> = {
  correct: "rgba(34, 197, 94, 0.4)",
  incorrect: "rgba(239, 68, 68, 0.5)",
  missing: "rgba(234, 179, 8, 0.4)",
  extra: "rgba(139, 92, 246, 0.45)",
};

/** `yellow-500`, the missing tint at full strength, and the ink drawn on it. */
const MISSING_COLOR = "rgb(234, 179, 8)";
const MISSING_TEXT_COLOR = "#422006";
/** `violet-500`, the extra tint at full strength. */
const EXTRA_COLOR = "rgb(139, 92, 246)";

/**
 * "Accuracy: 87.5% (7/8)", the small stat line under the score panel's bar,
 * in the shape the other practice results give it (`PracticeResultCard`'s
 * `statLines`) and the web's position-memory result prints.
 */
export function accuracyStatLine(
  label: string,
  accuracy: number,
  correct: number,
  total: number,
): string {
  return `${label}: ${accuracy.toFixed(1)}% (${correct}/${total})`;
}

/**
 * How far the counts inside the bar follow the system text size. The bar is
 * a graph of fixed height (32pt, 24pt compact) that clips its segments, so
 * it does not grow with the text; at 1.5x the 14pt count (12pt compact)
 * still fits inside it, where the largest accessibility sizes would be cut
 * off. The legend under the bar repeats every count without a cap.
 */
const SEGMENT_MAX_FONT_SCALE = 1.5;

/** Piece counts the progress bar splits, per problem or summed over a run. */
export type PieceCounts = {
  correctPieces: number;
  incorrectPieces: number;
  missingPieces: number;
  extraPieces: number;
  totalPieces: number;
};

/**
 * The web's `PieceRecreationProgress`: "Recreation Progress" over an `h-8`
 * bar split into correct / incorrect / missing (empty segments left out),
 * a legend under it, and a note for extra pieces, which have no square in
 * the original and so no place in the bar.
 */
export function RecreationProgress({
  counts,
  statLine,
  compact = false,
}: {
  counts: PieceCounts;
  /**
   * The exact figures in words ({@link accuracyStatLine}), small under the
   * legend. When given, the bar draws no caption of its own: it is the
   * accuracy of {@link RecreationScoreSection}, which heads it as the
   * boards under it are headed. Without it, "Recreation Progress" captions
   * the bar.
   */
  statLine?: string;
  /** The problem list's smaller bar: no heading, `h-6`, `text-xs` numbers. */
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const segments: {
    key: string;
    value: number;
    color: string;
    /** Ink on the segment; white unless the fill is too light for it. */
    textColor?: string;
    label: string;
  }[] = [
    {
      key: "correct",
      value: counts.correctPieces,
      color: colors.success,
      label: t("fen.problemResult.correct"),
    },
    {
      key: "incorrect",
      value: counts.incorrectPieces,
      color: colors.destructive,
      label: t("fen.problemResult.incorrect"),
    },
    {
      key: "missing",
      value: counts.missingPieces,
      color: MISSING_COLOR,
      textColor: MISSING_TEXT_COLOR,
      label: t("fen.problemResult.missing"),
    },
  ];

  return (
    <View>
      {!compact && statLine === undefined && (
        <CardCaption style={styles.barCaption}>
          {t("fen.problemResult.recreationProgress")}
        </CardCaption>
      )}
      <View
        style={[
          compact ? styles.barCompact : styles.bar,
          { backgroundColor: colors.muted },
        ]}
      >
        {segments
          .filter((s) => s.value > 0)
          .map((s) => (
            <View
              key={s.key}
              style={[
                styles.segment,
                {
                  backgroundColor: s.color,
                  width: `${(s.value / Math.max(counts.totalPieces, 1)) * 100}%`,
                },
              ]}
            >
              <Text
                numberOfLines={1}
                maxFontSizeMultiplier={SEGMENT_MAX_FONT_SCALE}
                style={[
                  compact ? styles.segmentTextCompact : styles.segmentText,
                  s.textColor !== undefined && { color: s.textColor },
                ]}
              >
                {s.value}
              </Text>
            </View>
          ))}
      </View>
      <View style={styles.legend}>
        {segments.map((s) => (
          <View key={s.key} style={styles.legendItem}>
            <View
              style={[
                compact ? styles.swatchCompact : styles.swatch,
                { backgroundColor: s.color },
              ]}
            />
            <Text style={[styles.legendText, { color: colors.foreground }]}>
              {s.label}: {s.value}
            </Text>
          </View>
        ))}
      </View>
      {counts.extraPieces > 0 && (
        <View style={styles.extraRow}>
          <View
            style={[
              compact ? styles.swatchCompact : styles.swatch,
              styles.extraSwatch,
              { backgroundColor: EXTRA_COLOR },
            ]}
          />
          <Text style={[styles.extra, { color: colors.mutedForeground }]}>
            {t("fen.problemResult.extra")}:{" "}
            <Text style={styles.extraCount}>+{counts.extraPieces}</Text>
            {compact ? "" : ` (${t("fen.problemResult.extraDescription")})`}
          </Text>
        </View>
      )}
      {!compact && statLine !== undefined && (
        <Text
          style={[styles.statLine, { color: colors.mutedForeground }]}
          testID="result-score"
        >
          {statLine}
        </Text>
      )}
    </View>
  );
}

/**
 * The player's board with each square marked correct / wrong piece /
 * missing / extra against the original, as the web's `ChessBoardWithOverlay`.
 */
export function RecreationBoard({
  originalFen,
  recreatedFen,
  flipped,
  ...boardProps
}: {
  originalFen: string;
  recreatedFen: string;
  flipped: boolean;
  maxSize?: number;
  horizontalInset?: number;
  showCoordinates?: boolean;
}) {
  const statusBySquare = useMemo(
    () =>
      new Map(
        calculateSquareDifferences(originalFen, recreatedFen).map((d) => [
          d.square,
          d.status,
        ]),
      ),
    [originalFen, recreatedFen],
  );
  return (
    <FenBoard
      fen={recreatedFen}
      flipped={flipped}
      squareTint={(square) => {
        const status = statusBySquare.get(square);
        return status && SQUARE_TINTS[status];
      }}
      {...boardProps}
    />
  );
}

/**
 * A recreation's score: "Accuracy" over the recreation bar and its legend,
 * then the exact figures as a small stat line. The web leads with a large
 * centred "Accuracy: x% (a/b)" heading instead.
 *
 * Unlike the other practice results, it is not a bordered panel: the boards
 * under it ("Original", "Your Recreation") stand on the page with a
 * {@link SectionCaption} over them, and one framed block above two
 * unframed ones read as a different kind of thing. So the score stands on
 * the page too, headed the same way.
 *
 * A skipped problem has no recreation to score (`counts` null), so under
 * the heading it says only that.
 */
export function RecreationScoreSection({
  accuracy,
  counts,
}: {
  accuracy: number;
  counts: PieceCounts | null;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <View>
      <SectionCaption>{t("fen.problemResult.accuracy")}</SectionCaption>
      {counts ? (
        <RecreationProgress
          counts={counts}
          statLine={accuracyStatLine(
            t("fen.problemResult.accuracy"),
            accuracy,
            counts.correctPieces,
            counts.totalPieces,
          )}
        />
      ) : (
        <Text style={[styles.skipped, { color: colors.mutedForeground }]}>
          {t("practiceResult.skipped")}
        </Text>
      )}
    </View>
  );
}

/**
 * The heading over each part of a recreation's result (the score, the
 * original, the player's board), so the three read as siblings.
 */
function SectionCaption({ children }: { children: string }) {
  const { colors } = useTheme();
  return (
    <Text
      accessibilityRole="header"
      style={[styles.caption, { color: colors.mutedForeground }]}
    >
      {children}
    </Text>
  );
}

/**
 * The web's `ProblemRecreationSections`: the score
 * ({@link RecreationScoreSection}), then the original and the player's board
 * (stacked, as the web's grid is on a phone), each with its FEN to copy or
 * analyse on Lichess right under it. The player's board offers them only
 * when it is a legal position, and says why not otherwise
 * ({@link RecreationFenActions}). A skipped problem has no recreation to
 * score (`counts` null): the score says so and the player's board is
 * empty, with nothing under it.
 */
export function ProblemRecreationSections({
  accuracy,
  counts,
  originalFen,
  recreatedFen,
  flipped,
}: {
  /** The problem's accuracy in percent; ignored when `counts` is null. */
  accuracy: number;
  counts: PieceCounts | null;
  originalFen: string;
  recreatedFen: string;
  flipped: boolean;
}) {
  const { t } = useTranslation();

  return (
    <View style={styles.result}>
      <RecreationScoreSection accuracy={accuracy} counts={counts} />

      <View style={styles.boards}>
        <View style={styles.boardWithActions}>
          <View>
            <SectionCaption>{t("fen.problemResult.original")}</SectionCaption>
            <FenBoard fen={originalFen} flipped={flipped} />
          </View>
          <FenActions fen={originalFen} testIDPrefix="original" />
        </View>
        <View style={styles.boardWithActions}>
          <View>
            <SectionCaption>
              {t("fen.problemResult.yourRecreation")}
            </SectionCaption>
            {counts ? (
              <RecreationBoard
                originalFen={originalFen}
                recreatedFen={recreatedFen}
                flipped={flipped}
              />
            ) : (
              <FenBoard fen={EMPTY_BOARD_FEN} flipped={flipped} />
            )}
          </View>
          {counts && <RecreationFenActions fen={recreatedFen} />}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // The web's `gap-6` column.
  result: {
    gap: spacing.lg,
  },
  skipped: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.medium,
    textAlign: "center",
  },
  // `PracticeResultCard`'s stat line: the web's `ResultStatLine`.
  statLine: {
    marginTop: spacing.md,
    fontSize: fontSize.sm,
    textAlign: "center",
    fontVariant: ["tabular-nums"],
  },
  // `text-sm font-medium text-muted-foreground mb-2`.
  barCaption: {
    marginBottom: spacing.sm,
  },
  caption: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
    marginBottom: spacing.sm,
  },
  // `h-8 rounded-lg`.
  bar: {
    flexDirection: "row",
    height: 32,
    borderRadius: 8,
    overflow: "hidden",
  },
  // `h-6 rounded`.
  barCompact: {
    flexDirection: "row",
    height: 24,
    borderRadius: 4,
    overflow: "hidden",
  },
  segment: {
    alignItems: "center",
    justifyContent: "center",
  },
  segmentText: {
    color: "#ffffff",
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
  },
  segmentTextCompact: {
    color: "#ffffff",
    fontSize: fontSize.xs,
    fontWeight: fontWeight.semibold,
  },
  // Wraps so that at large text sizes the three labels go onto more lines
  // instead of squeezing each other into broken words.
  legend: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    columnGap: spacing.md,
    marginTop: spacing.sm,
  },
  legendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  swatch: {
    width: 12,
    height: 12,
    borderRadius: 4,
  },
  swatchCompact: {
    width: 8,
    height: 8,
    borderRadius: 2,
  },
  legendText: {
    fontSize: fontSize.xs,
  },
  extraRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    marginTop: spacing.sm + 4,
  },
  extraSwatch: {
    flexShrink: 0,
  },
  extra: {
    flexShrink: 1,
    fontSize: fontSize.xs,
  },
  extraCount: {
    fontWeight: fontWeight.semibold,
  },
  // `grid-cols-1 gap-4`.
  boards: {
    gap: spacing.md,
  },
  boardWithActions: {
    gap: 12,
  },
});
