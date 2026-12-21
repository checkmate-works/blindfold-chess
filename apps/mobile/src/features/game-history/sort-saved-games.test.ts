import { describe, expect, it } from "vitest";

import type { SavedGame } from "./game-history";
import { createdAtOf, sortSavedGames } from "./sort-saved-games";

const game = (id: string, finishedAt: string): SavedGame => ({
  id,
  finishedAt,
  playerColor: "white",
  skillLevel: 5,
  result: "win",
  moves: ["e4", "e5"],
});

// 2026-01-01T00:00:00.000Z is 0x019b76daa800 ms.
const V7_JAN = "019b76da-a800-7000-8000-000000000000";
// 2026-02-01T00:00:00.000Z is 0x019c167fcc00 ms.
const V7_FEB = "019c167f-cc00-7abc-9000-000000000000";
const V4 = "3f2b8c1e-5d6a-4e7f-8a9b-0c1d2e3f4a5b";

describe("createdAtOf", () => {
  it("reads the start from a version 7 id", () => {
    expect(createdAtOf(game(V7_JAN, "2026-03-01T00:00:00.000Z"))).toBe(
      Date.parse("2026-01-01T00:00:00.000Z"),
    );
  });

  it("falls back to the last save for an id that carries no time", () => {
    expect(createdAtOf(game(V4, "2026-03-01T00:00:00.000Z"))).toBe(
      Date.parse("2026-03-01T00:00:00.000Z"),
    );
  });

  it("reads the start the game recorded before anything else", () => {
    expect(
      createdAtOf({
        ...game(V7_FEB, "2026-03-01T00:00:00.000Z"),
        createdAt: "2026-01-15T00:00:00.000Z",
      }),
    ).toBe(Date.parse("2026-01-15T00:00:00.000Z"));
  });

  it("falls back to the last save when the recorded start is not a date", () => {
    expect(
      createdAtOf({
        ...game(V4, "2026-03-01T00:00:00.000Z"),
        createdAt: "not a date",
      }),
    ).toBe(Date.parse("2026-03-01T00:00:00.000Z"));
  });

  it("is unknown when neither the id nor the last save tells", () => {
    expect(createdAtOf(game(V4, "not a date"))).toBeUndefined();
  });
});

describe("sortSavedGames", () => {
  it("keeps the stored order for the last played, the default", () => {
    const games = [
      game("b", "2026-01-01T00:00:00.000Z"),
      game("a", "2026-02-01T00:00:00.000Z"),
    ];
    expect(sortSavedGames(games, "lastPlayed")).toBe(games);
  });

  it("puts the game started latest first, whenever it was last played", () => {
    // Started in January but played on last: first by last play only.
    const resumed = game(V7_JAN, "2026-03-01T00:00:00.000Z");
    const newer = game(V7_FEB, "2026-02-01T00:00:00.000Z");
    expect(sortSavedGames([resumed, newer], "created")).toEqual([
      newer,
      resumed,
    ]);
  });

  it("puts the game started latest first by its recorded start, whenever it was last played", () => {
    // Started first but played on last, so first by last play.
    const resumed = {
      ...game(V4, "2026-03-01T00:00:00.000Z"),
      createdAt: "2026-01-01T00:00:00.000Z",
    };
    const newer = {
      ...game(
        "3f2b8c1e-5d6a-4e7f-8a9b-0c1d2e3f4a5c",
        "2026-02-01T00:00:00.000Z",
      ),
      createdAt: "2026-01-20T00:00:00.000Z",
    };
    expect(sortSavedGames([resumed, newer], "created")).toEqual([
      newer,
      resumed,
    ]);
  });

  it("places a game saved before starts were recorded by its last save", () => {
    const stamped = {
      ...game(V4, "2026-03-01T00:00:00.000Z"),
      createdAt: "2026-01-10T00:00:00.000Z",
    };
    const legacy = game("legacy", "2026-02-01T00:00:00.000Z");
    expect(sortSavedGames([stamped, legacy], "created")).toEqual([
      legacy,
      stamped,
    ]);
  });

  it("orders games without a time in the id by their last save", () => {
    const older = game("a", "2026-01-01T00:00:00.000Z");
    const newer = game("b", "2026-02-01T00:00:00.000Z");
    expect(sortSavedGames([older, newer], "created")).toEqual([newer, older]);
  });

  it("puts a game whose start cannot be told last and keeps ties in stored order", () => {
    const unknown = game("u", "not a date");
    const first = game("x", "2026-01-01T00:00:00.000Z");
    const second = game("y", "2026-01-01T00:00:00.000Z");
    expect(sortSavedGames([unknown, first, second], "created")).toEqual([
      first,
      second,
      unknown,
    ]);
  });
});
