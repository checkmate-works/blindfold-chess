import { useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import { isBlackToMoveFromFen } from "@blindfold-chess/features/chess-core";

import { HelpHeaderButton } from "../../help/ScreenHelp";
import { HeaderIconButton } from "../../../navigation/HeaderIconButton";
import { PuzzleBoard } from "./PuzzleBoard";

/**
 * The board at the top of a puzzle's or a featured position-memory
 * problem's detail page: the session's covered board (`PuzzleBoard`), so
 * the page opens on the position as text — the pieces, and for a puzzle the
 * side to move — and "Show Board" on the cover opens it. Nothing is counted
 * here: the page is for looking the position over before starting, not a
 * run, so opening it is free, and the board is not played on.
 *
 * The opened board starts facing the side to move, the way the solver will
 * face it. As in an AI game, the eye badge on its bottom-right corner
 * covers it again and the header holds the flip; a covered board has no
 * side to face, so the flip comes only with the opened one, before the
 * help, which stays last so it does not move.
 *
 * Returns the board and the header's trailing buttons, which the page puts
 * in its `Stack.Screen` options.
 */
export function useDetailBoard({
  fen,
  showSideToMove,
  maxSize,
  onHelp,
  testID,
}: {
  fen: string | undefined;
  showSideToMove: boolean;
  maxSize: number;
  onHelp: () => void;
  /** Prefixes the flip button's id. */
  testID: string;
}): { board: ReactNode; headerRight: () => ReactNode } {
  const { t } = useTranslation();
  const [revealed, setRevealed] = useState(false);
  // Undefined until the player flips: the side to move of whatever `fen`
  // is, so it is right however late the position arrives.
  const [flippedByPlayer, setFlippedByPlayer] = useState<boolean>();
  const flipped =
    flippedByPlayer ?? (fen !== undefined && isBlackToMoveFromFen(fen));

  const board =
    fen === undefined ? null : (
      <PuzzleBoard
        fen={fen}
        piecesFen={fen}
        flipped={flipped}
        revealed={revealed}
        onReveal={() => setRevealed(true)}
        onHide={() => setRevealed(false)}
        showSideToMove={showSideToMove}
        maxSize={maxSize}
      />
    );

  const headerRight = () => (
    <View style={styles.headerButtons}>
      {revealed ? (
        <HeaderIconButton
          icon="swap-vertical"
          accessibilityLabel={t("puzzle.session.flipBoard")}
          onPress={() => setFlippedByPlayer(!flipped)}
          testID={`${testID}-flip`}
        />
      ) : null}
      <HelpHeaderButton onPress={onHelp} />
    </View>
  );

  return { board, headerRight };
}

const styles = StyleSheet.create({
  headerButtons: {
    flexDirection: "row",
  },
});
