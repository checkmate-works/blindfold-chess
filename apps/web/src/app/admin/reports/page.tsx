/**
 * Content Reports (通報キュー, `/admin/reports`)
 *
 * @description
 * The moderators' queue of reported content, one row per reported target:
 * how many reports, for which reasons, how long since the first one, and who
 * wrote it. `?status=open` (the default) lists targets still waiting,
 * oldest first; `?status=resolved` lists closed ones, most recently resolved
 * first. Each row opens the target's detail page, where it is resolved.
 *
 * @flow
 * 1. A member files a report from the public site.
 * 2. The target appears here (and as a notification on the bell) until a moderator
 *    removes it, resets the profile, bans the author, marks it handled or
 *    dismisses it on the detail page.
 */
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';

import { requireAdminPage } from '@/app/admin/_lib/auth';
import { buildAdminListHref } from '@/app/admin/_lib/build-list-href';
import { formatDateTime } from '@/app/admin/_lib/format';
import { createSearchParamsCache, parseAsInteger, parseAsStringLiteral } from 'nuqs/server';

import { truncateContent } from '@/lib/content/truncate-content';
import { listReportedTargets } from '@/lib/moderation/reports/queue';
import { REPORT_REASONS } from '@/lib/moderation/reports/types';
import { countPages } from '@/lib/pagination';

import { AdminBadge } from '../_components/AdminBadge';
import { AdminDataTable } from '../_components/AdminDataTable';
import { AdminPageLayout } from '../_components/AdminPageLayout';
import { AdminPaginationNav } from '../_components/AdminPaginationNav';
import { AdminUserLink } from '../_components/AdminUserLink';
import {
  REASON_LABELS,
  TARGET_TYPE_LABELS,
  reportAge,
  snapshotSummary,
} from './_lib/report-display';

const PAGE_SIZE = 20;

/** Snapshot text budget for the target cell. */
const SUMMARY_CELL_LENGTH = 100;

const STATUSES = ['open', 'resolved'] as const;

const searchParamsCache = createSearchParamsCache({
  status: parseAsStringLiteral(STATUSES).withDefault('open'),
  page: parseAsInteger.withDefault(1),
});

export default async function AdminReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdminPage();

  const { status, page } = await searchParamsCache.parse(searchParams);
  const t = await getTranslations({ locale: 'en', namespace: 'Admin' });
  const currentPage = Math.max(1, page);

  const { rows, totalCount } = await listReportedTargets({
    status,
    page: currentPage,
    pageSize: PAGE_SIZE,
  });
  const totalPages = countPages(totalCount, PAGE_SIZE);
  const now = new Date();

  return (
    <AdminPageLayout breadcrumbs={[{ label: t('reports.navLabel') }]}>
      <nav aria-label="Report status" className="flex gap-2 mb-6">
        {STATUSES.map((value) => (
          <Link
            key={value}
            href={`/admin/reports?status=${value}`}
            aria-current={status === value ? 'page' : undefined}
            className={`px-3 py-1 rounded text-sm font-medium ${
              status === value
                ? 'bg-primary text-primary-foreground'
                : 'bg-secondary text-secondary-foreground hover:opacity-80'
            }`}
          >
            {value === 'open' ? 'Open' : 'Resolved'}
          </Link>
        ))}
        <span className="self-center text-sm text-muted-foreground">
          {totalCount} {totalCount === 1 ? 'target' : 'targets'}
        </span>
      </nav>

      <AdminDataTable
        headers={[
          'Target',
          'Reports',
          'Reasons',
          status === 'open' ? 'Waiting' : 'Resolved',
          'Author',
          '',
        ]}
        items={rows}
        emptyMessage={status === 'open' ? 'No open reports.' : 'No resolved reports.'}
        renderRow={(row) => {
          const age = reportAge(row.firstReportedAt, now);
          return (
            <tr key={`${row.targetType}:${row.targetId}`} className="border-t border-border">
              <td className="px-4 py-3 max-w-md">
                <div className="mb-1">
                  <AdminBadge variant="info">{TARGET_TYPE_LABELS[row.targetType]}</AdminBadge>
                </div>
                <span className="text-sm">
                  {truncateContent(snapshotSummary(row.latestSnapshot), SUMMARY_CELL_LENGTH)}
                </span>
              </td>
              <td className="px-4 py-3 tabular-nums">{row.reportCount}</td>
              <td className="px-4 py-3">
                <div className="flex flex-wrap gap-1">
                  {REPORT_REASONS.filter((reason) => row.reasonCounts[reason]).map((reason) => (
                    <AdminBadge key={reason} variant="neutral">
                      {REASON_LABELS[reason]} × {row.reasonCounts[reason]}
                    </AdminBadge>
                  ))}
                </div>
              </td>
              <td className="px-4 py-3">
                {status === 'open' ? (
                  <span title={formatDateTime(row.firstReportedAt)}>
                    <AdminBadge variant={age.variant}>{age.label}</AdminBadge>
                  </span>
                ) : (
                  <span className="text-muted-foreground">
                    {formatDateTime(row.lastResolvedAt)}
                  </span>
                )}
              </td>
              <td className="px-4 py-3">
                <AdminUserLink
                  userId={row.targetAuthorId}
                  username={row.targetAuthorUsername}
                  deletedLabel={t('deletedUser')}
                  provisionalLabel={t('provisionalUser')}
                />
              </td>
              <td className="px-4 py-3">
                <Link
                  href={`/admin/reports/${row.targetType}/${row.targetId}`}
                  className="text-primary underline"
                >
                  Details
                </Link>
              </td>
            </tr>
          );
        }}
      />

      <AdminPaginationNav
        currentPage={currentPage}
        totalPages={totalPages}
        buildHref={buildAdminListHref('/admin/reports', { status })}
      />
    </AdminPageLayout>
  );
}
