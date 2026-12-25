import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { appendUnlisted } from "../../lib/append-unlisted";
import type { MemberNotification } from "./MemberNotificationRow";
import {
  fetchNotificationPage,
  markNotificationsRead,
  type NotificationPage,
} from "./notifications-api";

type PersonalPage = Omit<NotificationPage, "items"> & {
  items: MemberNotification[];
};

export type NotificationList = {
  /** What has been read so far; `null` until the first page answers. */
  list: PersonalPage | "failed" | null;
  /** How many are unread over every page; 0 while that is not known. */
  unreadCount: number;
  loadingMore: boolean;
  /** Reads the next page onto the end. A failed one leaves the list as it is. */
  loadMore: () => Promise<void>;
  /** Reads the first page again, in place of what is listed. */
  reload: () => Promise<void>;
  /** Marks the notification `id` read, here at once and on the server. */
  markRead: (id: string) => void;
  /** Marks every personal notification read, here at once and on the server. */
  markAllRead: () => void;
};

/** `kind` is checked although the server was asked for no announcement. */
async function fetchPersonalPage(
  page: number,
  language: string,
): Promise<PersonalPage | "failed"> {
  const answer = await fetchNotificationPage("personal", page, language);
  if (answer === "failed") return "failed";
  return {
    ...answer,
    items: answer.items.filter((item) => item.kind !== "announcement"),
  };
}

/**
 * The notifications addressed to the signed-in player (the "Activity" tab),
 * newest first, a page of the server's at a time, read again when the app's
 * language changes.
 *
 * `enabled` is whether the player is signed in. While it is false nothing is
 * asked of the server and nothing is kept, so one account's notifications
 * are never drawn for the next.
 */
export function useNotificationList(enabled: boolean): NotificationList {
  const language = useTranslation().i18n.language;
  const [list, setList] = useState<NotificationList["list"]>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  if (!enabled && list !== null) setList(null);
  // The latest first-page read: an answer to an earlier one (another
  // language's or account's, or a page after a list since replaced) is
  // dropped.
  const latestRead = useRef(0);

  const reload = useCallback(async () => {
    const read = ++latestRead.current;
    if (!enabled) return;
    const first = await fetchPersonalPage(1, language);
    if (read === latestRead.current) setList(first);
  }, [enabled, language]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const loadMore = async () => {
    if (list === null || list === "failed") return;
    const read = latestRead.current;
    setLoadingMore(true);
    const next = await fetchPersonalPage(list.page + 1, language);
    setLoadingMore(false);
    // A failed page leaves the list as it is; the row stays to try again.
    if (next === "failed" || read !== latestRead.current) return;
    // Onto the list as it is now: a row may have been read meanwhile.
    setList((current) =>
      current === null || current === "failed"
        ? current
        : {
            ...next,
            items: appendUnlisted(current.items, next.items, (item) => item.id),
          },
    );
  };

  const markRead = (id: string) => {
    setList((current) => {
      if (current === null || current === "failed") return current;
      const wasUnread = current.items.some(
        (item) => item.id === id && !item.read,
      );
      return {
        ...current,
        items: current.items.map((item) =>
          item.id === id ? { ...item, read: true } : item,
        ),
        unreadCount: Math.max(0, current.unreadCount - (wasUnread ? 1 : 0)),
      };
    });
    void markNotificationsRead({ id });
  };

  const markAllRead = () => {
    // The count goes to 0 at once: the server marks the pages not read here
    // as well.
    setList((current) =>
      current === null || current === "failed"
        ? current
        : {
            ...current,
            items: current.items.map((item) => ({ ...item, read: true })),
            unreadCount: 0,
          },
    );
    void markNotificationsRead({ all: "personal" });
  };

  return {
    list,
    unreadCount: list === null || list === "failed" ? 0 : list.unreadCount,
    loadingMore,
    loadMore,
    reload,
    markRead,
    markAllRead,
  };
}
