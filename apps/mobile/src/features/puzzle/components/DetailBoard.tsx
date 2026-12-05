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
 * face it, and the header gains a flip and an eye that covers it again, as
 * the session's header does; a covered board has no side to face, so both
 * come only with the opened one, before the help, which stays last so they
 * come and go without moving it.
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
  /** Prefixes the flip and hide buttons' ids. */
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
        showSideToMove={showSideToMove}
        maxSize={maxSize}
      />
    );

  const headerRight = () => (
    <View style={styles.headerButtons}>
      {revealed ? (
        <>
          <HeaderIconButton
            icon="swap-vertical"
            accessibilityLabel={t("puzzle.session.flipBoard")}
            onPress={() => setFlippedByPlayer(!flipped)}
            testID={`${testID}-flip`}
          />
          <HeaderIconButton
            icon="eye-off-outline"
            accessibilityLabel={t("puzzle.session.hideBoard")}
            onPress={() => setRevealed(false)}
            testID={`${testID}-hide`}
          />
        </>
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
