/**
 * Admin Supporters (管理画面 月額サポーター, `/admin/supporters`)
 *
 * @description
 * Paginated table of monthly supporters, filterable by user and status. Each
 * row is one Stripe subscription from the `subscriptions` mirror: monthly
 * support is billed as a Stripe subscription, which is why the table and its
 * columns keep Stripe's name while the page is named for what it means here.
 * One-time support payments are not stored by the app and do not appear;
 * Stripe is their ledger.
 */
import { getTranslations } from 'next-intl/server';

import { requireAdminPage } from '@/app/admin/_lib/auth';
import { buildAdminListHref } from '@/app/admin/_lib/build-list-href';
import { formatDate } from '@/app/admin/_lib/format';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { createSearchParamsCache, parseAsInteger, parseAsString } from 'nuqs/server';

import { truncateContent } from '@/lib/content/truncate-content';
import { db, profiles, subscriptions } from '@/lib/db';
import { getPaginationParams } from '@/lib/pagination';

import { AdminBadge, type AdminBadgeVariant } from '../_components/AdminBadge';
import { AdminDataTable } from '../_components/AdminDataTable';
import { AdminPageLayout } from '../_components/AdminPageLayout';
import { AdminPaginationNav } from '../_components/AdminPaginationNav';
import { AdminUserLink } from '../_components/AdminUserLink';
import { SubscriptionStatusFilter } from './_components/SubscriptionStatusFilter';
import { UserCombobox } from './_components/UserCombobox';

const searchParamsCache = createSearchParamsCache({
  page: parseAsInteger.withDefault(1),
  status: parseAsString.withDefault(''),
  user: parseAsString.withDefault(''),
});

function statusBadgeVariant(status: string): AdminBadgeVariant {
  switch (status) {
    case 'active':
      return 'success';
    case 'trialing':
      return 'info';
    case 'past_due':
      return 'warning';
    case 'canceled':
    case 'unpaid':
      return 'danger';
    default:
      return 'neutral';
  }
}

export default async function AdminSupportersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdminPage();

  const {
    page,
    status: statusFilter,
    user: userFilter,
  } = await searchParamsCache.parse(searchParams);
  const t = await getTranslations({ locale: 'en', namespace: 'Admin' });

  // Build where clause
  const conditions = [];
  if (statusFilter) conditions.push(eq(subscriptions.status, statusFilter));
  if (userFilter) conditions.push(eq(subscriptions.userId, userFilter));
  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  // Get total count
  const [countResult] = await db
    .select({ count: sql<number>`count(*)` })
    .from(subscriptions)
    .where(whereClause);
  const { currentPage, totalPages, limit, offset } = getPaginationParams(
    page,
    countResult?.count ?? 0,
    20
  );

  // Fetch paginated subscriptions
  const subscriptionRows = await db
    .select()
    .from(subscriptions)
    .where(whereClause)
    .orderBy(desc(subscriptions.createdAt))
    .limit(limit)
    .offset(offset);

  // Look up profiles for usernames
  const userIds = subscriptionRows.map((s) => s.userId);
  const userProfiles =
    userIds.length > 0 ? await db.select().from(profiles).where(inArray(profiles.id, userIds)) : [];
  const profileMap = new Map(userProfiles.map((p) => [p.id, p]));

  // Ensure filtered user's profile is available for the combobox
  if (userFilter && !profileMap.has(userFilter)) {
    const [profile] = await db.select().from(profiles).where(eq(profiles.id, userFilter)).limit(1);
    if (profile) profileMap.set(profile.id, profile);
  }

  const filteredUserProfile = userFilter ? profileMap.get(userFilter) : null;
  const initialUser = userFilter
    ? {
        id: userFilter,
        username: filteredUserProfile?.username ?? userFilter,
      }
    : null;

  const buildHref = buildAdminListHref('/admin/supporters', {
    status: statusFilter,
    user: userFilter,
  });

  return (
    <AdminPageLayout breadcrumbs={[{ label: t('supportersTable.title') }]}>
      <div className="mb-6 flex gap-4">
        <UserCombobox
          initialUser={initialUser}
          currentStatus={statusFilter}
          labels={{
            searchUser: t('supportersTable.searchUser'),
            noResults: t('supportersTable.noResults'),
            clearFilter: t('supportersTable.clearFilter'),
          }}
        />
        <SubscriptionStatusFilter
          labels={{
            filterByStatus: t('supportersTable.filterByStatus'),
            allStatuses: t('supportersTable.allStatuses'),
            active: t('supportersTable.active'),
            trialing: t('supportersTable.trialing'),
            pastDue: t('supportersTable.pastDue'),
            canceled: t('supportersTable.canceled'),
            unpaid: t('supportersTable.unpaid'),
          }}
        />
      </div>

      <AdminDataTable
        headers={[
          t('supportersTable.username'),
          t('supportersTable.subscriptionId'),
          t('supportersTable.priceId'),
          t('supportersTable.status'),
          t('supportersTable.cancelAt'),
          t('supportersTable.periodStart'),
          t('supportersTable.periodEnd'),
          t('supportersTable.createdAt'),
        ]}
        items={subscriptionRows}
        emptyMessage={t('supportersTable.noSupportersFound')}
        renderRow={(sub) => {
          const profile = profileMap.get(sub.userId);

          return (
            <tr key={sub.id} className="border-t border-border">
              <td className="px-4 py-3">
                <AdminUserLink
                  userId={sub.userId}
                  username={profile?.username}
                  deletedLabel={t('deletedUser')}
                  provisionalLabel={t('provisionalUser')}
                />
              </td>
              <td className="px-4 py-3 font-mono text-xs" title={sub.stripeSubscriptionId}>
                {truncateContent(sub.stripeSubscriptionId, 16)}
              </td>
              <td className="px-4 py-3 font-mono text-xs" title={sub.stripePriceId}>
                {truncateContent(sub.stripePriceId, 16)}
              </td>
              <td className="px-4 py-3">
                <AdminBadge variant={statusBadgeVariant(sub.status)}>{sub.status}</AdminBadge>
              </td>
              <td className="px-4 py-3">{formatDate(sub.cancelAt)}</td>
              <td className="px-4 py-3 text-muted-foreground">
                {formatDate(sub.currentPeriodStart)}
              </td>
              <td className="px-4 py-3 text-muted-foreground">
                {formatDate(sub.currentPeriodEnd)}
              </td>
              <td className="px-4 py-3 text-muted-foreground">{formatDate(sub.createdAt)}</td>
            </tr>
          );
        }}
      />

      <AdminPaginationNav currentPage={currentPage} totalPages={totalPages} buildHref={buildHref} />
    </AdminPageLayout>
  );
}
