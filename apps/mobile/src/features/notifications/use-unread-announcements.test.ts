import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  fetchNotificationPage,
  markNotificationsRead,
  type NotificationPage,
} from "./notifications-api";
import { useUnreadAnnouncements } from "./use-unread-announcements";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ i18n: { language: "en" } }),
}));
vi.mock("./notifications-api", () => ({
  fetchNotificationPage: vi.fn(),
  markNotificationsRead: vi.fn(),
}));

const read = vi.mocked(fetchNotificationPage);

function page(
  rows: readonly { slug: string; read: boolean }[],
  unreadCount: number,
): NotificationPage {
  return {
    items: rows.map((row, i) => ({
      ...row,
      id: `n-${i}`,
      kind: "announcement",
      title: row.slug,
      createdAt: "2026-12-01T00:00:00.000Z",
    })),
    page: 1,
    totalPages: 1,
    unreadCount,
  };
}

const TWO_UNREAD = page(
  [
    { slug: "app-release", read: false },
    { slug: "maintenance", read: true },
    { slug: "new-ranks", read: false },
  ],
  2,
);

beforeEach(() => {
  read.mockReset().mockResolvedValue(TWO_UNREAD);
  vi.mocked(markNotificationsRead).mockReset();
});

async function renderUnread() {
  const hook = renderHook(
    ({ enabled }: { enabled: boolean }) => useUnreadAnnouncements(enabled),
    { initialProps: { enabled: true } },
  );
  await waitFor(() => expect(hook.result.current.count).toBe(2));
  return hook;
}

describe("useUnreadAnnouncements", () => {
  it("names the announcements with an unread notification and counts them", async () => {
    const { result } = await renderUnread();
    expect(read).toHaveBeenCalledExactlyOnceWith("announcements", 1, "en");
    expect([...result.current.slugs]).toEqual(["app-release", "new-ranks"]);
  });

  it("takes the mark off the opened announcement, leaving the server to its screen", async () => {
    const { result } = await renderUnread();
    act(() => result.current.markRead("app-release"));
    expect([...result.current.slugs]).toEqual(["new-ranks"]);
    expect(result.current.count).toBe(1);

    act(() => result.current.markRead("maintenance"));
    expect(result.current.count).toBe(1);
    expect(markNotificationsRead).not.toHaveBeenCalled();
  });

  it("keeps the server's count when more are unread than the page lists", async () => {
    read.mockResolvedValue(page([{ slug: "app-release", read: false }], 2));
    const { result } = await renderUnread();
    act(() => result.current.markRead("app-release"));
    expect(result.current.slugs.size).toBe(0);
    expect(result.current.count).toBe(1);
  });

  it("marks all of the announcements read here and on the server", async () => {
    const { result } = await renderUnread();
    act(() => result.current.markAllRead());
    expect(result.current.slugs.size).toBe(0);
    expect(result.current.count).toBe(0);
    expect(markNotificationsRead).toHaveBeenCalledExactlyOnceWith({
      all: "announcements",
    });
  });

  it("marks nothing on a failed read, and changes no mark on a later one", async () => {
    read.mockResolvedValue("failed");
    const failed = renderHook(() => useUnreadAnnouncements(true));
    await act(async () => {});
    expect(failed.result.current.slugs.size).toBe(0);
    expect(failed.result.current.count).toBe(0);

    read.mockResolvedValue(TWO_UNREAD);
    const { result } = await renderUnread();
    read.mockResolvedValue("failed");
    await act(() => result.current.reload());
    expect(result.current.count).toBe(2);
  });

  it("asks nothing signed out, and drops what the last account had unread", async () => {
    const { result, rerender } = await renderUnread();
    rerender({ enabled: false });
    expect(result.current.slugs.size).toBe(0);
    expect(result.current.count).toBe(0);
    expect(read).toHaveBeenCalledTimes(1);
  });
});
