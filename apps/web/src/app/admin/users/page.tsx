/**
 * Admin Users Management (管理画面 ユーザー一覧, `/admin/users`)
 *
 * @description
 * Admin page for viewing and managing user accounts: a paginated user list
 * with status, signup-method, signup-platform, country, rank, level, current-streak and
 * username filters.
 * Distribution charts live on the sibling page `/admin/users/stats`, which
 * links back here with a filter applied when a bar is clicked.
 *
 * @flow
 * 1. Admin navigates to /admin/users — sees the paginated user list.
 * 2. Admin can filter by status (active/banned/anonymous/deleted), signup
 *    method, signup platform (web / iOS / Android / not recorded), or search by username / email.
 * 3. Country, rank, level and streak filters are set by clicking a bar on the
 *    statistics page (or a country flag in the list).
 * 4. A region on the dashboard's map of active members links here with the
 *    members it counted (`?active=`). Only then does the list show how engaged
 *    each member was in the period, most active days first; clicking one of
 *    those column headers sorts by it (`?sort=<key>&dir=asc`).
 * 5. Active filters are displayed as dismissible badges above the user list.
 *    Each badge can be individually removed, or all filters cleared at once.
 */
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { redirect } from 'next/navigation';

import { requireAdminPage } from '@/app/admin/_lib/auth';
import {
  createSearchParamsCache,
  parseAsInteger,
  parseAsString,
  parseAsStringLiteral,
} from 'nuqs/server';

import { createAdminClient } from '@/lib/supabase/admin';

import { AdminPageLayout } from '../_components/AdminPageLayout';
import { parseActiveMembersFilter } from '../_lib/active-region';
import { UserFilterBar } from './_components/UserFilterBar';
import { UsernameFilter } from './_components/UsernameFilter';
import { UsersListTab } from './_components/UsersListTab';
import { parseEngagementSort } from './_lib/engagement-sort';
import type { AdminUserFilters } from './_lib/filters';
import { PROVIDER_FILTER_VALUES, buildProviderNames } from './_lib/provider-filter';
import { PLATFORM_FILTER_VALUES, buildPlatformNames } from './_lib/signup-platform-label';

const searchParamsCache = createSearchParamsCache({
  page: parseAsInteger.withDefault(1),
  status: parseAsString.withDefault(''),
  // Legacy: the statistics used to be a tab on this page. Only read to
  // redirect old links to the stats page.
  tab: parseAsString.withDefault(''),
  country: parseAsString.withDefault(''),
  rank: parseAsString.withDefault(''),
  level: parseAsString.withDefault(''),
  streak: parseAsString.withDefault(''),
  provider: parseAsStringLiteral(PROVIDER_FILTER_VALUES).withDefault(''),
  platform: parseAsStringLiteral(PLATFORM_FILTER_VALUES).withDefault(''),
  active: parseAsString.withDefault(''),
  username: parseAsString.withDefault(''),
  sort: parseAsString.withDefault(''),
  dir: parseAsString.withDefault(''),
});

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdminPage();

  const {
    page,
    status: statusFilter,
    tab,
    country: countryFilter,
    rank: rankFilter,
    level: levelFilter,
    streak: streakFilter,
    provider: providerFilter,
    platform: platformFilter,
    active,
    username: usernameFilter,
    sort,
    dir,
  } = await searchParamsCache.parse(searchParams);

  if (tab === 'stats') {
    const params = new URLSearchParams();
    if (statusFilter) params.set('status', statusFilter);
    if (providerFilter) params.set('provider', providerFilter);
    const query = params.toString();
    redirect(query ? `/admin/users/stats?${query}` : '/admin/users/stats');
  }

  const filters: AdminUserFilters = {
    statusFilter,
    countryFilter,
    rankFilter,
    levelFilter,
    streakFilter,
    providerFilter,
    platformFilter,
    // An unreadable value is no filter, rather than one nobody passes.
    activeFilter: parseActiveMembersFilter(active) ? active : '',
    usernameFilter,
  };
  const adminClient = createAdminClient();
  const t = await getTranslations({ locale: 'en', namespace: 'Admin' });
  const providerNames = buildProviderNames(t);
  const platformNames = buildPlatformNames(t);

  return (
    <AdminPageLayout
      breadcrumbs={[{ label: t('users') }]}
      actions={
        <Link
          href="/admin/users/stats"
          className="inline-flex items-center rounded border border-border bg-card px-4 py-2 text-sm text-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
        >
          {t('userStats')}
        </Link>
      }
    >
      <UsernameFilter
        labels={{
          searchByUsernameOrEmail: t('usersTable.searchByUsernameOrEmail'),
          searchButton: t('usersTable.searchButton'),
        }}
      />

      <UserFilterBar t={t} providerNames={providerNames} platformNames={platformNames} />

      <UsersListTab
        adminClient={adminClient}
        page={page}
        filters={filters}
        sort={parseEngagementSort(sort, dir)}
        providerNames={providerNames}
        platformNames={platformNames}
        t={t}
      />
    </AdminPageLayout>
  );
}
