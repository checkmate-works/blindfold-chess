import { useMemo, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { TerminationMark } from "@blindfold-chess/features/board-display";
import type { GamePlaySettings } from "@blindfold-chess/features/game-record";
import type { Side } from "@blindfold-chess/types";

import { ChessBoard } from "../ai-game/components";
import { MoveNavigation } from "../recall/components/MoveNavigation";
import { GamePreferencesOverride } from "../../lib/game-preferences";
import { REVIEW_BOARD_PREFERENCES, type ReviewPosition } from "./review-replay";

/** The review board is only looked at, so nothing it asks to change is kept. */
function ignoreUpdate() {}

type ReviewBoardProps = {
  position: ReviewPosition;
  /** The side the player had. */
  playerColor: Side;
  /**
   * The display settings the player had at this position, to show it as they
   * saw it. Without them every piece is drawn.
   */
  playedUnder?: GamePlaySettings;
  ply: number;
  lastPly: number;
  onPlyChange: (ply: number) => void;
  /** Timed playback, as the recall's result offers it. */
  playback: { playing: boolean; onToggle: () => void };
  /** Turned from the screen's header, where every board's flip is. */
  flipped: boolean;
  /** The losing king's mark, given only on a finished game's final ply. */
  terminationMark: TerminationMark | null;
  /** The board's width, which the controls under it span too. */
  size: number;
  /** A line under the controls about the position shown. */
  caption?: ReactNode;
};

/**
 * A reviewed game's board, stepped through with the recall result's controls
 * (to the start, back, play, on, to the end).
 *
 * It is a game board (`playerColor` given) in one of the finished game's two
 * views. With `playedUnder` it is `'asPlayed'`: the player's settings stand in
 * for the viewer's own, and a piece the player could not see is a faint ghost.
 * Without, it is `'revealed'`, every piece as it is. The viewer's own blindfold
 * settings never apply. `REVIEW_BOARD_PREFERENCES` adds the last-move tint.
 */
export function ReviewBoard({
  position,
  playerColor,
  playedUnder,
  ply,
  lastPly,
  onPlyChange,
  playback,
  flipped,
  terminationMark,
  size,
  caption,
}: ReviewBoardProps) {
  const { t } = useTranslation();
  const overrides = useMemo(
    () => ({ ...playedUnder, ...REVIEW_BOARD_PREFERENCES }),
    [playedUnder],
  );

  return (
    <View style={styles.board}>
      <GamePreferencesOverride overrides={overrides} onUpdate={ignoreUpdate}>
        <ChessBoard
          fen={position.fen}
          flipped={flipped}
          playerColor={playerColor}
          finishedView={playedUnder ? "asPlayed" : "revealed"}
          lastMove={position.lastMove ?? null}
          terminationMark={terminationMark}
          terminationMarkLabel={
            terminationMark
              ? // aiGame.result.termination.<TerminationMarkKind>: aiGame.result.termination.checkmate, aiGame.result.termination.resignation
                t(`aiGame.result.termination.${terminationMark.kind}`)
              : undefined
          }
          maxSize={size}
        />
      </GamePreferencesOverride>
      <View style={{ width: size }}>
        <MoveNavigation
          ply={ply}
          lastPly={lastPly}
          onChange={onPlyChange}
          playback={playback}
        />
      </View>
      {caption ? <View style={{ width: size }}>{caption}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  board: {
    alignItems: "center",
    gap: 12,
  },
});
