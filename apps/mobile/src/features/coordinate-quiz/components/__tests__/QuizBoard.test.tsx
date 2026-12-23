import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { QuizBoard } from "../QuizBoard";

vi.mock(
  "react-native",
  async () =>
    (await import("../../../../test-support/react-native-mock"))
      .reactNativeMock,
);
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@blindfold-chess/icons", () => ({
  ChessPieceIcon: ({ type, color }: { type: string; color: string }) => (
    <svg data-piece={`${color}${type}`} />
  ),
}));
vi.mock("../../../../components", () => ({
  BoardCountdown: () => null,
  TurnIndicator: () => null,
}));
vi.mock("../../../../layout", () => ({
  useContentWidth: () => 390,
  useBoardSizeLimit: (max: number) => max,
}));
vi.mock("../../../../lib/game-preferences", () => ({
  useGamePreferences: () => ({ preferences: { boardTheme: "monotone" } }),
}));
vi.mock("../../../../theme", () => ({
  useTheme: () => ({ colors: {}, chessColors: {} }),
  borderRadius: {},
  touchTarget: { minSize: 44 },
}));

afterEach(cleanup);

const WHITE_QUESTION = { targetSquare: "e4", orientation: "white" } as const;
const BLACK_QUESTION = { targetSquare: "e4", orientation: "black" } as const;

/** The piece drawn on a square, as "wk" / "bp", or null for an empty square. */
function pieceOn(square: string): string | null {
  return (
    screen
      .queryByTestId(`starting-piece-${square}`)
      ?.querySelector("[data-piece]")
      ?.getAttribute("data-piece") ?? null
  );
}

/** Squares in the order the board draws them: left to right, top row first. */
function drawnSquares(): (string | null)[] {
  return screen
    .getAllByRole("button")
    .map((button) => button.getAttribute("aria-label"));
}

function renderBoard(overrides: Partial<Parameters<typeof QuizBoard>[0]> = {}) {
  return render(
    <QuizBoard
      question={WHITE_QUESTION}
      answeredSquare={null}
      answerCorrect={false}
      onSquarePress={() => {}}
      {...overrides}
    />,
  );
}

describe("QuizBoard starting position", () => {
  it("draws the 32 starting pieces on their squares when asked", () => {
    const { container } = renderBoard({ showStartingPosition: true });

    expect(container.querySelectorAll("[data-piece]")).toHaveLength(32);
    expect(pieceOn("e1")).toBe("wk");
    expect(pieceOn("d8")).toBe("bq");
    expect(pieceOn("a2")).toBe("wp");
    expect(pieceOn("e4")).toBeNull();
  });

  it("keeps every piece on its own square when the board is turned to Black", () => {
    renderBoard({ question: BLACK_QUESTION, showStartingPosition: true });

    // Turned to Black, h1 is the top-left corner and White's pieces fill the
    // top two rows, the king left of the queen.
    expect(drawnSquares().slice(0, 8)).toEqual([
      "h1",
      "g1",
      "f1",
      "e1",
      "d1",
      "c1",
      "b1",
      "a1",
    ]);
    expect(pieceOn("h1")).toBe("wr");
    expect(pieceOn("e1")).toBe("wk");
    expect(pieceOn("d1")).toBe("wq");
    expect(pieceOn("e8")).toBe("bk");
    expect(pieceOn("h7")).toBe("bp");
  });

  it("still answers a press on a square that holds a piece", () => {
    const onSquarePress = vi.fn();
    renderBoard({ showStartingPosition: true, onSquarePress });

    // The piece takes no touches, so the press lands on the square under it.
    expect(
      screen
        .getByTestId("starting-piece-e1")
        .getAttribute("data-pointer-events"),
    ).toBe("none");
    fireEvent.click(screen.getByRole("button", { name: "e1" }));

    expect(onSquarePress).toHaveBeenCalledWith("e1");
  });

  it("keeps the pieces while the answer is highlighted, with the target's name gone", () => {
    renderBoard({
      showStartingPosition: true,
      answeredSquare: "e2",
      answerCorrect: false,
    });

    expect(pieceOn("e2")).toBe("wp");
    expect(screen.queryByText("e4")).toBeNull();
  });

  it("draws the target's name after the squares, so it stands over the pieces", () => {
    renderBoard({ showStartingPosition: true });

    const lastSquare = screen.getByRole("button", { name: "h1" });
    const target = screen.getByText("e4");
    expect(
      lastSquare.compareDocumentPosition(target) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});

// With the starting position on the board, the 32 squares of ranks 1, 2, 7
// and 8 can be answered from piece memory, so a ranked run never draws it.
describe("QuizBoard in the timed challenge", () => {
  it("draws an empty board when the starting position is not asked for", () => {
    const { container } = renderBoard();

    expect(screen.getAllByRole("button")).toHaveLength(64);
    expect(container.querySelectorAll("[data-piece]")).toHaveLength(0);
  });

  it("is never asked for the starting position by the challenge session", () => {
    // Vitest runs from the app's root (apps/mobile).
    const session = readFileSync(
      resolve("src/app/(session)/practice/coordinate-quiz/session.tsx"),
      "utf8",
    );

    expect(session).toContain("<QuizBoard");
    expect(session).not.toMatch(
      /showStartingPosition|useTrainingBoardSettings/,
    );
  });
});
