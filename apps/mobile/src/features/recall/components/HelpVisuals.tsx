import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import {
  getFenAfterMoves,
  getStartingFen,
} from "@blindfold-chess/features/chess-core";
import type { MoveLogEntry } from "@blindfold-chess/features/recall";
import type { Side } from "@blindfold-chess/types";

import { Button } from "../../../components";
import { spacing } from "../../../theme";
import { ChessBoard } from "../../ai-game/components";
import type { HelpVisuals } from "../../help/help-pages";
import { ReplyStatus } from "../../puzzle/components/ReplyStatus";
import { useFrameLoop } from "../../help/use-frame-loop";
import { ColorSelector } from "./ColorSelector";
import { RecallMoveStrip } from "./RecallMoveStrip";

/** The game the pictures recall: an Italian-style opening, five plies. */
const GAME = ["e4", "e5", "Nf3", "Nc6", "Bb5"] as const;

/** The board in the sheet: about half the height the sheet can give. */
const BOARD_MAX_SIZE = 220;

const noop = () => {};

/** Ply `index` of `GAME` as the log names it. */
function plyOf(index: number) {
  return {
    moveNumber: Math.floor(index / 2) + 1,
    isWhiteMove: index % 2 === 0,
    move: GAME[index],
  };
}

function entry(index: number, status: MoveLogEntry["status"]): MoveLogEntry {
  return { ...plyOf(index), status };
}

/** A picture the page's text says in words: no taps, no screen reader stop. */
function Picture({ children }: { children: ReactNode }) {
  return (
    <View
      style={styles.stack}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {children}
    </View>
  );
}

/**
 * The session's top-row status over the board, the board and the run's
 * log: the position after `plies` moves of `GAME`, its last move in the
 * status (the player enters both sides here, so it is "Last move"; before
 * any, it is the player's turn), and one marker per move recalled so far.
 */
function RecallFrame({
  plies,
  log,
}: {
  plies: number;
  log: readonly MoveLogEntry[];
}) {
  const { t } = useTranslation();
  const fen = getFenAfterMoves(getStartingFen(), GAME.slice(0, plies));
  const last = plies > 0 ? plyOf(plies - 1) : null;

  return (
    <>
      <View style={styles.status}>
        <ReplyStatus
          opponentColor={last?.isWhiteMove === false ? "b" : "w"}
          move={last?.move ?? null}
          replyCount={0}
          label={t("recall.lastMove")}
        />
      </View>
      <ChessBoard fen={fen} maxSize={BOARD_MAX_SIZE} showCoordinates />
      <RecallMoveStrip log={log} onEntryPress={noop} />
    </>
  );
}

/**
 * One frame per ply, from the first move made, the last held before the
 * game starts over. No frame has an empty log: the strip and its legend
 * would vanish, and the sheet, which sizes to its content, would jump.
 */
const INPUT_FRAMES = [1100, 1100, 1100, 1100, 2400];

/**
 * The input page: the game recalled move by move, each right move shown
 * over the board, added to it and marked in the log, so "a right move goes
 * on to the next" is something seen.
 */
function MoveByMove() {
  const plies = useFrameLoop(INPUT_FRAMES) + 1;
  return (
    <Picture>
      <RecallFrame
        plies={plies}
        log={GAME.slice(0, plies).map((_, i) => entry(i, "correct"))}
      />
    </Picture>
  );
}

/** Stuck on the last ply, then the answer shown. */
const DONT_KNOW_FRAMES = [2000, 2600];

/**
 * The "I don't know" page: stuck before the game's last move with the
 * session's button under the board, then the answer on the board and
 * over it, and an amber marker in the log for the move given up.
 */
function RevealAnswer() {
  const { t } = useTranslation();
  const revealed = useFrameLoop(DONT_KNOW_FRAMES) === 1;
  const last = GAME.length - 1;
  const recalled = Array.from({ length: last }, (_, i) => entry(i, "correct"));

  return (
    <Picture>
      <RecallFrame
        plies={revealed ? GAME.length : last}
        log={revealed ? [...recalled, entry(last, "skipped")] : recalled}
      />
      <Button
        title={t("recall.dontKnow")}
        icon="bulb"
        variant={revealed ? "outline" : "primary"}
        size="lg"
        onPress={noop}
        fullWidth
      />
    </Picture>
  );
}

/** Each side held long enough to read its log. */
const COLOR_FRAMES = [2800, 2800];

/**
 * The colour page: the setup's colour picker, and the log a run with
 * that side would leave with the opponent's moves filled in — the chosen
 * side's moves recalled, the other side's in grey.
 */
function SideToRecall() {
  const side: Side = useFrameLoop(COLOR_FRAMES) === 0 ? "white" : "black";
  const log = GAME.map((_, i) =>
    entry(i, (i % 2 === 0) === (side === "white") ? "correct" : "auto"),
  );

  return (
    <Picture>
      <ColorSelector value={side} onChange={noop} />
      <RecallMoveStrip log={log} onEntryPress={noop} />
    </Picture>
  );
}

/** Recall's help pictures, by page (`HelpSheet`'s `visuals`). */
export const RECALL_HELP_VISUALS: HelpVisuals = {
  input: <MoveByMove />,
  dontKnow: <RevealAnswer />,
  color: <SideToRecall />,
};

const styles = StyleSheet.create({
  stack: {
    gap: spacing.sm,
  },
  // A row, as the session's top row lays the status out.
  status: {
    flexDirection: "row",
  },
});
