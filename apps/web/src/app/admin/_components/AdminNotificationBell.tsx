'use client';

import { useEffect, useState } from 'react';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { FaBell } from 'react-icons/fa';

import { getUnreadNotificationCount } from '../notifications/_actions/markNotificationsRead';

/** Above this the badge reads "99+", so that it stays one line in the 20px pill. */
const BADGE_MAX = 99;

/**
 * The bell on every admin page: a link to the inbox with the number of unread
 * notifications on it.
 *
 * The admin layout renders once and stays mounted while the admin moves
 * between pages, so the count it passes (`initialCount`) is as old as the
 * last full render. The bell therefore asks for the count again after each
 * navigation. `renderedAt` identifies the layout render the initial count
 * came from: a count fetched before the layout was rendered again (after a
 * `router.refresh()` that follows marking something read, for one) is older
 * than the new `initialCount` and is dropped.
 */
export function AdminNotificationBell({
  initialCount,
  renderedAt,
  label,
}: {
  initialCount: number;
  renderedAt: number;
  /** Accessible name of the link, without the count. */
  label: string;
}) {
  const pathname = usePathname();
  const [fetched, setFetched] = useState<{ renderedAt: number; count: number } | null>(null);

  useEffect(() => {
    let current = true;
    void getUnreadNotificationCount()
      .then((count) => {
        if (current && count !== null) setFetched({ renderedAt, count });
      })
      // A failed request leaves the number as it was; the next navigation asks again.
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [pathname, renderedAt]);

  const count = fetched?.renderedAt === renderedAt ? fetched.count : initialCount;
  const active = pathname === '/admin/notifications';

  return (
    <Link
      href="/admin/notifications"
      aria-label={count > 0 ? `${label} (${count} unread)` : label}
      aria-current={active ? 'page' : undefined}
      className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
        active ? 'bg-primary text-primary-foreground' : 'hover:bg-accent'
      }`}
    >
      <FaBell className="h-4 w-4" aria-hidden />
      {count > 0 && (
        <span
          data-testid="admin-notification-count"
          className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-xs font-semibold leading-none text-destructive-foreground tabular-nums"
        >
          {count > BADGE_MAX ? `${BADGE_MAX}+` : count}
        </span>
      )}
    </Link>
  );
}
