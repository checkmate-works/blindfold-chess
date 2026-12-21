import { describe, expect, it } from "vitest";

import {
  checkPgnStart,
  pgnDiagnosisMessage,
  pgnSetupParams,
  pgnSummaryMessage,
} from "./pgn-start";
import { decodeStartParams } from "./start-params";

const ENDGAME_FEN = "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1";

function readable(pgn: string) {
  const check = checkPgnStart(pgn);
  if (check.status !== "readable") {
    throw new Error(`expected a readable PGN, got ${JSON.stringify(check)}`);
  }
  return check;
}

describe("checkPgnStart", () => {
  it("gives no verdict for blank text", () => {
    expect(checkPgnStart("")).toEqual({ status: "empty" });
    expect(checkPgnStart("  \n ")).toEqual({ status: "empty" });
  });

  it("reads the mainline from the standard position, with the side to move after it", () => {
    expect(checkPgnStart("1. e4 e5 2. Nf3")).toEqual({
      status: "readable",
      start: { moves: ["e4", "e5", "Nf3"] },
      sideToMove: "black",
    });
    expect(readable("1. e4 e5").sideToMove).toBe("white");
  });

  it("starts from the [FEN] position when the PGN names one", () => {
    const check = readable(`[SetUp "1"]\n[FEN "${ENDGAME_FEN}"]\n\n1. e4 Kd7`);
    expect(check.start).toEqual({
      startingFen: ENDGAME_FEN,
      moves: ["e4", "Kd7"],
    });
    expect(check.sideToMove).toBe("white");
  });

  it("reads a [FEN] position with no moves as a start from that position", () => {
    const check = readable(`[SetUp "1"]\n[FEN "${ENDGAME_FEN}"]\n\n*`);
    expect(check.start).toEqual({ startingFen: ENDGAME_FEN, moves: [] });
  });

  it("names the move that cannot be played and where it is", () => {
    expect(checkPgnStart("1. e4 e5 2. Ke3")).toEqual({
      status: "unreadable",
      diagnosis: { code: "illegalMove", san: "Ke3", moveNumber: 2, ply: 3 },
    });
  });

  it("says a PGN of headers alone has no moves", () => {
    expect(checkPgnStart('[Event "Casual"]\n\n*')).toEqual({
      status: "unreadable",
      diagnosis: { code: "noMoves" },
    });
  });

  it("says text that is not a PGN at all cannot be read", () => {
    const check = checkPgnStart("hello there");
    expect(check.status).toBe("unreadable");
  });
});

describe("pgnDiagnosisMessage", () => {
  it("fills the located move's sentence with its name, move number and ply", () => {
    expect(
      pgnDiagnosisMessage({
        code: "illegalMove",
        san: "Ke3",
        moveNumber: 2,
        ply: 3,
      }),
    ).toEqual({
      key: "aiGame.starts.pgn.diagnosis.illegalMove",
      values: { san: "Ke3", moveNumber: "2", ply: "3" },
    });
  });

  it("gives each other kind its own sentence", () => {
    expect(
      pgnDiagnosisMessage({ code: "illegalMoveUnlocated", san: "Qz9" }),
    ).toEqual({
      key: "aiGame.starts.pgn.diagnosis.illegalMoveUnlocated",
      values: { san: "Qz9" },
    });
    expect(pgnDiagnosisMessage({ code: "noMoves" }).key).toBe(
      "aiGame.starts.pgn.diagnosis.noMoves",
    );
    expect(pgnDiagnosisMessage({ code: "unreadable" }).key).toBe(
      "aiGame.starts.pgn.diagnosis.unreadable",
    );
  });
});

describe("pgnSummaryMessage", () => {
  it("counts the half-moves and names the side to move", () => {
    expect(pgnSummaryMessage(readable("1. e4 e5 2. Nf3"))).toEqual({
      key: "aiGame.starts.pgn.summary.black",
      values: { count: 3 },
    });
  });

  it("says a position without moves starts from that position", () => {
    const check = readable(`[SetUp "1"]\n[FEN "${ENDGAME_FEN}"]\n\n*`);
    expect(pgnSummaryMessage(check)).toEqual({
      key: "aiGame.starts.pgn.positionOnly.white",
    });
  });
});

describe("pgnSetupParams", () => {
  it("gives the start the setup screen reads back, and the side to move as the colour", () => {
    const pgn = "1. e4 e5 2. Nf3";
    const params = pgnSetupParams(pgn, readable(pgn));
    expect(params).toEqual({ moves: '["e4","e5","Nf3"]', color: "black" });
    expect(decodeStartParams(params)).toEqual({
      ok: true,
      value: { moves: ["e4", "e5", "Nf3"] },
    });
  });

  it("carries the [FEN] position", () => {
    const pgn = `[SetUp "1"]\n[FEN "${ENDGAME_FEN}"]\n\n1. e4`;
    expect(pgnSetupParams(pgn, readable(pgn))).toEqual({
      fen: ENDGAME_FEN,
      moves: '["e4"]',
      color: "black",
    });
  });
});
