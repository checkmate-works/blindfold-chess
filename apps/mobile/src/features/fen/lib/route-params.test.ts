import { describe, expect, it } from "vitest";
import { summarizeFenSession } from "@blindfold-chess/features/fen-practice";

import {
  featuredProblemSessionParams,
  gamePositionCheckSessionParams,
  parseFenResultParams,
  parseFenSessionParams,
  puzzlePositionSessionParams,
  serializeFenResultParams,
  serializeFenSessionParams,
} from "./route-params";

const A = "4k3/8/8/8/8/8/4p3/K7 w - - 0 1";
const B = "8/3R4/8/8/2k2Q2/P7/8/7K b - - 4 49";

describe("FEN session params", () => {
  it("round-trips the FEN list, the count and the shuffle flag", () => {
    const params = serializeFenSessionParams({
      fens: [A, B],
      problemCount: 1,
      shuffle: true,
    });
    expect(parseFenSessionParams(params)).toEqual({
      fens: [A, B],
      problemCount: 1,
      shuffle: true,
    });
  });

  it("caps the count at the number of FENs", () => {
    expect(
      serializeFenSessionParams({ fens: [A], problemCount: 5, shuffle: false })
        .count,
    ).toBe("1");
  });

  it("drops entries that are not FENs", () => {
    expect(
      parseFenSessionParams({ problems: JSON.stringify([A, "junk", 3]) }).fens,
    ).toEqual([A]);
  });

  it("falls back to an empty list on unreadable params", () => {
    expect(parseFenSessionParams({ problems: "{not json" })).toEqual({
      fens: [],
      problemCount: 5,
      shuffle: false,
    });
  });
});

describe("FEN result params", () => {
  it("round-trips a session summary", () => {
    const summary = summarizeFenSession({
      positions: [
        { fen: A, isBlackToMove: false },
        { fen: B, isBlackToMove: true },
      ],
      problemResults: new Map([
        [
          0,
          {
            correctPieces: 2,
            totalPieces: 3,
            incorrectPieces: 0,
            missingPieces: 1,
            extraPieces: 0,
            netScore: 2,
            accuracy: 66.666,
            details: [],
          },
        ],
      ]),
      recreatedPositions: new Map(),
      skippedProblems: new Set([1]),
    });

    expect(parseFenResultParams(serializeFenResultParams(summary, 2))).toEqual({
      accuracy: 66.7,
      correct: 2,
      totalPieces: 3,
      incorrect: 0,
      missing: 1,
      extra: 0,
      solved: 1,
      problems: 2,
      results: summary.results,
    });
  });

  it("drops problem entries that are not well formed", () => {
    const good = {
      fen: A,
      recreatedFen: "",
      isBlackToMove: false,
      accuracy: 50,
      correctPieces: 1,
      totalPieces: 2,
      incorrectPieces: 0,
      missingPieces: 1,
      extraPieces: 0,
      originalIndex: 0,
      skipped: false,
    };
    const results = JSON.stringify([
      good,
      { ...good, fen: "junk" },
      { ...good, accuracy: -1 },
      { ...good, skipped: "no" },
      3,
    ]);
    expect(parseFenResultParams({ results }).results).toEqual([good]);
    expect(parseFenResultParams({ results: "{" }).results).toEqual([]);
  });

  it("reads junk as zero", () => {
    expect(parseFenResultParams({ accuracy: "abc", correct: "-1" })).toEqual({
      accuracy: 0,
      correct: 0,
      totalPieces: 0,
      incorrect: 0,
      missing: 0,
      extra: 0,
      solved: 0,
      problems: 0,
      results: [],
    });
  });
});

describe("gamePositionCheckSessionParams", () => {
  it("plays the game's position once, straight to recreation, back to the game", () => {
    const params = gamePositionCheckSessionParams({ fen: B, startFen: A });
    expect(params).toMatchObject({
      from: "game",
      skipMemorize: "1",
      start: A,
    });
    expect(parseFenSessionParams(params)).toEqual({
      fens: [B],
      problemCount: 1,
      shuffle: false,
    });
  });

  it("leaves the starting position out when it is unknown", () => {
    expect(gamePositionCheckSessionParams({ fen: B })).not.toHaveProperty(
      "start",
    );
  });
});

describe("featuredProblemSessionParams", () => {
  it("plays the problem once on the player's clock, carrying its id", () => {
    const params = featuredProblemSessionParams({
      id: "p1",
      fen: B,
      seconds: 45,
    });
    expect(params).toMatchObject({ id: "p1", seconds: "45" });
    expect(params).not.toHaveProperty("from");
    expect(parseFenSessionParams(params)).toEqual({
      fens: [B],
      problemCount: 1,
      shuffle: false,
    });
  });
});

describe("the display mode of a position-memory session", () => {
  it("carries the text mode and leaves the board as no param", () => {
    expect(
      featuredProblemSessionParams({
        id: "p1",
        fen: B,
        seconds: 30,
        display: "text",
      }),
    ).toMatchObject({ display: "text" });
    expect(
      puzzlePositionSessionParams({ fens: [B], display: "text" }),
    ).toMatchObject({ display: "text" });
    expect(
      featuredProblemSessionParams({
        id: "p1",
        fen: B,
        seconds: 30,
        display: "board",
      }),
    ).not.toHaveProperty("display");
    expect(puzzlePositionSessionParams({ fens: [B] })).not.toHaveProperty(
      "display",
    );
  });
});

describe("puzzlePositionSessionParams", () => {
  it("plays the puzzle's position once from the puzzle, without an id", () => {
    const params = puzzlePositionSessionParams({ fens: [B], seconds: "45" });
    expect(params).toMatchObject({ from: "puzzle", seconds: "45" });
    // A session `id` is a featured problem the result records and likes;
    // a puzzle's position is not one.
    expect(params).not.toHaveProperty("id");
    expect(parseFenSessionParams(params)).toEqual({
      fens: [B],
      problemCount: 1,
      shuffle: false,
    });
  });

  it("leaves the clock to the session's default without seconds", () => {
    expect(puzzlePositionSessionParams({ fens: [A] })).not.toHaveProperty(
      "seconds",
    );
  });
});
