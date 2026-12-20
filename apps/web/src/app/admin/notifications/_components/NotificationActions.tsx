'use client';

import { useTransition } from 'react';

import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { adminErrorMessage } from '@/app/admin/_lib/action-errors';

import { useToast } from '@/app/[locale]/_contexts/ToastContext';

import { markAllNotificationsRead, markNotificationRead } from '../_actions/markNotificationsRead';

const BUTTON_CLASS =
  'rounded border border-border px-2 py-1 text-xs font-medium transition-colors hover:bg-secondary disabled:opacity-50';

/** Runs a mark-read action, then renders the page and the bell again. */
function useMarkRead() {
  const router = useRouter();
  const { showToast } = useToast();
  const [pending, startTransition] = useTransition();

  const run = (action: () => ReturnType<typeof markNotificationRead>) =>
    startTransition(async () => {
      const result = await action();
      if ('error' in result) {
        showToast(adminErrorMessage(result.error), 'error');
        return;
      }
      router.refresh();
    });

  return { pending, run };
}

/**
 * The two controls of one inbox row: the link to what the notification is
 * about, and "Mark read" while it is unread.
 *
 * `markReadOnOpen` is set for the kinds with nothing to track afterwards (a
 * block, a flagged avatar): following the link is having seen it, so it does
 * not also need a click on "Mark read". A report is different. It stays
 * unread until its target is resolved, so that the bell keeps counting the
 * work that is left, and opening the report to look at it must not hide it.
 */
export function NotificationRowActions({
  id,
  href,
  unread,
  markReadOnOpen,
}: {
  id: string;
  href: string;
  unread: boolean;
  markReadOnOpen: boolean;
}) {
  const { pending, run } = useMarkRead();

  return (
    <div className="flex flex-wrap items-center justify-end gap-3">
      <Link
        href={href}
        className="text-primary underline"
        onClick={() => {
          // Not awaited: the navigation goes ahead, and the bell asks for the
          // count again once it lands on the next page.
          if (unread && markReadOnOpen) void markNotificationRead(id).catch(() => undefined);
        }}
      >
        Open
      </Link>
      {unread && (
        <button
          type="button"
          disabled={pending}
          onClick={() => run(() => markNotificationRead(id))}
          className={BUTTON_CLASS}
        >
          Mark read
        </button>
      )}
    </div>
  );
}

/** Marks read everything that was in the inbox when the page was rendered. */
export function MarkAllReadButton({ renderedAt }: { renderedAt: string }) {
  const { pending, run } = useMarkRead();

  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => run(() => markAllNotificationsRead(renderedAt))}
      className={BUTTON_CLASS}
    >
      Mark all read
    </button>
  );
}
