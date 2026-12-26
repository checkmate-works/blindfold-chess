import { isValidElement, useEffect, type ReactNode } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { FeedItem } from "./feed-api";

const { alert, scroll } = vi.hoisted(() => ({
  alert: vi.fn(),
  scroll: { props: {} as Record<string, unknown> },
}));
vi.mock("react-native", async () => ({
  ...(await import("../../test-support/react-native-mock")).reactNativeMock,
  Alert: { alert },
  Platform: { OS: "ios" },
  RefreshControl: () => null,
  ScrollView: ({ children, ...props }: { children?: ReactNode }) => {
    scroll.props = props;
    return <div data-testid="scroll">{children}</div>;
  },
}));
const { push, focus } = vi.hoisted(() => ({
  push: vi.fn(),
  focus: { again: () => undefined as void },
}));
vi.mock("expo-router", () => ({
  useRouter: () => ({ push }),
  useIsFocused: () => true,
  useFocusEffect: (effect: () => void | (() => void)) => {
    useEffect(() => {
      focus.again = () => void effect();
      return effect();
    }, [effect]);
  },
}));
vi.mock("react-i18next", () => {
  const t = (key: string, values?: Record<string, unknown>) =>
    values ? `${key} ${JSON.stringify(values)}` : key;
  const i18n = { language: "en" };
  return { useTranslation: () => ({ t, i18n }) };
});
vi.mock("@expo/vector-icons", () => ({ Ionicons: () => null }));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: () => null }));
const auth = vi.hoisted(() => ({ current: {} as unknown }));
vi.mock("../../auth/use-auth", () => ({ useAuth: () => auth.current }));
vi.mock("../../auth/supabase-client", () => ({
  backendConfig: null,
  supabase: null,
}));
vi.mock("../../lib/web-pages", () => ({ WEB_ORIGIN: "https://example.com" }));
vi.mock("../../layout", () => ({ contentColumn: {}, wideContentColumn: {} }));
// Draws what a test asks of a board: its position, side, marks and tint.
vi.mock("../../components/StaticBoard", () => ({
  StaticBoard: ({
    renderSquare,
    flipped,
    renderOverlay,
    squareTint,
  }: {
    renderSquare?: { fen: string };
    flipped?: boolean;
    renderOverlay?: (size: number) => ReactNode;
    squareTint?: (square: string) => string | undefined;
  }) => (
    <i
      data-board={renderSquare?.fen ?? ""}
      data-flipped={flipped ? "yes" : "no"}
      data-marked={["e4", "e5"].filter((sq) => squareTint?.(sq)).join()}
    >
      {renderOverlay?.(96)}
    </i>
  ),
}));
vi.mock("../../components/use-fen-squares", () => ({
  useFenSquares: (fen: string) => ({ fen }),
}));
vi.mock("../chunks/BoardAnnotationLayer", () => ({
  BoardAnnotationLayer: ({
    annotations,
  }: {
    annotations: { arrows: unknown[] };
  }) => <b data-arrows={annotations.arrows.length} />,
}));
vi.mock("../../theme", () => ({
  useTheme: () => ({ colors: {} }),
  withAlpha: () => "tint",
  borderRadius: {},
  fontSize: {},
  fontWeight: {},
  spacing: {},
  touchTarget: {},
}));
vi.mock("../../components", () => ({
  BoardThumb: () => null,
  Button: () => null,
  Card: () => null,
  SkeletonBlock: () => null,
  SkeletonText: () => null,
  ListSection: ({
    title,
    children,
  }: {
    title?: string;
    children?: ReactNode;
  }) => (
    <section>
      <h2>{title}</h2>
      {children}
    </section>
  ),
  ListRow: ({
    title,
    subtitle,
    onPress,
    testID,
  }: {
    title: string;
    subtitle?: string;
    onPress?: () => void;
    testID?: string;
  }) => (
    <button data-testid={testID} onClick={onPress}>
      {title}
      {subtitle ? <small>{subtitle}</small> : null}
    </button>
  ),
}));
vi.mock("../../components/CommentSkeleton", () => ({ COMMENT_SIZES: {} }));
vi.mock("../../components/MemberAvatar", () => ({
  MemberAvatar: ({ url }: { url?: string | null }) => (
    <i data-avatar={url ?? ""} />
  ),
}));
vi.mock("../../components/MoreButton", () => ({
  MoreButton: ({
    onPress,
    testID,
  }: {
    onPress: () => void;
    testID: string;
  }) => <button data-testid={testID} onClick={onPress} />,
}));
vi.mock("../../navigation/use-open-root-screen", () => ({
  useOpenRootScreen: () => push,
}));
vi.mock("../../navigation/ScreenNoticeSnackbar", () => ({
  ScreenNoticeSnackbar: () => <div data-testid="screen-notice" />,
}));
vi.mock("../game-history/SideMark", () => ({ SideMark: () => null }));
vi.mock("../post-attachments/PostAttachmentView", () => ({
  PostAttachmentView: () => null,
}));
vi.mock("../topics/OpeningRating", () => ({ OpeningRatingLine: () => null }));
vi.mock("../moderation", () => ({
  ModerationSnackbar: () => <div data-testid="block-notice" />,
}));
vi.mock("../leaderboard/leaderboard-route", () => ({
  boardTitle: (_t: unknown, module: string, key: string) => `${module}/${key}`,
}));
vi.mock("../help/ScreenTourSheet", () => ({ ScreenTourSheet: () => null }));
vi.mock("../onboarding/hooks/useOnboardingTour", () => ({
  useOnboardingTour: () => ({ visible: false, close: vi.fn() }),
}));
vi.mock("../account/RecordCtaCard", () => ({
  RecordCtaCard: () => <div data-testid="record-cta" />,
}));
vi.mock("../announcements/HomeAnnouncements", () => ({
  HomeAnnouncements: () => <div data-testid="announcements" />,
}));
const { fetchFeedPage, likeFeedItem, likeTopicPost, setContentLike } =
  vi.hoisted(() => ({
    fetchFeedPage: vi.fn(),
    likeFeedItem: vi.fn(),
    likeTopicPost: vi.fn(),
    setContentLike: vi.fn(),
  }));
vi.mock("./feed-api", () => ({ fetchFeedPage, likeFeedItem }));
vi.mock("../topics/topics-api", () => ({ likeTopicPost }));
vi.mock("../likes/likes-api", () => ({ setContentLike }));

// The screen's test lives here because every file under `src/app` is a route.
import HomeTab from "../../app/(tabs)/(home)/index";
import { resetFeedForTests } from "./use-feed";

const AT = "2026-12-20T00:00:00.000Z";
const FEN = "8/8/8/8/8/8/8/K6k w - - 0 1";
const ALICE = {
  userId: "u2",
  username: "alice",
  displayName: "Alice",
  avatarUrl: null,
};
const BOB = { ...ALICE, userId: "u3", username: "bob", displayName: "Bob" };

const member = (account: Record<string, unknown> = {}) => ({
  status: "signedIn",
  account: {
    userId: "viewer",
    username: "me",
    banned: false,
    avatarUrl: "https://example.com/me.png",
    ...account,
  },
});

const base = (id: string) => ({ id, createdAt: AT, actor: ALICE, self: false });
const like = { liked: false, likeCount: 1 };

const POST: Extract<FeedItem, { kind: "topicPost" }> = {
  ...base("post"),
  kind: "topicPost",
  post: {
    ...like,
    id: "p1",
    body: "The centre.",
    createdAt: AT,
    edited: false,
    author: ALICE,
    self: false,
    checked: true,
    topicKind: "squares",
    topicKey: "e4",
    topicName: null,
    replyCount: 0,
    replyPermission: "everyone",
  },
};
const OPENING_POST: FeedItem = {
  ...POST,
  id: "opening",
  post: {
    ...POST.post,
    id: "p2",
    topicKind: "openings",
    topicKey: "sicilian",
    topicName: "Sicilian Defense",
  },
};
const GAME: Extract<FeedItem, { kind: "sharedGame" }> = {
  ...base("game"),
  kind: "sharedGame",
  game: {
    ...like,
    id: "g1",
    title: "Queen sac",
    description: null,
    createdAt: AT,
    playerColor: "white",
    result: "win",
    engineKind: "stockfish",
    engineElo: 1500,
    moveCount: 20,
    setupPlies: null,
    cleanRate: null,
    openingName: null,
    author: ALICE,
    self: false,
    checked: true,
  },
};
const CHUNK: Extract<FeedItem, { kind: "chunk" }> = {
  ...base("chunk"),
  kind: "chunk",
  event: "created",
  chunk: {
    ...like,
    id: "c1",
    slug: "castled-king",
    title: "Castled king",
    description: null,
    representativeFen: FEN,
    annotations: { arrows: [], circles: [] },
    status: "draft",
    createdAt: AT,
    author: ALICE,
    self: false,
    checked: true,
  },
};
const PUZZLE: Extract<FeedItem, { kind: "problem" }> = {
  ...base("puzzle"),
  kind: "problem",
  problemType: "puzzle",
  problem: { id: "z1", title: "Mate in two", fen: FEN },
};
const MEMORY: FeedItem = {
  ...base("memory"),
  kind: "problem",
  problemType: "memoryPosition",
  problem: { id: "m1", title: "Six pieces", fen: FEN },
};
const ARTICLE: FeedItem = {
  ...base("article"),
  kind: "article",
  article: {
    slug: "my-openings",
    title: "My openings",
    excerpt: null,
    publishedAt: AT,
    self: false,
    checked: true,
  },
};
const RANK: Extract<FeedItem, { kind: "rankUpdate" }> = {
  ...base("rank"),
  ...like,
  kind: "rankUpdate",
  module: "square_colors",
  leaderboardKey: "default",
  rank: 2,
  previousRank: 5,
};
const JOINED: FeedItem = { ...base("joined"), ...like, kind: "memberJoined" };

/** Home with these items as the timeline's one page. */
async function renderHome(items: FeedItem[], hasMore = false) {
  fetchFeedPage.mockResolvedValue({ items, page: 1, hasMore });
  render(<HomeTab />);
  await act(async () => undefined);
}

const press = (testID: string) => fireEvent.click(screen.getByTestId(testID));

beforeEach(() => {
  resetFeedForTests();
  auth.current = member();
  for (const mock of [
    push,
    alert,
    fetchFeedPage,
    likeFeedItem,
    likeTopicPost,
    setContentLike,
  ])
    mock.mockReset();
});
afterEach(cleanup);

describe("which home", () => {
  it("draws a member the timeline and no announcements", async () => {
    await renderHome([JOINED]);
    expect(screen.getByTestId("feed-joined")).toBeTruthy();
    expect(screen.queryByTestId("announcements")).toBeNull();
    expect(screen.queryByTestId("record-cta")).toBeNull();
    expect(screen.getByTestId("block-notice")).toBeTruthy();
    expect(screen.getByTestId("screen-notice")).toBeTruthy();
    expect(isValidElement(scroll.props.refreshControl)).toBe(true);
  });

  it.each<[string, unknown]>([
    ["signed out", { status: "signedOut" }],
    ["without a username", member({ username: null })],
    ["suspended", member({ banned: true })],
    ["in a build without accounts", { status: "unavailable" }],
  ])(
    "asks for no timeline %s, and draws the announcements",
    async (_, state) => {
      auth.current = state;
      await renderHome([JOINED]);
      expect(fetchFeedPage).not.toHaveBeenCalled();
      expect(screen.getByTestId("announcements")).toBeTruthy();
      expect(screen.getByTestId("record-cta")).toBeTruthy();
      expect(screen.queryByTestId("block-notice")).toBeNull();
      expect(scroll.props.refreshControl).toBeUndefined();
    },
  );

  it("draws the placeholder, not the announcements, while the session is read", async () => {
    auth.current = { status: "loading" };
    await renderHome([JOINED]);
    expect(fetchFeedPage).not.toHaveBeenCalled();
    expect(screen.getAllByTestId("feed-skeleton").length).toBeGreaterThan(0);
    expect(screen.queryByTestId("announcements")).toBeNull();
    expect(screen.queryByTestId("record-cta")).toBeNull();
  });

  it("falls back to the announcements when the server refuses the timeline", async () => {
    fetchFeedPage.mockResolvedValue("signUp");
    render(<HomeTab />);
    expect(await screen.findByTestId("announcements")).toBeTruthy();
    expect(screen.queryByTestId("block-notice")).toBeNull();
  });

  it("reads the timeline again when pulled", async () => {
    await renderHome([JOINED]);
    fetchFeedPage.mockResolvedValue({ items: [RANK], page: 1, hasMore: false });
    const control = scroll.props.refreshControl;
    if (!isValidElement<{ onRefresh: () => Promise<void> }>(control))
      throw new Error("no refresh control");
    await act(() => control.props.onRefresh());
    expect(screen.getByTestId("feed-rank")).toBeTruthy();
    expect(screen.queryByTestId("feed-joined")).toBeNull();
  });
});

describe("the timeline's rows", () => {
  it.each<[string, FeedItem, string, unknown]>([
    [
      "a topic post",
      POST,
      "topic-post-p1-open",
      {
        pathname: "/topics/posts/[postId]",
        params: { postId: "p1", kind: "squares", key: "e4" },
      },
    ],
    [
      "the square of a topic post",
      POST,
      "topic-post-p1-topic",
      { pathname: "/topics/squares/[square]", params: { square: "e4" } },
    ],
    [
      "the opening of a topic post",
      OPENING_POST,
      "topic-post-p2-topic",
      {
        pathname: "/topics/openings/[slug]",
        params: { slug: "sicilian", name: "Sicilian Defense" },
      },
    ],
    [
      "a game",
      GAME,
      "feed-game-g1",
      { pathname: "/play/shared/[id]", params: { id: "g1" } },
    ],
    [
      "a chunk",
      CHUNK,
      "feed-chunk-castled-king",
      {
        pathname: "/chunks/[slug]",
        params: { slug: "castled-king", title: "Castled king" },
      },
    ],
    [
      "a puzzle",
      PUZZLE,
      "feed-problem-z1",
      {
        pathname: "/practice/puzzle/[id]",
        params: { id: "z1", title: "Mate in two" },
      },
    ],
    [
      "a position-memory problem",
      MEMORY,
      "feed-problem-m1",
      {
        pathname: "/practice/position-memory/[id]",
        params: { id: "m1", title: "Six pieces" },
      },
    ],
    [
      "an article",
      ARTICLE,
      "feed-article-my-openings",
      {
        pathname: "/articles/[slug]",
        params: { slug: "my-openings", title: "My openings" },
      },
    ],
    [
      "a rank update",
      RANK,
      "feed-rank-board",
      {
        pathname: "/leaderboard/[module]/[key]",
        params: { module: "square_colors", key: "default" },
      },
    ],
  ])("opens what %s is about", async (_, item, testID, target) => {
    await renderHome([item]);
    press(testID);
    expect(push).toHaveBeenCalledExactlyOnceWith(target);
  });

  it.each([GAME, CHUNK, PUZZLE, ARTICLE, RANK, JOINED])(
    "opens the member's profile from the name ($kind)",
    async (item) => {
      await renderHome([item]);
      press(`feed-${item.id}-actor`);
      expect(push).toHaveBeenCalledExactlyOnceWith({
        pathname: "/members/[username]",
        params: { username: "alice" },
      });
    },
  );

  it("draws the viewer's own name and avatar, not to be pressed", async () => {
    await renderHome([
      { ...PUZZLE, self: true, actor: null },
      { ...JOINED, self: true, actor: { ...ALICE, displayName: "Myself" } },
    ]);
    const own = screen.getByTestId("feed-puzzle-actor");
    expect(own.tagName).toBe("DIV");
    expect(own.textContent).toContain("me");
    expect(own.querySelector("i")?.dataset.avatar).toBe(
      "https://example.com/me.png",
    );
    const joined = screen.getByTestId("feed-joined-actor");
    expect(joined.textContent).toContain("Myself");
    fireEvent.click(own);
    fireEvent.click(joined);
    expect(push).not.toHaveBeenCalled();
  });

  it("names the author once, in the head, and what was made in the card", async () => {
    await renderHome([CHUNK, GAME]);
    expect(screen.getAllByText("Alice")).toHaveLength(2);
    expect(screen.getByTestId("feed-chunk-castled-king").textContent).toBe(
      "Castled kingchunks.status.draft",
    );
  });

  it("names the viewer on their own post as on their other items", async () => {
    const post = { ...POST.post, author: null, self: true };
    await renderHome([{ ...POST, self: true, post }]);
    const head = screen.getByTestId("topic-post-p1-author");
    expect(head.tagName).toBe("DIV");
    expect(head.textContent).toContain("Alice");
    expect(head.textContent).not.toContain("leaderboard.you");
  });

  it("says that the viewer's own content is still in review", async () => {
    const chunk = { ...CHUNK.chunk, self: true, checked: false };
    await renderHome([{ ...CHUNK, self: true, chunk }, PUZZLE]);
    const text = (id: string) => screen.getByTestId(id).textContent;
    expect(text("feed-chunk-actor")).toContain("topicComments.inReview");
    expect(text("feed-puzzle-actor")).not.toContain("topicComments.inReview");
  });

  it("opens a game from its comments, and draws none a server did not count", async () => {
    const game = { ...GAME.game, commentCount: 3 };
    await renderHome([GAME, { ...GAME, id: "game2", game }]);
    expect(screen.queryByTestId("feed-game-comments")).toBeNull();
    press("feed-game2-comments");
    expect(push).toHaveBeenCalledExactlyOnceWith({
      pathname: "/play/shared/[id]",
      params: { id: "g1" },
    });
  });

  it("opens a chunk from its comments, and only counts a problem's", async () => {
    const counted = (id: string, commentCount: number): FeedItem => ({
      ...PUZZLE,
      id,
      problem: { ...PUZZLE.problem, like, commentCount },
    });
    await renderHome([
      { ...CHUNK, commentCount: 0 },
      counted("some", 2),
      counted("none", 0),
    ]);
    expect(screen.queryByTestId("feed-none-comments")).toBeNull();
    expect(screen.getByTestId("feed-some-comments").textContent).toContain("2");
    press("feed-some-comments");
    expect(push).not.toHaveBeenCalled();
    press("feed-chunk-comments");
    expect(push).toHaveBeenCalledExactlyOnceWith({
      pathname: "/chunks/[slug]",
      params: { slug: "castled-king", title: "Castled king" },
    });
  });

  it("has no actions menu on any item, the viewer's own post included", async () => {
    const own = { ...POST.post, id: "p3", author: null, self: true };
    await renderHome([
      POST,
      { ...POST, id: "own", self: true, post: own },
      GAME,
    ]);
    expect(document.querySelectorAll('[data-testid$="-actions"]')).toHaveLength(
      0,
    );
  });

  it("says both events of a chunk, and a first entry apart from a rise", async () => {
    await renderHome([
      CHUNK,
      { ...CHUNK, id: "chunk2", event: "published" },
      RANK,
      { ...RANK, id: "rank2", previousRank: null },
    ]);
    const text = (id: string) => screen.getByTestId(id).textContent;
    expect(text("feed-chunk-actor")).toContain("feed.actions.chunkCreated");
    expect(text("feed-chunk2-actor")).toContain("feed.actions.chunkPublished");
    expect(text("feed-rank-actor")).toContain("feed.actions.rankImproved");
    expect(text("feed-rank-board")).toContain(
      'square_colors/default · feed.rankChange {"previous":5,"rank":2}',
    );
    expect(text("feed-rank2-actor")).toContain("feed.actions.rankEntered");
    expect(text("feed-rank2-board")).toContain('feed.rank {"rank":2}');
  });

  it("puts no button inside another", async () => {
    await renderHome([POST, GAME, CHUNK, PUZZLE, ARTICLE, RANK, JOINED]);
    expect(document.querySelectorAll("button button")).toHaveLength(0);
  });
});

describe("the boards", () => {
  const board = (testID: string) =>
    screen.getByTestId(testID).querySelector<HTMLElement>("[data-board]");
  const AFTER_BLACK = "8/8/8/8/8/8/8/K6k w - - 0 3";
  const AFTER_WHITE = "8/8/8/8/8/8/8/K6k b - - 0 3";

  it("shows a game's final position from the player's side", async () => {
    const black = { ...GAME.game, id: "g2", playerColor: "black" as const };
    await renderHome([
      { ...GAME, finalFen: FEN },
      { ...GAME, id: "game2", game: black, finalFen: FEN },
    ]);
    expect(board("feed-game-g1")?.dataset).toMatchObject({
      board: FEN,
      flipped: "no",
    });
    expect(board("feed-game-g2")?.dataset.flipped).toBe("yes");
  });

  it("shows no board for a game sent without its final position", async () => {
    await renderHome([GAME]);
    expect(board("feed-game-g1")).toBeNull();
  });

  it("draws a chunk's arrows over its position", async () => {
    const annotations: typeof CHUNK.chunk.annotations = {
      arrows: [{ from: "e2", to: "e4", color: "green" }],
      circles: [],
    };
    await renderHome([{ ...CHUNK, chunk: { ...CHUNK.chunk, annotations } }]);
    const drawn = board("feed-chunk-castled-king");
    expect(drawn?.dataset.board).toBe(FEN);
    expect(drawn?.querySelector("b")?.dataset.arrows).toBe("1");
  });

  it("marks a post's square on an empty board", async () => {
    await renderHome([POST]);
    expect(board("topic-post-p1-topic")?.dataset).toMatchObject({
      board: "",
      marked: "e4",
    });
  });

  it.each([
    ["Black's", AFTER_BLACK, "yes"],
    ["White's", AFTER_WHITE, "no"],
  ])("shows %s opening from that side", async (_, openingFen, flipped) => {
    await renderHome([{ ...OPENING_POST, openingFen }]);
    expect(board("topic-post-p2-topic")?.dataset).toMatchObject({
      board: openingFen,
      flipped,
    });
  });
});

describe("likes", () => {
  const heart = (testID: string) =>
    screen.getByTestId(testID).getAttribute("aria-label");

  it.each([
    [false, true, 2],
    [true, false, 0],
  ])(
    "sends the press away from the heart drawn (liked: %s)",
    async (liked, sent, count) => {
      await renderHome([{ ...RANK, liked, likeCount: 1 }]);
      let answer: (state: unknown) => void = () => undefined;
      likeFeedItem.mockReturnValue(new Promise((r) => (answer = r)));
      press("feed-rank-like");
      // At once, before the server has answered; a second press waits.
      expect(heart("feed-rank-like")).toContain(`{"count":${count}}`);
      press("feed-rank-like");
      expect(likeFeedItem).toHaveBeenCalledExactlyOnceWith("rank", sent);

      await act(async () => answer({ liked: sent, likeCount: 7 }));
      expect(heart("feed-rank-like")).toBe(
        `likes.${sent ? "unlike" : "like"}WithCount {"count":7}`,
      );
    },
  );

  it("puts the heart back and says so when the like failed", async () => {
    likeFeedItem.mockResolvedValue("failed");
    await renderHome([JOINED]);
    press("feed-joined-like");
    await act(async () => undefined);
    expect(heart("feed-joined-like")).toBe('likes.likeWithCount {"count":1}');
    expect(alert).toHaveBeenCalledExactlyOnceWith("likes.failed");
  });

  it.each([
    [GAME, "feed-game-like", { kind: "sharedGame", id: "g1" }],
    [CHUNK, "feed-chunk-like", { kind: "chunk", slug: "castled-king" }],
  ])(
    "likes the content itself, not the row ($kind)",
    async (item, testID, target) => {
      setContentLike.mockResolvedValue({ liked: true, likeCount: 2 });
      await renderHome([item]);
      press(testID);
      await act(async () => undefined);
      expect(setContentLike).toHaveBeenCalledExactlyOnceWith(target, true);
      expect(likeFeedItem).not.toHaveBeenCalled();
      expect(heart(testID)).toBe('likes.unlikeWithCount {"count":2}');
    },
  );

  it("likes a problem by the timeline's row, its page's route being a toggle", async () => {
    likeFeedItem.mockResolvedValue({ liked: true, likeCount: 2 });
    await renderHome([{ ...PUZZLE, problem: { ...PUZZLE.problem, like } }]);
    press("feed-puzzle-like");
    await act(async () => undefined);
    expect(likeFeedItem).toHaveBeenCalledExactlyOnceWith("puzzle", true);
    expect(heart("feed-puzzle-like")).toBe('likes.unlikeWithCount {"count":2}');
  });

  it("draws no heart where the timeline is sent no like", async () => {
    await renderHome([PUZZLE, ARTICLE]);
    expect(screen.queryByTestId("feed-puzzle-like")).toBeNull();
    expect(screen.queryByTestId("feed-article-like")).toBeNull();
  });

  it("likes a topic post through the post's own route", async () => {
    likeTopicPost.mockResolvedValue({ liked: true, likeCount: 2 });
    await renderHome([POST]);
    press("topic-post-p1-like");
    await act(async () => undefined);
    expect(likeTopicPost).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: "p1" }),
      true,
    );
    expect(likeFeedItem).not.toHaveBeenCalled();
    expect(heart("topic-post-p1-like")).toBe(
      'likes.unlikeWithCount {"count":2}',
    );
  });
});

describe("the list", () => {
  it("leaves out a member blocked on a page it opened when home comes back", async () => {
    await renderHome([POST, GAME, { ...JOINED, actor: BOB }]);
    fetchFeedPage.mockResolvedValue({
      items: [{ ...JOINED, actor: BOB }],
      page: 1,
      hasMore: false,
    });
    await act(async () => focus.again());
    expect(screen.queryByTestId("topic-post-p1")).toBeNull();
    expect(screen.queryByTestId("feed-game")).toBeNull();
    expect(screen.getByTestId("feed-joined")).toBeTruthy();
  });

  it("offers more after a page with nothing to show, rather than calling it empty", async () => {
    await renderHome([], true);
    expect(screen.queryByTestId("feed-empty")).toBeNull();
    fetchFeedPage.mockResolvedValue({
      items: [JOINED],
      page: 2,
      hasMore: false,
    });
    await act(async () => press("feed-more"));
    expect(screen.getByTestId("feed-joined")).toBeTruthy();
    expect(screen.queryByTestId("feed-more")).toBeNull();
  });

  it("reads again from the row of a failure", async () => {
    fetchFeedPage.mockResolvedValue("failed");
    render(<HomeTab />);
    const failed = await screen.findByTestId("feed-failed");
    fetchFeedPage.mockResolvedValue({
      items: [JOINED],
      page: 1,
      hasMore: false,
    });
    await act(async () => failed.click());
    expect(screen.getByTestId("feed-joined")).toBeTruthy();
  });
});
