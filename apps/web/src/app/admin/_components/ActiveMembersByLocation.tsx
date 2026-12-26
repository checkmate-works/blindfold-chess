import { getTranslations } from 'next-intl/server';
import Link from 'next/link';

import { type ActiveRegion, NO_COUNTRY, activeMembersHref } from '../_lib/active-region';
import type { PeriodRange } from '../_lib/kpi-math';
import type { ActiveMembersOverview } from '../_lib/queries';
import { MembersByPlace } from './MembersByPlace';
import { MetricHelpButton } from './MetricHelpButton';

type Props = Pick<ActiveMembersOverview, 'locations' | 'recordsSince'> & { period: PeriodRange };

/**
 * Where the period's active members are: on a world map, by continent and by
 * country. The country is that of the time zone of a member's device, not the
 * one on their profile, which is optional. Every place with a member links to
 * the users list showing the members counted there.
 */
export async function ActiveMembersByLocation({ locations, recordsSince, period }: Props) {
  const t = await getTranslations({ locale: 'en', namespace: 'Admin' });
  const { countries, withoutCountry } = locations;
  const hrefOf = (region: ActiveRegion) => activeMembersHref({ period, region });

  return (
    <section
      aria-labelledby="active-members-title"
      className="min-w-0 rounded-lg border border-border bg-card p-4 sm:p-5"
    >
      <div className="flex items-center gap-2">
        <h2 id="active-members-title" className="text-base font-semibold">
          {t('dashboardKpi.activeMembersByLocation')}
        </h2>
        <MetricHelpButton
          title={t('dashboardKpi.activeMembers')}
          description={t('dashboardKpi.activeMembersHelp')}
          ariaLabel={t('dashboardKpi.activeMembersHelpLabel')}
        />
      </div>
      <p className="mt-1 mb-4 text-xs text-muted-foreground">
        {t('dashboardKpi.countriesReached', { count: countries.length })}
        {recordsSince && ` · ${t('dashboardKpi.recordedSince', { date: recordsSince })}`}
      </p>
      <MembersByPlace
        t={t}
        locations={locations}
        countryHref={hrefOf}
        continentHref={hrefOf}
        mapLabel={t('dashboardKpi.mapLabel')}
        membersLabel={t('dashboardKpi.mapMembers')}
        noDataLabel={t('dashboardKpi.noData')}
      />
      {withoutCountry > 0 && (
        <p className="mt-4 text-xs text-muted-foreground">
          <Link href={hrefOf(NO_COUNTRY)} className="underline underline-offset-4">
            {t('dashboardKpi.withoutCountry', { count: withoutCountry })}
          </Link>
        </p>
      )}
    </section>
  );
}
