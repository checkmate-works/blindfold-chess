import { describe, expect, it } from "vitest";

import { createAnalysisAccumulator } from "./analysis-accumulator";

const info = (depth: number, rank: number, score: string, pv: string) =>
  `info depth ${depth} multipv ${rank} score ${score} pv ${pv}`;

describe("createAnalysisAccumulator", () => {
  it("gives a set back only when every rank has arrived", () => {
    const acc = createAnalysisAccumulator(2);
    expect(acc.onInfo(info(5, 1, "cp 40", "e2e4 e7e5"))).toBeNull();
    expect(acc.onInfo(info(5, 2, "cp 30", "d2d4"))).toEqual([
      { depth: 5, score: 40, pv: ["e2e4", "e7e5"] },
      { depth: 5, score: 30, pv: ["d2d4"] },
    ]);
  });

  it("keeps the last whole set when a search ends inside a block", () => {
    const acc = createAnalysisAccumulator(2);
    acc.onInfo(info(5, 1, "cp 40", "e2e4"));
    acc.onInfo(info(5, 2, "cp 30", "d2d4"));
    acc.onInfo(info(6, 1, "cp 50", "d2d4"));
    expect(acc.finish().map((line) => line.pv[0])).toEqual(["e2e4", "d2d4"]);
  });

  it("completes a block shorter than asked for when the next one starts", () => {
    const acc = createAnalysisAccumulator(3);
    acc.onInfo(info(5, 1, "cp 40", "e1d1"));
    expect(acc.onInfo(info(6, 1, "cp 45", "e1d1"))).toEqual([
      { depth: 5, score: 40, pv: ["e1d1"] },
    ]);
    expect(acc.finish()[0].depth).toBe(6);
  });

  it("scores a mate beyond any evaluation, for either side", () => {
    const acc = createAnalysisAccumulator(1);
    expect(acc.onInfo(info(5, 1, "mate 2", "h5f7"))).toEqual([
      { depth: 5, score: 10000, mate: 2, pv: ["h5f7"] },
    ]);
    expect(acc.onInfo(info(5, 1, "mate -1", "e8e7"))?.[0].score).toBe(-10000);
  });

  it("is empty when the search printed nothing", () => {
    expect(createAnalysisAccumulator(3).finish()).toEqual([]);
  });
});
