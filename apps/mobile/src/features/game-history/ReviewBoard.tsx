import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import type { TerminationMark } from "@blindfold-chess/features/board-display";
import type { Side } from "@blindfold-chess/types";

import { ChessBoard } from "../ai-game/components";
import { MoveNavigation } from "../recall/components/MoveNavigation";
import { GamePreferencesOverride } from "../../lib/game-preferences";
import {
  borderRadius,
  controlSize,
  spacing,
  touchTarget,
  useTheme,
} from "../../theme";
import { REVIEW_BOARD_PREFERENCES, type ReviewPosition } from "./review-replay";

/** The review board is only looked at, so nothing it asks to change is kept. */
function ignoreUpdate() {}

type ReviewBoardProps = {
  position: ReviewPosition;
  /** The side the player had. */
  playerColor: Side;
  ply: number;
  lastPly: number;
  onPlyChange: (ply: number) => void;
  /** Timed playback, as the recall's result offers it. */
  playback: { playing: boolean; onToggle: () => void };
  flipped: boolean;
  onFlip: () => void;
  /** The losing king's mark, given only on a finished game's final ply. */
  terminationMark: TerminationMark | null;
  /** The board's width, which the controls under it span too. */
  size: number;
  /** A line under the controls about the position shown. */
  caption?: ReactNode;
};

/**
 * A saved game's board, stepped through with the recall result's controls
 * (to the start, back, play, on, to the end) and a flip button beside them.
 *
 * Every piece is drawn, whatever the game was played under: the board is
 * the player's own game board (`playerColor` given) in the finished game's
 * `'revealed'` view, the same reveal the AI game's finished board starts
 * in, so a review reads the same position the game did and only the hiding
 * is undone. `REVIEW_BOARD_PREFERENCES` adds the last-move tint.
 */
export function ReviewBoard({
  position,
  playerColor,
  ply,
  lastPly,
  onPlyChange,
  playback,
  flipped,
  onFlip,
  terminationMark,
  size,
  caption,
}: ReviewBoardProps) {
  const { t } = useTranslation();

  return (
    <View style={styles.board}>
      <GamePreferencesOverride
        overrides={REVIEW_BOARD_PREFERENCES}
        onUpdate={ignoreUpdate}
      >
        <ChessBoard
          fen={position.fen}
          flipped={flipped}
          playerColor={playerColor}
          finishedView="revealed"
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
      <View style={[styles.controls, { width: size }]}>
        <View style={styles.steps}>
          <MoveNavigation
            ply={ply}
            lastPly={lastPly}
            onChange={onPlyChange}
            playback={playback}
          />
        </View>
        <FlipButton
          label={t("gameHistory.review.flipBoard")}
          onPress={onFlip}
        />
      </View>
      {caption ? <View style={{ width: size }}>{caption}</View> : null}
    </View>
  );
}

/** Drawn as `MoveNavigation`'s step buttons are, so the row reads as one. */
function FlipButton({
  label,
  onPress,
}: {
  label: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID="game-review-flip"
      style={({ pressed }) => [
        styles.flip,
        {
          borderColor: colors.panelBorder,
          backgroundColor: pressed ? colors.muted : colors.card,
        },
      ]}
    >
      <Ionicons name="swap-vertical" size={20} color={colors.foreground} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  board: {
    alignItems: "center",
    gap: 12,
  },
  controls: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  steps: {
    flex: 1,
  },
  flip: {
    minWidth: touchTarget.actionSize,
    minHeight: controlSize.sm.minHeight,
    paddingHorizontal: spacing.sm,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderRadius: borderRadius.md,
  },
});
