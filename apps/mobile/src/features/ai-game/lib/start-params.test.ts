import type { AlgebraicNotation } from "@blindfold-chess/types";
import { describe, expect, it } from "vitest";

import {
  decodeStartParams,
  encodeStartParams,
  playedPlies,
  setupPliesOf,
} from "./start-params";

const san = (moves: string[]) => moves as AlgebraicNotation[];
const ENDGAME_FEN = "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1";

describe("encodeStartParams", () => {
  it("sends no params for the standard start", () => {
    expect(encodeStartParams({ moves: [] })).toEqual({});
  });

  it("sends the starting position and the moves played from it", () => {
    expect(
      encodeStartParams({ startingFen: ENDGAME_FEN, moves: san(["e4"]) }),
    ).toEqual({ fen: ENDGAME_FEN, moves: '["e4"]' });
  });
});

describe("decodeStartParams", () => {
  it("reads no params as the standard start", () => {
    expect(decodeStartParams({})).toEqual({ ok: true, value: { moves: [] } });
  });

  it("reads a position alone as a start from it with no moves", () => {
    expect(decodeStartParams({ fen: ENDGAME_FEN })).toEqual({
      ok: true,
      value: { startingFen: ENDGAME_FEN, moves: [] },
    });
  });

  it("reads moves alone as played from the standard position", () => {
    expect(decodeStartParams({ moves: '["e4","e5","Nf3"]' })).toEqual({
      ok: true,
      value: { moves: ["e4", "e5", "Nf3"] },
    });
  });

  it("reads a position with moves as those moves played from it", () => {
    expect(
      decodeStartParams({ fen: ENDGAME_FEN, moves: '["e4","Kd7"]' }),
    ).toEqual({
      ok: true,
      value: { startingFen: ENDGAME_FEN, moves: ["e4", "Kd7"] },
    });
  });

  it("gives back what encodeStartParams wrote", () => {
    const start = { startingFen: ENDGAME_FEN, moves: san(["e4", "Kd7"]) };
    expect(decodeStartParams(encodeStartParams(start))).toEqual({
      ok: true,
      value: start,
    });
  });

  it("fails on a position chess.js cannot read, rather than starting from the standard one", () => {
    expect(decodeStartParams({ fen: "not a fen" })).toEqual({
      ok: false,
      error: "invalidFen",
    });
  });

  it("fails on moves that are not a JSON array of strings", () => {
    for (const moves of ["e4", '{"0":"e4"}', "[1,2]", '["e4"']) {
      expect(decodeStartParams({ moves })).toEqual({
        ok: false,
        error: "invalidMoves",
      });
    }
  });

  it("fails on a move that is not legal where it is played", () => {
    expect(decodeStartParams({ moves: '["e4","e4"]' })).toEqual({
      ok: false,
      error: "invalidMoves",
    });
    // Legal from the standard position, not from the given one.
    expect(decodeStartParams({ fen: ENDGAME_FEN, moves: '["Nf3"]' })).toEqual({
      ok: false,
      error: "invalidMoves",
    });
  });

  it("fails on a param given twice, which the router hands over as an array", () => {
    expect(decodeStartParams({ fen: [ENDGAME_FEN, ENDGAME_FEN] })).toEqual({
      ok: false,
      error: "invalidFen",
    });
    expect(decodeStartParams({ moves: ['["e4"]', '["d4"]'] })).toEqual({
      ok: false,
      error: "invalidMoves",
    });
  });
});

describe("playedPlies", () => {
  it("counts every move of a game with nothing set up", () => {
    expect(playedPlies({ moves: ["e4", "e5"] })).toBe(2);
  });

  it("leaves out the moves set up before the game began", () => {
    expect(playedPlies({ moves: ["e4", "e5", "Nf3"], setupPlies: 2 })).toBe(1);
    expect(playedPlies({ moves: ["e4", "e5"], setupPlies: 2 })).toBe(0);
  });
});

describe("setupPliesOf", () => {
  it("is the moves of the start, or none when it has none", () => {
    expect(setupPliesOf({ moves: san(["e4", "e5"]) })).toBe(2);
    expect(setupPliesOf({ startingFen: ENDGAME_FEN, moves: [] })).toBe(
      undefined,
    );
  });
});
