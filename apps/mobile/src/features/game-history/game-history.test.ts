import { describe, expect, it } from "vitest";

import {
  GameLimitReachedError,
  hasRoomForNewGame,
  MAX_SAVED_GAMES,
  countInProgress,
  isInProgress,
  parseSavedGames,
  withGameAdded,
  withGameRestored,
  type SavedGame,
} from "./game-history";

const game = (id: string): SavedGame => ({
  id,
  finishedAt: "2026-01-01T00:00:00.000Z",
  playerColor: "white",
  skillLevel: 5,
  result: "win",
  moves: ["e4", "e5"],
});

describe("game history", () => {
  it("drops entries that are not saved games", () => {
    expect(
      parseSavedGames(JSON.stringify([game("a"), { id: 1 }, "x"])),
    ).toEqual([game("a")]);
    expect(parseSavedGames("not json")).toEqual([]);
    expect(parseSavedGames(null)).toEqual([]);
  });

  it("keeps a game in progress, which has no result yet", () => {
    const { result: _result, ...unfinished } = game("a");
    expect(parseSavedGames(JSON.stringify([unfinished]))).toEqual([unfinished]);
    expect(isInProgress(unfinished)).toBe(true);
    expect(isInProgress(game("a"))).toBe(false);
  });

  it("counts only the games in progress", () => {
    const { result: _result, ...unfinished } = game("b");
    expect(
      countInProgress([game("a"), unfinished, { ...unfinished, id: "c" }]),
    ).toBe(2);
    expect(countInProgress([])).toBe(0);
  });

  it("drops a game whose operation logs are not logs", () => {
    expect(
      parseSavedGames(
        JSON.stringify([{ ...game("a"), operationLogs: [{ peekCount: "1" }] }]),
      ),
    ).toEqual([]);
  });

  it("replaces a game saved again under the same id", () => {
    const first = { ...game("a"), moves: ["e4"] };
    const later = { ...game("a"), moves: ["e4", "e5", "Nf3"] };
    expect(withGameAdded([game("b"), first], later)).toEqual([
      later,
      game("b"),
    ]);
  });

  it("adds newest first", () => {
    expect(withGameAdded([game("a")], game("b"))).toEqual([
      game("b"),
      game("a"),
    ]);
  });

  it("refuses a new game at the limit and drops none", () => {
    let games: SavedGame[] = [];
    for (let i = 0; i < MAX_SAVED_GAMES; i++) {
      games = withGameAdded(games, game(String(i)));
    }
    expect(hasRoomForNewGame(games)).toBe(false);
    expect(() => withGameAdded(games, game("new"))).toThrow(
      GameLimitReachedError,
    );
    expect(games).toHaveLength(MAX_SAVED_GAMES);
    expect(games.at(-1)?.id).toBe("0");
  });

  it("still saves a kept game at or over the limit", () => {
    const games = Array.from({ length: MAX_SAVED_GAMES + 2 }, (_, i) =>
      game(String(i)),
    );
    const later = { ...game("5"), moves: ["e4"] };
    const saved = withGameAdded(games, later);
    expect(saved).toHaveLength(MAX_SAVED_GAMES + 2);
    expect(saved[0]).toEqual(later);
  });

  it("restores a deleted game to its place, not to the top", () => {
    const at = (id: string, hour: number): SavedGame => ({
      ...game(id),
      finishedAt: `2026-11-29T${String(hour).padStart(2, "0")}:00:00.000Z`,
    });
    const games = [at("c", 12), at("a", 8)];
    expect(withGameRestored(games, at("b", 10)).map((g) => g.id)).toEqual([
      "c",
      "b",
      "a",
    ]);
    expect(withGameRestored(games, at("z", 1)).map((g) => g.id)).toEqual([
      "c",
      "a",
      "z",
    ]);
    expect(withGameRestored(games, at("n", 13)).map((g) => g.id)).toEqual([
      "n",
      "c",
      "a",
    ]);
  });

  it("refuses to restore a game when the place it left is taken", () => {
    const games = Array.from({ length: MAX_SAVED_GAMES }, (_, i) =>
      game(String(i)),
    );
    expect(() => withGameRestored(games, game("gone"))).toThrow(
      GameLimitReachedError,
    );
  });

  it("has room below the limit only", () => {
    const games = (n: number) =>
      Array.from({ length: n }, (_, i) => game(String(i)));
    expect(hasRoomForNewGame(games(MAX_SAVED_GAMES - 1))).toBe(true);
    expect(hasRoomForNewGame(games(MAX_SAVED_GAMES))).toBe(false);
  });

  describe("the rank record", () => {
    const playSettings = {
      boardVisibility: "peek",
      showOwnPieces: true,
      showOpponentPieces: true,
      pieceShapeMode: "normal",
      pieceColors: "normal",
      pawnHideMode: "none",
    } as const;
    const operationTotals = {
      peeks: 2,
      movePeeks: 0,
      undos: 1,
      invalidMoves: 3,
    };
    const recorded: SavedGame = {
      ...game("a"),
      playSettings,
      // Anchored past the two moves: made later, then taken back by undo.
      playSettingsLog: [
        { atMoveIndex: 4, key: "boardVisibility", to: "always" },
      ],
      operationTotals,
    };

    it("reads back what was written, including a change past the moves", () => {
      expect(parseSavedGames(JSON.stringify([recorded]))).toEqual([recorded]);
    });

    it("still reads a game saved before the record was kept", () => {
      expect(parseSavedGames(JSON.stringify([game("a")]))).toEqual([game("a")]);
    });

    it("keeps the game but drops the snapshot when the log is unreadable", () => {
      const [read] = parseSavedGames(
        JSON.stringify([
          {
            ...recorded,
            playSettingsLog: [
              { atMoveIndex: 1, key: "boardVisibility", to: "sideways" },
            ],
          },
        ]),
      );
      expect(read?.id).toBe("a");
      expect(read?.playSettings).toBeUndefined();
      expect(read?.playSettingsLog).toBeUndefined();
    });

    it("keeps the game but drops the snapshot when the totals are unreadable", () => {
      const [read] = parseSavedGames(
        JSON.stringify([
          { ...recorded, operationTotals: { ...operationTotals, peeks: -1 } },
        ]),
      );
      expect(read?.id).toBe("a");
      expect(read?.playSettings).toBeUndefined();
      expect(read?.operationTotals).toBeUndefined();
    });

    it("drops an unreadable snapshot on its own", () => {
      const [read] = parseSavedGames(
        JSON.stringify([{ ...recorded, playSettings: { boardVisibility: 1 } }]),
      );
      expect(read?.playSettings).toBeUndefined();
      expect(read?.operationTotals).toEqual(operationTotals);
    });
  });
});
