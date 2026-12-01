import { describe, expect, it } from "vitest";
import {
  diagramKind,
  diagramStatus,
  diagramView,
  initialDiagramState,
  movementTargets,
  selectSquare,
  squares,
} from "./index";

describe("learning diagrams", () => {
  it("keeps empty-board movement within the board and excludes the origin", () => {
    for (const square of squares) {
      for (const kind of ["king", "knight", "rook", "bishop"]) {
        const targets = movementTargets(kind, square);
        expect(targets).not.toContain(square);
        expect(targets.every((target) => squares.includes(target))).toBe(true);
        expect(new Set(targets).size).toBe(targets.length);
      }
    }
    expect(movementTargets("king", "a1").sort()).toEqual(["a2", "b1", "b2"]);
    expect(movementTargets("knight", "a1").sort()).toEqual(["b3", "c2"]);
    expect(movementTargets("rook", "d4")).toHaveLength(14);
    expect(movementTargets("bishop", "d4")).toHaveLength(13);
  });
  it("rejects illegal and repeated knight-tour steps", () => {
    const next = selectSquare("tour", initialDiagramState, "f5");
    expect(next.path).toEqual(["d4", "f5"]);
    expect(selectSquare("tour", next, "d4")).toBe(next);
    expect(selectSquare("tour", next, "f6")).toBe(next);
    expect(diagramView("tour", next).targets).not.toContain("d4");
  });
  it("uses invariant coordinates after rotation", () => {
    const selected = selectSquare("orientation", initialDiagramState, "a3");
    expect(diagramView("orientation", { ...selected, flipped: true })).toEqual(
      diagramView("orientation", selected),
    );
    expect(diagramView("symmetry", selected).targets).toEqual([
      "h3",
      "a6",
      "h6",
    ]);
  });
  it("matches square parity and FEN rank contents", () => {
    expect(
      diagramView("colors", { ...initialDiagramState, selected: "a1" }).dark,
    ).toBe(true);
    expect(
      diagramView("colors", { ...initialDiagramState, selected: "e4" }).dark,
    ).toBe(false);
    expect(
      diagramView("fen", { ...initialDiagramState, selected: "a8" }).rankFen,
    ).toBe("rnbqkbnr");
    expect(diagramView("fen", initialDiagramState).rankFen).toBe("8");
  });
  it("hides answers from the visual and spoken memory view", () => {
    const state = { ...initialDiagramState, hidden: true };
    expect(diagramView("memory", state).pieces).toEqual({});
    expect(diagramStatus("memory", state, "ja")).not.toContain("g1");
    expect(selectSquare("memory", state, "a1")).toBe(state);
  });
  it("does not dispatch unrecognised demo identifiers", () => {
    expect(diagramKind("invalid")).toBeUndefined();
  });
});
