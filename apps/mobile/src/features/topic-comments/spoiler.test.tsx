import type { ReactNode } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

type Pressed = { pressed: boolean };
vi.mock("react-native", () => ({
  View: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  Text: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
  Pressable: ({
    children,
    onPress,
    testID,
  }: {
    children?: ReactNode | ((state: Pressed) => ReactNode);
    onPress?: () => void;
    testID?: string;
  }) => (
    <button data-testid={testID} onClick={onPress}>
      {typeof children === "function" ? children({ pressed: false }) : children}
    </button>
  ),
  StyleSheet: { create: (styles: unknown) => styles },
}));
vi.mock("@expo/vector-icons", () => ({ Ionicons: () => null }));
vi.mock("expo-router", async () => {
  const { useEffect } = await import("react");
  return {
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});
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
vi.mock("../../auth/membership", () => ({
  hasUsername: () => true,
  viewerAvatarUrl: () => null,
}));
vi.mock("../../auth/use-auth", () => ({
  useAuth: () => ({ status: "signedIn", account: { userId: "me" } }),
}));
vi.mock("../../components", () => ({
  BottomSheet: ({
    visible,
    children,
    footer,
  }: {
    visible: boolean;
    children?: ReactNode;
    footer?: ReactNode;
  }) =>
    visible ? (
      <section>
        {children}
        {footer}
      </section>
    ) : null,
  Button: ({ onPress, testID }: { onPress: () => void; testID?: string }) => (
    <button data-testid={testID} onClick={onPress} />
  ),
  FormError: () => null,
  ListIcon: () => null,
  ListRow: () => null,
  ListSection: ({ children }: { children?: ReactNode }) => (
    <div>{children}</div>
  ),
  SwitchRow: ({
    value,
    onChange,
    testID,
  }: {
    value: boolean;
    onChange: (value: boolean) => void;
    testID?: string;
  }) => (
    <button
      role="switch"
      aria-checked={value}
      data-testid={testID}
      onClick={() => onChange(!value)}
    />
  ),
  TextField: ({
    value,
    onChangeText,
    testID,
  }: {
    value: string;
    onChangeText: (text: string) => void;
    testID?: string;
  }) => (
    <input
      data-testid={testID}
      value={value}
      onChange={(event) => onChangeText(event.target.value)}
    />
  ),
}));
vi.mock("../../components/CommentSkeleton", () => ({
  COMMENT_SIZES: {},
  CommentSkeleton: () => null,
}));
vi.mock("../../components/MemberAvatar", () => ({ MemberAvatar: () => null }));
vi.mock("../../components/MoreButton", () => ({ MoreButton: () => null }));
vi.mock("../../components/OwnContentActions", () => ({
  OwnContentActions: () => null,
}));
vi.mock("../../lib/confirm-delete", () => ({ confirmDelete: vi.fn() }));
vi.mock("../account/TermsAgreementField", () => ({
  TermsAgreementField: () => null,
}));
vi.mock("../shared-games/publish-api", () => ({ TERMS_REQUIRED_ERROR: "x" }));
vi.mock("../shared-games/use-terms-gate", () => ({
  useTermsGate: () => ({
    satisfied: true,
    status: "accepted",
    ensureAccepted: async () => null,
    onRefused: () => undefined,
  }),
}));
vi.mock("../likes/LikePill", () => ({ LikePill: () => null }));
vi.mock("../likes/use-like-press", () => ({ useLikePress: () => vi.fn() }));
vi.mock("../members/MemberLink", () => ({ MemberLink: () => null }));
vi.mock("../post-attachments/PostAttachmentView", () => ({
  PostAttachmentView: () => <i data-testid="attachment" />,
}));
vi.mock("./topic-comments-api", () => ({
  commentTopicKey: ({ path }: { path: string }) => path,
  commentErrorKey: (code: string) => code,
  fetchTopicComments: vi.fn(),
  postTopicComment: vi.fn(),
  editTopicComment: vi.fn(),
  deleteTopicComment: vi.fn(),
  likeTopicComment: vi.fn(),
}));

import {
  TopicCommentComposerSheet,
  type CommentComposeTarget,
} from "./TopicCommentComposerSheet";
import { TopicComments } from "./TopicComments";
import {
  editTopicComment,
  fetchTopicComments,
  postTopicComment,
  type CommentTopic,
  type TopicComment,
} from "./topic-comments-api";

const PUZZLE: CommentTopic = {
  path: "/puzzles/z1/comments",
  hasSpoilers: true,
};
const CHUNK: CommentTopic = { path: "/chunks/a/comments" };
const SPOILER: TopicComment = {
  id: "c1",
  threadId: null,
  body: "Qh7 mates",
  createdAt: "2026-12-18T09:00:00.000Z",
  edited: false,
  author: { userId: "u2", username: "bob", displayName: null, avatarUrl: null },
  self: false,
  likeCount: 0,
  liked: false,
  checked: true,
  spoiler: true,
  attachments: { hasOther: true },
};

beforeEach(() => {
  vi.mocked(fetchTopicComments).mockReset().mockResolvedValue([]);
  vi.mocked(postTopicComment).mockReset().mockResolvedValue({ id: "c9" });
  vi.mocked(editTopicComment).mockReset().mockResolvedValue({ ok: true });
});
afterEach(cleanup);

const press = (testID: string) =>
  act(async () => {
    fireEvent.click(screen.getByTestId(testID));
  });

it("covers a comment that contains the solution, attachments included, until it is tapped", async () => {
  vi.mocked(fetchTopicComments).mockResolvedValue([
    SPOILER,
    { ...SPOILER, id: "c2", body: "Lovely", spoiler: undefined },
  ]);
  await act(async () => {
    render(
      <TopicComments
        topic={PUZZLE}
        hidden={{ blockedUserIds: new Set(), reportedIds: new Set() }}
        onActions={vi.fn()}
        onCompose={vi.fn()}
        refreshKey={0}
        scrollIntoView={vi.fn()}
      />,
    );
  });
  expect(screen.queryByText("Qh7 mates")).toBeNull();
  expect(screen.getAllByTestId("attachment")).toHaveLength(1);
  expect(screen.getByText("Lovely")).toBeTruthy();

  await press("topic-comment-c1-spoiler");
  expect(screen.getByText("Qh7 mates")).toBeTruthy();
  expect(screen.getAllByTestId("attachment")).toHaveLength(2);
});

function openComposer(topic: CommentTopic, target: CommentComposeTarget) {
  render(
    <TopicCommentComposerSheet
      topic={topic}
      target={target}
      onClose={vi.fn()}
      onChanged={vi.fn()}
    />,
  );
}

it("sends the mark with a puzzle's comment, off until it is switched on", async () => {
  openComposer(PUZZLE, { kind: "comment" });
  const mark = screen.getByTestId("comment-spoiler");
  expect(mark.getAttribute("aria-checked")).toBe("false");
  await press("comment-spoiler");
  fireEvent.change(screen.getByTestId("comment-body"), {
    target: { value: "Qh7" },
  });
  await press("comment-submit");
  expect(postTopicComment).toHaveBeenCalledWith(PUZZLE, "Qh7", undefined, true);
  // Stored: the next comment starts unmarked.
  expect(mark.getAttribute("aria-checked")).toBe("false");
});

it("starts an edit from the comment's own mark", async () => {
  openComposer(PUZZLE, { kind: "edit", comment: SPOILER });
  expect(
    screen.getByTestId("comment-spoiler").getAttribute("aria-checked"),
  ).toBe("true");
  await press("comment-spoiler");
  await press("comment-submit");
  expect(editTopicComment).toHaveBeenCalledWith(
    PUZZLE,
    "c1",
    "Qh7 mates",
    false,
  );
});

it("asks for no mark under a topic without solutions", () => {
  openComposer(CHUNK, { kind: "comment" });
  expect(screen.queryByTestId("comment-spoiler")).toBeNull();
});
