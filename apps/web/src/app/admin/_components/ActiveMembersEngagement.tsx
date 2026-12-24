import { getTranslations } from 'next-intl/server';
import Link from 'next/link';

import type { ActiveEngagementOverview } from '../_lib/active-engagement';
import { ALL_REGIONS, activeMembersHref } from '../_lib/active-region';
import type { PeriodRange } from '../_lib/kpi-math';
import { AdminDataTable } from './AdminDataTable';
import { AdminUserLink } from './AdminUserLink';
import { DeltaBadge } from './DeltaBadge';
import { MetricHelpButton } from './MetricHelpButton';
import { RankedCountList } from './RankedCountList';

type Props = { engagement: ActiveEngagementOverview; period: PeriodRange };

const percent = new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 1 });

/**
 * How engaged the period's active members are: the stickiness, how many days
 * they came, how many are new, retained or returned, and who came most.
 *
 * It is a section of its own, shown as the active members' detail, instead of
 * rows in the `KpiBreakdownList` every other metric uses, because that list
 * fits neither of the two breakdowns here:
 * - it sorts by size, while the active-days groups are a scale that only
 *   reads as a distribution in its own order;
 * - it compares every row with the previous period, while new, retained and
 *   returned have no previous value (that would take the period before the
 *   previous one), so every row would say there is no comparison.
 */
export async function ActiveMembersEngagement({ engagement, period }: Props) {
  const t = await getTranslations({ locale: 'en', namespace: 'Admin' });
  const { stickiness, frequency, lifecycle, topMembers } = engagement;

  return (
    <section
      aria-labelledby="engagement-title"
      className="min-w-0 rounded-lg border border-border bg-card p-4 sm:p-5"
    >
      <h2 id="engagement-title" className="mb-4 text-base font-semibold">
        {t('dashboardKpi.engagementTitle')}
      </h2>

      <div className="flex items-center gap-2">
        <h3 className="text-sm font-semibold">{t('dashboardKpi.stickiness')}</h3>
        <MetricHelpButton
          title={t('dashboardKpi.stickiness')}
          description={t('dashboardKpi.stickinessHelp')}
          ariaLabel={t('dashboardKpi.stickiness')}
        />
      </div>
      {stickiness === null ? (
        <p className="mt-1 text-sm text-muted-foreground">{t('dashboardKpi.noData')}</p>
      ) : (
        <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">
          {percent.format(stickiness)}
        </p>
      )}

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="min-w-0">
          <h3 className="mb-3 text-sm font-semibold">{t('dashboardKpi.frequencyTitle')}</h3>
          <FrequencyList
            rows={frequency.map((row) => ({
              ...row,
              label: t(`dashboardKpi.frequencyBuckets.${row.bucket}`),
            }))}
            noComparisonLabel={t('dashboardKpi.noComparison')}
          />
        </div>
        <div className="min-w-0">
          <div className="mb-3 flex items-center gap-2">
            <h3 className="text-sm font-semibold">{t('dashboardKpi.lifecycleTitle')}</h3>
            <MetricHelpButton
              title={t('dashboardKpi.lifecycleTitle')}
              description={t('dashboardKpi.lifecycleHelp')}
              ariaLabel={t('dashboardKpi.lifecycleTitle')}
            />
          </div>
          {lifecycle === null ? (
            <p className="text-sm text-muted-foreground">
              {t('dashboardKpi.lifecycleUnavailable')}
            </p>
          ) : (
            <>
              <RankedCountList
                rows={(['new', 'retained', 'returned'] as const).map((key) => ({
                  key,
                  label: t(`dashboardKpi.lifecycle.${key}`),
                  count: lifecycle[key],
                }))}
              />
              {/* Apart from the rows above, which add up to the period's
                  active members: whoever churned is not one of them. */}
              <p className="mt-3 flex justify-between gap-3 border-t border-border pt-3 text-sm text-muted-foreground">
                <span>{t('dashboardKpi.lifecycle.churned')}</span>
                <span className="font-medium tabular-nums">
                  {lifecycle.churned.toLocaleString('en')}
                </span>
              </p>
            </>
          )}
        </div>
      </div>

      <h3 className="mt-6 mb-3 text-sm font-semibold">{t('dashboardKpi.topMembersTitle')}</h3>
      <AdminDataTable
        headers={[
          t('usersTable.username'),
          t('usersTable.activeDays'),
          t('usersTable.practiceDays'),
          t('usersTable.contributionDays'),
          t('usersTable.expEarned'),
          t('usersTable.lastActive'),
        ]}
        items={topMembers}
        renderRow={(member) => (
          <tr key={member.userId} className="border-t border-border">
            <td className="px-4 py-3">
              <AdminUserLink
                userId={member.userId}
                username={member.username}
                deletedLabel={t('deletedUser')}
                provisionalLabel={t('provisionalUser')}
              />
            </td>
            <td className="px-4 py-3 tabular-nums">{member.activeDays.toLocaleString('en')}</td>
            <td className="px-4 py-3 tabular-nums">{member.practiceDays.toLocaleString('en')}</td>
            <td className="px-4 py-3 tabular-nums">
              {member.contributionDays.toLocaleString('en')}
            </td>
            <td className="px-4 py-3 tabular-nums">{member.expEarned.toLocaleString('en')}</td>
            <td className="px-4 py-3 whitespace-nowrap tabular-nums">{member.lastActiveDate}</td>
          </tr>
        )}
        emptyMessage={t('dashboardKpi.noData')}
      />
      <p className="mt-3 text-sm font-medium">
        <Link
          href={activeMembersHref({ period, region: ALL_REGIONS })}
          className="underline underline-offset-4"
        >
          {t('dashboardKpi.topMembersViewAll')}
        </Link>
      </p>
    </section>
  );
}

/**
 * The active-days groups in the order given, each with its change from the
 * previous period. Every member is in one group, so a bar is the group's share
 * of all of them, not its size against the largest group.
 */
function FrequencyList({
  rows,
  noComparisonLabel,
}: {
  rows: (ActiveEngagementOverview['frequency'][number] & { label: string })[];
  noComparisonLabel: string;
}) {
  const members = rows.reduce((sum, row) => sum + row.total, 0);

  return (
    <ul className="space-y-3">
      {rows.map((row) => (
        <li
          key={row.bucket}
          className="grid grid-cols-[minmax(0,6rem)_minmax(0,1fr)_3rem_4.5rem] items-center gap-3 text-sm"
        >
          <span className="truncate">{row.label}</span>
          <span className="h-2 rounded-sm bg-secondary" aria-hidden="true">
            <span
              className="block h-2 rounded-sm"
              style={{
                width: `${members === 0 ? 0 : (row.total / members) * 100}%`,
                backgroundColor: 'var(--color-chart-1)',
              }}
            />
          </span>
          <span className="text-right font-medium tabular-nums">
            {row.total.toLocaleString('en')}
          </span>
          <span className="text-right">
            <DeltaBadge
              current={row.total}
              previous={row.previousTotal}
              noComparisonLabel={noComparisonLabel}
            />
          </span>
        </li>
      ))}
    </ul>
  );
}
