import { getTranslations } from 'next-intl/server';

import { countryCodeToFlag } from '@/lib/countries';

import { countryName } from '../_lib/country-name';
import type { ActiveMembersOverview } from '../_lib/queries';
import { ActiveMemberMap } from './ActiveMemberMap';
import { MetricHelpButton } from './MetricHelpButton';
import { RankedCountList } from './RankedCountList';

type Props = Pick<ActiveMembersOverview, 'locations' | 'recordsSince'>;

/**
 * Where the period's active members are: on a world map, by continent and by
 * country. The country is that of the time zone of a member's device, not the
 * one on their profile, which is optional.
 */
export async function ActiveMembersByLocation({ locations, recordsSince }: Props) {
  const t = await getTranslations({ locale: 'en', namespace: 'Admin' });
  const { countries, continents, withoutCountry } = locations;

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
      <ActiveMemberMap
        countries={countries}
        label={t('dashboardKpi.mapLabel')}
        membersLabel={t('dashboardKpi.mapMembers')}
      />
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="min-w-0">
          <h3 className="mb-3 text-sm font-semibold">{t('dashboardKpi.byContinent')}</h3>
          <RankedCountList
            rows={continents.map(({ continent, count }) => ({
              key: continent,
              label: t(`dashboardKpi.continents.${continent}`),
              count,
            }))}
          />
        </div>
        <div className="min-w-0">
          <h3 className="mb-3 text-sm font-semibold">{t('dashboardKpi.byCountry')}</h3>
          {countries.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('dashboardKpi.noData')}</p>
          ) : (
            <div
              className="max-h-80 overflow-y-auto pr-2"
              tabIndex={0}
              role="region"
              aria-label={t('dashboardKpi.byCountry')}
            >
              <RankedCountList
                rows={countries.map(({ country, count }) => ({
                  key: country,
                  label: `${countryCodeToFlag(country)} ${countryName(country)}`,
                  count,
                }))}
              />
            </div>
          )}
          {withoutCountry > 0 && (
            <p className="mt-3 text-xs text-muted-foreground">
              {t('dashboardKpi.withoutCountry', { count: withoutCountry })}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
