import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { usePositionStart } from "./usePositionStart";

// A black pawn on e5: with White to move, e6 can be an en-passant target.
// Kings and rooks on their home squares, so every castling right is open.
const BOARD_WITH_E5_BLACK_PAWN = "r3k2r/8/8/4p3/8/8/8/R3K2R";
const BOARD_WITHOUT_E5_PAWN = "r3k2r/8/8/8/8/8/8/R3K2R";
// The white rook has left h1, so White can no longer castle kingside.
const BOARD_ROOK_OFF_H1 = "r3k2r/8/8/4p3/8/8/7R/R3K3";
// A white pawn on e4: with Black to move, e3 can be an en-passant target.
const BOARD_WITH_E4_WHITE_PAWN = "r3k2r/8/8/8/4P3/8/8/R3K2R";

function setup() {
  return renderHook(() => usePositionStart());
}

describe("usePositionStart keeps the parts consistent", () => {
  it("starts on an empty board, White to move, with no rights and no target", () => {
    const { result } = setup();
    expect(result.current.fen).toBe("8/8/8/8/8/8/8/8 w - - 0 1");
    expect(result.current.resolution).toEqual({
      ok: false,
      error: "positionEmpty",
    });
  });

  it("reads only the placement from the board editor's FEN", () => {
    const { result } = setup();
    act(() => result.current.setSideToMove("b"));
    act(() =>
      result.current.setBoard(`${BOARD_WITH_E5_BLACK_PAWN} w KQkq e6 0 1`),
    );
    expect(result.current.placement).toBe(BOARD_WITH_E5_BLACK_PAWN);
    expect(result.current.sideToMove).toBe("b");
    expect(result.current.castling).toEqual({
      K: false,
      Q: false,
      k: false,
      q: false,
    });
    expect(result.current.enPassant).toBe("-");
  });

  it("clears the en-passant target when the side to move changes", () => {
    const { result } = setup();
    act(() => result.current.setBoard(BOARD_WITH_E5_BLACK_PAWN));
    act(() => result.current.setEnPassant("e6"));
    expect(result.current.enPassant).toBe("e6");

    act(() => result.current.setSideToMove("b"));
    expect(result.current.enPassant).toBe("-");
  });

  it("keeps a pasted FEN's target although its side to move differs from the one shown", () => {
    const { result } = setup();
    let applied: string | null = null;
    act(() => {
      applied = result.current.applyFen(
        `${BOARD_WITH_E4_WHITE_PAWN} b - e3 5 9`,
      );
    });
    expect(applied).toBe(`${BOARD_WITH_E4_WHITE_PAWN} b - e3 0 1`);
    expect(applied).toBe(result.current.fen);
    expect(result.current.sideToMove).toBe("b");
    expect(result.current.enPassant).toBe("e3");

    // Changing the side afterwards is the player's change, and clears it.
    act(() => result.current.setSideToMove("w"));
    expect(result.current.enPassant).toBe("-");
  });

  it("clears a target the board no longer supports, and does not bring it back", () => {
    const { result } = setup();
    act(() => result.current.setBoard(BOARD_WITH_E5_BLACK_PAWN));
    act(() => result.current.setEnPassant("e6"));
    expect(result.current.enPassant).toBe("e6");

    act(() => result.current.setBoard(BOARD_WITHOUT_E5_PAWN));
    expect(result.current.enPassant).toBe("-");

    act(() => result.current.setBoard(BOARD_WITH_E5_BLACK_PAWN));
    expect(result.current.enPassant).toBe("-");
  });

  it("turns off castling rights the king and rooks stop supporting, and does not bring them back", () => {
    const { result } = setup();
    act(() => result.current.setBoard(BOARD_WITH_E5_BLACK_PAWN));
    act(() => {
      for (const right of ["K", "Q", "k", "q"] as const) {
        result.current.setCastlingRight(right, true);
      }
    });
    expect(result.current.castling).toEqual({
      K: true,
      Q: true,
      k: true,
      q: true,
    });

    act(() => result.current.setBoard(BOARD_ROOK_OFF_H1));
    expect(result.current.castling).toEqual({
      K: false,
      Q: true,
      k: true,
      q: true,
    });

    act(() => result.current.setBoard(BOARD_WITH_E5_BLACK_PAWN));
    expect(result.current.castling).toEqual({
      K: false,
      Q: true,
      k: true,
      q: true,
    });
  });

  it("never shows in its FEN a right or target that the same change removes", () => {
    const { result } = setup();
    act(() => result.current.setBoard(BOARD_WITH_E5_BLACK_PAWN));
    act(() => {
      for (const right of ["K", "Q", "k", "q"] as const) {
        result.current.setCastlingRight(right, true);
      }
      result.current.setEnPassant("e6");
    });

    act(() => result.current.setBoard(BOARD_ROOK_OFF_H1.replace("4p3", "8")));
    const [, , castlingField, enPassantField] = result.current.fen.split(" ");
    expect(enPassantField).toBe("-");
    expect(castlingField).not.toContain("K");
    expect(castlingField).toContain("Q");
  });

  it("refuses a right or a target the board does not support", () => {
    const { result } = setup();
    act(() =>
      result.current.setBoard(BOARD_WITHOUT_E5_PAWN.replace("R3K2R", "4K3")),
    );
    act(() => {
      result.current.setCastlingRight("K", true);
      result.current.setEnPassant("e6");
    });
    expect(result.current.castling.K).toBe(false);
    expect(result.current.enPassant).toBe("-");
  });

  it("offers only the target squares the pawns allow, on the side to move's rank", () => {
    const { result } = setup();
    act(() => result.current.setBoard(BOARD_WITH_E5_BLACK_PAWN));
    expect(result.current.enPassantSquares).toEqual(["e6"]);

    act(() => result.current.setBoard(BOARD_WITH_E4_WHITE_PAWN));
    act(() => result.current.setSideToMove("b"));
    expect(result.current.enPassantSquares).toEqual(["e3"]);
  });
});

describe("usePositionStart starts from a given position", () => {
  function startFrom(initialFen: string | undefined) {
    return renderHook((props) => usePositionStart(props), {
      initialProps: { initialFen },
    });
  }

  it("shows all of its parts from the first render", () => {
    const { result } = startFrom(`${BOARD_WITH_E4_WHITE_PAWN} b Kq e3 4 20`);
    expect(result.current.fen).toBe(`${BOARD_WITH_E4_WHITE_PAWN} b Kq e3 0 1`);
  });

  it("drops the rights and the target its board cannot support", () => {
    const { result } = startFrom("4k3/8/8/8/8/8/8/R3K2R w KQkq e6 0 1");
    expect(result.current.fen).toBe("4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1");
  });

  it.each([undefined, "", "hello", "8/8/8 b - - 0 1"])(
    "starts on the empty board, White to move, from %j",
    (initialFen) => {
      const { result } = startFrom(initialFen);
      expect(result.current.fen).toBe("8/8/8/8/8/8/8/8 w - - 0 1");
    },
  );

  it("does not follow a later value, which would undo the player's changes", () => {
    const { result, rerender } = startFrom(
      `${BOARD_WITH_E5_BLACK_PAWN} w - - 0 1`,
    );
    act(() => result.current.setSideToMove("b"));
    rerender({ initialFen: `${BOARD_WITHOUT_E5_PAWN} w - - 0 1` });
    expect(result.current.fen).toBe(`${BOARD_WITH_E5_BLACK_PAWN} b - - 0 1`);
  });
});

describe("usePositionStart reads a pasted FEN", () => {
  it("replaces the board, the side to move, the rights and the target", () => {
    const { result } = setup();
    act(() => {
      result.current.applyFen("  r3k2r/8/8/8/4P3/8/8/R3K2R   b   Kq  e3 4 20 ");
    });
    expect(result.current.fen).toBe("r3k2r/8/8/8/4P3/8/8/R3K2R b Kq e3 0 1");
  });

  it("drops the rights a pasted placement cannot support instead of refusing it", () => {
    const { result } = setup();
    act(() => {
      result.current.applyFen("4k3/8/8/8/8/8/8/R3K2R w KQkq - 0 1");
    });
    expect(result.current.fen).toBe("4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1");
  });

  it("keeps the side to move shown when the pasted FEN has only a placement", () => {
    const { result } = setup();
    act(() => result.current.setSideToMove("b"));
    act(() => {
      result.current.applyFen("4k3/8/8/8/8/8/8/R3K2R");
    });
    expect(result.current.sideToMove).toBe("b");
    expect(result.current.placement).toBe("4k3/8/8/8/8/8/8/R3K2R");
  });

  it("changes nothing and says so for text that is not a placement", () => {
    const { result } = setup();
    act(() => result.current.setBoard(BOARD_WITH_E5_BLACK_PAWN));
    for (const text of [
      "",
      "   ",
      "hello",
      "8/8/8 w - - 0 1",
      "9/8/8/8/8/8/8/8 w",
    ]) {
      let applied: string | null = "not called";
      act(() => {
        applied = result.current.applyFen(text);
      });
      expect(applied).toBeNull();
      expect(result.current.placement).toBe(BOARD_WITH_E5_BLACK_PAWN);
    }
  });
});

describe("usePositionStart says whether the position can start a game", () => {
  it("gives the full FEN as the start of a playable position, with no moves", () => {
    const { result } = setup();
    act(() => {
      result.current.applyFen("4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1");
    });
    expect(result.current.resolution).toEqual({
      ok: true,
      value: { startingFen: "4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1", moves: [] },
    });
    expect(result.current.correctedSideToMove).toBeNull();
  });

  it.each([
    [
      "a board without a black king",
      "8/8/8/8/8/8/8/R3K2R w - - 0 1",
      "positionInvalid",
    ],
    [
      "a position already checkmate",
      "7k/6Q1/6K1/8/8/8/8/8 b - - 0 1",
      "positionAlreadyCheckmate",
    ],
    [
      "a position already stalemate",
      "7k/5Q2/6K1/8/8/8/8/8 b - - 0 1",
      "positionAlreadyStalemate",
    ],
    [
      "kings alone",
      "4k3/8/8/8/8/8/8/4K3 w - - 0 1",
      "positionInsufficientMaterial",
    ],
  ])("refuses %s", (_, fen, error) => {
    const { result } = setup();
    act(() => {
      result.current.applyFen(fen);
    });
    expect(result.current.resolution).toEqual({ ok: false, error });
  });

  it("names the side that must move when the side not to move is in check", () => {
    const { result } = setup();
    // The white rook checks the black king, so it can only be Black's move.
    act(() => {
      result.current.applyFen("4k3/8/8/8/8/8/8/K3R3 w - - 0 1");
    });
    expect(result.current.resolution).toEqual({
      ok: false,
      error: "positionCheckCorrected",
    });
    expect(result.current.correctedSideToMove).toBe("b");

    act(() => result.current.setSideToMove("b"));
    expect(result.current.resolution.ok).toBe(true);
    expect(result.current.correctedSideToMove).toBeNull();
  });
});
