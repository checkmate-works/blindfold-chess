import { describe, expect, it } from "vitest";

import {
  getPlayerMoveIndices,
  hasOps,
  logForMovesIndex,
  operationCounts,
} from "./move-ops-alignment";
import type { MoveOperationLog } from "./types";

const log = (overrides: Partial<MoveOperationLog> = {}): MoveOperationLog => ({
  inputMethod: "text",
  peekCount: 0,
  undoCount: 0,
  movePeekCount: 0,
  ...overrides,
});

describe("hasOps", () => {
  it("is false when every counter is zero or absent", () => {
    expect(hasOps(log())).toBe(false);
  });

  it("is true when any counter is non-zero", () => {
    expect(hasOps(log({ peekCount: 1 }))).toBe(true);
    expect(hasOps(log({ undoCount: 2 }))).toBe(true);
    expect(hasOps(log({ movePeekCount: 1 }))).toBe(true);
    expect(hasOps(log({ invalidCount: 3 }))).toBe(true);
  });
});

describe("getPlayerMoveIndices", () => {
  it("picks even plies for white and odd for black from the standard start", () => {
    expect(getPlayerMoveIndices(5, undefined, "white")).toEqual([0, 2, 4]);
    expect(getPlayerMoveIndices(5, undefined, "black")).toEqual([1, 3]);
  });

  it("follows the side to move of a custom start", () => {
    const blackToMove = "4k3/8/8/8/8/8/4P3/4K3 b - - 0 1";
    expect(getPlayerMoveIndices(3, blackToMove, "black")).toEqual([0, 2]);
    expect(getPlayerMoveIndices(3, blackToMove, "white")).toEqual([1]);
  });

  it("skips the seeded setup prefix — those moves have no log entry", () => {
    // Ruy Lopez seed: 1.e4 e5 2.Nf3 Nc6 3.Bb5 (5 plies), then play continues.
    expect(getPlayerMoveIndices(9, undefined, "white", 5)).toEqual([6, 8]);
    expect(getPlayerMoveIndices(9, undefined, "black", 5)).toEqual([5, 7]);
  });

  it("treats a whole-game prefix and a negative prefix safely", () => {
    expect(getPlayerMoveIndices(4, undefined, "white", 4)).toEqual([]);
    expect(getPlayerMoveIndices(4, undefined, "white", -1)).toEqual([0, 2]);
  });
});

describe("logForMovesIndex", () => {
  const logs = [log({ peekCount: 1 }), log({ undoCount: 2 })];
  const playerIndices = [0, 2, 4];

  it("aligns logs[i] with the i-th player move", () => {
    expect(logForMovesIndex(0, playerIndices, logs)).toBe(logs[0]);
    expect(logForMovesIndex(2, playerIndices, logs)).toBe(logs[1]);
  });

  it("returns null for opponent moves and uncommitted player moves", () => {
    expect(logForMovesIndex(1, playerIndices, logs)).toBeNull();
    // Player move 4 exists in the index list but has no log entry yet.
    expect(logForMovesIndex(4, playerIndices, logs)).toBeNull();
    expect(logForMovesIndex(undefined, playerIndices, logs)).toBeNull();
  });
});

describe("operationCounts", () => {
  it("is empty when every counter is zero", () => {
    expect(operationCounts(log())).toEqual([]);
  });

  it("lists only the non-zero counters, in peek / undo / hint / invalid order", () => {
    expect(
      operationCounts(
        log({ invalidCount: 1, movePeekCount: 1, undoCount: 1, peekCount: 2 }),
      ),
    ).toEqual([
      { kind: "peek", count: 2 },
      { kind: "undo", count: 1 },
      { kind: "hint", count: 1 },
      { kind: "invalid", count: 1, attempts: [] },
    ]);
  });

  it("carries the rejected move texts on the invalid count, one per attempt", () => {
    expect(
      operationCounts(
        log({ invalidCount: 2, invalidAttempts: ["Nf3", "Bb4"] }),
      ),
    ).toEqual([{ kind: "invalid", count: 2, attempts: ["Nf3", "Bb4"] }]);
  });
});
