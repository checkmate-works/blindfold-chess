import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import {
  ANNOTATION_COLORS,
  toggleArrow,
  toggleCircle,
  type AnnotationColor,
  type BoardAnnotations,
} from "@blindfold-chess/features/board-annotations";
import { isSquare } from "@blindfold-chess/features/common";
import { applyBoardTap } from "@blindfold-chess/features/fen-practice";
import type { Square } from "@blindfold-chess/types";
import { boardAnnotationColors } from "@blindfold-chess/ui";

import { Button, SegmentedControl } from "../../components";
import { useLiveRegion } from "../../lib/live-region";
import { fontSize, spacing, useTheme, withAlpha } from "../../theme";
import {
  FEN_EDITOR_BOARD_MAX_SIZE,
  FenBoard,
  FenEditorMode,
  FenEditorPalette,
  PaletteBox,
  PaletteKey,
  useFenEditorPiece,
} from "../fen/components";
import { BoardAnnotationLayer } from "./BoardAnnotationLayer";

/** What a tap on a square does: places a piece, or draws a mark. */
const TOOLS = ["pieces", "arrow", "circle"] as const;
type Tool = (typeof TOOLS)[number];

const NO_MARKS: BoardAnnotations = { arrows: [], circles: [] };

/**
 * The board of the chunk form: the position, and the arrows and circles
 * over it, drawn with one tool at a time.
 *
 * @description
 * The pieces are set as in the recreation drill (`FenBoardEditor`, whose
 * parts these are). The web draws marks with the right mouse button and
 * picks the colour with a modifier key; a phone has neither, and a drag from
 * square to square would fight the form's scrolling, so here every mark is
 * made of taps: one for a circle, the start and then the end for an arrow
 * (the start again cancels it). A mark drawn a second time in its colour is
 * removed and in another is recoloured, by the web's own rule.
 *
 * The marks stay in view with every tool, and stay where they are when the
 * pieces under them change, as on the web: they belong to squares.
 *
 * Removing them all is taken back from the same button, until the next mark
 * is drawn, so it asks nothing first.
 *
 * The colours take the place of the upper palette, in the same box, so the
 * board does not move under the finger when the tool changes.
 */
export function ChunkBoardEditor({
  fen,
  onFenChange,
  annotations,
  onAnnotationsChange,
}: {
  fen: string;
  onFenChange: (fen: string) => void;
  annotations: BoardAnnotations;
  onAnnotationsChange: (annotations: BoardAnnotations) => void;
}) {
  const { t } = useTranslation();
  const [tool, setTool] = useState<Tool>("pieces");
  const [piece, setPiece] = useFenEditorPiece();
  const [color, setColor] = useState<AnnotationColor>("green");
  const [arrowStart, setArrowStart] = useState<Square | null>(null);
  const [removed, setRemoved] = useState<BoardAnnotations | null>(null);

  const draw = (next: BoardAnnotations) => {
    setRemoved(null);
    onAnnotationsChange(next);
  };

  const pressSquare = (square: string) => {
    if (tool === "pieces") {
      onFenChange(applyBoardTap(fen, square, piece));
      return;
    }
    if (!isSquare(square)) return;
    if (tool === "circle") {
      draw(toggleCircle(annotations, square, color));
    } else if (arrowStart === null) {
      setArrowStart(square);
    } else {
      setArrowStart(null);
      if (arrowStart !== square) {
        draw(toggleArrow(annotations, arrowStart, square, color));
      }
    }
  };

  const marked =
    annotations.arrows.length > 0 || annotations.circles.length > 0;
  const restorable = marked ? null : removed;

  return (
    <View style={styles.container}>
      <SegmentedControl
        // chunks.form.marks.tools.{pieces,arrow,circle}
        options={TOOLS.map((value) => ({
          value,
          label: t(`chunks.form.marks.tools.${value}`),
        }))}
        value={tool}
        onChange={(next) => {
          setTool(next);
          setArrowStart(null);
        }}
        testIDPrefix="chunk-form-tool-"
      />
      <View style={styles.editor}>
        {tool === "pieces" ? (
          <FenEditorPalette
            position="top"
            flipped={false}
            selected={piece}
            onSelect={setPiece}
          />
        ) : (
          <PaletteBox label={t("chunks.form.marks.color")}>
            {ANNOTATION_COLORS.map((option) => (
              <PaletteKey
                key={option}
                selected={option === color}
                onPress={() => setColor(option)}
                // chunks.form.marks.colors.{green,red,yellow,blue}
                accessibilityLabel={t(`chunks.form.marks.colors.${option}`)}
              >
                <ColorSwatch color={option} />
              </PaletteKey>
            ))}
          </PaletteBox>
        )}
        <FenBoard
          fen={fen}
          onSquarePress={pressSquare}
          maxSize={FEN_EDITOR_BOARD_MAX_SIZE}
          squareTint={(square) =>
            square === arrowStart
              ? withAlpha(boardAnnotationColors[color], 0.5)
              : undefined
          }
          renderOverlay={(size) => (
            <BoardAnnotationLayer annotations={annotations} size={size} />
          )}
        />
        {tool === "pieces" ? (
          <>
            <FenEditorMode selected={piece} />
            <FenEditorPalette
              position="bottom"
              flipped={false}
              selected={piece}
              onSelect={setPiece}
            />
          </>
        ) : (
          <>
            <MarkMode tool={tool} arrowStart={arrowStart} />
            <Button
              title={
                restorable
                  ? t("chunks.form.marks.restore")
                  : t("chunks.form.marks.removeAll")
              }
              variant="outline"
              disabled={!marked && !restorable}
              onPress={() => {
                setArrowStart(null);
                setRemoved(restorable ? null : annotations);
                onAnnotationsChange(restorable ?? NO_MARKS);
              }}
              testID="chunk-form-marks-remove"
            />
          </>
        )}
      </View>
    </View>
  );
}

/** One colour to draw in. The ring keeps the dark ones apart from a dark page. */
function ColorSwatch({ color }: { color: AnnotationColor }) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.swatch,
        {
          backgroundColor: boardAnnotationColors[color],
          borderColor: colors.mutedForeground,
        },
      ]}
    />
  );
}

/** The line under the board saying what a tap on a square draws now. */
function MarkMode({
  tool,
  arrowStart,
}: {
  tool: "arrow" | "circle";
  arrowStart: Square | null;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const mode =
    tool === "circle"
      ? t("chunks.form.marks.circleHint")
      : arrowStart === null
        ? t("chunks.form.marks.arrowStartHint")
        : t("chunks.form.marks.arrowEndHint", { square: arrowStart });
  const modeRegion = useLiveRegion(mode);
  return (
    <Text
      style={[styles.mode, { color: colors.mutedForeground }]}
      {...modeRegion}
    >
      {mode}
    </Text>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.md,
  },
  editor: {
    alignItems: "center",
    gap: spacing.md,
  },
  swatch: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
  },
  mode: {
    fontSize: fontSize.sm,
    textAlign: "center",
  },
});
