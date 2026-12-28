import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import {
  EMPTY_PLACEMENT,
  STARTING_FEN,
  isBoardEmpty,
} from "@blindfold-chess/features/chess-core/fen";
import type { PieceColor } from "@blindfold-chess/types";

import { ListSection, SegmentedControl, TextField } from "../../../components";
import { spacing } from "../../../theme";
import { BoardTools, FenBoardEditor } from "../../fen/components";
import type { PositionStart } from "../hooks/usePositionStart";
import { PositionDetails } from "./PositionDetails";

/**
 * Position Setup Fields (局面設定): everything a position is set up with, for
 * the scrolling content of a screen that does only that. From the top: the
 * tools that clear the board or load the starting position, the board editor
 * (`FenBoardEditor`), the side to move (White / Black), the castling rights
 * and the en-passant target behind a closed "Advanced settings" row
 * (`PositionDetails`), and a box to paste a FEN into.
 *
 * @description
 * The game from a position and the first step of writing a problem both draw
 * it, so placing pieces works one way in the app and what one screen learns
 * to do the other does too. For a puzzle this also adds what the web's
 * puzzle editor lacks: it has a control for the side to move only, and there
 * a castling right means writing the FEN by hand.
 *
 * What the position is for stays with the screen: whether it is good enough
 * to go on, the line that says so and the Next button. The two differ there
 * (a game needs enough pieces to mate, a puzzle needs a legal move).
 *
 * The position is held by the screen's `usePositionStart`, passed in whole:
 * the editor is handed its FEN and only the placement it gives back is read,
 * so there is one owner of the side to move and the rights. Only the text in
 * the FEN box is kept here, since it is no position until it is applied.
 *
 * The FEN box is not on the web's forms: on a phone, pasting a FEN is far
 * quicker than placing pieces one at a time. A FEN is applied when the player
 * confirms it (the keyboard's return key, or the link under the box), and
 * replaces the board, the side to move and the advanced settings; the box
 * then empties, since the board is what is edited from there on. A FEN whose
 * placement cannot be read changes nothing and says so under the box.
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
  const [fenText, setFenText] = useState("");
  const [fenUnreadable, setFenUnreadable] = useState(false);

  const sideOptions: readonly { value: PieceColor; label: string }[] = [
    { value: "w", label: t("aiGame.setup.white") },
    { value: "b", label: t("aiGame.setup.black") },
  ];

  const applyFen = () => {
    if (fenText.trim() === "") return;
    if (position.applyFen(fenText)) {
      setFenText("");
      setFenUnreadable(false);
    } else {
      setFenUnreadable(true);
    }
  };

  return (
    <>
      <View style={styles.board}>
        <BoardTools
          boardEmpty={isBoardEmpty(position.fen)}
          onClear={() => position.setBoard(EMPTY_PLACEMENT)}
          onLoadStart={() => position.applyFen(STARTING_FEN)}
        />
        <FenBoardEditor
          fen={position.fen}
          onFenChange={position.setBoard}
          flipped={flipped}
        />
      </View>
      {!boardOnly && (
        <>
          <ListSection title={t("aiGame.starts.position.sideToMove")}>
            <View style={styles.panelBody}>
              <SegmentedControl
                options={sideOptions}
                value={position.sideToMove}
                onChange={position.setSideToMove}
                testIDPrefix="position-side-"
              />
            </View>
          </ListSection>
          <PositionDetails
            castling={position.castling}
            castlingAvailability={position.castlingAvailability}
            onCastlingChange={position.setCastlingRight}
            enPassant={position.enPassant}
            enPassantSquares={position.enPassantSquares}
            onEnPassantChange={position.setEnPassant}
          />
        </>
      )}
      <TextField
        label={t("aiGame.starts.position.fenLabel")}
        value={fenText}
        onChangeText={(text) => {
          setFenText(text);
          setFenUnreadable(false);
        }}
        onSubmitEditing={applyFen}
        placeholder={STARTING_FEN}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        returnKeyType="done"
        error={fenUnreadable}
        hint={
          fenUnreadable
            ? t("aiGame.starts.position.fenUnreadable")
            : boardOnly
              ? t("aiGame.starts.position.fenHintBoardOnly")
              : t("aiGame.starts.position.fenHint")
        }
        hintAction={
          fenText.trim() === ""
            ? undefined
            : {
                title: t("aiGame.starts.position.fenApply"),
                onPress: applyFen,
              }
        }
        testID="position-fen-input"
      />
    </>
  );
}

const styles = StyleSheet.create({
  board: {
    gap: spacing.sm,
  },
  panelBody: {
    padding: spacing.md,
  },
});
