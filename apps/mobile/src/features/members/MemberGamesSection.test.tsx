import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
const push = vi.fn();
vi.mock("expo-router", () => ({ useRouter: () => ({ push }) }));
vi.mock(
  "react-native",
  async () =>
    (await import("../../test-support/react-native-mock")).reactNativeMock,
);
vi.mock("../../components", () => ({
  SectionTitle: ({ children }: { children?: ReactNode }) => <h2>{children}</h2>,
  ListSection: ({
    title,
    children,
  }: {
    title?: string;
    children?: ReactNode;
  }) => <section aria-label={title}>{children}</section>,
  ListRow: ({ onPress, testID }: { onPress?: () => void; testID?: string }) => (
    <button data-testid={testID} onClick={onPress} />
  ),
}));
vi.mock("../shared-games/SharedGameCard", () => ({
  SharedGameCard: ({
    game,
    showAuthor = true,
  }: {
    game: { id: string };
    showAuthor?: boolean;
  }) => (
    <div data-testid="game" data-author={showAuthor}>
      {game.id}
    </div>
  ),
}));

import type { SharedGameSummary } from "../shared-games/shared-games-api";
import type { SharedGamesState } from "../shared-games/use-shared-games";
import { MemberGamesSection } from "./MemberGamesSection";

function loaded(ids: string[], hasMore = false): SharedGamesState {
  const games = ids.map((id): SharedGameSummary => ({
    id,
    title: id,
    description: null,
    createdAt: "2026-12-01T00:00:00.000Z",
    playerColor: "white",
    result: "win",
    engineKind: "stockfish",
    engineElo: 1500,
    moveCount: 20,
    setupPlies: null,
    cleanRate: null,
    openingName: null,
    likeCount: 0,
    liked: false,
    author: { userId: "u1", username: "alice", displayName: null },
    self: false,
    checked: true,
  }));
  return { status: "loaded", games, page: 1, hasMore, more: "idle" };
}

function draw(state: SharedGamesState) {
  return render(
    <MemberGamesSection username="alice" list={{ state, setLike: vi.fn() }} />,
  );
}

afterEach(() => {
  cleanup();
  push.mockReset();
});

describe("MemberGamesSection", () => {
  it("lists three games or fewer without their author and without See all", () => {
    draw(loaded(["a", "b", "c"]));
    const rows = screen.getAllByTestId("game");
    expect(rows.map((r) => r.textContent)).toEqual(["a", "b", "c"]);
    expect(rows.every((r) => r.dataset.author === "false")).toBe(true);
    expect(screen.queryByTestId("member-profile-games-all")).toBeNull();
  });

  it("lists the first three of more, and See all opens the member's games", () => {
    draw(loaded(["a", "b", "c", "d"]));
    expect(screen.getAllByTestId("game")).toHaveLength(3);
    fireEvent.click(screen.getByTestId("member-profile-games-all"));
    expect(push).toHaveBeenCalledWith({
      pathname: "/members/[username]/games",
      params: { username: "alice" },
    });
  });

  it("offers See all when the server has more than the page it sent", () => {
    draw(loaded(["a", "b"], true));
    expect(screen.getByTestId("member-profile-games-all")).not.toBeNull();
  });

  it("draws nothing for no games, while they load, or when they failed", () => {
    for (const state of [
      loaded([]),
      { status: "loading" },
      { status: "failed" },
    ] satisfies SharedGamesState[]) {
      expect(draw(state).container.childElementCount).toBe(0);
      cleanup();
    }
  });
});
