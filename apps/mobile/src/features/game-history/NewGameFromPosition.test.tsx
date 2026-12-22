import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const push = vi.fn();
vi.mock("expo-router", () => ({ useRouter: () => ({ push }) }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("../../components", () => ({
  ListSection: ({ children }: { children?: ReactNode }) => (
    <div>{children}</div>
  ),
  ListRow: ({
    title,
    testID,
    onPress,
  }: {
    title: string;
    testID?: string;
    onPress?: () => void;
  }) => (
    <button data-testid={testID} onClick={onPress}>
      {title}
    </button>
  ),
  ListIcon: () => null,
}));

import { NewGameFromPosition } from "./NewGameFromPosition";

const ROW = "new-game-from-position";
const game = {
  moves: ["f3", "e5", "g4", "Qh4#"],
  playerColor: "black",
} as const;

afterEach(cleanup);

describe("NewGameFromPosition", () => {
  it("opens the setup screen on the position shown, on the game's side", () => {
    render(<NewGameFromPosition game={game} ply={3} />);
    fireEvent.click(screen.getByTestId(ROW));
    expect(push).toHaveBeenCalledWith({
      pathname: "/play/ai-game",
      params: { moves: '["f3","e5","g4"]', color: "black" },
    });
  });

  it("is not drawn at the start, nor where the game is over", () => {
    const { rerender } = render(<NewGameFromPosition game={game} ply={0} />);
    expect(screen.queryByTestId(ROW)).toBeNull();
    rerender(<NewGameFromPosition game={game} ply={4} />);
    expect(screen.queryByTestId(ROW)).toBeNull();
  });
});
