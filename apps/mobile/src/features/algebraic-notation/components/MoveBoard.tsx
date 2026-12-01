import { useEffect, useMemo, useState } from "react";
import { View, StyleSheet } from "react-native";
import { useTranslation } from "react-i18next";
import { replayMoves } from "@blindfold-chess/features/chess-core";

import { BoardPlayOverlay, ReplayLink } from "../../../components";
import { spacing } from "../../../theme";
import { ChessBoard } from "../../ai-game/components";

type MoveBoardProps = {
  fenBefore: string;
  fenAfter: string;
  /** The move in SAN, to mark its from and to squares once played. */
  move: string;
  /** Caps the board's edge, so the question fits on one screen. */
  maxSize?: number;
};

/** How long the position before the move shows once play is pressed. */
const MOVE_DELAY_MS = 500;

type Phase = "ready" | "moving" | "played";

/**
 * The board a question is asked on: the position before the move under the
 * web's play overlay, so the player can see where every piece stands, and
 * the move played only when they press it. "Moving" keeps the position
 * before the move for a beat after the press, since the overlay lifting and
 * the move landing at once would hide which piece went; then the board
 * cuts to the position after it, the move's two squares marked when the
 * player's last-move highlight is on. A "Replay" link under the board
 * plays it again.
 *
 * The web slides the piece across the board; this is the cheaper mobile
 * stand-in, a cut from one position to the next. The parent remounts it per
 * question (`key`), which starts it over at "ready".
 */
export function MoveBoard({
  fenBefore,
  fenAfter,
  move,
  maxSize,
}: MoveBoardProps) {
  const { t } = useTranslation();
  const [phase, setPhase] = useState<Phase>("ready");

  const lastMove = useMemo(() => {
    try {
      return replayMoves([move], fenBefore)[1]?.lastMove ?? null;
    } catch {
      return null;
    }
  }, [move, fenBefore]);

  useEffect(() => {
    if (phase !== "moving") return;
    const timer = setTimeout(() => setPhase("played"), MOVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [phase]);

  const played = phase === "played";
  const play = () => setPhase("moving");

  return (
    <View style={styles.container}>
      <View>
        <ChessBoard
          fen={played ? fenAfter : fenBefore}
          lastMove={played ? lastMove : null}
          showCoordinates
          maxSize={maxSize}
        />
        {phase === "ready" && (
          <BoardPlayOverlay
            onPress={play}
            accessibilityLabel={t("algebraicNotation.session.play")}
            testID="algebraic-notation-play"
          />
        )}
      </View>
      {/* Held open before the move is played, so the link appearing does
          not push the choices down. */}
      <View
        style={[styles.replay, !played && styles.hidden]}
        accessibilityElementsHidden={!played}
        importantForAccessibility={played ? "auto" : "no-hide-descendants"}
      >
        <ReplayLink
          label={t("algebraicNotation.session.replay")}
          onPress={play}
          testID="algebraic-notation-replay"
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
  },
  replay: {
    marginTop: spacing.sm,
  },
  hidden: {
    opacity: 0,
    pointerEvents: "none",
  },
});
