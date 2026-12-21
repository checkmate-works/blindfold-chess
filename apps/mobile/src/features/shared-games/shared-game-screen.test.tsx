import { useEffect, type ReactNode } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({
  back: vi.fn(),
  canGoBack: () => true,
  replace: vi.fn(),
  push: vi.fn(),
}));

// `back()` changes nothing by itself, as expo-router only queues it: the
// page keeps the focus until the test unmounts it.
vi.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useFocusEffect: (effect: () => void | (() => void)) =>
    useEffect(effect, [effect]),
  useLocalSearchParams: () => ({ id: "g1" }),
  useRouter: () => router,
}));
vi.mock("react-native", () => ({
  ActivityIndicator: () => null,
  Pressable: () => null,
  Share: {},
  StyleSheet: { create: (styles: unknown) => styles },
  Text: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
  View: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: () => null }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: "en" },
  }),
}));
vi.mock("../../theme", () => ({
  useTheme: () => ({ colors: {} }),
  borderRadius: {},
  fontSize: {},
  fontWeight: {},
  spacing: {},
  touchTarget: {},
}));
vi.mock("../../auth/use-auth", () => {
  const auth = { status: "signedIn", account: { username: "me" } };
  return { useAuth: () => auth };
});
vi.mock("../../components", () => ({
  Button: () => null,
  ListRow: () => null,
  Screen: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
}));
vi.mock("../../components/MemberAvatar", () => ({ MemberAvatar: () => null }));
vi.mock("../../components/Snackbar", () => ({
  Snackbar: ({
    message,
    actionLabel,
    onAction,
  }: {
    message: string;
    actionLabel?: string;
    onAction?: () => void;
  }) => (
    <div>
      <p>{message}</p>
      {actionLabel ? <button onClick={onAction}>{actionLabel}</button> : null}
    </div>
  ),
}));
vi.mock("../game-history/GameReview", () => ({
  GameReview: ({ notice }: { notice?: ReactNode }) => <>{notice}</>,
}));
vi.mock("../game-history/reviewed-game", () => ({
  reviewedGameOfShared: () => ({ moves: [] }),
  reviewedGamePgn: () => "",
}));
vi.mock("../game-history/game-history", () => ({ restoreSavedGame: vi.fn() }));
vi.mock("../likes/LikeButton", () => ({ LikeToggle: () => null }));
vi.mock("../members/MemberLink", () => ({ MemberLink: () => null }));
vi.mock("./GameComments", () => ({
  useGameComments: () => ({ sheet: null, onUnblocked: vi.fn() }),
}));
vi.mock("./PublishGameForm", () => ({ confirmSharedGameWithdrawal: vi.fn() }));
vi.mock("./publish-api", () => ({ withdrawSharedGame: vi.fn() }));
vi.mock("./SharedGameRow", () => ({
  sharedGameAuthorName: () => "Bob",
  sharedGameOpponent: () => "Stockfish",
}));
vi.mock("./SharedGamesList", () => ({ SharedGamesSignUpOffer: () => null }));
vi.mock("./shared-games-api", () => ({
  fetchSharedGame: vi.fn(),
  sharedGameWebUrl: () => "",
}));
vi.mock("./use-shared-games", () => ({ notifySharedGamesChanged: vi.fn() }));
vi.mock("../moderation/moderation-api", () => ({
  blockPlayer: vi.fn(),
  unblockPlayer: vi.fn(),
}));
// The sheet reduced to its Block row, which runs the real block.
vi.mock("../moderation", async () => {
  const { blockWithUndo } = await import("../moderation/block-actions");
  const { ModerationSnackbar } =
    await import("../moderation/ModerationSnackbar");
  return {
    ModerationSnackbar,
    PlayerActionsSheet: (callbacks: {
      onBlocked: (userId: string) => void;
      onUnblocked: (userId: string) => void;
    }) => (
      <button
        onClick={() =>
          void blockWithUndo({ userId: "bob", name: "Bob" }, callbacks)
        }
      >
        block
      </button>
    ),
  };
});

import SharedGameScreen from "../../app/play/shared/[id]";
import {
  postScreenNotice,
  takeScreenNotice,
} from "../../navigation/screen-notice";
import { ScreenNoticeSnackbar } from "../../navigation/ScreenNoticeSnackbar";
import { ModerationSnackbar } from "../moderation";
import { blockPlayer, unblockPlayer } from "../moderation/moderation-api";
import { takeModerationNotice } from "../moderation/moderation-notice";
import { fetchSharedGame, type SharedGameDetail } from "./shared-games-api";

beforeEach(() => {
  vi.mocked(blockPlayer).mockResolvedValue({ blocked: true });
  vi.mocked(unblockPlayer).mockResolvedValue({ blocked: false });
  vi.mocked(fetchSharedGame).mockResolvedValue({
    id: "g1",
    title: "A game",
    createdAt: "2026-01-01T00:00:00Z",
    author: { userId: "bob", username: "bob", displayName: "Bob" },
    self: false,
  } as unknown as SharedGameDetail);
});

afterEach(() => {
  cleanup();
  takeModerationNotice();
  takeScreenNotice();
});

describe("SharedGameScreen", () => {
  it("leaves the notice of its author's block, with Undo, to the screen it goes back to", async () => {
    const page = render(<SharedGameScreen />);
    fireEvent.click(await screen.findByText("block"));
    await waitFor(() => expect(router.back).toHaveBeenCalledOnce());
    // Still up and focused as the notice is posted, and it does not take it.
    await act(async () => {});
    expect(screen.queryByText("moderation.blocked")).toBeNull();
    page.unmount();

    render(<ModerationSnackbar />);
    expect(screen.getByText("moderation.blocked")).toBeInTheDocument();
    fireEvent.click(screen.getByText("moderation.undo"));
    expect(unblockPlayer).toHaveBeenCalledWith("bob");
  });
});

describe("ScreenNoticeSnackbar", () => {
  it("shows a notice on its own screen, and leaves it to the next one once its screen is leaving", () => {
    const leaving = { current: false };
    const page = render(<ScreenNoticeSnackbar leaving={leaving} />);
    act(() => postScreenNotice({ kind: "sharedGameWithdrawFailed" }));
    const failed = "sharedGames.publish.withdrawFailedNotice";
    const withdrawn = "sharedGames.publish.withdrawnNotice";
    expect(screen.getByText(failed)).toBeInTheDocument();

    leaving.current = true;
    act(() => postScreenNotice({ kind: "sharedGameWithdrawn" }));
    expect(screen.queryByText(withdrawn)).toBeNull();
    page.unmount();

    render(<ScreenNoticeSnackbar />);
    expect(screen.getByText(withdrawn)).toBeInTheDocument();
  });
});
