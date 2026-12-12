import type {
  MobileNotification,
  MobileNotificationPage,
} from "@blindfold-chess/features/mobile-api";

import { isRecord } from "../../auth/json-guards";
import { readMobileJson } from "../../auth/read-mobile-json";

/**
 * In-app notifications (サイト内通知): the announcements the operators
 * published with "send notification" on. Which notifications reach the app,
 * and why the others stay on the web, is decided on the server (the module
 * TSDoc of the web's `lib/mobile-api/notifications.ts`); the app shows what
 * it is given.
 *
 * Every call needs a signed-in user. As in `announcements-api.ts`, a 2xx is
 * not proof of a JSON body from our API, so every body is checked for the
 * fields the screens use, and anything else becomes "failed".
 */

export type AppNotification = MobileNotification;
export type NotificationPage = MobileNotificationPage;

function isNotification(v: unknown): v is AppNotification {
  return (
    isRecord(v) &&
    typeof v.id === "string" &&
    v.kind === "announcement" &&
    typeof v.slug === "string" &&
    typeof v.title === "string" &&
    typeof v.createdAt === "string" &&
    typeof v.read === "boolean"
  );
}

function readUnreadCount(body: unknown): number | "failed" {
  return isRecord(body) && typeof body.unreadCount === "number"
    ? body.unreadCount
    : "failed";
}

/**
 * One page of the signed-in user's notifications, newest first, titled in
 * `locale` where the announcement has that translation.
 *
 * Never rejects. "failed" covers signed out, no response, a non-2xx, and a
 * 2xx whose body lacks the page numbers, the count or the item list. Items
 * of a kind this version does not know are dropped rather than failing the
 * page, so a kind added on the server later does not break an older app.
 */
export async function fetchNotificationPage(
  page: number,
  locale: string,
): Promise<NotificationPage | "failed"> {
  const query = `page=${page}&locale=${encodeURIComponent(locale)}`;
  const result = await readMobileJson(`/notifications?${query}`);
  if ("error" in result) return "failed";
  const body = result.body;
  if (
    !isRecord(body) ||
    !Array.isArray(body.items) ||
    typeof body.page !== "number" ||
    typeof body.totalPages !== "number" ||
    typeof body.unreadCount !== "number"
  ) {
    return "failed";
  }
  return {
    items: body.items.filter(isNotification),
    page: body.page,
    totalPages: body.totalPages,
    unreadCount: body.unreadCount,
  };
}

/** How many notifications are unread, or "failed". Never rejects. */
export async function fetchUnreadNotificationCount(): Promise<
  number | "failed"
> {
  const result = await readMobileJson("/notifications/unread-count");
  return "error" in result ? "failed" : readUnreadCount(result.body);
}

/**
 * Marks read the notifications of the announcement `slug`, or with `"all"`
 * every notification the app lists, and resolves to the unread count left.
 * Never rejects; "failed" leaves them as they were, to be marked the next
 * time.
 */
export async function markNotificationsRead(
  which: { slug: string } | "all",
): Promise<number | "failed"> {
  const result = await readMobileJson("/notifications/read", {
    method: "POST",
    body: which === "all" ? { all: true } : { slug: which.slug },
  });
  return "error" in result ? "failed" : readUnreadCount(result.body);
}
