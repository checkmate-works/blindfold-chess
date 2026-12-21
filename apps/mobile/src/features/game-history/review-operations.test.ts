import type { MoveOperationLog } from "@blindfold-chess/features/game-record";
import { describe, expect, it } from "vitest";

import {
  aidMarkerOf,
  aidMarkersIn,
  operationLogsByMoveIndex,
  summarizeOperations,
} from "./review-operations";

function log(overrides: Partial<MoveOperationLog> = {}): MoveOperationLog {
  return {
    inputMethod: "button",
    peekCount: 0,
    undoCount: 0,
    movePeekCount: 0,
    ...overrides,
  };
}

describe("summarizeOperations", () => {
  it("is null for a game saved before anything was recorded", () => {
    expect(summarizeOperations({})).toBeNull();
  });

  it("splits the moves by aid and takes the lifetime totals", () => {
    const summary = summarizeOperations({
      operationLogs: [
        log(),
        log({ peekCount: 2 }),
        log({ invalidCount: 1 }),
        log({ movePeekCount: 1 }),
      ],
      // A take-back deleted the record of the move it took back, peek and
      // all: the totals still count both.
      operationTotals: { peeks: 3, movePeeks: 1, undos: 1, invalidMoves: 1 },
    });
    expect(summary).toEqual({
      moves: { played: 4, unaided: 2, aided: 2 },
      totals: { peeks: 3, movePeeks: 1, undos: 1, invalidMoves: 1 },
    });
  });

  it("sums the per-move records when no totals were kept", () => {
    const summary = summarizeOperations({
      operationLogs: [log({ peekCount: 1, undoCount: 1 }), log()],
    });
    expect(summary?.totals).toEqual({
      peeks: 1,
      movePeeks: 0,
      undos: 1,
      invalidMoves: 0,
    });
  });

  it("has totals without a move split when only totals were kept", () => {
    const summary = summarizeOperations({
      operationTotals: { peeks: 1, movePeeks: 0, undos: 0, invalidMoves: 0 },
    });
    expect(summary?.moves).toBeNull();
    expect(summary?.totals.peeks).toBe(1);
  });
});

describe("operationLogsByMoveIndex", () => {
  const first = log({ peekCount: 1 });
  const second = log({ undoCount: 1 });

  it("puts White's records on the even moves", () => {
    const byIndex = operationLogsByMoveIndex({
      moves: ["e4", "e5", "Nf3", "Nc6"],
      playerColor: "white",
      operationLogs: [first, second],
    });
    expect([...byIndex.entries()]).toEqual([
      [0, first],
      [2, second],
    ]);
  });

  it("puts Black's records on the odd moves", () => {
    const byIndex = operationLogsByMoveIndex({
      moves: ["e4", "e5", "Nf3"],
      playerColor: "black",
      operationLogs: [first, second],
    });
    expect([...byIndex.entries()]).toEqual([[1, first]]);
  });

  it("follows the side to move of a custom start", () => {
    const byIndex = operationLogsByMoveIndex({
      moves: ["Kd8", "e4"],
      startingFen: "4k3/8/8/8/8/8/4P3/4K3 b - - 0 1",
      playerColor: "black",
      operationLogs: [first],
    });
    expect([...byIndex.keys()]).toEqual([0]);
  });

  it("skips the set-up moves of a game that started from an opening line", () => {
    // 1.e4 e5 2.Nf3 were set up; White's records start at 3.Bc4 (index 4).
    const byIndex = operationLogsByMoveIndex({
      moves: ["e4", "e5", "Nf3", "Nc6", "Bc4", "Bc5", "c3"],
      setupPlies: 3,
      playerColor: "white",
      operationLogs: [first, second],
    });
    expect([...byIndex.entries()]).toEqual([
      [4, first],
      [6, second],
    ]);
  });

  it("starts Black's records after an odd-length set-up line", () => {
    // 1.e4 was set up; Black's first record is 1...e5 (index 1).
    const byIndex = operationLogsByMoveIndex({
      moves: ["e4", "e5", "Nf3", "Nc6"],
      setupPlies: 1,
      playerColor: "black",
      operationLogs: [first, second],
    });
    expect([...byIndex.entries()]).toEqual([
      [1, first],
      [3, second],
    ]);
  });

  it("is empty for a game with no per-move records", () => {
    expect(
      operationLogsByMoveIndex({ moves: ["e4"], playerColor: "white" }).size,
    ).toBe(0);
  });
});

describe("aid markers", () => {
  it("marks a move by its most severe counter", () => {
    expect(aidMarkerOf(log({ peekCount: 1, invalidCount: 1 }))).toBe("illegal");
    expect(aidMarkerOf(log({ peekCount: 1, undoCount: 1 }))).toBe("takeback");
    expect(aidMarkerOf(log({ movePeekCount: 1 }))).toBe("hint");
  });

  it("leaves a clean move and a move with no record unmarked", () => {
    expect(aidMarkerOf(log())).toBeNull();
    expect(aidMarkerOf(undefined)).toBeNull();
  });

  it("lists the markers present, most severe first", () => {
    expect(
      aidMarkersIn([
        log({ movePeekCount: 1 }),
        log(),
        log({ invalidCount: 2 }),
      ]),
    ).toEqual(["illegal", "hint"]);
  });
});
