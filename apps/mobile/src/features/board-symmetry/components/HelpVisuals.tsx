import { StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Line, Path } from "react-native-svg";
import { useTranslation } from "react-i18next";
import { calculateSymmetricSquare } from "@blindfold-chess/features/board-symmetry";
import {
  squareToFileIndex,
  squareToRankIndex,
} from "@blindfold-chess/features/common";
import type { Square } from "@blindfold-chess/types";

import { StaticBoard } from "../../../components";
import type { HelpVisuals } from "../../help/help-pages";
import { fontSize, fontWeight, monoFont, useTheme } from "../../../theme";
import type { SymmetryType } from "../lib/types";

/** The help board's cap; it shares the sheet with a title and a paragraph. */
const MAX_BOARD_SIZE = 320;
/** The sheet's side padding on each side (`BottomSheet`'s `spacing.lg`). */
const SHEET_INSET = 48;

/**
 * The two colours a page's example pairs are told apart by, the web's
 * `blue-500` and `amber-500`. Solid, not laid thin over the squares: a
 * tint mixed with a dark square no longer matched its legend swatch.
 */
const PAIR_COLORS = ["rgb(59, 130, 246)", "rgb(217, 119, 6)"];

/**
 * The pairs each symmetry page names in its text ("Example: a1 ↔ h1,
 * c3 ↔ f3"); the four dictionaries give the same squares.
 */
const EXAMPLE_SQUARES: Record<SymmetryType, readonly Square[]> = {
  horizontal: ["a1", "c3"],
  vertical: ["a1", "h2"],
  point: ["a1", "c3"],
};

/** The intro's square, and its mirror under each of the three symmetries. */
const INTRO_SQUARE: Square = "e4";
const INTRO_TYPES: readonly SymmetryType[] = [
  "horizontal",
  "vertical",
  "point",
];
const INTRO_COLORS: Record<SymmetryType, string> = {
  horizontal: "rgb(59, 130, 246)",
  vertical: "rgb(217, 119, 6)",
  point: "rgb(5, 150, 105)",
};
/** The square being mirrored, in a neutral slate apart from the three. */
const ORIGIN_COLOR = "rgb(71, 85, 105)";

/** The centre of `square` on a board of `size`, seen from White's side. */
function centreOf(square: Square, size: number) {
  const cell = size / 8;
  return {
    x: (squareToFileIndex(square) + 0.5) * cell,
    y: (7 - squareToRankIndex(square) + 0.5) * cell,
  };
}

function SquareName({ square }: { square: Square }) {
  return <Text style={styles.squareName}>{square}</Text>;
}

/**
 * A symmetry page's board, as the web tutorial draws it: the axis in red
 * (a dashed line between the d and e files or the 4th and 5th ranks, a dot
 * at the centre for the point symmetry) and the text's two example pairs,
 * each in its own colour, named on their squares and joined by a line.
 */
function SymmetryBoard({ type }: { type: SymmetryType }) {
  const { colors } = useTheme();
  const pairs = EXAMPLE_SQUARES[type].map(
    (square) => [square, calculateSymmetricSquare(square, type)] as const,
  );
  const tints = new Map<string, string>();
  pairs.forEach(([a, b], i) => {
    tints.set(a, PAIR_COLORS[i]);
    tints.set(b, PAIR_COLORS[i]);
  });

  return (
    <StaticBoard
      maxSize={MAX_BOARD_SIZE}
      horizontalInset={SHEET_INSET}
      squareTint={(square) => tints.get(square)}
      renderSquare={(square) =>
        tints.has(square) && <SquareName square={square} />
      }
      renderOverlay={(size) => {
        const half = size / 2;
        return (
          <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
            {pairs.map(([a, b], i) => {
              const from = centreOf(a, size);
              const to = centreOf(b, size);
              const cell = size / 8;
              // Through the point symmetry's centre the two pairs lie on
              // one line (a1-h8 runs over c3 and f6), so there each pair
              // bows out to its own side; the mirror axes keep them apart
              // with straight lines.
              const bend = type === "point" ? (i === 0 ? 1.4 : -1.4) * cell : 0;
              const dx = to.x - from.x;
              const dy = to.y - from.y;
              const length = Math.hypot(dx, dy);
              const control = {
                x: (from.x + to.x) / 2 + (-dy / length) * bend,
                y: (from.y + to.y) / 2 + (dx / length) * bend,
              };
              // Each end starts at its square's edge, heading for the
              // control point, so the curve does not cross the names.
              const edge = (end: { x: number; y: number }) => {
                const ex = control.x - end.x;
                const ey = control.y - end.y;
                const k = (cell * 0.42) / Math.hypot(ex, ey);
                return `${end.x + ex * k} ${end.y + ey * k}`;
              };
              return (
                <Path
                  key={a}
                  d={`M ${edge(from)} Q ${control.x} ${control.y} ${edge(to)}`}
                  fill="none"
                  stroke={PAIR_COLORS[i]}
                  strokeWidth={2}
                  strokeOpacity={0.8}
                />
              );
            })}
            {type === "horizontal" && (
              <Line
                x1={half}
                y1={0}
                x2={half}
                y2={size}
                stroke={colors.destructive}
                strokeWidth={2}
                strokeDasharray="6 5"
              />
            )}
            {type === "vertical" && (
              <Line
                x1={0}
                y1={half}
                x2={size}
                y2={half}
                stroke={colors.destructive}
                strokeWidth={2}
                strokeDasharray="6 5"
              />
            )}
            {type === "point" && (
              <Circle cx={half} cy={half} r={5} fill={colors.destructive} />
            )}
          </Svg>
        );
      }}
    />
  );
}

/**
 * The intro page ("there are three symmetries"): one square, e4, and where
 * each symmetry takes it — d4, e5, d5 — each in its own colour, with a
 * legend naming the symmetry in the words the run's question uses.
 */
function ThreeSymmetries() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const mirrors = new Map<string, SymmetryType>(
    INTRO_TYPES.map((type) => [
      calculateSymmetricSquare(INTRO_SQUARE, type),
      type,
    ]),
  );

  return (
    <View style={styles.stack}>
      <StaticBoard
        maxSize={MAX_BOARD_SIZE}
        horizontalInset={SHEET_INSET}
        squareTint={(square) => {
          if (square === INTRO_SQUARE) return ORIGIN_COLOR;
          const type = mirrors.get(square);
          return type ? INTRO_COLORS[type] : null;
        }}
        renderSquare={(square) =>
          (square === INTRO_SQUARE || mirrors.has(square)) && (
            <SquareName square={square} />
          )
        }
      />
      <View style={styles.legend}>
        {INTRO_TYPES.map((type) => (
          <View key={type} style={styles.legendItem}>
            <View
              style={[
                styles.swatch,
                {
                  backgroundColor: INTRO_COLORS[type],
                  borderColor: colors.border,
                },
              ]}
            />
            <Text style={[styles.legendText, { color: colors.foreground }]}>
              {/* boardSymmetry.session.types.{horizontal,vertical,point} */}
              {t(`boardSymmetry.session.types.${type}`)}
              {"  "}
              <Text style={styles.legendSquares}>
                {INTRO_SQUARE} ↔ {calculateSymmetricSquare(INTRO_SQUARE, type)}
              </Text>
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** The board symmetry help pictures, by page (`HelpVisuals`). */
export const BOARD_SYMMETRY_HELP_VISUALS: HelpVisuals = {
  step_intro: <ThreeSymmetries />,
  step_horizontal: <SymmetryBoard type="horizontal" />,
  step_vertical: <SymmetryBoard type="vertical" />,
  step_point: <SymmetryBoard type="point" />,
};

const styles = StyleSheet.create({
  stack: {
    gap: 12,
  },
  squareName: {
    fontFamily: monoFont,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.bold,
    color: "#ffffff",
    textShadowColor: "rgba(0, 0, 0, 0.6)",
    textShadowRadius: 2,
  },
  legend: {
    alignSelf: "center",
    gap: 6,
  },
  legendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  swatch: {
    width: 14,
    height: 14,
    borderRadius: 4,
    borderWidth: 1,
  },
  legendText: {
    fontSize: fontSize.sm,
  },
  legendSquares: {
    fontFamily: monoFont,
    fontWeight: fontWeight.bold,
  },
});
