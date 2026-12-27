import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { formatNumberedMoves } from "@blindfold-chess/features/game-play";
import type { CommentMoveReference } from "@blindfold-chess/features/move-references";
import type { AlgebraicNotation, Side } from "@blindfold-chess/types";

import { BottomSheet, useSheetWidth } from "../../components/BottomSheet";
import { spacing } from "../../theme";
import { MoveHistory } from "../ai-game/components";
import { useChessBoardSize } from "../ai-game/components/ChessBoard";
import { ReviewBoard } from "../game-history/ReviewBoard";
import {
  lastPlyOf,
  moveIndexOfPly,
  plyOfMoveIndex,
  reviewPositions,
} from "../game-history/review-replay";
import { useAutoReplay } from "../recall/hooks/useAutoReplay";

/** The moves tapped in a comment, and how the page's board was turned then. */
export type OpenedMoveReference = {
  readonly reference: CommentMoveReference;
  readonly flipped: boolean;
};

/**
 * The line a comment on a published game writes ("8. Bd3 Bb7 9. O-O"),
 * played out on a board of its own: the app's counterpart of the web's
 * `MoveReferencePreviewModal`.
 *
 * @description
 * A sheet over the page rather than the page's own board, because the line is
 * usually not what was played: the board above the comments keeps showing the
 * game, and closing the sheet returns to the comment being read.
 *
 * It opens after the line's first move, as on the web, with the position
 * before it one step back. The numbers in the title and the list go on from
 * the game's, since the position the line starts from keeps its move counter.
 * The title is built from the moves, not taken from the comment, where the
 * run may be broken over several lines.
 */
export function MoveReferenceSheet({
  opened,
  playerColor,
  onClose,
}: {
  /** What was tapped; `null` while the sheet is closed. */
  opened: OpenedMoveReference | null;
  /** The side the game's player had. */
  playerColor: Side;
  onClose: () => void;
}) {
  // The line stays on the sheet while it slides away after `opened` turns
  // null.
  const [shown, setShown] = useState(opened);
  if (opened !== null && opened !== shown) setShown(opened);

  return (
    <BottomSheet
      visible={opened !== null}
      onClose={onClose}
      title={
        shown
          ? formatNumberedMoves(shown.reference.sans, shown.reference.baseFen)
          : undefined
      }
    >
      {shown ? (
        // Keyed by the line, so that another one opens on its own first move.
        <ReferencedLine
          key={`${shown.reference.baseFen}|${shown.reference.sans.join(" ")}`}
          opened={shown}
          playerColor={playerColor}
        />
      ) : null}
    </BottomSheet>
  );
}

function ReferencedLine({
  opened: { reference, flipped },
  playerColor,
}: {
  opened: OpenedMoveReference;
  playerColor: Side;
}) {
  const { sans, baseFen } = reference;
  // The sheet's body keeps `spacing.lg` a side.
  const size = useChessBoardSize(Math.max(useSheetWidth() - spacing.lg * 2, 0));
  const positions = useMemo(
    () => reviewPositions({ moves: sans, startingFen: baseFen }),
    [sans, baseFen],
  );
  const lastPly = lastPlyOf(positions);
  const { ply, playing, goTo, togglePlay } = useAutoReplay(
    lastPly,
    plyOfMoveIndex(0),
  );

  return (
    <View style={styles.line} testID="move-reference-line">
      <ReviewBoard
        position={positions[ply] ?? positions[0]}
        playerColor={playerColor}
        ply={ply}
        lastPly={lastPly}
        onPlyChange={goTo}
        playback={{ playing, onToggle: togglePlay }}
        flipped={flipped}
        terminationMark={null}
        size={size}
      />
      <MoveHistory
        moves={sans as AlgebraicNotation[]}
        startingFen={baseFen}
        selectedIndex={moveIndexOfPly(ply)}
        onMovePress={(index) => goTo(plyOfMoveIndex(index))}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  line: {
    gap: spacing.md,
    paddingBottom: spacing.md,
  },
});
