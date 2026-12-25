import { isValidElement, useEffect, type ReactNode } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PlayerActionsSheetProps } from "../moderation";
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
vi.mock("../../theme", () => ({
  useTheme: () => ({ colors: {} }),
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
vi.mock("../../components/CommentSkeleton", () => ({
  COMMENT_SIZES: {},
  CommentSkeleton: () => null,
}));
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
  ScreenNoticeSnackbar: () => null,
}));
vi.mock("../game-history/SideMark", () => ({ SideMark: () => null }));
vi.mock("../post-attachments/PostAttachmentView", () => ({
  PostAttachmentView: () => null,
}));
vi.mock("../topics/OpeningRating", () => ({ OpeningRatingLine: () => null }));
vi.mock("../topics/TopicPostComposerSheet", () => ({
  TopicPostComposerSheet: () => null,
}));
const sheet = vi.hoisted(() => ({
  props: null as PlayerActionsSheetProps | null,
}));
vi.mock("../moderation", () => ({
  ModerationSnackbar: () => null,
  PlayerActionsSheet: (props: PlayerActionsSheetProps) => {
    sheet.props = props;
    return <div data-testid="post-overlays" />;
  },
}));
vi.mock("../leaderboard/leaderboard-route", () => ({
  boardTitle: (_t: unknown, module: string, key: string) => `${module}/${key}`,
}));
vi.mock("../help/spotlight", () => ({
  useSpotlightStage: () => ({ lift: 0 }),
  useSpotlightTarget: () => ({}),
}));
vi.mock("../help/screen-tours", () => ({ HOME_GOAL_TARGET: "goal" }));
vi.mock("../help/ScreenTourSheet", () => ({ ScreenTourSheet: () => null }));
vi.mock("../onboarding/hooks/useOnboardingTour", () => ({
  useOnboardingTour: () => ({ visible: false, close: vi.fn() }),
}));
vi.mock("../dojo/NextRankCard", () => ({
  NextRankCard: () => <div data-testid="next-rank" />,
}));
vi.mock("../puzzle/DailyPuzzleCard", () => ({
  DailyPuzzleCard: () => <div data-testid="daily-puzzle" />,
}));
vi.mock("../account/RecordCtaCard", () => ({
  RecordCtaCard: () => <div data-testid="record-cta" />,
}));
vi.mock("../announcements/HomeAnnouncements", () => ({
  HomeAnnouncements: () => <div data-testid="announcements" />,
}));
const { fetchFeedPage, likeFeedItem, likeTopicPost } = vi.hoisted(() => ({
  fetchFeedPage: vi.fn(),
  likeFeedItem: vi.fn(),
  likeTopicPost: vi.fn(),
}));
vi.mock("./feed-api", () => ({ fetchFeedPage, likeFeedItem }));
vi.mock("../topics/topics-api", () => ({ likeTopicPost }));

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

const POST: FeedItem = {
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
const GAME: FeedItem = {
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
const PUZZLE: FeedItem = {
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
  sheet.props = null;
  for (const mock of [push, alert, fetchFeedPage, likeFeedItem, likeTopicPost])
    mock.mockReset();
});
afterEach(cleanup);

describe("which home", () => {
  it("draws a member the next rank, the puzzle and the timeline, and no announcements", async () => {
    await renderHome([JOINED]);
    expect(
      [...document.querySelectorAll("[data-testid]")]
        .map((el) => el.getAttribute("data-testid"))
        .filter((id) =>
          ["next-rank", "daily-puzzle", "feed-joined"].includes(id ?? ""),
        ),
    ).toEqual(["next-rank", "daily-puzzle", "feed-joined"]);
    expect(screen.getByText("feed.title")).toBeTruthy();
    expect(screen.queryByTestId("announcements")).toBeNull();
    expect(screen.queryByTestId("record-cta")).toBeNull();
    expect(screen.getByTestId("post-overlays")).toBeTruthy();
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
      expect(screen.queryByText("feed.title")).toBeNull();
      expect(screen.queryByTestId("post-overlays")).toBeNull();
      expect(scroll.props.refreshControl).toBeUndefined();
    },
  );

  it("draws the placeholder, not the announcements, while the session is read", async () => {
    auth.current = { status: "loading" };
    await renderHome([JOINED]);
    expect(fetchFeedPage).not.toHaveBeenCalled();
    expect(screen.getAllByTestId("feed-skeleton")).toHaveLength(3);
    expect(screen.queryByTestId("announcements")).toBeNull();
    expect(screen.queryByTestId("record-cta")).toBeNull();
  });

  it("falls back to the announcements when the server refuses the timeline", async () => {
    fetchFeedPage.mockResolvedValue("signUp");
    render(<HomeTab />);
    expect(await screen.findByTestId("announcements")).toBeTruthy();
    expect(screen.queryByText("feed.title")).toBeNull();
    expect(screen.queryByTestId("post-overlays")).toBeNull();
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
      "a game",
      GAME,
      "shared-game-g1-open",
      { pathname: "/play/shared/[id]", params: { id: "g1" } },
    ],
    [
      "a chunk",
      CHUNK,
      "chunk-castled-king",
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
      "member-article-my-openings",
      {
        pathname: "/articles/[slug]",
        params: { slug: "my-openings", title: "My openings" },
      },
    ],
    [
      "a rank update",
      RANK,
      "feed-rank-sentence",
      {
        pathname: "/leaderboard/[module]/[key]",
        params: { module: "square_colors", key: "default" },
      },
    ],
    [
      "an arrival",
      JOINED,
      "feed-joined-sentence",
      { pathname: "/members/[username]", params: { username: "alice" } },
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
    expect(screen.getByTestId("feed-joined-actor").textContent).toBe("Myself");
    fireEvent.click(own);
    press("feed-joined-sentence");
    expect(push).not.toHaveBeenCalled();
  });

  it("names the author once, in the head", async () => {
    await renderHome([CHUNK, GAME]);
    expect(screen.getAllByText("Alice")).toHaveLength(2);
    expect(screen.getByTestId("chunk-castled-king").textContent).toBe(
      "Castled kingchunks.status.draft",
    );
    expect(screen.queryByTestId("shared-game-g1-author")).toBeNull();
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
    expect(text("feed-rank-sentence")).toContain("feed.actions.rankImproved");
    expect(text("feed-rank-sentence")).toContain(
      'square_colors/default · feed.rankChange {"previous":5,"rank":2}',
    );
    expect(text("feed-rank2-sentence")).toContain("feed.actions.rankEntered");
    expect(text("feed-rank2-sentence")).toContain('feed.rank {"rank":2}');
  });

  it("puts no button inside another", async () => {
    await renderHome([POST, GAME, CHUNK, PUZZLE, ARTICLE, RANK, JOINED]);
    expect(document.querySelectorAll("button button")).toHaveLength(0);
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
  it("takes every item of a blocked member off at once, and reads again on the Undo", async () => {
    await renderHome([POST, GAME, RANK, { ...JOINED, actor: BOB }]);
    press("topic-post-p1-actions");
    expect(sheet.props?.player).toMatchObject({
      userId: "u2",
      reportTarget: { targetType: "topic_post", targetId: "p1" },
    });

    act(() => sheet.props?.onBlocked("u2"));
    expect(screen.queryByTestId("topic-post-p1")).toBeNull();
    expect(screen.queryByTestId("feed-game")).toBeNull();
    expect(screen.queryByTestId("feed-rank")).toBeNull();
    expect(screen.getByTestId("feed-joined")).toBeTruthy();
    expect(fetchFeedPage).toHaveBeenCalledOnce();

    await act(async () => sheet.props?.onUnblocked("u2"));
    expect(screen.getByTestId("topic-post-p1")).toBeTruthy();
    expect(fetchFeedPage).toHaveBeenCalledTimes(2);
  });

  it("takes a reported post off, and leaves its author's other items", async () => {
    await renderHome([POST, GAME]);
    act(() => sheet.props?.onReported?.("p1"));
    expect(screen.queryByTestId("topic-post-p1")).toBeNull();
    expect(screen.getByTestId("feed-game")).toBeTruthy();
  });

  it("shows a member unblocked elsewhere again when home comes back", async () => {
    await renderHome([GAME]);
    act(() => sheet.props?.onBlocked("u2"));
    // Back on home while blocked: the server leaves them out.
    fetchFeedPage.mockResolvedValue({ items: [], page: 1, hasMore: false });
    await act(async () => focus.again());
    expect(screen.getByTestId("feed-empty")).toBeTruthy();
    // Unblocked from My Page since.
    fetchFeedPage.mockResolvedValue({ items: [GAME], page: 1, hasMore: false });
    await act(async () => focus.again());
    expect(screen.getByTestId("feed-game")).toBeTruthy();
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
