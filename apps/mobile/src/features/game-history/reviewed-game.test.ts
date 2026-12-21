import type { MoveOperationLog } from "@blindfold-chess/features/game-record";
import { describe, expect, it } from "vitest";

import type { SavedGame } from "./game-history";
import { operationLogsByMoveIndex } from "./review-operations";
import {
  reviewedGameOfSaved,
  reviewedGameOfShared,
  reviewedGamePgn,
  type SharedGameRecord,
} from "./reviewed-game";

const peeked: MoveOperationLog = {
  inputMethod: "button",
  peekCount: 1,
  undoCount: 0,
  movePeekCount: 0,
};

const settings = {
  boardVisibility: "never",
  showOwnPieces: false,
  showOpponentPieces: false,
  pieceShapeMode: "normal",
  pieceColors: "normal",
  pawnHideMode: "none",
} as const;

function shared(overrides: Partial<SharedGameRecord> = {}): SharedGameRecord {
  return {
    moves: ["e4", "e5", "Nf3", "Nc6"],
    startingFen: null,
    setupPlies: null,
    playerColor: "white",
    result: "win",
    operationLogs: null,
    operationTotals: null,
    playSettings: null,
    playSettingsLog: null,
    createdAt: "2026-12-01T10:00:00.000Z",
    ...overrides,
  };
}

describe("reviewedGameOfSaved", () => {
  it("keeps a game in progress without a result, dated by its last save", () => {
    const game: SavedGame = {
      id: "g1",
      finishedAt: "2026-11-30T08:00:00.000Z",
      playerColor: "black",
      skillLevel: 3,
      moves: ["e4"],
      operationLogs: [],
    };
    const reviewed = reviewedGameOfSaved(game);
    expect(reviewed.result).toBeUndefined();
    expect(reviewed.setupPlies).toBeUndefined();
    expect(reviewed.playedAt).toBe("2026-11-30T08:00:00.000Z");
    expect(reviewed.playerColor).toBe("black");
  });

  it("carries the moves set up before the game, so each log lands on its own move", () => {
    const game: SavedGame = {
      id: "g2",
      finishedAt: "2026-11-30T08:00:00.000Z",
      playerColor: "white",
      skillLevel: 3,
      moves: ["e4", "e5", "Nf3"],
      setupPlies: 2,
      operationLogs: [],
    };
    expect(reviewedGameOfSaved(game).setupPlies).toBe(2);
  });
});

describe("reviewedGameOfShared", () => {
  it("keeps every record that reads", () => {
    const reviewed = reviewedGameOfShared(
      shared({
        startingFen: "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1",
        setupPlies: 2,
        operationLogs: [peeked],
        operationTotals: { peeks: 1, movePeeks: 0, undos: 0, invalidMoves: 0 },
        playSettings: settings,
        playSettingsLog: [
          { atMoveIndex: 3, key: "boardVisibility", to: "always" },
        ],
      }),
    );
    expect(reviewed).toEqual({
      moves: ["e4", "e5", "Nf3", "Nc6"],
      startingFen: "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1",
      setupPlies: 2,
      playerColor: "white",
      result: "win",
      operationLogs: [peeked],
      operationTotals: { peeks: 1, movePeeks: 0, undos: 0, invalidMoves: 0 },
      playSettings: settings,
      playSettingsLog: [
        { atMoveIndex: 3, key: "boardVisibility", to: "always" },
      ],
      playedAt: "2026-12-01T10:00:00.000Z",
    });
  });

  it("drops the records that do not read and still has the game", () => {
    const reviewed = reviewedGameOfShared(
      shared({
        // One bad entry drops them all: a gap would shift every later record.
        operationLogs: [peeked, { peekCount: "1" }],
        operationTotals: { peeks: -1 },
        playSettings: { boardVisibility: "sometimes" },
        playSettingsLog: [{ atMoveIndex: 99, key: "boardVisibility" }],
      }),
    );
    expect(reviewed.moves).toEqual(["e4", "e5", "Nf3", "Nc6"]);
    expect(reviewed.result).toBe("win");
    expect(reviewed.operationLogs).toBeUndefined();
    expect(reviewed.operationTotals).toBeUndefined();
    expect(reviewed.playSettings).toBeUndefined();
    expect(reviewed.playSettingsLog).toBeUndefined();
  });

  it("reads a missing, zero or malformed set-up length as none", () => {
    expect(reviewedGameOfShared(shared()).setupPlies).toBeUndefined();
    expect(
      reviewedGameOfShared(shared({ setupPlies: 0 })).setupPlies,
    ).toBeUndefined();
    expect(
      reviewedGameOfShared(shared({ setupPlies: 1.5 })).setupPlies,
    ).toBeUndefined();
  });

  it("puts the records of a game started from an opening line on the moves played after it", () => {
    // 1.e4 e5 were set up: White's one record is 2.Nf3 (index 2), not 1.e4.
    const reviewed = reviewedGameOfShared(
      shared({ setupPlies: 2, operationLogs: [peeked] }),
    );
    expect([...operationLogsByMoveIndex(reviewed).entries()]).toEqual([
      [2, peeked],
    ]);
  });
});

describe("reviewedGamePgn", () => {
  it("names the players by colour and ends with the result", () => {
    const pgn = reviewedGamePgn(
      reviewedGameOfShared(shared({ playerColor: "black", result: "win" })),
      { player: "Ana", opponent: "Stockfish" },
    );
    expect(pgn).toContain('[Date "2026.12.01"]');
    expect(pgn).toContain('[White "Stockfish"]');
    expect(pgn).toContain('[Black "Ana"]');
    expect(pgn).toContain('[Result "0-1"]');
    expect(pgn.endsWith("1. e4 e5 2. Nf3 Nc6 0-1")).toBe(true);
  });

  it("marks a game in progress with the unfinished token", () => {
    const pgn = reviewedGamePgn(
      {
        moves: ["e4"],
        playerColor: "white",
        playedAt: "2026-12-01T10:00:00.000Z",
      },
      { player: "You", opponent: "Engine" },
    );
    expect(pgn).toContain('[Result "*"]');
    expect(pgn.endsWith("1. e4 *")).toBe(true);
  });
});
