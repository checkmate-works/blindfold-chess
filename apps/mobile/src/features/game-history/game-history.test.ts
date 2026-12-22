import AsyncStorage from "@react-native-async-storage/async-storage";
import { describe, expect, it, vi } from "vitest";

import {
  clearGamePublished,
  deleteSavedGames,
  GameLimitReachedError,
  loadSavedGame,
  loadSavedGames,
  markGamePublished,
  restoreSavedGames,
  saveGame,
  hasRoomForNewGame,
  MAX_SAVED_GAMES,
  countInProgress,
  isInProgress,
  parseSavedGames,
  withGameAdded,
  withGamePublished,
  withGameRestored,
  withGamesDeleted,
  withGamesRestored,
  withGameUnpublished,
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

  it("restores a deleted game at or over the limit", () => {
    const games = Array.from({ length: MAX_SAVED_GAMES + 2 }, (_, i) =>
      game(String(i)),
    );
    for (const kept of [games.slice(0, MAX_SAVED_GAMES), games]) {
      const restored = withGameRestored(kept, game("gone"));
      expect(restored).toHaveLength(kept.length + 1);
      expect(restored).toContainEqual(game("gone"));
    }
  });

  describe("several games at once", () => {
    const at = (id: string, hour: number): SavedGame => ({
      ...game(id),
      finishedAt: `2026-11-29T${String(hour).padStart(2, "0")}:00:00.000Z`,
    });
    const kept = [at("d", 13), at("c", 12), at("b", 10), at("a", 8)];
    const ids = (games: readonly SavedGame[]) => games.map((g) => g.id);

    it("deletes the named games and passes over an id no longer kept", () => {
      expect(ids(withGamesDeleted(kept, ["c", "a", "gone"]))).toEqual([
        "d",
        "b",
      ]);
      expect(withGamesDeleted(kept, [])).toEqual(kept);
    });

    it("restores every deleted game to its place, in whatever order given", () => {
      const left = [at("d", 13), at("b", 10)];
      expect(withGamesRestored(left, [at("c", 12), at("a", 8)])).toEqual(kept);
      expect(withGamesRestored(left, [at("a", 8), at("c", 12)])).toEqual(kept);
      expect(withGamesRestored([], kept)).toEqual(kept);
    });

    it("restores a game still kept without doubling it", () => {
      expect(withGamesRestored(kept, [at("b", 10)])).toEqual(kept);
    });

    it("deletes and restores games on a device already over the limit", async () => {
      const many = Array.from({ length: MAX_SAVED_GAMES + 5 }, (_, i) =>
        at(`g${i}`, 23 - i),
      );
      await AsyncStorage.setItem("AI_GAME_HISTORY", JSON.stringify(many));
      const deleted = [many[0]!, many[7]!, many[14]!];

      await deleteSavedGames(ids(deleted));
      expect(await loadSavedGames()).toHaveLength(MAX_SAVED_GAMES + 2);

      await restoreSavedGames(deleted);
      expect(await loadSavedGames()).toEqual(many);
    });

    it("deletes and restores them in one write each", async () => {
      for (const g of [...kept].reverse()) await saveGame(g);
      const written = vi.mocked(AsyncStorage.setItem);
      written.mockClear();

      await deleteSavedGames(["d", "b"]);
      expect(written).toHaveBeenCalledTimes(1);
      expect(ids(await loadSavedGames())).toEqual(["c", "a"]);

      await restoreSavedGames([at("d", 13), at("b", 10)]);
      expect(written).toHaveBeenCalledTimes(2);
      expect(await loadSavedGames()).toEqual(kept);
    });

    it("deletes none of them when the write fails", async () => {
      for (const g of [...kept].reverse()) await saveGame(g);
      vi.mocked(AsyncStorage.setItem).mockRejectedValueOnce(new Error("full"));

      await expect(deleteSavedGames(["d", "b"])).rejects.toThrow("full");
      expect(await loadSavedGames()).toEqual(kept);
    });

    it("restores all of them when new games took their places", async () => {
      for (const g of [...kept].reverse()) await saveGame(g);
      await deleteSavedGames(["d", "b"]);
      for (let i = 0; i < MAX_SAVED_GAMES - 2; i++) {
        await saveGame(at(`new${i}`, 14));
      }
      expect(await loadSavedGames()).toHaveLength(MAX_SAVED_GAMES);

      await restoreSavedGames([at("d", 13), at("b", 10)]);
      const after = await loadSavedGames();
      expect(after).toHaveLength(MAX_SAVED_GAMES + 2);
      expect(after.slice(-4)).toEqual(kept);
    });

    it("restores none of them when the write fails", async () => {
      for (const g of [...kept].reverse()) await saveGame(g);
      await deleteSavedGames(["d", "b"]);
      const before = await loadSavedGames();
      vi.mocked(AsyncStorage.setItem).mockRejectedValueOnce(new Error("full"));

      await expect(
        restoreSavedGames([at("d", 13), at("b", 10)]),
      ).rejects.toThrow("full");
      expect(await loadSavedGames()).toEqual(before);
    });

    it("keeps a published game's shared id through delete and restore", async () => {
      const published = { ...at("b", 10), sharedGameId: "s1" };
      await saveGame(published);
      await deleteSavedGames(["b"]);
      await restoreSavedGames([published]);
      expect(await loadSavedGames()).toEqual([published]);
    });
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

describe("a published game's shared id", () => {
  it("is read back as it was stored", () => {
    const published = { ...game("a"), sharedGameId: "s1" };
    expect(parseSavedGames(JSON.stringify([published]))).toEqual([published]);
  });

  it("is dropped when it is not a string, and the game is kept", () => {
    expect(
      parseSavedGames(JSON.stringify([{ ...game("a"), sharedGameId: 7 }])),
    ).toEqual([game("a")]);
    expect(
      parseSavedGames(JSON.stringify([{ ...game("b"), sharedGameId: "" }])),
    ).toEqual([game("b")]);
  });

  it("is set on the one game named, and on no game that is gone", () => {
    expect(withGamePublished([game("a"), game("b")], "b", "s1")).toEqual([
      game("a"),
      { ...game("b"), sharedGameId: "s1" },
    ]);
    expect(withGamePublished([game("a")], "gone", "s1")).toEqual([game("a")]);
  });

  it("is removed on withdrawal, which makes the game publishable again", () => {
    expect(
      withGameUnpublished([{ ...game("a"), sharedGameId: "s1" }], "a"),
    ).toEqual([game("a")]);
  });

  it("survives a later save of the game that does not know it", () => {
    expect(
      withGameAdded([{ ...game("a"), sharedGameId: "s1" }], game("a")),
    ).toEqual([{ ...game("a"), sharedGameId: "s1" }]);
  });

  it("is written and cleared through the queued writes", async () => {
    await saveGame(game("a"));
    await markGamePublished("a", "s1");
    expect(await loadSavedGame("a")).toEqual({
      ...game("a"),
      sharedGameId: "s1",
    });
    await clearGamePublished("a");
    expect(await loadSavedGame("a")).toEqual(game("a"));
  });
});

describe("a game's start time", () => {
  const started = "2026-01-01T09:00:00.000Z";

  it("is read back as it was stored", () => {
    const stamped = { ...game("a"), createdAt: started };
    expect(parseSavedGames(JSON.stringify([stamped]))).toEqual([stamped]);
  });

  it("is dropped when it is not a string, and the game is kept", () => {
    expect(
      parseSavedGames(JSON.stringify([{ ...game("a"), createdAt: 7 }])),
    ).toEqual([game("a")]);
  });

  it("is still absent on a game saved before it was kept", () => {
    expect(parseSavedGames(JSON.stringify([game("a")]))[0]).not.toHaveProperty(
      "createdAt",
    );
  });

  it("is set by the first save of a new game", () => {
    expect(withGameAdded([], { ...game("a"), createdAt: started })).toEqual([
      { ...game("a"), createdAt: started },
    ]);
  });

  it("survives a later save of the game that does not carry it", () => {
    expect(
      withGameAdded([{ ...game("a"), createdAt: started }], game("a")),
    ).toEqual([{ ...game("a"), createdAt: started }]);
  });

  it("is not moved by a later save that carries another", () => {
    expect(
      withGameAdded([{ ...game("a"), createdAt: started }], {
        ...game("a"),
        createdAt: "2026-03-01T00:00:00.000Z",
      }),
    ).toEqual([{ ...game("a"), createdAt: started }]);
  });

  it("is never made up for a stored game that has none", () => {
    expect(withGameAdded([game("a")], game("a"))[0]).not.toHaveProperty(
      "createdAt",
    );
  });

  it("is kept through the queued writes of every move and the finish", async () => {
    const { result: _result, ...unfinished } = game("q");
    await saveGame({ ...unfinished, createdAt: started });
    await saveGame({ ...unfinished, moves: ["e4", "e5", "Nf3"] });
    await saveGame({
      ...game("q"),
      finishedAt: "2026-01-02T00:00:00.000Z",
      result: "loss",
    });
    expect((await loadSavedGame("q"))?.createdAt).toBe(started);
  });
});

describe("the moves set up before a game began", () => {
  it("are read back as they were stored", () => {
    const fromOpening = { ...game("a"), setupPlies: 2 };
    expect(parseSavedGames(JSON.stringify([fromOpening]))).toEqual([
      fromOpening,
    ]);
  });

  it("are dropped when not a whole number from 1 to the moves, and the game is kept", () => {
    for (const setupPlies of [0, -1, 1.5, 3, "2", null]) {
      expect(
        parseSavedGames(JSON.stringify([{ ...game("a"), setupPlies }])),
      ).toEqual([game("a")]);
    }
  });

  it("are absent on a game with none", () => {
    expect(parseSavedGames(JSON.stringify([game("a")]))[0]).not.toHaveProperty(
      "setupPlies",
    );
  });
});
