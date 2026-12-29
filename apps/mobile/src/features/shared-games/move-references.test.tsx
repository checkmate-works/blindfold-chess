import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

vi.mock("react-native", async () => {
  const { reactNativeMock } =
    await import("../../test-support/react-native-mock");
  return {
    ...reactNativeMock,
    // A nested text with a press is a link in the sentence around it.
    Text: ({
      children,
      testID,
      onPress,
    }: {
      children?: ReactNode;
      testID?: string;
      onPress?: () => void;
    }) =>
      onPress ? (
        <a href="#moves" onClick={onPress}>
          {children}
        </a>
      ) : (
        <span data-testid={testID}>{children}</span>
      ),
  };
});
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@react-native-vector-icons/ionicons", () => ({ default: () => null }));
vi.mock("../../layout", () => ({ useFontScale: () => 1 }));
vi.mock("../../theme", () => ({
  useTheme: () => ({ colors: {} }),
  borderRadius: {},
  controlSize: { sm: {} },
  fontSize: {},
  fontWeight: {},
  monoFont: "mono",
  spacing: { lg: 24 },
  touchTarget: {},
}));
vi.mock("../../lib/game-preferences", () => ({
  GamePreferencesOverride: ({ children }: { children?: ReactNode }) => children,
}));
vi.mock("../../components/BottomSheet", () => ({
  BottomSheet: ({
    visible,
    title,
    children,
  }: {
    visible: boolean;
    title?: string;
    children?: ReactNode;
  }) =>
    visible ? (
      <div>
        <h2>{title}</h2>
        {children}
      </div>
    ) : null,
  useSheetWidth: () => 390,
}));
vi.mock("../ai-game/components/ChessBoard", () => ({
  useChessBoardSize: (max: number) => max,
}));
// The board reduced to what it was asked to show.
vi.mock("../ai-game/components", async () => ({
  MoveHistory: (await import("../ai-game/components/MoveHistory")).MoveHistory,
  ChessBoard: ({ fen, flipped }: { fen: string; flipped: boolean }) => (
    <div data-testid="board" data-fen={fen} data-flipped={String(flipped)} />
  ),
}));

import {
  getFenAfterMoves,
  getStartingFen,
} from "@blindfold-chess/features/chess-core";

import { GameCommentBody } from "./GameCommentBody";
import {
  MoveReferenceSheet,
  type OpenedMoveReference,
} from "./MoveReferenceSheet";

// 1. e4 e5 2. Nf3 Nc6 3. Bb5
const MOVES = ["e4", "e5", "Nf3", "Nc6", "Bb5"];

function Comment({
  text,
  flipped = false,
}: {
  text: string;
  flipped?: boolean;
}) {
  const [opened, setOpened] = useState<OpenedMoveReference | null>(null);
  return (
    <>
      <GameCommentBody
        text={text}
        moves={MOVES}
        onOpenReference={(reference) => setOpened({ reference, flipped })}
        testID="body"
      />
      <MoveReferenceSheet
        opened={opened}
        playerColor="white"
        onClose={() => setOpened(null)}
      />
    </>
  );
}

const fenAfter = (...line: string[]) =>
  getFenAfterMoves(getStartingFen(), [...MOVES.slice(0, 4), ...line]);
const board = () => screen.getByTestId("board").dataset;

afterEach(cleanup);

describe("moves in a comment on a published game", () => {
  it("keeps the comment as written and makes only its legal moves tappable", () => {
    const text = "Better was 3. Bc4 Bc5, not 3. Qh8.\nSee example.com/a/3.Bc4";
    render(<Comment text={text} />);
    expect(screen.getByTestId("body").textContent).toBe(text);
    expect(screen.getAllByRole("link").map((l) => l.textContent)).toEqual([
      "3. Bc4 Bc5",
    ]);
  });

  it("plays the line from the game's position, opening on its first move", () => {
    render(<Comment text={"3. Bc4\nBc5 4. O-O"} flipped />);
    expect(screen.queryByTestId("board")).toBeNull();
    fireEvent.click(screen.getByRole("link"));

    expect(screen.getByRole("heading").textContent).toBe("3. Bc4 Bc5 4. O-O");
    expect(board().fen).toBe(fenAfter("Bc4"));
    expect(board().flipped).toBe("true");

    fireEvent.click(screen.getByTestId("recall-nav-next"));
    expect(board().fen).toBe(fenAfter("Bc4", "Bc5"));
    fireEvent.click(screen.getByTestId("recall-nav-start"));
    expect(board().fen).toBe(fenAfter());
    fireEvent.click(screen.getByRole("button", { name: "O-O" }));
    expect(board().fen).toBe(fenAfter("Bc4", "Bc5", "O-O"));
  });

  it("opens another line on that line's own first move", () => {
    render(<Comment text="3. Bc4 Bc5 or 3. d4 exd4" />);
    const [first, second] = screen.getAllByRole("link");
    fireEvent.click(first);
    fireEvent.click(screen.getByTestId("recall-nav-end"));
    fireEvent.click(second);
    expect(board().fen).toBe(fenAfter("d4"));
  });
});
