import { useEffect, type ReactNode, type Ref } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

// A view that reports its layout once it is drawn, as the native one does.
vi.mock("react-native", async () => {
  const { reactNativeMock } =
    await import("../../test-support/react-native-mock");
  return {
    ...reactNativeMock,
    View: function View({
      children,
      testID,
      style,
      onLayout,
      ref,
    }: {
      children?: ReactNode;
      testID?: string;
      style?: unknown;
      onLayout?: () => void;
      ref?: Ref<HTMLDivElement>;
    }) {
      useEffect(() => onLayout?.(), [onLayout]);
      return (
        <div
          ref={ref}
          data-testid={testID}
          data-highlighted={JSON.stringify(style ?? null).includes("tint")}
        >
          {children}
        </div>
      );
    },
  };
});
vi.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void | (() => void)) =>
    useEffect(effect, [effect]),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: "en" },
  }),
}));
vi.mock("@react-native-vector-icons/ionicons", () => ({ default: () => null }));
vi.mock("../../theme", () => ({
  useTheme: () => ({ colors: { infoSoft: "tint" } }),
  borderRadius: {},
  fontSize: {},
  fontWeight: {},
  spacing: {},
  touchTarget: {},
}));
vi.mock("../../auth/use-auth", () => ({
  useAuth: () => ({ status: "signedIn", account: { userId: "me" } }),
}));
vi.mock("../../auth/membership", () => ({
  hasUsername: () => true,
  viewerAvatarUrl: () => null,
}));
vi.mock("../../components", () => ({
  ListIcon: () => null,
  ListRow: ({ testID }: { testID?: string }) => <i data-testid={testID} />,
  ListSection: ({ children }: { children?: ReactNode }) => (
    <div>{children}</div>
  ),
}));
vi.mock("../../components/CommentSkeleton", () => ({
  COMMENT_SIZES: {},
  CommentSkeleton: () => null,
}));
vi.mock("../../components/MemberAvatar", () => ({ MemberAvatar: () => null }));
vi.mock("../../components/MoreButton", () => ({ MoreButton: () => null }));
vi.mock("../likes/LikePill", () => ({ LikePill: () => null }));
vi.mock("../likes/use-like-press", () => ({ useLikePress: () => vi.fn() }));
vi.mock("../members/MemberLink", () => ({ MemberLink: () => null }));
vi.mock("../post-attachments/PostAttachmentView", () => ({
  PostAttachmentView: () => null,
}));
vi.mock("./topic-comments-api", () => ({
  commentTopicKey: () => "topic",
  fetchTopicComments: vi.fn(),
  likeTopicComment: vi.fn(),
}));

import { TopicComments } from "./TopicComments";
import {
  fetchTopicComments,
  type CommentTopic,
  type TopicComment,
} from "./topic-comments-api";

const comment = (id: string): TopicComment =>
  ({
    id,
    threadId: null,
    author: { userId: `author-of-${id}`, username: id, displayName: null },
    body: id,
    createdAt: "2026-12-01T00:00:00.000Z",
  }) as TopicComment;

const topic = { path: "/chunks/x/comments", query: "" } as CommentTopic;
const scrollIntoView = vi.fn();

const section = (
  focusCommentId: string | undefined,
  { refreshKey = 0, blocked = [] as string[] } = {},
) => (
  <TopicComments
    topic={topic}
    hidden={{ blockedUserIds: new Set(blocked), reportedIds: new Set() }}
    onActions={() => {}}
    onCompose={() => {}}
    refreshKey={refreshKey}
    focusCommentId={focusCommentId}
    scrollIntoView={scrollIntoView}
  />
);

const highlighted = () =>
  ["a", "b"].filter(
    (id) =>
      screen.queryByTestId(`topic-comment-${id}`)?.dataset.highlighted ===
      "true",
  );

beforeEach(() => {
  vi.useFakeTimers();
  scrollIntoView.mockReset();
  vi.mocked(fetchTopicComments)
    .mockReset()
    .mockImplementation(async () => [comment("a"), comment("b")]);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it("scrolls to the comment it was opened on, and highlights it for a moment", async () => {
  render(section("b"));
  expect(scrollIntoView).not.toHaveBeenCalled();
  await act(async () => {});

  expect(scrollIntoView).toHaveBeenCalledExactlyOnceWith(
    screen.getByTestId("topic-comment-b"),
  );
  expect(highlighted()).toEqual(["b"]);

  await act(async () => vi.advanceTimersByTime(10_000));
  expect(highlighted()).toEqual([]);
});

it("does not scroll again when the list is read again", async () => {
  const view = render(section("b"));
  await act(async () => {});
  await act(async () => view.rerender(section("b", { refreshKey: 1 })));

  expect(fetchTopicComments).toHaveBeenCalledTimes(2);
  expect(scrollIntoView).toHaveBeenCalledOnce();
});

it.each([
  ["opened for itself", undefined, []],
  ["opened on a comment that is gone", "deleted", []],
  ["opened on a comment of a member just blocked", "b", ["author-of-b"]],
])("stays at its top when %s", async (_why, focusCommentId, blocked) => {
  render(section(focusCommentId, { blocked }));
  await act(async () => {});

  expect(screen.getByTestId("topic-comment-a")).toBeTruthy();
  expect(scrollIntoView).not.toHaveBeenCalled();
  expect(highlighted()).toEqual([]);
});
