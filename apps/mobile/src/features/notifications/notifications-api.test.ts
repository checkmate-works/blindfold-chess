import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../auth/api-client");

import {
  jsonResponse as json,
  captivePortalResponse as portalPage,
} from "../../auth/__test-support__/responses";
import { callMobileApi } from "../../auth/api-client";
import {
  fetchNotificationPage,
  fetchUnreadNotificationCount,
  markNotificationsRead,
} from "./notifications-api";

const api = vi.mocked(callMobileApi);

const notification = {
  id: "n-1",
  kind: "announcement",
  slug: "app-release",
  title: "The app is out",
  createdAt: "2026-12-01T00:00:00.000Z",
  read: false,
};

beforeEach(() => {
  api.mockReset();
});

describe("fetchNotificationPage", () => {
  it("asks for the page in the app's language with the token", async () => {
    api.mockResolvedValue(
      json({ items: [], page: 2, totalPages: 2, unreadCount: 0 }),
    );
    await fetchNotificationPage(2, "pt-BR");
    expect(api).toHaveBeenCalledWith("/notifications?page=2&locale=pt-BR");
  });

  it("keeps well-formed items of a known kind and drops the rest", async () => {
    api.mockResolvedValue(
      json({
        items: [
          notification,
          { ...notification, id: "n-2", kind: "follow" },
          { ...notification, id: "n-3", read: "no" },
        ],
        page: 1,
        totalPages: 1,
        unreadCount: 3,
      }),
    );
    await expect(fetchNotificationPage(1, "en")).resolves.toEqual({
      items: [notification],
      page: 1,
      totalPages: 1,
      unreadCount: 3,
    });
  });

  it("resolves to failed on a body without the count, a portal page, offline or a non-2xx", async () => {
    api.mockResolvedValue(json({ items: [], page: 1, totalPages: 1 }));
    await expect(fetchNotificationPage(1, "en")).resolves.toBe("failed");
    api.mockResolvedValue(portalPage());
    await expect(fetchNotificationPage(1, "en")).resolves.toBe("failed");
    api.mockResolvedValue("signedOut");
    await expect(fetchNotificationPage(1, "en")).resolves.toBe("failed");
    api.mockResolvedValue(json({ error: "temporarilyUnavailable" }, 503));
    await expect(fetchNotificationPage(1, "en")).resolves.toBe("failed");
  });
});

describe("fetchUnreadNotificationCount", () => {
  it("reads the count", async () => {
    api.mockResolvedValue(json({ unreadCount: 4 }));
    await expect(fetchUnreadNotificationCount()).resolves.toBe(4);
    expect(api).toHaveBeenCalledWith("/notifications/unread-count");
  });

  it("resolves to failed without one", async () => {
    api.mockResolvedValue(json({}));
    await expect(fetchUnreadNotificationCount()).resolves.toBe("failed");
    api.mockResolvedValue("offline");
    await expect(fetchUnreadNotificationCount()).resolves.toBe("failed");
  });
});

describe("markNotificationsRead", () => {
  it("posts the slug, or all, and reads the count left", async () => {
    api.mockResolvedValue(json({ unreadCount: 1 }));
    await expect(markNotificationsRead({ slug: "app-release" })).resolves.toBe(
      1,
    );
    expect(api).toHaveBeenCalledWith("/notifications/read", {
      method: "POST",
      body: { slug: "app-release" },
    });
    await markNotificationsRead("all");
    expect(api).toHaveBeenLastCalledWith("/notifications/read", {
      method: "POST",
      body: { all: true },
    });
  });

  it("resolves to failed on a non-2xx", async () => {
    api.mockResolvedValue(json({ error: "invalid_input" }, 400));
    await expect(markNotificationsRead("all")).resolves.toBe("failed");
  });
});
