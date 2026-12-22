import { describe, expect, it } from "vitest";

import {
  fenToLichessUrl,
  fullmoveNumberFromFen,
  getTurnFromFen,
  isBlackToMoveFromFen,
  toPositionKey,
  validateFenFormat,
} from "./fen-pure";
import { splitFenFields } from "./split-fen-fields";

const FEN = "4k3/8/8/8/8/8/8/4K3 b - e3 0 12";
const IRREGULAR = " 4k3/8/8/8/8/8/8/4K3  b -\te3 0  12 ";

describe("splitFenFields", () => {
  it("gives the same fields however the FEN is spaced", () => {
    expect(splitFenFields(IRREGULAR)).toEqual(splitFenFields(FEN));
    expect(splitFenFields(FEN)).toHaveLength(6);
  });

  it("gives one empty field for a blank FEN", () => {
    expect(splitFenFields("")).toEqual([""]);
    expect(splitFenFields("  ")).toEqual([""]);
  });
});

describe("the FEN readers on an irregularly spaced FEN", () => {
  it.each([
    ["isBlackToMoveFromFen", isBlackToMoveFromFen],
    ["getTurnFromFen", getTurnFromFen],
    ["fullmoveNumberFromFen", fullmoveNumberFromFen],
    ["toPositionKey", toPositionKey],
    ["validateFenFormat", validateFenFormat],
    ["fenToLichessUrl", fenToLichessUrl],
  ])("%s answers as for the regular one", (_name, read) => {
    expect(read(IRREGULAR)).toEqual(read(FEN));
  });
});
