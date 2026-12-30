import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SavedGame } from "../game-history/game-history";

const { push, member, saved } = vi.hoisted(() => ({
  push: vi.fn(),
  member: { is: true },
  saved: { games: null as unknown },
}));
vi.mock("expo-router", () => ({ useRouter: () => ({ push }) }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: "en" },
  }),
}));
vi.mock("../../auth/use-auth", () => ({ useAuth: () => ({}) }));
vi.mock("../../auth/membership", () => ({
  mayHaveUsername: () => member.is,
}));
vi.mock("../../components", () => {
  const Press = ({
    title,
    accessibilityLabel,
    onPress,
    testID,
  }: {
    title?: string;
    accessibilityLabel?: string;
    onPress?: () => void;
    testID?: string;
  }) => (
    <button data-testid={testID} onClick={onPress}>
      {title ?? accessibilityLabel}
    </button>
  );
  return {
    BottomSheet: ({
      visible,
      children,
    }: {
      visible: boolean;
      children?: ReactNode;
    }) => (visible ? <div data-testid="sheet">{children}</div> : null),
    FloatingActionButton: Press,
    ListIcon: () => null,
    ListRow: Press,
    ListSection: ({ children }: { children?: ReactNode }) => (
      <div>{children}</div>
    ),
    SkeletonListRow: () => <i data-testid="skeleton" />,
  };
});
vi.mock("../game-history/SideMark", () => ({ SideMark: () => null }));
vi.mock("../game-history/useSavedGames", () => ({
  useSavedGames: () => ({ games: saved.games }),
}));
vi.mock("./publish-api", () => ({
  canPublishGame: (game: SavedGame) =>
    game.result !== undefined && game.sharedGameId === undefined,
}));

import { PublishGameButton } from "./PublishGameButton";

const game = (over: Partial<SavedGame>): SavedGame => ({
  id: "g",
  createdAt: "2026-01-01T00:00:00.000Z",
  finishedAt: "2026-01-01T00:00:00.000Z",
  playerColor: "white",
  skillLevel: 5,
  moves: ["e4", "e5"],
  ...over,
});
const open = () => fireEvent.click(screen.getByTestId("shared-games-publish"));

beforeEach(() => {
  push.mockReset();
  member.is = true;
});
afterEach(cleanup);

describe("PublishGameButton", () => {
  it("offers the finished games not yet published, and opens the form of the one picked", () => {
    saved.games = [
      game({ id: "done", result: "win" }),
      game({ id: "going" }),
      game({ id: "out", result: "loss", sharedGameId: "s" }),
    ];
    render(<PublishGameButton />);
    open();
    expect(screen.queryByTestId("shared-games-pick-going")).toBeNull();
    expect(screen.queryByTestId("shared-games-pick-out")).toBeNull();

    fireEvent.click(screen.getByTestId("shared-games-pick-done"));
    expect(push).toHaveBeenCalledExactlyOnceWith({
      pathname: "/play/games/publish",
      params: { gameId: "done" },
    });
    expect(screen.queryByTestId("sheet")).toBeNull();
  });

  it("says there is nothing to publish and leads to a new game", () => {
    saved.games = [game({ id: "going" })];
    render(<PublishGameButton />);
    open();
    expect(screen.getByTestId("shared-games-pick-empty")).toBeTruthy();

    fireEvent.click(screen.getByTestId("shared-games-pick-new"));
    expect(push).toHaveBeenCalledExactlyOnceWith("/play/ai-game");
  });

  it("does not say there is nothing before the games are read", () => {
    saved.games = null;
    render(<PublishGameButton />);
    open();
    expect(screen.getByTestId("skeleton")).toBeTruthy();
    expect(screen.queryByTestId("shared-games-pick-empty")).toBeNull();
  });

  it("is not there for a player who may not publish", () => {
    member.is = false;
    saved.games = [game({ result: "win" })];
    render(<PublishGameButton />);
    expect(screen.queryByTestId("shared-games-publish")).toBeNull();
  });
});
