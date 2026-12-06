import { describe, expect, it } from "vitest";
import type { MoveLogEntry } from "@blindfold-chess/features/recall";

import { lastRecallMove, recallNoticeMessage } from "./feedback";

const t = (key: string, values: Record<string, string>) =>
  `${key}:${values.movePrefix} ${values.move}`;

describe("recallNoticeMessage", () => {
  it("raises no snackbar for a right move", () => {
    expect(
      recallNoticeMessage(
        { type: "correct", moveNumber: 2, isWhiteMove: true, move: "Nf3" },
        t,
      ),
    ).toBeNull();
  });

  it("names a wrong move and a revealed answer with their move numbers", () => {
    expect(
      recallNoticeMessage(
        { type: "incorrect", moveNumber: 2, isWhiteMove: false, move: "Nf6" },
        t,
      ),
    ).toBe("recall.incorrectMoveError:2... Nf6");
    expect(
      recallNoticeMessage(
        { type: "skipped", moveNumber: 3, isWhiteMove: true, move: "Bb5" },
        t,
      ),
    ).toBe("recall.skippedMoveMessage:3. Bb5");
  });
});

describe("lastRecallMove", () => {
  it("is null before any move reaches the board", () => {
    expect(lastRecallMove([])).toBeNull();
    expect(
      lastRecallMove([
        {
          moveNumber: 1,
          isWhiteMove: true,
          move: "e4",
          status: "incorrect",
          incorrectMove: "d4",
        },
      ]),
    ).toBeNull();
  });

  it("shows the latest move on the board, past later wrong tries", () => {
    const log: MoveLogEntry[] = [
      { moveNumber: 1, isWhiteMove: true, move: "e4", status: "correct" },
      { moveNumber: 1, isWhiteMove: false, move: "e5", status: "auto" },
      {
        moveNumber: 2,
        isWhiteMove: true,
        move: "Nf3",
        status: "incorrect",
        incorrectMove: "Nc3",
      },
    ];
    expect(lastRecallMove(log)).toEqual({
      move: "e5",
      side: "black",
      auto: true,
      replyCount: 1,
    });
  });

  it("counts only the opponent's auto-filled moves as replies", () => {
    const log: MoveLogEntry[] = [
      { moveNumber: 1, isWhiteMove: true, move: "e4", status: "correct" },
      { moveNumber: 1, isWhiteMove: false, move: "e5", status: "skipped" },
    ];
    expect(lastRecallMove(log)).toEqual({
      move: "e5",
      side: "black",
      auto: false,
      replyCount: 0,
    });
  });
});
