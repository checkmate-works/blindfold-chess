import { useState } from "react";
import type { ReactNode } from "react";
import { View, Text, StyleSheet, Pressable } from "react-native";
import { useTranslation } from "react-i18next";
import {
  PALETTE_PIECES,
  applyBoardTap,
  type PalettePiece,
} from "@blindfold-chess/features/fen-practice";
import { ChessPieceIcon } from "@blindfold-chess/icons";
import type { PieceColor, PieceType } from "@blindfold-chess/icons";

import {
  boardBleed,
  useTheme,
  spacing,
  fontSize,
  touchTarget,
  withAlpha,
} from "../../../theme";
import { useLiveRegion } from "../../../lib/live-region";
import { FenBoard } from "./FenBoard";

type FenBoardEditorProps = {
  fen: string;
  onFenChange: (fen: string) => void;
  /** Orientation; the screen's flip button owns it. */
  flipped: boolean;
};

const WHITE_PIECES = PALETTE_PIECES.filter((p) => p === p.toUpperCase());
const BLACK_PIECES = PALETTE_PIECES.filter((p) => p === p.toLowerCase());

/**
 * One palette key, with a 32pt piece in it. The web's keys are `w-10 h-10`
 * (40px), but here a key is pressed with a finger, so it takes the 44pt
 * minimum touch target. The keys sit side by side 4pt apart, so the drawn
 * key itself is the full 44 rather than a 40 widened by `hitSlop`, which
 * would overlap the next key's.
 */
const KEY_SIZE = touchTarget.minSize;

/**
 * The recreation board as the web's `EditableChessBoard` lays it out: the
 * far side's palette above the board, the near side's below (swapped when
 * the board is flipped), each with a × that removes pieces, and a line
 * between the board and the lower palette saying what a tap does.
 *
 * The web also drags pieces from the palette; dragging onto 40-point
 * squares is error-prone on a touch screen, so here a piece (or the ×) is
 * picked once and every tapped square takes it. Tapping a square that
 * already holds the picked piece removes it.
 *
 * Only piece placement is edited: the side to move, castling and the other
 * FEN fields are kept from `fen`, because the drill scores placement alone.
 *
 * This is the four parts below in one column, for a screen that keeps the
 * editor together. A session that gives its board a pane of its own places
 * the parts itself and holds the picked piece with `useFenEditorPiece`.
 */
export function FenBoardEditor({
  fen,
  onFenChange,
  flipped,
}: FenBoardEditorProps) {
  const [selected, setSelected] = useFenEditorPiece();

  return (
    <View style={styles.container}>
      <FenEditorPalette
        position="top"
        flipped={flipped}
        selected={selected}
        onSelect={setSelected}
      />
      <FenEditorBoard
        fen={fen}
        onFenChange={onFenChange}
        flipped={flipped}
        selected={selected}
      />
      <FenEditorMode selected={selected} />
      <FenEditorPalette
        position="bottom"
        flipped={flipped}
        selected={selected}
        onSelect={setSelected}
      />
    </View>
  );
}

/** The piece every tapped square takes, or null for the × that removes one. */
type EditorPiece = PalettePiece | null;

/**
 * The picked palette piece of one recreation board, starting on the white
 * king as the web's editor does. Kept by the screen rather than by a part
 * of the editor: the parts are drawn in different places of the session's
 * frame, and the frame remounts them when the window turns.
 */
export function useFenEditorPiece() {
  return useState<EditorPiece>("K");
}

type FenEditorPaletteProps = {
  /** Which of the two palettes: the one above the board or the one below. */
  position: "top" | "bottom";
  /** The board's orientation: the near side's palette is the bottom one. */
  flipped: boolean;
  selected: EditorPiece;
  onSelect: (piece: EditorPiece) => void;
};

/**
 * One side's pieces to pick from, with a × that removes pieces: Black's
 * above the board and White's below, swapped when the board is flipped, as
 * the web's `EditableChessBoard` has them.
 */
export function FenEditorPalette({
  position,
  flipped,
  selected,
  onSelect,
}: FenEditorPaletteProps) {
  const { t } = useTranslation();
  const white = (position === "bottom") !== flipped;
  return (
    <Palette
      pieces={white ? WHITE_PIECES : BLACK_PIECES}
      label={
        white ? t("fen.session.whitePieces") : t("fen.session.blackPieces")
      }
      selected={selected}
      onSelect={onSelect}
    />
  );
}

/** The widest a board that is edited gets, in points. */
export const FEN_EDITOR_BOARD_MAX_SIZE = 448;

type FenEditorBoardProps = {
  fen: string;
  onFenChange: (fen: string) => void;
  /** Orientation; the screen's flip button owns it. */
  flipped: boolean;
  selected: EditorPiece;
};

/**
 * The board the position is rebuilt on: every tapped square takes the
 * picked piece (or loses its piece, with the × picked), and a square that
 * already holds the picked piece is emptied.
 */
export function FenEditorBoard({
  fen,
  onFenChange,
  flipped,
  selected,
}: FenEditorBoardProps) {
  return (
    <FenBoard
      fen={fen}
      flipped={flipped}
      onSquarePress={(square) =>
        onFenChange(applyBoardTap(fen, square, selected))
      }
      maxSize={FEN_EDITOR_BOARD_MAX_SIZE}
    />
  );
}

/**
 * The line under the board saying what a tap on a square does now. It is
 * there from the start, so only a change of the picked piece is announced.
 */
export function FenEditorMode({ selected }: { selected: EditorPiece }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const mode =
    selected === null
      ? t("fen.session.removePieceMode")
      : // fen.pieceNames.<piece>: fen.pieceNames.K, fen.pieceNames.Q, fen.pieceNames.R, fen.pieceNames.B, fen.pieceNames.N, fen.pieceNames.P, fen.pieceNames.k, fen.pieceNames.q, fen.pieceNames.r, fen.pieceNames.b, fen.pieceNames.n, fen.pieceNames.p
        `${t("fen.session.placingPiece")} ${t(`fen.pieceNames.${selected}`)}`;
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

function Palette({
  label,
  pieces,
  selected,
  onSelect,
}: {
  label: string;
  pieces: readonly PalettePiece[];
  selected: PalettePiece | null;
  onSelect: (piece: PalettePiece | null) => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();

  return (
    <PaletteBox label={label}>
      <PaletteKey
        selected={selected === null}
        onPress={() => onSelect(null)}
        accessibilityLabel={t("fen.session.removePiece")}
      >
        <Text style={[styles.remove, { color: colors.foreground }]}>×</Text>
      </PaletteKey>
      {pieces.map((piece) => {
        const lower = piece.toLowerCase();
        return (
          <PaletteKey
            key={piece}
            selected={piece === selected}
            onPress={() => onSelect(piece)}
            accessibilityLabel={t(`fen.pieceNames.${piece}`)}
          >
            <ChessPieceIcon
              type={lower as PieceType}
              color={(piece === lower ? "b" : "w") as PieceColor}
              size={32}
            />
          </PaletteKey>
        );
      })}
    </PaletteBox>
  );
}

/** A labelled, framed row of {@link PaletteKey}s: what a tap on the board uses. */
export function PaletteBox({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.palette}>
      <Text style={[styles.paletteLabel, { color: colors.mutedForeground }]}>
        {label}
      </Text>
      <View style={[styles.paletteRow, { borderColor: colors.border }]}>
        {children}
      </View>
    </View>
  );
}

/** One palette key: the web's `rounded border-2`, `border-foreground bg-foreground/10` when picked. */
export function PaletteKey({
  selected,
  onPress,
  accessibilityLabel,
  children,
}: {
  selected: boolean;
  onPress: () => void;
  accessibilityLabel: string;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [
        styles.key,
        {
          borderColor: selected ? colors.foreground : colors.border,
          backgroundColor: selected
            ? withAlpha(colors.foreground, 0.1)
            : pressed
              ? colors.muted
              : "transparent",
        },
        selected && styles.keySelected,
      ]}
    >
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // The web's `gap-4` column.
  container: {
    alignItems: "center",
    gap: spacing.md,
  },
  // Seven 44pt keys make a row 350pt wide, more than a 375pt phone leaves
  // inside the session's 24pt margins (327pt), so the palette reaches out
  // to `boardSideInset` as a played-on board does (359pt). On a phone
  // narrower still the row wraps rather than run off the edge.
  palette: {
    alignItems: "center",
    gap: spacing.sm,
    marginHorizontal: boardBleed,
  },
  paletteLabel: {
    fontSize: fontSize.xs,
    fontWeight: "500",
  },
  // `flex gap-1 p-2 border rounded-lg`.
  paletteRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: spacing.xs,
    padding: spacing.sm,
    borderWidth: 1,
    borderRadius: 8,
  },
  key: {
    width: KEY_SIZE,
    height: KEY_SIZE,
    borderWidth: 2,
    borderRadius: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  // `scale-105`.
  keySelected: {
    transform: [{ scale: 1.05 }],
  },
  remove: {
    fontSize: fontSize.md,
  },
  mode: {
    fontSize: fontSize.sm,
    textAlign: "center",
  },
});
