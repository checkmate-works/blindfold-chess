import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import {
  EMPTY_PLACEMENT,
  STARTING_FEN,
  isBoardEmpty,
  withSideToMove,
} from "@blindfold-chess/features/chess-core/fen";
import type { PieceColor } from "@blindfold-chess/types";

import { SegmentedControl, SideMark, TextField } from "../../../components";
import { fontSize, fontWeight, spacing, useTheme } from "../../../theme";
import {
  BoardTools,
  FEN_EDITOR_BOARD_MAX_SIZE,
  FenBoard,
  FenBoardEditor,
} from "../../fen/components";
import type { PositionStart } from "../hooks/usePositionStart";
import { PositionDetails } from "./PositionDetails";

/** The two ways to enter a position. */
type EntryMode = "board" | "fen";

/** What was typed in the FEN box, and the position it left behind. */
type TypedFen = {
  readonly text: string;
  /** `position.fen` once the text was read, or as it stood if it was not. */
  readonly fen: string;
  readonly unreadable: boolean;
};

/**
 * Position Setup Fields (局面設定): everything a position is set up with, for
 * the scrolling content of a screen that does only that. A switch at the top
 * chooses how it is entered, as the tabs of the web's `BoardFenEditor` do:
 *
 * - **Board:** the side to move (White / Black), the tools that load the
 *   starting position or clear the board, the board editor
 *   (`FenBoardEditor`), and the castling rights and the en-passant target
 *   behind a closed "Advanced settings" row (`PositionDetails`).
 * - **FEN:** a text box, and under it the board as it stands.
 *
 * @description
 * The game from a position and the first step of writing a problem both draw
 * it, so placing pieces works one way in the app and what one screen learns
 * to do the other does too. For a puzzle this also adds what the web's
 * puzzle editor lacks: it has a control for the side to move only, and there
 * a castling right means writing the FEN by hand.
 *
 * **The side to move is over the board,** as on the web: it decides what the
 * position is about, and under the editor, which fills a phone's screen, it
 * was out of sight. Its name stands beside it, since "White" and "Black"
 * alone do not say what is being chosen. Loading the starting position and
 * clearing the board both leave it as chosen.
 *
 * What the position is for stays with the screen: whether it is good enough
 * to go on, the line that says so and the Next button. The two differ there
 * (a game needs enough pieces to mate, a puzzle needs a legal move).
 *
 * The position is held by the screen's `usePositionStart`, passed in whole:
 * the editor is handed its FEN and only the placement it gives back is read,
 * so there is one owner of the side to move and the rights. Only the choice
 * of entry and the text in the FEN box are kept here.
 *
 * **The FEN box is not below the board editor.** It was, and the editor
 * alone fills a phone's screen: the box sat at the very end, where the
 * keyboard came up over it. Behind the switch it is at the top, clear of the
 * keyboard; the screen's scroll view still sets
 * `automaticallyAdjustKeyboardInsets`, for a small phone or large text.
 *
 * **A FEN is taken as soon as it can be read,** as on the web, with nothing
 * to confirm: it replaces the board, the side to move and the advanced
 * settings. Text that cannot be read, or none, changes nothing. The
 * read-only board under the box shows which position Next goes on with, also
 * while the text above it is unfinished.
 *
 * The box shows the current position's FEN until something is typed, and
 * again once the position has changed by any other way (the flip button of a
 * position-memory problem, another version of a draft), since the text would
 * then name a position that is no longer there. Focusing it selects all of
 * it, so a paste replaces the old FEN rather than landing inside it. It wraps
 * over several lines, because a FEN is wider than a phone; Return closes the
 * keyboard instead of adding a line.
 *
 * It draws no box of its own around the parts: the spacing between them is
 * the `gap` of the container it is put in.
 *
 * With `boardOnly` the side to move and the advanced settings are left out,
 * for a position nobody plays from (a position-memory problem's). The FEN box
 * still takes a whole FEN; its side to move is then the side the board is
 * seen from, which the hint says.
 */
export function PositionSetupFields({
  position,
  flipped,
  boardOnly = false,
}: {
  readonly position: PositionStart;
  /** Orientation; the screen's flip button owns it. */
  readonly flipped: boolean;
  readonly boardOnly?: boolean;
}) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<EntryMode>("board");

  const modeOptions: readonly { value: EntryMode; label: string }[] = [
    { value: "board", label: t("aiGame.starts.position.tabBoard") },
    { value: "fen", label: t("aiGame.starts.position.tabFen") },
  ];

  return (
    <>
      <SegmentedControl
        options={modeOptions}
        value={mode}
        onChange={setMode}
        testIDPrefix="position-entry-"
      />
      {mode === "board" ? (
        <BoardEntry
          position={position}
          flipped={flipped}
          boardOnly={boardOnly}
        />
      ) : (
        <FenEntry position={position} flipped={flipped} boardOnly={boardOnly} />
      )}
    </>
  );
}

type EntryProps = {
  readonly position: PositionStart;
  readonly flipped: boolean;
  readonly boardOnly: boolean;
};

/** Placing the pieces by hand, with the settings a board does not show. */
function BoardEntry({ position, flipped, boardOnly }: EntryProps) {
  return (
    <>
      {!boardOnly && (
        <SideToMoveRow
          value={position.sideToMove}
          onChange={position.setSideToMove}
        />
      )}
      <View style={styles.board}>
        <BoardTools
          boardEmpty={isBoardEmpty(position.fen)}
          onClear={() => position.setBoard(EMPTY_PLACEMENT)}
          onLoadStart={() =>
            position.applyFen(withSideToMove(STARTING_FEN, position.sideToMove))
          }
        />
        <FenBoardEditor
          fen={position.fen}
          onFenChange={position.setBoard}
          flipped={flipped}
        />
      </View>
      {!boardOnly && (
        <PositionDetails
          castling={position.castling}
          castlingAvailability={position.castlingAvailability}
          onCastlingChange={position.setCastlingRight}
          enPassant={position.enPassant}
          enPassantSquares={position.enPassantSquares}
          onEnPassantChange={position.setEnPassant}
        />
      )}
    </>
  );
}

/** Whose move it is, with its name beside the switch. */
function SideToMoveRow({
  value,
  onChange,
}: {
  readonly value: PieceColor;
  readonly onChange: (side: PieceColor) => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const name = t("aiGame.starts.position.sideToMove");
  const option = (side: PieceColor, label: string) => ({
    value: side,
    label,
    accessibilityLabel: `${name}: ${label}`,
    icon: <SideMark side={side} />,
  });

  return (
    <View style={styles.sideRow}>
      <Text style={[styles.sideName, { color: colors.foreground }]}>
        {name}
      </Text>
      <View style={styles.sideSwitch}>
        <SegmentedControl
          options={[
            option("w", t("aiGame.setup.white")),
            option("b", t("aiGame.setup.black")),
          ]}
          value={value}
          onChange={onChange}
          testIDPrefix="position-side-"
        />
      </View>
    </View>
  );
}

/** Typing or pasting a FEN, over the board it makes. */
function FenEntry({ position, flipped, boardOnly }: EntryProps) {
  const { t } = useTranslation();
  const [typed, setTyped] = useState<TypedFen | null>(null);
  const current = typed?.fen === position.fen ? typed : null;
  const unreadable = current?.unreadable ?? false;
  // An empty board's FEN would only be in the way of the one to paste.
  const ownFen = isBoardEmpty(position.fen) ? "" : position.fen;

  const handleChange = (text: string) => {
    const applied = position.applyFen(text);
    setTyped({
      text,
      fen: applied ?? position.fen,
      unreadable: applied === null && text.trim() !== "",
    });
  };

  return (
    <>
      <TextField
        label={t("aiGame.starts.position.fenLabel")}
        value={current?.text ?? ownFen}
        onChangeText={handleChange}
        placeholder={STARTING_FEN}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        multiline
        selectTextOnFocus
        submitBehavior="blurAndSubmit"
        returnKeyType="done"
        textAlignVertical="top"
        style={styles.fenInput}
        error={unreadable}
        hint={
          unreadable
            ? t("aiGame.starts.position.fenUnreadable")
            : boardOnly
              ? t("aiGame.starts.position.fenHintBoardOnly")
              : t("aiGame.starts.position.fenHint")
        }
        testID="position-fen-input"
      />
      <FenBoard
        fen={position.fen}
        flipped={flipped}
        maxSize={FEN_EDITOR_BOARD_MAX_SIZE}
      />
    </>
  );
}

const styles = StyleSheet.create({
  board: {
    gap: spacing.sm,
  },
  // Wraps when enlarged text leaves the switch too little room.
  sideRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: spacing.md,
    rowGap: spacing.xs,
  },
  sideName: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
  },
  sideSwitch: {
    flexGrow: 1,
    minWidth: 192,
  },
  // Two lines of the field's 16pt text with its padding, what a FEN takes on
  // a phone: the board below does not move as the text goes in.
  fenInput: {
    minHeight: 64,
  },
});
