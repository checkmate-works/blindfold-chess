import { useRef, useState, type ComponentRef, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { BlurTargetView } from "expo-blur";
import { useTranslation } from "react-i18next";
import { isBlackToMoveFromFen } from "@blindfold-chess/features/chess-core";

import { HelpHeaderButton } from "../../help/ScreenHelp";
import { HeaderIconButton } from "../../../navigation/HeaderIconButton";
import { boardSideInset, spacing } from "../../../theme";
import { ChessBoard } from "../../ai-game/components";
import { HideBoardBadge, PeekMask } from "../../ai-game/components/InlineBoard";
import { MaskPieceList } from "./MaskPieceList";

/**
 * The board at the top of a puzzle's or a featured position-memory
 * problem's detail page, covered the way an AI game's board is in peek
 * mode: under its frosted glass (`PeekMask`), which still shows where the
 * board is and how big, with "Tap to reveal" at its foot. The position as
 * text — the pieces, and for a puzzle the side to move — is written on the
 * glass, which is what a player reads blind, and the web's detail page
 * lays it out the same way.
 *
 * Nothing is counted here: the page is for looking the position over
 * before starting, not a run, so the whole mask opens the board, as in an
 * AI game, and the board is not played on.
 *
 * The glass is the board's size and never grows, so the board keeps its
 * square. A list longer than the room above the pill (many pieces, or a
 * large system text size) is cut off, and the list itself then turns into a
 * "Show all" button that opens the whole of it in a sheet (that label and
 * the pill cap their size, as text that must stay inside the square); a
 * list that fits takes no taps, so a tap on it opens the board like the
 * rest of the glass.
 *
 * The opened board starts facing the side to move, the way the solver will
 * face it. As in an AI game, the eye badge on its bottom-right corner
 * covers it again and the header holds the flip; a covered board has no
 * side to face, so the flip comes only with the opened one, before the
 * help, which stays last so it does not move.
 *
 * The board is an AI game's size, `ChessBoard`'s own (the screen less
 * `boardSideInset` a side, at most 400pt): it reaches out of the page's
 * `spacing.md` padding to 8pt from the screen's edge, as an AI game's
 * reaches out of its session column (`boardBleed`), so the two pages'
 * boards are the same size. A page that pads other than `spacing.md`
 * would need its own bleed.
 *
 * Returns the board and the header's trailing buttons, which the page puts
 * in its `Stack.Screen` options.
 */
export function useDetailBoard({
  fen,
  showSideToMove,
  onHelp,
  testID,
}: {
  fen: string | undefined;
  showSideToMove: boolean;
  onHelp: () => void;
  /** Prefixes the board's and the flip button's ids. */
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
      <CoveredPositionBoard
        fen={fen}
        flipped={flipped}
        revealed={revealed}
        onReveal={() => setRevealed(true)}
        onHide={() => setRevealed(false)}
        showSideToMove={showSideToMove}
        testID={testID}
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

function CoveredPositionBoard({
  fen,
  flipped,
  revealed,
  onReveal,
  onHide,
  showSideToMove,
  testID,
}: {
  fen: string;
  flipped: boolean;
  revealed: boolean;
  onReveal: () => void;
  onHide: () => void;
  showSideToMove: boolean;
  testID: string;
}) {
  const boardRef = useRef<ComponentRef<typeof View>>(null);
  return (
    <View style={styles.container} testID={testID}>
      <View>
        {/* Always drawn and wrapped, so the glass has a board to blur and
            opening it is only taking the glass away. `movableColor` without
            `playerColor` draws every piece whatever the blindfold piece
            preferences say; without `onMove` nothing is played. */}
        <BlurTargetView ref={boardRef}>
          <ChessBoard
            fen={fen}
            flipped={flipped}
            lastMove={null}
            movableColor={isBlackToMoveFromFen(fen) ? "black" : "white"}
          />
        </BlurTargetView>
        {revealed ? null : (
          <>
            <PeekMask boardRef={boardRef} onReveal={onReveal} pillAtBottom />
            {/* A sibling over the glass rather than its child: the mask is
                one button, which would swallow the list for screen readers
                and could not hold the list's own "Show all" button. */}
            <MaskPieceList fen={fen} showSideToMove={showSideToMove} />
          </>
        )}
        {/* After the board, so the badge stays on top of its corner. */}
        {revealed ? <HideBoardBadge onPress={onHide} /> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  headerButtons: {
    flexDirection: "row",
  },
  // Out of the page's `spacing.md` padding to `boardSideInset` from the
  // screen's edge, where an AI game's board reaches (see `useDetailBoard`).
  container: {
    alignItems: "center",
    marginHorizontal: boardSideInset - spacing.md,
  },
});
