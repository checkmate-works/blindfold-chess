import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({
  View: ({
    children,
    testID,
    accessibilityLabel,
  }: {
    children?: ReactNode;
    testID?: string;
    accessibilityLabel?: string;
  }) => (
    <div data-testid={testID} aria-label={accessibilityLabel}>
      {children}
    </div>
  ),
  Text: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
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
  Image: ({
    source,
    testID,
    onError,
  }: {
    source: { uri: string };
    testID?: string;
    onError?: () => void;
  }) => <img data-testid={testID} src={source.uri} alt="" onError={onError} />,
  StyleSheet: { create: (styles: unknown) => styles },
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) =>
      values ? `${key} ${JSON.stringify(values)}` : key,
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
vi.mock("../../components", () => ({
  UnreadDot: ({ testID }: { testID?: string }) => <b data-testid={testID} />,
}));
vi.mock("@expo/vector-icons/Ionicons", () => ({
  default: ({ name }: { name: string }) => <i data-icon={name} />,
}));
const openRootScreen = vi.fn();
vi.mock("../../navigation/use-open-root-screen", () => ({
  useOpenRootScreen: () => openRootScreen,
}));
vi.mock("../announcements/announcements-api", () => ({
  formatAnnouncementDate: () => "Dec 1",
}));
vi.mock("../leaderboard/leaderboard-route", () => ({
  boardTitle: (_t: unknown, module: string, key: string) => `${module}/${key}`,
}));

import { MemberNotificationRow } from "./MemberNotificationRow";
import type { MemberNotification } from "./MemberNotificationRow";

const actor = {
  userId: "u2",
  username: "bob",
  displayName: "Bob",
  avatarUrl: null,
};
const follow: MemberNotification = {
  id: "n1",
  kind: "follow",
  actor,
  createdAt: "2026-12-01T00:00:00.000Z",
  read: false,
};

afterEach(() => {
  cleanup();
  openRootScreen.mockReset();
});

function renderRow(notification: MemberNotification) {
  const onOpen = vi.fn();
  render(<MemberNotificationRow notification={notification} onOpen={onOpen} />);
  return { onOpen };
}

describe("MemberNotificationRow", () => {
  it("says what the actor did, when, and that it is unread", () => {
    renderRow(follow);

    expect(
      screen.getByLabelText(
        'notifications.unread, notifications.member.follow {"name":"Bob"}, Dec 1',
      ),
    ).toBeTruthy();
    expect(screen.getByTestId("notification-n1-unread")).toBeTruthy();
  });

  it("names what a like or a reply is about", () => {
    renderRow({
      ...follow,
      kind: "rankUpdateLike",
      module: "square_colors",
      leaderboardKey: "default",
      read: true,
    });
    renderRow({
      ...follow,
      id: "n2",
      kind: "commentReply",
      slug: "notice",
      title: "Notice",
      read: true,
    });

    expect(
      screen.getByLabelText(
        'notifications.member.rankUpdateLike {"name":"Bob"}, square_colors/default · Dec 1',
      ),
    ).toBeTruthy();
    expect(
      screen.getByLabelText(
        'notifications.member.commentReply {"name":"Bob"}, Notice · Dec 1',
      ),
    ).toBeTruthy();
    expect(screen.queryByTestId("notification-n2-unread")).toBeNull();
  });

  it("says what was done to the player's published game or their comment on one, with only the date under it", () => {
    renderRow({
      ...follow,
      kind: "gameCommentReply",
      gameId: "game-1",
      commentId: "c-1",
      ply: 4,
    });
    renderRow({ ...follow, id: "n2", kind: "gameLike", gameId: "game-1" });

    expect(
      screen.getByLabelText(
        'notifications.unread, notifications.member.gameCommentReply {"name":"Bob"}, Dec 1',
      ),
    ).toBeTruthy();
    expect(
      screen.getByLabelText(
        'notifications.unread, notifications.member.gameLike {"name":"Bob"}, Dec 1',
      ),
    ).toBeTruthy();
  });

  it("opens the notification and the actor's profile from two buttons, with no Report and Block of its own", () => {
    const { onOpen } = renderRow(follow);

    fireEvent.click(screen.getByTestId("notification-n1"));
    expect(onOpen).toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("notification-n1-actor"));
    expect(openRootScreen).toHaveBeenCalledWith({
      pathname: "/members/[username]",
      params: { username: "bob" },
    });

    expect(screen.queryByTestId("notification-n1-actions")).toBeNull();
  });
});
