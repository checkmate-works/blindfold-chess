import { describe, expect, it } from "vitest";

import {
  buildCells,
  buildRows,
  computeAttemptStatus,
  groupAttemptsByPlayerStep,
} from "./attempt-history";

const wrong = (move: string) => ({ move, isCorrect: false });
const right = (move: string) => ({ move, isCorrect: true });
const hint = (move: string) => ({
  move,
  isCorrect: true,
  hinted: true as const,
});

describe("attempt history", () => {
  it("closes a step on each correct move and keeps trailing wrong tries", () => {
    expect(
      groupAttemptsByPlayerStep([wrong("Qh5"), right("Qxf7#"), wrong("Kd1")]),
    ).toEqual([
      { wrongMoves: ["Qh5"], correctMove: "Qxf7#" },
      { wrongMoves: ["Kd1"], correctMove: null },
    ]);
  });

  it("grades solved, partial and revealed", () => {
    const line = ["Nf7+", "Kg8", "Nh6+"];
    expect(
      computeAttemptStatus([right("Nf7+"), right("Nh6+")], line).state,
    ).toBe("solved");
    expect(computeAttemptStatus([right("Nf7+")], line)).toEqual({
      state: "partial",
      correctCount: 1,
      totalPlayerSteps: 2,
    });
    expect(computeAttemptStatus([wrong("Qh5")], line).state).toBe("revealed");
  });

  it("lays the cells out from Black's move with an empty White cell", () => {
    const cells = buildCells(
      ["Qh2+", "Kf1", "Qh1#"],
      groupAttemptsByPlayerStep([right("Qh2+")]),
    );
    expect(cells.map((c) => c.kind)).toEqual(["solved", "opponent", "skipped"]);
    const rows = buildRows(cells, "b", 30);
    expect(rows.map((r) => r.moveNumber)).toEqual([30, 31]);
    expect(rows[0].white).toEqual({ kind: "empty" });
    expect(rows[1].black).toEqual({ kind: "skipped", expectedMove: "Qh1#" });
  });

  it("shows a hinted step as revealed and leaves it out of the correct count", () => {
    const line = ["Nf7+", "Kg8", "Nh6+"];
    const attempts = [wrong("Qh5"), hint("Nf7+"), right("Nh6+")];
    const cells = buildCells(line, groupAttemptsByPlayerStep(attempts));
    expect(cells[0]).toEqual({
      kind: "revealed",
      wrongMoves: ["Qh5"],
      expectedMove: "Nf7+",
    });
    expect(cells[2]).toMatchObject({ kind: "solved", correctMove: "Nh6+" });
    expect(computeAttemptStatus(attempts, line)).toEqual({
      state: "partial",
      correctCount: 1,
      totalPlayerSteps: 2,
    });
    expect(computeAttemptStatus([hint("Nf7+"), hint("Nh6+")], line).state).toBe(
      "revealed",
    );
  });
});
