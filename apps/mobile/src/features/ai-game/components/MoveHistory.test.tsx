import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AlgebraicNotation } from "@blindfold-chess/types";

vi.mock(
  "react-native",
  async () =>
    (await import("../../../test-support/react-native-mock")).reactNativeMock,
);
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("../../../layout", () => ({ useFontScale: () => 1 }));
vi.mock("../../../theme", () => ({
  useTheme: () => ({ colors: {} }),
  borderRadius: {},
  fontSize: {},
  fontWeight: {},
  spacing: {},
  monoFont: "mono",
  touchTarget: {},
}));
vi.mock("@react-native-vector-icons/ionicons", () => ({
  default: ({ name, color }: { name: string; color: string }) => (
    <i data-icon={name} data-color={color} />
  ),
}));

import { MoveHistory, type MoveMark } from "./MoveHistory";

const moves = ["e4", "e5", "Nf3"] as AlgebraicNotation[];
const commented: MoveMark = {
  icon: "chatbubble-outline",
  color: "grey",
  label: "has comments",
};

afterEach(cleanup);

describe("MoveHistory", () => {
  it("draws the mark after a marked move and reads the move out with what the mark means", () => {
    render(
      <MoveHistory
        moves={moves}
        onMovePress={() => {}}
        moveMark={(index) => (index === 1 ? commented : undefined)}
      />,
    );

    const mark = screen.getByTestId("move-history-mark-1");
    expect(mark.querySelector("i")?.getAttribute("data-icon")).toBe(
      "chatbubble-outline",
    );
    expect(mark.getAttribute("aria-hidden")).toBe("true");
    expect(screen.getByLabelText("e5, has comments")).toBeTruthy();
    expect(screen.queryByTestId("move-history-mark-0")).toBeNull();
  });

  it("keeps the mark apart from the aid dot, so a move can carry both", () => {
    render(
      <MoveHistory
        moves={moves}
        onMovePress={() => {}}
        markColor={(index) => (index === 1 ? "red" : undefined)}
        moveMark={(index) => (index === 1 ? commented : undefined)}
      />,
    );

    expect(screen.getByTestId("move-history-mark-1")).toBeTruthy();
    expect(screen.getByLabelText("e5, has comments")).toBeTruthy();
  });

  it("labels a marked move that is not a button too", () => {
    render(
      <MoveHistory
        moves={moves}
        moveMark={(index) => (index === 2 ? commented : undefined)}
      />,
    );

    expect(screen.getByLabelText("Nf3, has comments")).toBeTruthy();
  });

  it("draws no mark without the prop", () => {
    render(<MoveHistory moves={moves} onMovePress={() => {}} />);

    expect(screen.queryByTestId(/move-history-mark-/)).toBeNull();
  });
});
