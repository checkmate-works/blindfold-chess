import { describe, expect, it } from "vitest";

import {
  type ReviewPosition,
  reviewSolution,
  worthConsidering,
} from "./solution-review";

const WHITE = "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1";
const BLACK = "4k3/8/8/8/8/8/4P3/4K3 b - - 0 1";

const at = (
  fen: string,
  ...candidates: [san: string, score: number, mate?: number][]
): ReviewPosition => ({
  fen,
  outcome: candidates.map(([san, score, mate]) => ({ san, score, mate })),
});
const ended = (outcome: "checkmate" | "draw"): ReviewPosition => ({
  fen: BLACK,
  outcome,
});

describe("reviewSolution", () => {
  it("has nothing to say about the only winning move", () => {
    expect(
      reviewSolution(
        ["Qh5"],
        [at(WHITE, ["Qh5", 600], ["Nf3", 20]), at(BLACK, ["Ke7", 600])],
      ),
    ).toEqual([]);
  });

  it("names the better move when the solver's is clearly worse", () => {
    expect(
      reviewSolution(
        ["a3"],
        [at(WHITE, ["Qh5", 600], ["Nf3", 20]), at(BLACK, ["Ke7", 10])],
      ),
    ).toEqual([{ kind: "betterMove", moveIndex: 0, san: "Qh5" }]);
  });

  it("names another move that is as good", () => {
    expect(
      reviewSolution(
        ["Qh5"],
        [at(WHITE, ["Qh5", 600], ["Rd8", 590]), at(BLACK, ["Ke7", 600])],
      ),
    ).toEqual([{ kind: "alsoWorks", moveIndex: 0, san: "Rd8" }]);
  });

  it("does not count winning material as an equal of mate", () => {
    expect(
      reviewSolution(
        ["Qh7#"],
        [at(WHITE, ["Qh7#", 10000, 1], ["Qxd8", 2000]), ended("checkmate")],
      ),
    ).toEqual([]);
  });

  it("names a second mate of the same length, not a slower one", () => {
    const mates = (other: number) =>
      reviewSolution(
        ["Qh7#"],
        [
          at(WHITE, ["Qh7#", 10000, 1], ["Rh8", 10000, other]),
          ended("checkmate"),
        ],
      );
    expect(mates(1)).toEqual([{ kind: "alsoWorks", moveIndex: 0, san: "Rh8" }]);
    expect(mates(2)).toEqual([]);
  });

  it("counts an unlisted mate from before the move", () => {
    // Mate in 1 after the reply, so in 2 from here: as long as the best.
    expect(
      reviewSolution(
        ["Kf2"],
        [at(WHITE, ["Kd2", 10000, 2]), at(BLACK, ["Kd8", 10000, 1])],
      ),
    ).toEqual([{ kind: "alsoWorks", moveIndex: 0, san: "Kd2" }]);
  });

  it("points out a reply that loses faster than it has to", () => {
    expect(
      reviewSolution(
        ["Qh5", "Kd8"],
        [
          at(WHITE, ["Qh5", 10000, 4], ["a3", 0]),
          at(BLACK, ["Ke7", 10000, 3], ["Kd8", 10000, 1]),
          at(WHITE, ["Qd5#", 10000, 1]),
        ],
      ),
    ).toEqual([{ kind: "strongerReply", moveIndex: 1, san: "Ke7" }]);
  });

  it("accepts any of several equal replies", () => {
    expect(
      reviewSolution(
        ["Qh5", "Kd8"],
        [
          at(WHITE, ["Qh5", 600], ["a3", 0]),
          at(BLACK, ["Ke7", 600], ["Kd8", 600]),
          at(WHITE, ["Qd5", 600]),
        ],
      ),
    ).toEqual([]);
  });

  it("reads the scores from the solver's side when black solves", () => {
    expect(
      reviewSolution(
        ["Qh4"],
        [at(BLACK, ["Qh4", -600], ["a6", 0]), at(WHITE, ["Ke2", -600])],
      ),
    ).toEqual([]);
  });

  it("sees a stalemate thrown into a won position", () => {
    expect(
      reviewSolution(["Qf7"], [at(WHITE, ["Qg7#", 10000, 1]), ended("draw")]),
    ).toEqual([{ kind: "betterMove", moveIndex: 0, san: "Qg7#" }]);
  });
});

describe("worthConsidering", () => {
  it("leaves out what is clearly worse for the side to move", () => {
    const candidates = [{ score: -300 }, { score: -280 }, { score: 50 }];
    expect(worthConsidering(BLACK, candidates)).toEqual(candidates.slice(0, 2));
  });

  it("keeps only a mate when the rest just win material", () => {
    const candidates = [{ score: 10000, mate: 2 }, { score: 900 }];
    expect(worthConsidering(WHITE, candidates)).toEqual([candidates[0]]);
  });
});
