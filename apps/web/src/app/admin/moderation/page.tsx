/**
 * Moderation Overview (モデレーション概況, `/admin/moderation`)
 *
 * @description
 * Whether there is anything to decide. Three parts, all about the work left
 * now:
 *
 * - Needs a decision: open reports, with how long the oldest has waited, and
 *   what the automated checks flagged, one row per kind. Each row links to
 *   its queue.
 * - The oldest open reports, so that the most urgent work is one click away
 *   instead of two. Flagged content has no such list: its rows already lead
 *   to it, and a list across the kinds would need one more query over five
 *   sources.
 * - The automated checks: whether each is set up and keeping up. While one is
 *   not, "nothing flagged" says nothing.
 *
 * The page has no date range: a period would hide work that is older than it.
 *
 * The admin panel opens on the KPI dashboard (`/admin`), not here. What is new
 * to decide is announced on every admin page by the notification bell; this
 * page is what is left.
 *
 * @flow
 * 1. A row with a red count, or an old report below it, is opened and decided
 *    in its queue (`/admin/reports`, `/admin/flagged-content`).
 * 2. A check that is not configured or whose oldest waiting item turns amber
 *    or red is looked into on `/admin/content-checks`.
 */
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';

import { AdminPageLayout } from '@/app/admin/_components/AdminPageLayout';
import { requireAdminPage } from '@/app/admin/_lib/auth';
import { formatDateTime } from '@/app/admin/_lib/format';

import { truncateContent } from '@/lib/content/truncate-content';

import { AdminBadge } from '../_components/AdminBadge';
import { AdminDataTable } from '../_components/AdminDataTable';
import { AdminUserLink } from '../_components/AdminUserLink';
import { getModerationOverview } from '../_lib/moderation-overview';
import { TARGET_TYPE_LABELS, snapshotSummary } from '../reports/_lib/report-display';

/** Snapshot text budget for the target cell. */
const SUMMARY_CELL_LENGTH = 100;

export default async function AdminModerationOverviewPage() {
  await requireAdminPage();

  const [t, { decisions, oldestReports, checks }] = await Promise.all([
    getTranslations({ locale: 'en', namespace: 'Admin' }),
    getModerationOverview(new Date()),
  ]);

  return (
    <AdminPageLayout breadcrumbs={[{ label: 'Moderation' }]} contentClassName="space-y-6">
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <section
          aria-labelledby="needs-decision-title"
          className="min-w-0 rounded-lg border border-border bg-card p-4 sm:p-5"
        >
          <h2 id="needs-decision-title" className="mb-2 text-base font-semibold">
            Needs a decision
          </h2>
          <ul className="divide-y divide-border text-sm">
            {decisions.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className="flex items-center justify-between gap-3 py-2 hover:opacity-80"
                >
                  <span>{item.label}</span>
                  <span className="flex flex-wrap items-center justify-end gap-2">
                    {item.oldest && (
                      <span title={formatDateTime(item.oldest.since)}>
                        <AdminBadge variant={item.oldest.variant}>
                          Oldest: {item.oldest.label}
                        </AdminBadge>
                      </span>
                    )}
                    <AdminBadge variant={item.variant}>
                      {item.count.toLocaleString('en')}
                    </AdminBadge>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section
          aria-labelledby="automated-checks-title"
          className="min-w-0 rounded-lg border border-border bg-card p-4 sm:p-5"
        >
          <h2 id="automated-checks-title" className="mb-2 text-base font-semibold">
            Automated checks
          </h2>
          <ul className="divide-y divide-border text-sm">
            {checks.map((check) => (
              <li key={check.label} className="flex items-center justify-between gap-3 py-2">
                <span>{check.label}</span>
                <span className="flex flex-wrap items-center justify-end gap-2">
                  {check.oldest ? (
                    <span title={formatDateTime(check.oldest.since)}>
                      <AdminBadge variant={check.oldest.variant}>
                        Oldest in queue: {check.oldest.label}
                      </AdminBadge>
                    </span>
                  ) : (
                    <span className="text-muted-foreground">Nothing in queue</span>
                  )}
                  <AdminBadge variant={check.status.variant}>{check.status.label}</AdminBadge>
                </span>
              </li>
            ))}
          </ul>
          <Link
            href="/admin/content-checks"
            className="mt-4 inline-block text-sm font-medium underline underline-offset-4"
          >
            {t('contentChecks.navLabel')}
          </Link>
        </section>
      </div>

      <section aria-labelledby="oldest-reports-title" className="min-w-0">
        <h2 id="oldest-reports-title" className="mb-3 text-base font-semibold">
          Oldest open reports
        </h2>
        <AdminDataTable
          headers={['Target', 'Waiting', 'Author', '']}
          items={oldestReports}
          emptyMessage="No open reports."
          renderRow={(row) => (
            <tr key={`${row.targetType}:${row.targetId}`} className="border-t border-border">
              <td className="px-4 py-3 max-w-md">
                <div className="mb-1">
                  <AdminBadge variant="info">{TARGET_TYPE_LABELS[row.targetType]}</AdminBadge>
                </div>
                <span className="text-sm whitespace-pre-wrap break-words">
                  {truncateContent(snapshotSummary(row.latestSnapshot), SUMMARY_CELL_LENGTH)}
                </span>
              </td>
              <td className="px-4 py-3">
                <span title={formatDateTime(row.firstReportedAt)}>
                  <AdminBadge variant={row.age.variant}>{row.age.label}</AdminBadge>
                </span>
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
          )}
        />
        <Link
          href="/admin/reports"
          className="mt-4 inline-block text-sm font-medium underline underline-offset-4"
        >
          All reports
        </Link>
      </section>
    </AdminPageLayout>
  );
}
