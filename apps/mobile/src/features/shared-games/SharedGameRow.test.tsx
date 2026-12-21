import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { SharedGameSummary } from "./shared-games-api";

vi.mock("react-native", () => ({
  View: ({ children, testID }: { children?: ReactNode; testID?: string }) => (
    <div data-testid={testID}>{children}</div>
  ),
  Text: ({ children, testID }: { children?: ReactNode; testID?: string }) => (
    <span data-testid={testID}>{children}</span>
  ),
  Pressable: ({
    children,
    testID,
    accessibilityLabel,
    onPress,
  }: {
    children?: ReactNode;
    testID?: string;
    accessibilityLabel?: string;
    onPress?: () => void;
  }) => (
    <button
      data-testid={testID}
      aria-label={accessibilityLabel}
      onClick={onPress}
    >
      {children}
    </button>
  ),
  StyleSheet: { create: (styles: unknown) => styles },
  Platform: { OS: "ios" },
}));
// The row names the engine through the API module, whose client would load
// Supabase and the browser-opening module.
vi.mock("../../auth/supabase-client", () => ({
  backendConfig: null,
  supabase: null,
}));
vi.mock("../../lib/web-pages", () => ({ WEB_ORIGIN: "https://example.com" }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) =>
      values ? `${key} ${JSON.stringify(values)}` : key,
  }),
}));
const push = vi.fn();
vi.mock("expo-router", () => ({ useRouter: () => ({ push }) }));
vi.mock("../../theme", () => ({
  useTheme: () => ({ colors: {} }),
  borderRadius: {},
  fontSize: {},
  fontWeight: {},
  spacing: {},
  touchTarget: {},
}));
vi.mock("../../components", () => ({
  SkeletonBlock: () => null,
  SkeletonText: () => null,
}));
vi.mock("../../components/MemberAvatar", () => ({ MemberAvatar: () => null }));
vi.mock("../game-history/SideMark", () => ({ SideMark: () => null }));
vi.mock("../members/MemberLink", () => ({
  MemberLink: ({
    children,
    username,
  }: {
    children?: ReactNode;
    username: string | null;
  }) => <div data-username={username ?? ""}>{children}</div>,
}));
vi.mock("@expo/vector-icons/Ionicons", () => ({
  default: ({ name }: { name: string }) => <i data-icon={name} />,
}));

import { SharedGameRow } from "./SharedGameRow";

const others: SharedGameSummary = {
  id: "g1",
  title: "Queen sac",
  description: "Visit https://example.com for more",
  createdAt: "2026-12-01T00:00:00.000Z",
  playerColor: "black",
  result: "draw",
  engineKind: "maia",
  engineElo: 1612.4,
  moveCount: 41,
  setupPlies: null,
  cleanRate: 80,
  openingName: "Sicilian Defense",
  likeCount: 2,
  liked: true,
  author: { userId: "u2", username: "alice", displayName: "Alice" },
  self: false,
  checked: true,
};
const own: SharedGameSummary = {
  ...others,
  id: "g2",
  author: null,
  self: true,
  checked: false,
};

afterEach(() => {
  cleanup();
  push.mockReset();
});

describe("SharedGameRow", () => {
  it("opens Report and Block on another member's game, the report naming the game", () => {
    const onActions = vi.fn();
    render(
      <SharedGameRow
        game={others}
        selfAvatarUrl={null}
        onActions={onActions}
      />,
    );

    fireEvent.click(screen.getByTestId("shared-game-g1-actions"));
    expect(onActions).toHaveBeenCalledWith({
      userId: "u2",
      name: "Alice",
      reportTarget: { targetType: "game", targetId: "g1" },
    });
  });

  it("names the opponent by engine and rounded Elo, never by a level", () => {
    render(
      <SharedGameRow game={others} selfAvatarUrl={null} onActions={vi.fn()} />,
    );

    const facts = screen.getByTestId("shared-game-g1-open").textContent ?? "";
    expect(facts).toContain("sharedGames.list.opponent");
    expect(facts).toMatch(/Maia.*1612/);
    expect(facts).not.toContain("1612.4");
    expect(facts).not.toContain("level");
    expect(facts).toContain('"moves":21');
  });

  it("counts the moves played in the game, not those set up before it", () => {
    render(
      <SharedGameRow
        game={{ ...others, moveCount: 13, setupPlies: 6 }}
        onActions={vi.fn()}
      />,
    );
    expect(screen.getByTestId("shared-game-g1-open").textContent).toContain(
      '"moves":4',
    );
  });

  it("without its author keeps Report and Block, and says a game is in review", () => {
    const onActions = vi.fn();
    render(
      <SharedGameRow game={others} onActions={onActions} showAuthor={false} />,
    );
    expect(screen.queryByText("Alice")).toBeNull();
    fireEvent.click(screen.getByTestId("shared-game-g1-actions"));
    expect(onActions).toHaveBeenCalledWith(
      expect.objectContaining({
        reportTarget: { targetType: "game", targetId: "g1" },
      }),
    );
    cleanup();

    render(<SharedGameRow game={own} onActions={vi.fn()} showAuthor={false} />);
    expect(screen.queryByText("leaderboard.you")).toBeNull();
    expect(screen.getByTestId("shared-game-g2-in-review")).not.toBeNull();
  });

  it("draws the description as plain text, exactly as written", () => {
    render(
      <SharedGameRow game={others} selfAvatarUrl={null} onActions={vi.fn()} />,
    );
    expect(screen.getByText("Visit https://example.com for more").tagName).toBe(
      "SPAN",
    );
  });

  it("has no ⋯ on the viewer's own game, and says it is in review until checked", () => {
    render(
      <SharedGameRow game={own} selfAvatarUrl={null} onActions={vi.fn()} />,
    );

    expect(screen.queryByTestId("shared-game-g2-actions")).toBeNull();
    expect(screen.getByTestId("shared-game-g2-in-review")).not.toBeNull();
    cleanup();

    render(
      <SharedGameRow
        game={{ ...own, checked: true }}
        selfAvatarUrl={null}
        onActions={vi.fn()}
      />,
    );
    expect(screen.queryByTestId("shared-game-g2-in-review")).toBeNull();
  });

  it("shows the comments' count the server sends, and none from a server that sends none", () => {
    render(
      <SharedGameRow
        game={{ ...others, commentCount: 7 }}
        selfAvatarUrl={null}
        onActions={vi.fn()}
      />,
    );
    expect(screen.getByTestId("shared-game-g1-comments").textContent).toBe("7");
    expect(
      screen.getByTestId("shared-game-g1-open").getAttribute("aria-label"),
    ).toContain('sharedGames.list.comments {"count":7}');
    cleanup();

    render(
      <SharedGameRow game={others} selfAvatarUrl={null} onActions={vi.fn()} />,
    );
    expect(screen.queryByTestId("shared-game-g1-comments")).toBeNull();
    expect(
      screen.getByTestId("shared-game-g1-open").getAttribute("aria-label"),
    ).not.toContain("sharedGames.list.comments");
  });

  it("opens the game's page", () => {
    render(
      <SharedGameRow game={others} selfAvatarUrl={null} onActions={vi.fn()} />,
    );
    fireEvent.click(screen.getByTestId("shared-game-g1-open"));
    expect(push).toHaveBeenCalledWith({
      pathname: "/play/shared/[id]",
      params: { id: "g1" },
    });
  });
});
