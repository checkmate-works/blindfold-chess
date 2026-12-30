import { describe, expect, it } from "vitest";

import { playedMoveCount, playedPlies } from "./played-moves";

describe("playedPlies", () => {
  it("counts every move of a game with nothing set up", () => {
    expect(playedPlies({ moves: ["e4", "e5"] })).toBe(2);
  });

  it("leaves out the moves set up before the game began", () => {
    expect(playedPlies({ moves: ["e4", "e5", "Nf3"], setupPlies: 2 })).toBe(1);
    expect(playedPlies({ moves: ["e4", "e5"], setupPlies: 2 })).toBe(0);
  });
});

describe("playedMoveCount", () => {
  it("counts full moves, a half-played last one as one", () => {
    expect(playedMoveCount({ total: 0 })).toBe(0);
    expect(playedMoveCount({ total: 7 })).toBe(4);
    expect(playedMoveCount({ total: 8 })).toBe(4);
  });

  it("leaves out the moves set up before the game began", () => {
    expect(playedMoveCount({ total: 14, setupPlies: 6 })).toBe(4);
    expect(playedMoveCount({ total: 6, setupPlies: 6 })).toBe(0);
  });

  it("counts from the first played move when an odd number was set up", () => {
    expect(playedMoveCount({ total: 8, setupPlies: 5 })).toBe(2);
  });

  it("takes a published game's null as nothing set up", () => {
    expect(playedMoveCount({ total: 8, setupPlies: null })).toBe(4);
  });

  it("is never negative", () => {
    expect(playedMoveCount({ total: 2, setupPlies: 9 })).toBe(0);
  });
});
