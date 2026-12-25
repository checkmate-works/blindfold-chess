import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  fetchNotificationPage,
  markNotificationsRead,
} from "./notifications-api";

/** `slugs` has one entry per unread notification listed. */
type Unread = { slugs: readonly string[]; count: number };

const NONE: Unread = { slugs: [], count: 0 };

export type UnreadAnnouncements = {
  /** The announcements to draw the unread dot on. */
  slugs: ReadonlySet<string>;
  /** How many are unread, those not among `slugs` included. */
  count: number;
  reload: () => Promise<void>;
  /**
   * Takes the mark off `slug` here only: the announcement's own screen is
   * what tells the server, wherever it was opened from.
   */
  markRead: (slug: string) => void;
  /** Marks every announcement read, here at once and on the server. */
  markAllRead: () => void;
};

/**
 * Which announcements the signed-in player has yet to read, to lay over the
 * list of announcements (`useAnnouncementList`).
 *
 * @description
 * The two are read apart and joined here by slug. The list is public and
 * asked for without a token, so the server answers everyone from one shared
 * cache; were it to say what is unread, it would have to be read for each
 * member. What is unread is the player's announcement notifications: one
 * exists only for an announcement the operators chose to show as unread, and
 * an announcement without one is simply not marked.
 *
 * Only the first page (20) of those notifications is read. They are deleted
 * after 90 days, and about seven are sent in that time, so one page holds
 * them all. Were there ever more, an older unread announcement would go
 * without its dot in the list, but `count` is the server's over every page:
 * the tab's dot stays right, and "Mark all as read" clears it.
 *
 * A read that fails marks nothing: there is no dot until one succeeds, and
 * one that fails later leaves the dots as they were rather than changing
 * them on a guess, as the bell does. `enabled` is whether the player is
 * signed in; while it is false nothing is asked of the server and nothing is
 * kept for the next account.
 */
export function useUnreadAnnouncements(enabled: boolean): UnreadAnnouncements {
  const language = useTranslation().i18n.language;
  const [unread, setUnread] = useState(NONE);
  if (!enabled && unread !== NONE) setUnread(NONE);
  // An answer to any read but the latest (another account's) is dropped.
  const latestRead = useRef(0);

  const reload = useCallback(async () => {
    const read = ++latestRead.current;
    if (!enabled) return;
    const page = await fetchNotificationPage("announcements", 1, language);
    if (page === "failed" || read !== latestRead.current) return;
    setUnread({
      slugs: page.items.flatMap((item) =>
        item.kind === "announcement" && !item.read ? [item.slug] : [],
      ),
      count: page.unreadCount,
    });
  }, [enabled, language]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const slugs = useMemo(() => new Set(unread.slugs), [unread.slugs]);

  const markRead = (slug: string) =>
    setUnread((current) => {
      const left = current.slugs.filter((s) => s !== slug);
      const marked = current.slugs.length - left.length;
      return marked === 0
        ? current
        : { slugs: left, count: Math.max(0, current.count - marked) };
    });

  const markAllRead = () => {
    setUnread(NONE);
    void markNotificationsRead({ all: "announcements" });
  };

  return { slugs, count: unread.count, reload, markRead, markAllRead };
}
