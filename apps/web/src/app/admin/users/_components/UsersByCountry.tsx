import Link from 'next/link';

import { MembersByPlace } from '@/app/admin/_components/MembersByPlace';
import { formatShare } from '@/app/admin/_lib/kpi-math';
import { locateMembers } from '@/app/admin/_lib/member-locations';
import type { ServerTranslator } from '@/i18n/translator';
import type { SupabaseClient } from '@supabase/supabase-js';

import { isValidCountryCode } from '@/lib/countries';

import { buildAdminUsersHref } from '../_lib/filters';
import { fetchCountryStats } from '../_lib/queries';
import { UNKNOWN_COUNTRY } from '../_lib/queries/country-stats';
import { STATS_POPULATION } from '../_lib/stats-charts';

const hrefOf = (country: string) =>
  buildAdminUsersHref({ ...STATS_POPULATION, countryFilter: country }, 1);

/**
 * The members by the country on their profile. Setting one is optional, so
 * those without are named below the lists and left out of the shares: as a
 * row they could outnumber every country and say nothing about where members
 * are.
 */
export async function UsersByCountry({
  adminClient,
  t,
}: {
  adminClient: SupabaseClient;
  t: ServerTranslator;
}) {
  const stats = await fetchCountryStats(adminClient, STATS_POPULATION);
  const locations = locateMembers(
    stats.map(({ country, count }) => ({
      country: isValidCountryCode(country) ? country : null,
      count,
    }))
  );
  const { countries, withoutCountry } = locations;
  const total = stats.reduce((sum, { count }) => sum + count, 0);

  return (
    <section aria-labelledby="users-by-country">
      <h3 id="users-by-country" className="mb-1 text-sm font-semibold">
        {t('stats.usersByCountry')}
      </h3>
      <p className="mb-4 text-xs text-muted-foreground">
        {t('dashboardKpi.countriesReached', { count: countries.length })}
        {` · ${t('stats.countrySource')} ${t('stats.population')}`}
      </p>
      <MembersByPlace
        t={t}
        locations={locations}
        countryHref={hrefOf}
        mapLabel={t('stats.mapLabel')}
        membersLabel={t('stats.users')}
        noDataLabel={t('stats.noData')}
        showShares
        headingLevel="h4"
      />
      {withoutCountry > 0 && (
        <p className="mt-4 text-xs text-muted-foreground">
          <Link href={hrefOf(UNKNOWN_COUNTRY)} className="underline underline-offset-4">
            {t('stats.withoutCountry', {
              count: withoutCountry,
              share: formatShare(withoutCountry, total) ?? '—',
            })}
          </Link>{' '}
          {t('stats.countryShareNote')}
        </p>
      )}
    </section>
  );
}
