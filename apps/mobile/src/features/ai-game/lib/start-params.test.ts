import { getStartingFen } from "@blindfold-chess/features/chess-core";
import type { AlgebraicNotation } from "@blindfold-chess/types";
import { describe, expect, it } from "vitest";

import {
  decodeStartParams,
  encodeStartParams,
  newGameParamsAt,
  playAgainParams,
  playedMoveCount,
  playedPlies,
  setupPliesOf,
  setupStartOf,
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

describe("playAgainParams", () => {
  const moves = ["e4", "c5", "Nf3", "d6"];

  it("sends nothing for a standard game, whatever was played in it", () => {
    expect(playAgainParams({ moves, playerColor: "black" })).toEqual({});
  });

  it("sends only the moves set up before the game, and its side", () => {
    expect(
      playAgainParams({ moves, setupPlies: 2, playerColor: "black" }),
    ).toEqual({ moves: '["e4","c5"]', color: "black" });
  });

  it("sends the starting position alone when no move was set up", () => {
    expect(
      playAgainParams({
        startingFen: ENDGAME_FEN,
        moves: ["e4"],
        playerColor: "white",
      }),
    ).toEqual({ fen: ENDGAME_FEN, color: "white" });
  });

  it("sends both for a line set up from a position of its own", () => {
    expect(
      playAgainParams({
        startingFen: ENDGAME_FEN,
        moves: ["e4", "Kd7", "Kd2"],
        setupPlies: 1,
        playerColor: "black",
      }),
    ).toEqual({ fen: ENDGAME_FEN, moves: '["e4"]', color: "black" });
  });

  it("takes a starting position spelled out as the standard one for none", () => {
    const startingFen = getStartingFen();
    expect(
      playAgainParams({ startingFen, moves, playerColor: "white" }),
    ).toEqual({});
    expect(
      playAgainParams({
        startingFen,
        moves,
        setupPlies: 1,
        playerColor: "white",
      }),
    ).toEqual({ moves: '["e4"]', color: "white" });
  });
});

describe("newGameParamsAt", () => {
  const FOOLS_MATE = ["f3", "e5", "g4", "Qh4#"];

  it("starts from the moves up to the position shown, on the game's side", () => {
    expect(
      newGameParamsAt({ moves: FOOLS_MATE, playerColor: "black" }, 2),
    ).toEqual({ moves: '["f3","e5"]', color: "black" });
  });

  it("makes no start before the first move", () => {
    expect(
      newGameParamsAt({ moves: FOOLS_MATE, playerColor: "white" }, 0),
    ).toBeNull();
  });

  it("makes no start from a mate", () => {
    expect(
      newGameParamsAt({ moves: FOOLS_MATE, playerColor: "white" }, 4),
    ).toBeNull();
  });

  it("makes no start from a stalemate", () => {
    expect(
      newGameParamsAt(
        {
          startingFen: "k7/8/8/1Q6/8/8/8/4K3 w - - 0 1",
          moves: ["Qb6"],
          playerColor: "white",
        },
        1,
      ),
    ).toBeNull();
  });

  it("makes no start from a draw by repetition, which only the moves show", () => {
    const shuffle = ["Nf3", "Nf6", "Ng1", "Ng8"];
    const game = {
      moves: [...shuffle, ...shuffle],
      playerColor: "white",
    } as const;
    expect(newGameParamsAt(game, 7)).not.toBeNull();
    expect(newGameParamsAt(game, 8)).toBeNull();
  });

  it("starts from the last position of a game that was resigned", () => {
    expect(
      newGameParamsAt({ moves: ["e4", "e5"], playerColor: "white" }, 2),
    ).toEqual({ moves: '["e4","e5"]', color: "white" });
  });

  it("sends the starting position of a game that had its own", () => {
    expect(
      newGameParamsAt(
        { startingFen: ENDGAME_FEN, moves: ["e4"], playerColor: "white" },
        1,
      ),
    ).toEqual({ fen: ENDGAME_FEN, moves: '["e4"]', color: "white" });
  });

  it("takes a published game's null starting position as the standard one", () => {
    expect(
      newGameParamsAt(
        { startingFen: null, moves: ["e4"], playerColor: "white" },
        1,
      ),
    ).toEqual({ moves: '["e4"]', color: "white" });
  });

  it("makes no start from moves that do not replay", () => {
    expect(
      newGameParamsAt({ moves: ["e4", "e4"], playerColor: "white" }, 2),
    ).toBeNull();
  });

  it("is read back by the setup screen as the position shown", () => {
    const params = newGameParamsAt(
      { moves: ["e4", "e5", "Nf3"], playerColor: "white" },
      3,
    );
    expect(setupStartOf(params ?? {})).toMatchObject({
      unreadable: false,
      positionFen:
        "rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2",
      setupPlies: 3,
      positionColor: "white",
    });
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

describe("setupPliesOf", () => {
  it("is the moves of the start, or none when it has none", () => {
    expect(setupPliesOf({ moves: san(["e4", "e5"]) })).toBe(2);
    expect(setupPliesOf({ startingFen: ENDGAME_FEN, moves: [] })).toBe(
      undefined,
    );
  });
});

describe("setupStartOf", () => {
  it("shows no starting position for the standard start, which keeps the saved colour", () => {
    expect(setupStartOf({})).toEqual({
      start: { moves: [] },
      unreadable: false,
      positionFen: undefined,
      setupPlies: undefined,
      positionColor: undefined,
    });
  });

  it("shows a given position as it is, with the side to move playing", () => {
    expect(setupStartOf({ fen: ENDGAME_FEN })).toMatchObject({
      positionFen: ENDGAME_FEN,
      setupPlies: undefined,
      positionColor: "white",
    });
  });

  it("shows the position after the given moves, with how many there were", () => {
    const shown = setupStartOf({ moves: '["e4","e5","Nf3"]' });
    expect(shown.positionFen).toBe(
      "rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2",
    );
    expect(shown.setupPlies).toBe(3);
    // The player takes the side to move after them.
    expect(shown.positionColor).toBe("black");
  });

  it("takes the colour the route names over the side to move", () => {
    expect(
      setupStartOf({ moves: '["e4","e5","Nf3"]', color: "white" })
        .positionColor,
    ).toBe("white");
  });

  it("ignores a colour that names no side", () => {
    expect(
      setupStartOf({ moves: '["e4"]', color: "random" }).positionColor,
    ).toBe("black");
    expect(
      setupStartOf({ moves: '["e4"]', color: ["white", "white"] })
        .positionColor,
    ).toBe("black");
  });

  it("opens the standard game and says so when the start cannot be read", () => {
    expect(setupStartOf({ moves: '["e4","e4"]', color: "black" })).toEqual({
      start: { moves: [] },
      unreadable: true,
      positionFen: undefined,
      setupPlies: undefined,
      positionColor: undefined,
    });
  });
});
