import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SavedGame } from "./game-history";

const { push, navigate, saved } = vi.hoisted(() => ({
  push: vi.fn(),
  navigate: vi.fn(),
  saved: { games: null as unknown },
}));
vi.mock("react-native", async () => ({
  ...(await import("../../test-support/react-native-mock")).reactNativeMock,
}));
vi.mock("expo-router", () => ({ useRouter: () => ({ push, navigate }) }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) =>
      values ? `${key} ${JSON.stringify(values)}` : key,
  }),
}));
vi.mock("@blindfold-chess/icons", () => ({ ChessPieceIcon: () => null }));
vi.mock("../../theme", () => ({
  useTheme: () => ({ colors: {} }),
  fontSize: {},
  fontWeight: {},
  spacing: {},
  touchTarget: {},
}));
vi.mock("../../components", () => ({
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
  Card: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  SkeletonBlock: () => null,
  SkeletonText: () => null,
}));
vi.mock("./SideMark", () => ({
  SideMark: ({ side }: { side: string }) => <i data-testid={`side-${side}`} />,
}));
vi.mock("./game-history", () => ({
  isInProgress: (game: SavedGame) => game.result === undefined,
}));
vi.mock("./useSavedGames", () => ({
  useSavedGames: () => ({ games: saved.games, reload: vi.fn() }),
}));

import { VsAiCard } from "./VsAiCard";

const game = (over: Partial<SavedGame>): SavedGame => ({
  id: "g",
  finishedAt: "2026-12-20T00:00:00.000Z",
  playerColor: "white",
  skillLevel: 5,
  moves: ["e4", "e5", "Nf3"],
  ...over,
});

const show = (games: SavedGame[] | null) => {
  saved.games = games;
  render(<VsAiCard edgeToEdge />);
};
const press = (testID: string) => fireEvent.click(screen.getByTestId(testID));

beforeEach(() => push.mockReset());
afterEach(cleanup);

describe("VsAiCard", () => {
  it("resumes the latest game in progress, past a finished one", () => {
    show([
      game({ id: "done", result: "win" }),
      game({ id: "latest", playerColor: "black", skillLevel: 8 }),
      game({ id: "older" }),
    ]);
    expect(
      screen.getByText('home.vsAi.detail {"level":8,"moves":2}'),
    ).toBeTruthy();
    expect(screen.getByTestId("side-black")).toBeTruthy();
    press("home-resume-game");
    expect(push).toHaveBeenCalledExactlyOnceWith({
      pathname: "/play/ai-game/session",
      params: { resume: "latest" },
    });
  });

  it("starts a new game beside the one in progress", () => {
    show([game({})]);
    press("home-new-game");
    expect(push).toHaveBeenCalledExactlyOnceWith("/play/ai-game");
  });

  it.each([
    ["there are no games", []],
    ["every game is finished", [game({ result: "loss" })]],
  ])("offers a start and nothing to resume when %s", (_, games) => {
    show(games);
    expect(screen.queryByTestId("home-resume-game")).toBeNull();
    press("home-start-game");
    expect(push).toHaveBeenCalledExactlyOnceWith("/play/ai-game");
  });

  it("holds its room until the games are read, offering neither", () => {
    show(null);
    expect(screen.getByTestId("home-vs-ai-skeleton")).toBeTruthy();
    expect(screen.queryByTestId("home-resume-game")).toBeNull();
    expect(screen.queryByTestId("home-start-game")).toBeNull();
  });

  it("opens the play tab on the player's own games", () => {
    show([]);
    press("home-all-games");
    expect(navigate).toHaveBeenCalledExactlyOnceWith("/play?side=mine");
    expect(push).not.toHaveBeenCalled();
  });
});
