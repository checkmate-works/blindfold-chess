import { describe, expect, it } from "vitest";
import { OPERA_GAME_MOVES } from "@blindfold-chess/features/learn-diagrams/opera-game";

import { readRecallPgn } from "./lib/pgn";
import { SAMPLE_PGN } from "./settings";

describe("SAMPLE_PGN", () => {
  // The learn article's "recall this game" opens the setup on the sample,
  // so the two must be the same game.
  it("is the Opera Game the algebraic-notation article replays", () => {
    expect(readRecallPgn(SAMPLE_PGN)?.moves).toEqual(OPERA_GAME_MOVES);
  });
});
