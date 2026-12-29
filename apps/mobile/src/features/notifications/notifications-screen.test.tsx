import type { ReactNode } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useAuth, type AuthStatus } from "../../auth/use-auth";
import { fetchAnnouncementPage } from "../announcements/announcements-api";
import type { MemberNotification } from "./MemberNotificationRow";
import {
  fetchNotificationPage,
  markNotificationsRead,
  type AppNotification,
} from "./notifications-api";

vi.mock("react-native", async () => {
  const { reactNativeMock } =
    await import("../../test-support/react-native-mock");
  return {
    ...reactNativeMock,
    // The pull itself is a button here.
    ScrollView: ({
      children,
      refreshControl,
    }: {
      children?: ReactNode;
      refreshControl?: ReactNode;
    }) => (
      <div>
        {refreshControl}
        {children}
      </div>
    ),
    RefreshControl: ({ onRefresh }: { onRefresh: () => void }) => (
      <button data-testid="pull" onClick={onRefresh} />
    ),
  };
});
const { push, language } = vi.hoisted(() => ({
  push: vi.fn(),
  language: { current: "en" },
}));
vi.mock("expo-router", () => ({
  Stack: {
    Screen: ({
      options,
    }: {
      options: { title: string; headerRight?: () => ReactNode };
    }) => (
      <header>
        <h1>{options.title}</h1>
        {options.headerRight?.()}
      </header>
    ),
  },
  useRouter: () => ({ push }),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: { label: string }) =>
      values ? `${key} ${values.label}` : key,
    i18n: { language: language.current },
  }),
}));
vi.mock("../../theme", () => ({
  useTheme: () => ({ colors: {} }),
  borderRadius: {},
  controlLabel: {},
  controlSize: {},
  spacing: {},
}));
vi.mock("../../auth/use-auth", () => ({ useAuth: vi.fn() }));
vi.mock("../../components", async () => {
  const box = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  return {
    Screen: box,
    ListSection: box,
    ListRow: ({
      title,
      trailing,
      accessibilityLabel,
      testID,
      onPress,
    }: {
      title: string;
      trailing?: ReactNode;
      accessibilityLabel?: string;
      testID?: string;
      onPress?: () => void;
    }) => (
      <button
        data-testid={testID}
        aria-label={accessibilityLabel}
        onClick={onPress}
      >
        {title}
        {trailing}
      </button>
    ),
    SkeletonListSection: () => <div data-testid="skeleton" />,
    ...(await import("../../components/SegmentedControl")),
    ...(await import("../../components/UnreadDot")),
  };
});
vi.mock("../../navigation/HeaderIconButton", () => ({
  HeaderIconButton: ({
    onPress,
    testID,
  }: {
    onPress: () => void;
    testID: string;
  }) => <button data-testid={testID} onClick={onPress} />,
}));
vi.mock("../../navigation/ScreenNoticeSnackbar", () => ({
  ScreenNoticeSnackbar: () => null,
}));
vi.mock("../moderation", () => ({ ModerationSnackbar: () => null }));
vi.mock("../own-problems/own-problems-api", () => ({
  OWN_PROBLEM_ROUTES: {
    puzzle: { practice: "/practice/puzzle" },
    memoryPosition: { practice: "/practice/position-memory" },
  },
}));
vi.mock("./MemberNotificationRow", () => ({
  MemberNotificationRow: ({
    notification,
    onOpen,
  }: {
    notification: MemberNotification;
    onOpen: () => void;
  }) => (
    <button
      data-testid={`notification-${notification.id}`}
      data-read={String(notification.read)}
      onClick={onOpen}
    />
  ),
}));
vi.mock("../announcements/announcements-api", () => ({
  fetchAnnouncementPage: vi.fn(),
}));
vi.mock("../../lib/format-local-date", () => ({
  formatLocalDate: () => "Dec 1",
}));
vi.mock("./notifications-api", () => ({
  fetchNotificationPage: vi.fn(),
  markNotificationsRead: vi.fn(),
}));

// The screen's test lives here because every file under `src/app` is a route.
import NotificationsScreen from "../../app/notifications";

const at = "2026-12-01T00:00:00.000Z";
const reply: AppNotification = {
  id: "n-1",
  kind: "commentReply",
  actor: { userId: "u2", username: "bob", displayName: null, avatarUrl: null },
  slug: "new-ranks",
  title: "New ranks",
  createdAt: at,
  read: false,
};
const sent: AppNotification = {
  id: "n-2",
  kind: "announcement",
  slug: "app-release",
  title: "The app is out",
  createdAt: at,
  read: false,
};
const ANNOUNCEMENTS = ["app-release", "new-ranks"].map((slug) => ({
  slug,
  title: slug,
  publishedAt: at,
  pinned: false,
}));

function as(status: AuthStatus) {
  vi.mocked(useAuth).mockReturnValue({ status } as ReturnType<typeof useAuth>);
}

/** What the server has for each tab. */
function serve(personal: AppNotification[], announcements: AppNotification[]) {
  vi.mocked(fetchNotificationPage).mockImplementation(async (tab) => {
    const items = tab === "personal" ? personal : announcements;
    return {
      items,
      page: 1,
      totalPages: 1,
      unreadCount: items.filter((item) => !item.read).length,
    };
  });
}

async function renderScreen() {
  const view = render(<NotificationsScreen />);
  await act(async () => {});
  return view;
}

async function press(testId: string) {
  await act(async () => {
    fireEvent.click(screen.getByTestId(testId));
  });
}

const MARK_ALL = "notifications-mark-all-read";
const PERSONAL_TAB = "notifications-tab-personal";
const ANNOUNCEMENTS_TAB = "notifications-tab-announcements";

beforeEach(() => {
  push.mockReset();
  language.current = "en";
  vi.mocked(markNotificationsRead).mockReset().mockResolvedValue(0);
  vi.mocked(fetchNotificationPage).mockReset();
  vi.mocked(fetchAnnouncementPage)
    .mockReset()
    .mockResolvedValue({ items: ANNOUNCEMENTS, page: 1, totalPages: 1 });
  as("signedIn");
  serve([reply], [sent]);
});
afterEach(cleanup);

describe("signed in", () => {
  it("opens on what is addressed to the player, with a dot on each tab that has something unread", async () => {
    await renderScreen();
    expect(screen.getByRole("heading").textContent).toBe("notifications.title");
    expect(screen.getByTestId("notification-n-1")).toBeTruthy();
    expect(screen.queryByTestId("announcement-app-release")).toBeNull();
    expect(screen.getByTestId(`${PERSONAL_TAB}-badge`)).toBeTruthy();
    expect(
      screen.getByTestId(ANNOUNCEMENTS_TAB).getAttribute("aria-label"),
    ).toBe("notifications.tabUnread notifications.tabs.announcements");
  });

  it("opens there even when only an announcement is unread", async () => {
    serve([{ ...reply, read: true }], [sent]);
    await renderScreen();
    expect(screen.getByTestId("notification-n-1")).toBeTruthy();
    expect(screen.queryByTestId(`${PERSONAL_TAB}-badge`)).toBeNull();
    expect(
      screen.getByTestId(PERSONAL_TAB).getAttribute("aria-label"),
    ).toBeNull();
    expect(screen.getByTestId(`${ANNOUNCEMENTS_TAB}-badge`)).toBeTruthy();
    expect(screen.queryByTestId(MARK_ALL)).toBeNull();
  });

  it("reads the announcements once their tab is opened, and lists all of them with the unread marked", async () => {
    await renderScreen();
    expect(fetchAnnouncementPage).not.toHaveBeenCalled();

    await press(ANNOUNCEMENTS_TAB);
    expect(
      screen.getByTestId("announcement-app-release").getAttribute("aria-label"),
    ).toBe("notifications.unread, app-release, Dec 1");
    expect(screen.getByTestId("announcement-new-ranks")).toBeTruthy();
    expect(screen.queryByTestId("announcement-new-ranks-unread")).toBeNull();

    await press(PERSONAL_TAB);
    await press(ANNOUNCEMENTS_TAB);
    expect(fetchAnnouncementPage).toHaveBeenCalledTimes(1);
  });

  it("opens an announcement and takes its dot and the tab's off", async () => {
    await renderScreen();
    await press(ANNOUNCEMENTS_TAB);
    await press("announcement-app-release");
    expect(push).toHaveBeenCalledExactlyOnceWith({
      pathname: "/announcements/[slug]",
      params: { slug: "app-release", title: "app-release" },
    });
    expect(screen.queryByTestId("announcement-app-release-unread")).toBeNull();
    expect(screen.queryByTestId(`${ANNOUNCEMENTS_TAB}-badge`)).toBeNull();
  });

  it("marks a personal notification read by its id as it opens", async () => {
    await renderScreen();
    await press("notification-n-1");
    expect(markNotificationsRead).toHaveBeenCalledExactlyOnceWith({
      id: "n-1",
    });
    expect(screen.getByTestId("notification-n-1").dataset.read).toBe("true");
    expect(screen.queryByTestId(`${PERSONAL_TAB}-badge`)).toBeNull();
    expect(push).toHaveBeenCalledExactlyOnceWith({
      pathname: "/announcements/[slug]",
      params: { slug: "new-ranks", title: "New ranks" },
    });
  });

  const { actor } = reply as MemberNotification;
  const about = { id: "n-3", actor, createdAt: at, read: false };
  const chunk = { slug: "rook-battery", title: "Rook battery" };
  it.each<[string, AppNotification, object]>([
    [
      "an announcement",
      { ...reply, id: "n-3", commentId: "m-1" } as AppNotification,
      {
        pathname: "/announcements/[slug]",
        params: { slug: "new-ranks", title: "New ranks", comment: "m-1" },
      },
    ],
    [
      "a chunk",
      { ...about, kind: "chunkCommentReply", ...chunk, commentId: "m-1" },
      { pathname: "/chunks/[slug]", params: { ...chunk, comment: "m-1" } },
    ],
    [
      "a post",
      {
        ...about,
        kind: "postReply",
        topicKind: "squares",
        topicKey: "e4",
        postId: "p-1",
        commentId: "m-1",
      },
      {
        pathname: "/topics/posts/[postId]",
        params: { postId: "p-1", kind: "squares", key: "e4", comment: "m-1" },
      },
    ],
    [
      "a chunk itself, at its top",
      { ...about, kind: "chunkLike", ...chunk },
      { pathname: "/chunks/[slug]", params: chunk },
    ],
  ])("opens on the comment under %s", async (_page, notification, route) => {
    serve([notification], []);
    await renderScreen();
    await press("notification-n-3");
    expect(push).toHaveBeenCalledExactlyOnceWith(route);
  });

  it("opens the suggestions for the player's problem, and the problem once theirs is accepted", async () => {
    const on = (
      id: string,
      kind: "positionEditRequest" | "positionEditRequestAccepted",
      problemType: "puzzle" | "memoryPosition",
    ): AppNotification => ({
      id,
      kind,
      actor: {
        userId: "u2",
        username: "bob",
        displayName: null,
        avatarUrl: null,
      },
      createdAt: at,
      read: false,
      problemType,
      problemId: "p1",
      title: "Mate in two",
    });
    serve(
      [
        on("n-3", "positionEditRequest", "puzzle"),
        on("n-4", "positionEditRequest", "memoryPosition"),
        on("n-5", "positionEditRequestAccepted", "puzzle"),
      ],
      [],
    );
    await renderScreen();
    await press("notification-n-3");
    await press("notification-n-4");
    await press("notification-n-5");
    expect(push.mock.calls).toEqual([
      [{ pathname: "/practice/puzzle/edit-requests", params: { id: "p1" } }],
      [
        {
          pathname: "/practice/position-memory/edit-requests",
          params: { id: "p1" },
        },
      ],
      [
        {
          pathname: "/practice/puzzle/[id]",
          params: { id: "p1", title: "Mate in two" },
        },
      ],
    ]);
  });

  it("opens the problem a notification is about", async () => {
    const on = (
      id: string,
      problemType: "puzzle" | "memoryPosition",
    ): AppNotification => ({
      id,
      kind: problemType === "puzzle" ? "problemCommentReply" : "problemLike",
      actor: {
        userId: "u2",
        username: "bob",
        displayName: null,
        avatarUrl: null,
      },
      createdAt: at,
      read: false,
      problemType,
      problemId: "p1",
      title: "Mate in two",
    });
    serve([on("n-3", "puzzle"), on("n-4", "memoryPosition")], []);
    await renderScreen();
    await press("notification-n-3");
    await press("notification-n-4");
    const params = { id: "p1", title: "Mate in two" };
    expect(push.mock.calls).toEqual([
      [{ pathname: "/practice/puzzle/[id]", params }],
      [{ pathname: "/practice/position-memory/[id]", params }],
    ]);
  });

  it("marks all as read on the tab on screen only", async () => {
    await renderScreen();
    await press(MARK_ALL);
    expect(markNotificationsRead).toHaveBeenCalledExactlyOnceWith({
      all: "personal",
    });
    expect(screen.queryByTestId(MARK_ALL)).toBeNull();
    expect(screen.getByTestId(`${ANNOUNCEMENTS_TAB}-badge`)).toBeTruthy();

    await press(ANNOUNCEMENTS_TAB);
    await press(MARK_ALL);
    expect(markNotificationsRead).toHaveBeenLastCalledWith({
      all: "announcements",
    });
    expect(screen.queryByTestId(`${ANNOUNCEMENTS_TAB}-badge`)).toBeNull();
  });

  it("pulls to refresh the tab on screen", async () => {
    await renderScreen();
    vi.mocked(fetchNotificationPage).mockClear();
    await press("pull");
    expect(vi.mocked(fetchNotificationPage).mock.calls).toEqual([
      ["personal", 1, "en"],
    ]);

    await press(ANNOUNCEMENTS_TAB);
    vi.mocked(fetchNotificationPage).mockClear();
    vi.mocked(fetchAnnouncementPage).mockClear();
    await press("pull");
    expect(vi.mocked(fetchNotificationPage).mock.calls).toEqual([
      ["announcements", 1, "en"],
    ]);
    expect(fetchAnnouncementPage).toHaveBeenCalledExactlyOnceWith(1, "en");
  });

  it("reads both lists again in a new language", async () => {
    const { rerender } = await renderScreen();
    await press(ANNOUNCEMENTS_TAB);
    await press(PERSONAL_TAB);
    language.current = "es";
    await act(async () => rerender(<NotificationsScreen />));
    expect(fetchNotificationPage).toHaveBeenCalledWith("personal", 1, "es");
    expect(fetchAnnouncementPage).toHaveBeenLastCalledWith(1, "es");
  });
});

describe("without an account", () => {
  it.each<AuthStatus>(["signedOut", "unavailable"])(
    "lists the announcements without tabs or dots, asking nothing of the notifications (%s)",
    async (status) => {
      as(status);
      await renderScreen();
      await press("pull");
      expect(screen.getByRole("heading").textContent).toBe(
        "announcements.title",
      );
      expect(screen.getByTestId("announcement-app-release")).toBeTruthy();
      expect(
        screen.queryByTestId("announcement-app-release-unread"),
      ).toBeNull();
      expect(screen.queryByTestId(PERSONAL_TAB)).toBeNull();
      expect(screen.queryByTestId(MARK_ALL)).toBeNull();
      expect(fetchNotificationPage).not.toHaveBeenCalled();
      expect(markNotificationsRead).not.toHaveBeenCalled();
    },
  );

  it("drops the last account's notifications on signing out", async () => {
    const { rerender } = await renderScreen();
    as("signedOut");
    await act(async () => rerender(<NotificationsScreen />));
    expect(screen.queryByTestId("notification-n-1")).toBeNull();

    vi.mocked(fetchNotificationPage).mockReturnValue(new Promise(() => {}));
    as("signedIn");
    await act(async () => rerender(<NotificationsScreen />));
    expect(screen.queryByTestId("notification-n-1")).toBeNull();
    expect(screen.getByTestId("skeleton")).toBeTruthy();
  });
});

it("shows only the placeholder, and asks for nothing, while the session is read", async () => {
  as("loading");
  await renderScreen();
  expect(screen.getByTestId("skeleton")).toBeTruthy();
  expect(screen.queryByTestId(PERSONAL_TAB)).toBeNull();
  expect(fetchNotificationPage).not.toHaveBeenCalled();
  expect(fetchAnnouncementPage).not.toHaveBeenCalled();
});
