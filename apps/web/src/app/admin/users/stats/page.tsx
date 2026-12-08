/**
 * Admin User Statistics (管理画面 ユーザー統計, `/admin/users/stats`)
 *
 * @description
 * Distribution charts over the user population: by country, by belt rank, by
 * Exp level band, by current streak (with reminder and display settings
 * counted), and by signup method. Split out of `/admin/users` so the
 * list page is a list and this page is a report; the two stay linked in both
 * directions (header action on the list, bar clicks here open the filtered
 * list).
 *
 * @flow
 * 1. Admin opens /admin/users/stats — the country chart renders for the whole
 *    population. Tabs (`?chart=`) switch to the rank, level, streak and
 *    signup-method charts, one chart at a time.
 * 2. The status, signup-method and signup-platform filters narrow the
 *    population every chart is computed from (e.g. exclude incomplete
 *    registrations), and stay applied across tabs.
 * 3. Clicking a bar opens /admin/users filtered to that bar's bucket, with
 *    the status / signup-method / signup-platform filters carried along.
 * 4. Legacy links to /admin/users?tab=stats redirect here.
 */
import { getTranslations } from 'next-intl/server';

import { requireAdminPage } from '@/app/admin/_lib/auth';
import { createSearchParamsCache, parseAsString, parseAsStringLiteral } from 'nuqs/server';

import { createAdminClient } from '@/lib/supabase/admin';

import { AdminPageLayout } from '../../_components/AdminPageLayout';
import { UserFilterBar } from '../_components/UserFilterBar';
import { UserStatsCharts } from '../_components/UserStatsCharts';
import { type AdminUserFilters, EMPTY_ADMIN_USER_FILTERS } from '../_lib/filters';
import { PROVIDER_FILTER_VALUES, buildProviderNames } from '../_lib/provider-filter';
import { PLATFORM_FILTER_VALUES, buildPlatformNames } from '../_lib/signup-platform-label';
import { DEFAULT_STATS_CHART, STATS_CHART_IDS } from '../_lib/stats-charts';

const searchParamsCache = createSearchParamsCache({
  chart: parseAsStringLiteral(STATS_CHART_IDS).withDefault(DEFAULT_STATS_CHART),
  status: parseAsString.withDefault(''),
  provider: parseAsStringLiteral(PROVIDER_FILTER_VALUES).withDefault(''),
  platform: parseAsStringLiteral(PLATFORM_FILTER_VALUES).withDefault(''),
});

export default async function AdminUserStatsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdminPage();

  const {
    chart,
    status: statusFilter,
    provider: providerFilter,
    platform: platformFilter,
  } = await searchParamsCache.parse(searchParams);
  const filters: AdminUserFilters = {
    ...EMPTY_ADMIN_USER_FILTERS,
    statusFilter,
    providerFilter,
    platformFilter,
  };
  const adminClient = createAdminClient();
  const t = await getTranslations({ locale: 'en', namespace: 'Admin' });
  const providerNames = buildProviderNames(t);
  const platformNames = buildPlatformNames(t);

  return (
    <AdminPageLayout
      breadcrumbs={[{ label: t('users'), href: '/admin/users' }, { label: t('userStats') }]}
    >
      <UserFilterBar t={t} providerNames={providerNames} platformNames={platformNames} />

      <UserStatsCharts
        adminClient={adminClient}
        chart={chart}
        filters={filters}
        providerNames={providerNames}
        t={t}
      />
    </AdminPageLayout>
  );
}
