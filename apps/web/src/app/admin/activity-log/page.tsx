/**
 * Admin Activity Log (管理画面 アクティビティログ, `/admin/activity-log`)
 *
 * @description
 * Paginated user activity log filterable by action, user and platform (web, iOS or Android app).
 */
import { getTranslations } from 'next-intl/server';

import { Field, Select } from '@/app/admin/_components/forms';
import { requireAdminPage } from '@/app/admin/_lib/auth';
import { buildAdminListHref } from '@/app/admin/_lib/build-list-href';
import {
  createSearchParamsCache,
  parseAsInteger,
  parseAsString,
  parseAsStringLiteral,
} from 'nuqs/server';

import { createAdminClient } from '@/lib/supabase/admin';

import { ActionUserFilterForm } from '../_components/ActionUserFilterForm';
import { AdminPageLayout } from '../_components/AdminPageLayout';
import { AdminPaginationNav } from '../_components/AdminPaginationNav';
import { ActivityLogRow } from './_components/ActivityLogRow';
import { ACTIVITY_PLATFORM_BUCKETS, buildActivityPlatformNames } from './_lib/platform-label';
import { fetchActivityLogPageData } from './_lib/queries';

const searchParamsCache = createSearchParamsCache({
  page: parseAsInteger.withDefault(1),
  action: parseAsString.withDefault(''),
  user: parseAsString.withDefault(''),
  platform: parseAsStringLiteral(['', ...ACTIVITY_PLATFORM_BUCKETS]).withDefault(''),
});

export default async function AdminActivityLogPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdminPage();

  const {
    page,
    action: actionFilter,
    user: rawUser,
    platform: platformFilter,
  } = await searchParamsCache.parse(searchParams);
  const t = await getTranslations({ locale: 'en', namespace: 'Admin' });
  const adminClient = createAdminClient();
  const userFilter = rawUser.trim();
  const platformNames = buildActivityPlatformNames(t);

  const { logs, currentPage, totalPages, profileMap, purgedUserIds, targetLinks, actionTypes } =
    await fetchActivityLogPageData(adminClient, page, actionFilter, userFilter, platformFilter);

  const buildHref = buildAdminListHref('/admin/activity-log', {
    action: actionFilter,
    user: userFilter,
    platform: platformFilter,
  });

  return (
    <AdminPageLayout breadcrumbs={[{ label: t('activityLog') }]}>
      <ActionUserFilterForm
        labels={{
          filterByAction: t('activityLogTable.filterByAction'),
          allActions: t('activityLogTable.allActions'),
          filterByUser: t('activityLogTable.filterByUser'),
        }}
        actionOptions={actionTypes.map((at) => at.action)}
        actionFilter={actionFilter}
        userFilter={userFilter}
      >
        <Field label={t('activityLogTable.filterByPlatform')} htmlFor="platform-filter">
          <Select
            surface="card"
            fullWidth={false}
            id="platform-filter"
            name="platform"
            defaultValue={platformFilter}
          >
            <option value="">{t('activityLogTable.allPlatforms')}</option>
            {ACTIVITY_PLATFORM_BUCKETS.map((bucket) => (
              <option key={bucket} value={bucket}>
                {platformNames[bucket]}
              </option>
            ))}
          </Select>
        </Field>
      </ActionUserFilterForm>

      {/* Table */}
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead className="bg-accent">
            <tr>
              <th className="text-left px-4 py-3 font-medium">{t('activityLogTable.action')}</th>
              <th className="text-left px-4 py-3 font-medium">{t('activityLogTable.username')}</th>
              <th className="text-left px-4 py-3 font-medium">{t('activityLogTable.platform')}</th>
              <th className="text-left px-4 py-3 font-medium">{t('activityLogTable.target')}</th>
              <th className="text-left px-4 py-3 font-medium">{t('activityLogTable.metadata')}</th>
              <th className="text-left px-4 py-3 font-medium">{t('activityLogTable.timestamp')}</th>
            </tr>
          </thead>
          <tbody className="bg-card">
            {logs.map((log) => (
              <ActivityLogRow
                key={log.id}
                log={log}
                profileMap={profileMap}
                userLabels={{ deleted: t('deletedUser'), provisional: t('provisionalUser') }}
                purgedUserIds={purgedUserIds}
                targetLinks={targetLinks}
                platformNames={platformNames}
              />
            ))}
            {logs.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                  {t('activityLogTable.noLogsFound')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <AdminPaginationNav currentPage={currentPage} totalPages={totalPages} buildHref={buildHref} />
    </AdminPageLayout>
  );
}
