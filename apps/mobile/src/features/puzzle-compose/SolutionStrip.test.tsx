import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PositionDraftSolutionMove } from "@blindfold-chess/features/position-draft";

import { SolutionStrip, numberedSolutionMoves } from "./SolutionStrip";

vi.mock("react-native", async () => ({
  ...(await import("../../test-support/react-native-mock")).reactNativeMock,
  ScrollView: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@react-native-vector-icons/ionicons", () => ({ default: () => null }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("../../components/Button", () => ({
  Button: ({
    title,
    onPress,
    testID,
  }: {
    title: string;
    onPress: () => void;
    testID?: string;
  }) => (
    <button data-testid={testID} onClick={onPress}>
      {title}
    </button>
  ),
}));
vi.mock("../../layout/use-font-scale", () => ({ useFontScale: () => 1 }));
vi.mock("../../lib/live-region", () => ({ useLiveRegion: () => ({}) }));
vi.mock("../../theme", () => ({
  borderRadius: {},
  fontSize: {},
  fontWeight: {},
  spacing: {},
  touchTarget: { actionSize: 44 },
  useTheme: () => ({ colors: {} }),
}));

const WHITE_FIRST = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const BLACK_FIRST =
  "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";

const moves = (...sans: string[]): PositionDraftSolutionMove[] =>
  sans.map((san) => ({ san, note: "" }));

function draw(fen: string, solution: PositionDraftSolutionMove[]) {
  const onTakeBack = vi.fn();
  const onOpenNotes = vi.fn();
  render(
    <SolutionStrip
      fen={fen}
      solution={solution}
      onTakeBack={onTakeBack}
      onOpenNotes={onOpenNotes}
    />,
  );
  return { onTakeBack, onOpenNotes };
}

const text = (testId: string) => screen.getByTestId(testId).textContent;

afterEach(cleanup);

describe("SolutionStrip", () => {
  it("numbers a line that White starts", () => {
    draw(WHITE_FIRST, moves("e4", "e5", "Nf3"));
    expect(text("solution-moves")).toBe("1. e4 e5 2. Nf3");
    expect(text("solution-count")).toBe("3 / 20");
  });

  it("numbers a line that Black starts", () => {
    draw(BLACK_FIRST, moves("e5", "Nf3", "Nc6"));
    expect(text("solution-moves")).toBe("1... e5 2. Nf3 Nc6");
  });

  it("goes on from the position's own move number", () => {
    const fen = BLACK_FIRST.replace(/1$/, "23");
    expect(numberedSolutionMoves(fen, moves("e5", "Nf3", "Nc6"))).toEqual([
      "23... e5",
      "24. Nf3",
      "24... Nc6",
    ]);
  });

  it("says how to begin, with nothing to take back, while it is empty", () => {
    draw(WHITE_FIRST, []);
    expect(screen.getByText("puzzleCompose.solution.empty")).toBeTruthy();
    expect(screen.queryByTestId("solution-take-back")).toBeNull();
    expect(screen.queryByTestId("solution-notes")).toBeNull();
  });

  it("says nothing more while another move can follow", () => {
    draw(WHITE_FIRST, moves("e4"));
    expect(screen.queryByTestId("solution-caption")).toBeNull();
  });

  it("says that the line ends in checkmate", () => {
    draw(WHITE_FIRST, moves("f3", "e5", "g4", "Qh4#"));
    expect(text("solution-caption")).toBe(
      "puzzleCompose.solution.end.checkmate",
    );
  });

  it("says that no legal move is left", () => {
    draw("7k/8/5K2/8/8/8/8/6Q1 w - - 0 1", moves("Qg6"));
    expect(text("solution-caption")).toBe("puzzleCompose.solution.end.noMoves");
  });

  it("says that the line holds as many moves as it may", () => {
    const shuffle = ["Nf3", "Nf6", "Ng1", "Ng8"];
    draw(
      WHITE_FIRST,
      moves(...Array.from({ length: 20 }, (_, i) => shuffle[i % 4])),
    );
    expect(text("solution-count")).toBe("20 / 20");
    expect(text("solution-caption")).toBe("puzzleCompose.solution.end.full");
  });

  it("says that a line with an illegal move cannot be played", () => {
    draw(WHITE_FIRST, moves("e4", "Qh4"));
    expect(text("solution-caption")).toBe(
      "positionCompose.errors.solutionInvalid",
    );
  });

  it("takes back a move and opens the notes", () => {
    const { onTakeBack, onOpenNotes } = draw(WHITE_FIRST, moves("e4"));
    fireEvent.click(
      screen.getByRole("button", { name: "puzzleCompose.solution.takeBack" }),
    );
    expect(onTakeBack).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByTestId("solution-notes"));
    expect(onOpenNotes).toHaveBeenCalledOnce();
  });
});
