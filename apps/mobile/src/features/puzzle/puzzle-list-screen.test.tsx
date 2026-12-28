import type { ReactNode } from "react";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ current: {} as unknown }));
const fetchProblemCatalog = vi.hoisted(() => vi.fn());
const setContentLike = vi.hoisted(() => vi.fn());
const push = vi.hoisted(() => vi.fn());

const FEN = "8/8/8/8/8/8/8/8 w - - 0 1";

vi.mock("react-native", () => {
  const box = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  return {
    Alert: { alert: vi.fn() },
    RefreshControl: () => null,
    ScrollView: box,
    Text: box,
    View: box,
    StyleSheet: { create: (styles: unknown) => styles },
  };
});
vi.mock("expo-router", async () => {
  const { useEffect } = await import("react");
  const router = { push };
  const navigation = { setOptions: vi.fn() };
  return {
    useRouter: () => router,
    useNavigation: () => navigation,
    useFocusEffect: (effect: () => void | (() => void)) =>
      useEffect(effect, [effect]),
  };
});
vi.mock("react-i18next", () => {
  const t = (key: string) => key;
  return { useTranslation: () => ({ t }) };
});
vi.mock("../../auth/use-auth", () => ({ useAuth: () => auth.current }));
vi.mock("../../components", () => {
  const box = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  return {
    AboveFloatingActionButton: box,
    BoardThumb: () => null,
    ListRow: ({ title, testID }: { title: string; testID?: string }) => (
      <p data-testid={testID}>{title}</p>
    ),
    ListSection: box,
    LoadMoreRow: () => null,
    Screen: box,
    SkeletonListSection: () => null,
    useFloatingActionButtonClearance: () => 0,
    FilterChips: ({
      options,
      onSelect,
    }: {
      options: { value: string; label: string }[];
      onSelect: (value: string) => void;
    }) =>
      options.map((o) => (
        <button key={o.value} onClick={() => onSelect(o.value)}>
          {o.label}
        </button>
      )),
  };
});
vi.mock("../../theme", () => ({
  useTheme: () => ({ colors: {} }),
  fontSize: {},
  fontWeight: {},
  spacing: {},
}));
vi.mock("../../lib/use-pull-to-refresh", () => ({
  usePullToRefresh: () => ({}),
}));
vi.mock("../../lib/format-timeline-age", () => ({
  formatTimelineAge: () => "1h",
}));
vi.mock("../feed/ActivityCard", () => ({
  ActivityAuthor: ({ name }: { name: string }) => <p>{name}</p>,
  ActivityCard: ({
    author,
    footer,
    children,
    onPress,
    openTestID,
  }: {
    author: ReactNode;
    footer: ReactNode;
    children: ReactNode;
    onPress: () => void;
    openTestID: string;
  }) => (
    <article>
      <button data-testid={openTestID} onClick={onPress} />
      {author}
      {children}
      {footer}
    </article>
  ),
}));
vi.mock("../feed/ActivityThumbnail", () => ({ PositionThumbnail: () => null }));
vi.mock("../feed/FeedRowSkeleton", () => ({ FeedRowSkeleton: () => null }));
vi.mock("../feed/TimelineActions", () => ({
  TimelineActions: ({
    heart,
  }: {
    heart: { liked: boolean; likeCount: number; onPress: () => void };
  }) => (
    <button data-testid="heart" onClick={heart.onPress}>
      {`${heart.liked} ${heart.likeCount}`}
    </button>
  ),
}));
vi.mock("../help/ScreenHelp", () => ({ HelpHeaderButton: () => null }));
vi.mock("../likes/likes-api", () => ({ setContentLike }));
vi.mock("../account/auth-prompt", () => ({ showAuthPrompt: vi.fn() }));
vi.mock("../moderation", () => ({ ModerationSnackbar: () => null }));
vi.mock("../../navigation/ScreenNoticeSnackbar", () => ({
  ScreenNoticeSnackbar: () => null,
}));
vi.mock("../position-compose/CreateProblemButton", () => ({
  CreateProblemButton: () => null,
}));
vi.mock("../shared-games/SharedGamesList", () => ({
  SharedGamesSignUpOffer: () => <div data-testid="offer" />,
}));
vi.mock("./DailyPuzzleCard", () => ({
  DailyPuzzleContent: () => <div data-testid="daily" />,
  DailyPuzzleSkeleton: () => null,
}));
vi.mock("./use-puzzle-help", () => ({
  usePuzzleHelp: () => ({ open: vi.fn(), sheet: null }),
}));
vi.mock("./use-puzzle-list", () => ({
  usePuzzleList: () => ({
    state: {
      status: "ready",
      value: {
        daily: { id: "d", title: "Daily", fen: FEN },
        featured: [{ id: "f", title: "Featured one", fen: FEN }],
      },
    },
    reload: vi.fn(),
  }),
}));
vi.mock("../problem-list/problem-catalog-api", () => ({ fetchProblemCatalog }));

// The screen's test lives here because every file under `src/app` is a route.
import PuzzleList from "../../app/practice/puzzle/index";

const puzzle = (id: string, extra: object = {}) => ({
  id,
  title: `Puzzle ${id}`,
  fen: FEN,
  description: null,
  createdAt: "2026-12-28T00:00:00.000Z",
  author: { userId: "u", username: "bob", displayName: null, avatarUrl: null },
  self: false,
  checked: true,
  likeCount: 2,
  liked: false,
  commentCount: 0,
  ...extra,
});

describe("the puzzle list", () => {
  beforeEach(() => {
    auth.current = { status: "signedIn", account: { username: "me" } };
    fetchProblemCatalog
      .mockReset()
      .mockImplementation(async (_kind: string, sort: string) => ({
        problems: [puzzle(sort)],
        page: 1,
        hasMore: false,
      }));
  });
  afterEach(cleanup);

  it("lists what members submitted, newest first, in place of the featured set", async () => {
    render(<PuzzleList />);
    expect(await screen.findByText("Puzzle new")).toBeDefined();
    expect(fetchProblemCatalog.mock.calls).toEqual([["puzzle", "new", 1]]);
    expect(screen.getByTestId("daily")).toBeDefined();
    expect(screen.queryByText("Featured one")).toBeNull();
    expect(screen.queryByTestId("offer")).toBeNull();

    fireEvent.click(screen.getByTestId("puzzle-new"));
    expect(push).toHaveBeenCalledWith({
      pathname: "/practice/puzzle/[id]",
      params: { id: "new", title: "Puzzle new" },
    });
  });

  it("reads the list again in the order chosen", async () => {
    render(<PuzzleList />);
    await screen.findByText("Puzzle new");
    fireEvent.click(screen.getByText("problemList.sorts.popular"));
    expect(await screen.findByText("Puzzle popular")).toBeDefined();
    expect(fetchProblemCatalog).toHaveBeenLastCalledWith(
      "puzzle",
      "popular",
      1,
    );
  });

  it("marks the viewer's own puzzle until others are shown it", async () => {
    fetchProblemCatalog.mockResolvedValue({
      problems: [puzzle("own", { self: true, checked: false, author: null })],
      page: 1,
      hasMore: false,
    });
    render(<PuzzleList />);
    expect(
      await screen.findByText("1h · topicComments.inReview"),
    ).toBeDefined();
    expect(screen.getByText("me")).toBeDefined();
  });

  it("draws a like at once and puts it back when it was not taken", async () => {
    let answer: (result: unknown) => void = () => undefined;
    setContentLike.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    render(<PuzzleList />);
    fireEvent.click(await screen.findByTestId("heart"));
    expect(screen.getByTestId("heart").textContent).toBe("true 3");
    expect(setContentLike).toHaveBeenCalledWith(
      { kind: "puzzle", id: "new" },
      true,
    );
    answer("failed");
    await waitFor(() =>
      expect(screen.getByTestId("heart").textContent).toBe("false 2"),
    );
  });

  it.each([
    ["signed out", { status: "signedOut", account: null }],
    ["without a username", { status: "signedIn", account: { username: null } }],
  ])("gives a player %s the featured set and the offer", (_, state) => {
    auth.current = state;
    render(<PuzzleList />);
    expect(screen.getByText("Featured one")).toBeDefined();
    expect(screen.getByTestId("offer")).toBeDefined();
    expect(fetchProblemCatalog).not.toHaveBeenCalled();
  });
});
