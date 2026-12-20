/**
 * Admin Notifications (管理者通知, `/admin/notifications`)
 *
 * @description
 * The operators' inbox: one row for each thing the site tells them about (a
 * reported target, a block between members, a text or image the automated
 * check flagged, the text check reaching its budget, a ban that left a Stripe
 * subscription running). A row says what kind of thing happened and links to
 * the page where it is handled; it never says who reported or blocked whom,
 * which stays on that page. `?filter=unread` (the default) lists what nobody
 * has read, `?filter=all` everything that is still kept, both newest first.
 *
 * Read state is shared by all admins. A report notification stays unread
 * until its reports are resolved, so the bell counts work that is left; it
 * can still be marked read by hand, and the 12 hour reminder email goes out
 * regardless, because that follows "resolved", not "read".
 *
 * @flow
 * 1. Something happens on the site and the code that records it calls
 *    `notifyAdmins` (`src/lib/admin-notifications/notify.ts`).
 * 2. The bell on every admin page counts it; this page lists it.
 * 3. The admin opens the linked page and handles it. Resolving a report
 *    marks its notification read; the others are read on opening them, or
 *    with "Mark read" / "Mark all read".
 */
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';

import { requireAdminPage } from '@/app/admin/_lib/auth';
import { buildAdminListHref } from '@/app/admin/_lib/build-list-href';
import { formatDateTime } from '@/app/admin/_lib/format';
import { createSearchParamsCache, parseAsInteger, parseAsStringLiteral } from 'nuqs/server';

import { listAdminNotifications } from '@/lib/admin-notifications/inbox';
import { adminNotificationKind } from '@/lib/admin-notifications/kinds';

import { AdminBadge } from '../_components/AdminBadge';
import { AdminDataTable } from '../_components/AdminDataTable';
import { AdminPageLayout } from '../_components/AdminPageLayout';
import { AdminPaginationNav } from '../_components/AdminPaginationNav';
import { MarkAllReadButton, NotificationRowActions } from './_components/NotificationActions';

const PAGE_SIZE = 30;

const FILTERS = ['unread', 'all'] as const;

const searchParamsCache = createSearchParamsCache({
  filter: parseAsStringLiteral(FILTERS).withDefault('unread'),
  page: parseAsInteger.withDefault(1),
});

export default async function AdminNotificationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdminPage();

  const { filter, page } = await searchParamsCache.parse(searchParams);
  const t = await getTranslations({ locale: 'en', namespace: 'Admin' });
  const currentPage = Math.max(1, page);

  // Taken before the query, so that "Mark all read" covers at most what this
  // render lists and never a notification that arrived after it.
  const renderedAt = new Date();
  const { rows, totalCount } = await listAdminNotifications({
    filter,
    page: currentPage,
    pageSize: PAGE_SIZE,
  });
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const hasUnread = rows.some((row) => row.readAt === null);

  return (
    <AdminPageLayout
      breadcrumbs={[{ label: t('notifications.title') }]}
      actions={hasUnread ? <MarkAllReadButton renderedAt={renderedAt.toISOString()} /> : undefined}
    >
      <nav aria-label="Notification filter" className="flex gap-2 mb-6">
        {FILTERS.map((value) => (
          <Link
            key={value}
            href={`/admin/notifications?filter=${value}`}
            aria-current={filter === value ? 'page' : undefined}
            className={`px-3 py-1 rounded text-sm font-medium ${
              filter === value
                ? 'bg-primary text-primary-foreground'
                : 'bg-secondary text-secondary-foreground hover:opacity-80'
            }`}
          >
            {value === 'unread' ? 'Unread' : 'All'}
          </Link>
        ))}
        <span className="self-center text-sm text-muted-foreground">
          {totalCount} {totalCount === 1 ? 'notification' : 'notifications'}
        </span>
      </nav>

      <AdminDataTable
        headers={['Notification', 'Received', 'Status', '']}
        items={rows}
        emptyMessage={filter === 'unread' ? 'Nothing unread.' : 'No notifications.'}
        renderRow={(row) => {
          const kind = adminNotificationKind(row.kind);
          const unread = row.readAt === null;
          const tracked = kind.resolution === 'tracked';
          return (
            <tr key={row.id} className="border-t border-border">
              <td className="px-4 py-3">
                <div className="mb-1">
                  <AdminBadge variant={kind.urgency === 'action' ? 'warning' : 'neutral'}>
                    {kind.urgency === 'action' ? 'Needs action' : 'For information'}
                  </AdminBadge>
                </div>
                <span className={`text-sm ${unread ? 'font-semibold' : ''}`}>{kind.label}</span>
              </td>
              <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">
                {formatDateTime(row.createdAt)}
              </td>
              <td className="px-4 py-3">
                <div className="flex flex-wrap gap-1">
                  {unread ? (
                    <AdminBadge variant="info">Unread</AdminBadge>
                  ) : (
                    <span title={formatDateTime(row.readAt)}>
                      <AdminBadge variant="neutral">Read</AdminBadge>
                    </span>
                  )}
                  {tracked &&
                    (row.resolvedAt === null ? (
                      <AdminBadge variant="caution">Open</AdminBadge>
                    ) : (
                      <span title={formatDateTime(row.resolvedAt)}>
                        <AdminBadge variant="success">Resolved</AdminBadge>
                      </span>
                    ))}
                </div>
              </td>
              <td className="px-4 py-3">
                <NotificationRowActions
                  id={row.id}
                  href={kind.href(row)}
                  unread={unread}
                  markReadOnOpen={!tracked}
                />
              </td>
            </tr>
          );
        }}
      />

      <AdminPaginationNav
        currentPage={currentPage}
        totalPages={totalPages}
        buildHref={buildAdminListHref('/admin/notifications', { filter })}
      />
    </AdminPageLayout>
  );
}
