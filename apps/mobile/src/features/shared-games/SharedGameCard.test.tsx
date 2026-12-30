import type { ReactNode } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { SharedGameSummary } from "./shared-games-api";

vi.mock("react-native", async () => ({
  ...(await import("../../test-support/react-native-mock")).reactNativeMock,
  Platform: { OS: "ios" },
  Alert: { alert: vi.fn() },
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
  withAlpha: (color: string) => color,
}));
vi.mock("../../components/MemberAvatar", () => ({ MemberAvatar: () => null }));
vi.mock("../../auth/use-auth", () => ({
  useAuth: () => ({ account: { username: "viewer", avatarUrl: null } }),
}));
const board = vi.hoisted(() => vi.fn());
vi.mock("../feed/ActivityThumbnail", () => ({
  PositionThumbnail: (props: object) => {
    board(props);
    return <i data-testid="board" />;
  },
}));
vi.mock("../feed/FeedRowSkeleton", () => ({ FeedRowSkeleton: () => null }));
vi.mock("@blindfold-chess/icons", () => ({ ChessPieceIcon: () => null }));
const setContentLike = vi.hoisted(() => vi.fn());
vi.mock("../likes/likes-api", () => ({ setContentLike }));
vi.mock("../members/MemberLink", () => ({
  MemberLink: ({
    children,
    username,
  }: {
    children?: ReactNode;
    username: string | null;
  }) => <div data-username={username ?? ""}>{children}</div>,
}));
vi.mock("@react-native-vector-icons/ionicons", () => ({
  default: ({ name }: { name: string }) => <i data-icon={name} />,
}));

import { SharedGameCard } from "./SharedGameCard";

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

const setLike = vi.fn();

afterEach(() => {
  cleanup();
  push.mockReset();
  board.mockReset();
  setLike.mockReset();
  setContentLike.mockReset();
});

describe("SharedGameCard", () => {
  it("draws the starting position as the game was played, turned to the side to move", () => {
    render(
      <SharedGameCard
        setLike={setLike}
        game={{
          ...others,
          startingFen: "4k3/8/8/8/8/8/8/4K3 b - - 0 1",
          playSettings: {
            boardVisibility: "never",
            showOwnPieces: true,
            showOpponentPieces: true,
            pieceShapeMode: "normal",
            pieceColors: "normal",
          },
        }}
      />,
    );
    expect(board).toHaveBeenCalledWith(
      expect.objectContaining({
        fen: "4k3/8/8/8/8/8/8/4K3 b - - 0 1",
        flipped: true,
        display: expect.objectContaining({ ownColor: "b" }),
      }),
    );
  });

  it("draws the standard position for null, and no board when the server sent none", () => {
    render(
      <SharedGameCard
        setLike={setLike}
        game={{ ...others, startingFen: null }}
      />,
    );
    expect(board).toHaveBeenCalledWith(
      expect.objectContaining({
        fen: expect.stringMatching(/^rnbqkbnr\/pppppppp\//),
        flipped: false,
        display: null,
      }),
    );
    cleanup();

    render(<SharedGameCard setLike={setLike} game={others} />);
    expect(screen.queryByTestId("board")).toBeNull();
  });

  it("names the side and the opening with its ECO code", () => {
    render(
      <SharedGameCard
        setLike={setLike}
        game={{ ...others, openingEcoCode: "B20" }}
      />,
    );
    expect(screen.getByText("gameHistory.side.black")).not.toBeNull();
    expect(screen.getByText("B20 Sicilian Defense")).not.toBeNull();
  });

  it("likes the game from its heart, without opening it", async () => {
    setContentLike.mockResolvedValue({ liked: false, likeCount: 1 });
    render(<SharedGameCard setLike={setLike} game={others} />);
    await act(async () =>
      fireEvent.click(screen.getByTestId("shared-game-g1-like")),
    );
    expect(setContentLike).toHaveBeenCalledWith(
      { kind: "sharedGame", id: "g1" },
      false,
    );
    expect(setLike).toHaveBeenLastCalledWith("g1", false, 1);
    expect(push).not.toHaveBeenCalled();
  });

  it("says a game is in review on a card without its author too", () => {
    render(<SharedGameCard setLike={setLike} game={own} showAuthor={false} />);
    expect(screen.queryByText("viewer")).toBeNull();
    expect(screen.getByText(/inReview/)).not.toBeNull();
  });

  it("draws the description as plain text, exactly as written", () => {
    render(<SharedGameCard setLike={setLike} game={others} />);
    expect(screen.getByText("Visit https://example.com for more").tagName).toBe(
      "SPAN",
    );
  });

  it("says the viewer's own game is in review until checked", () => {
    render(<SharedGameCard setLike={setLike} game={own} />);

    expect(screen.getByText(/inReview/)).not.toBeNull();
    cleanup();

    render(
      <SharedGameCard setLike={setLike} game={{ ...own, checked: true }} />,
    );
    expect(screen.queryByText(/inReview/)).toBeNull();
  });

  it("shows the comments' count the server sends, and none from a server that sends none", () => {
    render(
      <SharedGameCard
        setLike={setLike}
        game={{ ...others, commentCount: 7 }}
      />,
    );
    expect(screen.getByTestId("shared-game-g1-comments").textContent).toBe("7");
    expect(
      screen.getByTestId("shared-game-g1-comments").getAttribute("aria-label"),
    ).toBe('sharedGames.list.comments {"count":7}');
    cleanup();

    render(<SharedGameCard setLike={setLike} game={others} />);
    expect(screen.queryByTestId("shared-game-g1-comments")).toBeNull();
  });

  it("opens the game's page", () => {
    render(<SharedGameCard setLike={setLike} game={others} />);
    fireEvent.click(screen.getByTestId("shared-game-g1-open"));
    expect(push).toHaveBeenCalledWith({
      pathname: "/play/shared/[id]",
      params: { id: "g1" },
    });
  });
});
