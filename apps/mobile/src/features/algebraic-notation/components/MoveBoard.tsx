import { useMemo } from "react";
import { View, StyleSheet } from "react-native";
import { useTranslation } from "react-i18next";
import { replayMoves } from "@blindfold-chess/features/chess-core";

import { BoardPlayOverlay, ReplayLink } from "../../../components";
import { useBoardSizeLimit, useContentSize } from "../../../layout";
import { ChessBoard } from "../../ai-game/components";
import type { MovePlaybackPhase } from "../hooks";

type MoveBoardProps = {
  fenBefore: string;
  fenAfter: string;
  /** The move in SAN, to mark its from and to squares once played. */
  move: string;
  /** Where the move's playback stands (`useMovePlayback`). */
  phase: MovePlaybackPhase;
  /** Plays the move: the play button over the board. */
  onPlay: () => void;
};

/**
 * Share of the window's height the board may take in the session's column,
 * so the question, the board with its replay link and both rows of choices
 * fit above the footer without scrolling.
 */
const BOARD_HEIGHT_SHARE = 0.32;

/**
 * The board a question is asked on: the position before the move under the
 * web's play overlay, so the player can see where every piece stands, and
 * the move played only when they press it. While the playback is "moving"
 * the position before the move stays; then the board cuts to the position
 * after it, the move's two squares marked when the player's last-move
 * highlight is on. `MoveReplayLink`, under the board, plays it again.
 *
 * The web slides the piece across the board; this is the cheaper mobile
 * stand-in, a cut from one position to the next.
 *
 * The board's limit is a share of the window's height, because in a column
 * it shares that height with the question and the choices. It is this
 * board's own limit in the sense of `useBoardSizeLimit`: in a session's
 * board pane, where nothing is under the board, the pane's limit replaces
 * it and the board fills the pane.
 */
export function MoveBoard({
  fenBefore,
  fenAfter,
  move,
  phase,
  onPlay,
}: MoveBoardProps) {
  const { t } = useTranslation();
  const { width, height } = useContentSize();
  const maxSize = useBoardSizeLimit(
    Math.min(width, height * BOARD_HEIGHT_SHARE),
  );

  const lastMove = useMemo(() => {
    try {
      return replayMoves([move], fenBefore)[1]?.lastMove ?? null;
    } catch {
      return null;
    }
  }, [move, fenBefore]);

  const played = phase === "played";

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
            onPress={onPlay}
            accessibilityLabel={t("algebraicNotation.session.play")}
            testID="algebraic-notation-play"
          />
        )}
      </View>
    </View>
  );
}

/**
 * The "Replay" link that follows `MoveBoard` and plays the move again.
 * Its room is held open before the move is played, so the link appearing
 * does not push the choices down.
 */
export function MoveReplayLink({
  phase,
  onPlay,
}: {
  phase: MovePlaybackPhase;
  onPlay: () => void;
}) {
  const { t } = useTranslation();
  const played = phase === "played";
  return (
    <View
      style={[styles.replay, !played && styles.hidden]}
      accessibilityElementsHidden={!played}
      importantForAccessibility={played ? "auto" : "no-hide-descendants"}
    >
      <ReplayLink
        label={t("algebraicNotation.session.replay")}
        onPress={onPlay}
        testID="algebraic-notation-replay"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
  },
  // At its own width, centred under the board the caller draws it after.
  replay: {
    alignSelf: "center",
  },
  hidden: {
    opacity: 0,
    pointerEvents: "none",
  },
});
