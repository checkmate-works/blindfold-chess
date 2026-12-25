'use client';

import { useEffect } from 'react';

import { useRouter } from 'next/navigation';

import { notifyNotificationsRead } from '@/config';

import { markAnnouncementAsRead } from '../_actions/markAnnouncementRead';

type Props = {
  slug: string;
};

/**
 * Marks the announcement on screen read once it has been opened. Draws
 * nothing.
 *
 * It sits on the announcement's page, so the notification is read however the
 * reader got there: the notifications tab, the banner, `/announcements` or the
 * dashboard. The mobile app does the same.
 *
 * @design Why a client component calling a Server Action after mount
 * - Writing while the page renders would mark announcements read that nobody
 *   opened, since a prefetched link can render the page too.
 * - The page mounts this only when the server found an unread notification for
 *   the viewer, so every other view of an announcement costs no extra request.
 * - `notifyNotificationsRead()` makes the header bell count again, and
 *   `router.refresh()` drops the pages the router has cached. Without the
 *   refresh, going back to the notifications tab would redraw it from that
 *   cache with the dot still on.
 *
 * A failed call is ignored: the notification stays unread, and the next time
 * the announcement is opened tries again.
 */
export function MarkAnnouncementRead({ slug }: Props) {
  const router = useRouter();

  useEffect(() => {
    markAnnouncementAsRead(slug).then(
      () => {
        notifyNotificationsRead();
        router.refresh();
      },
      () => {}
    );
  }, [slug, router]);

  return null;
}
