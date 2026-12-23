import type { ServerTranslator } from '@/i18n/translator';

import { countryCodeToFlag } from '@/lib/countries';

import { NO_COUNTRY, isContinent, parseActiveMembersFilter } from '../../_lib/active-region';
import { countryName } from '../../_lib/country-name';

/** Region and period of an active members filter, for its badge. */
export function buildActiveMembersFilterName(value: string, t: ServerTranslator): string {
  const filter = parseActiveMembersFilter(value);
  if (!filter) return value;
  const { period, region } = filter;
  const name =
    region === NO_COUNTRY
      ? t('filters.noCountry')
      : isContinent(region)
        ? t(`dashboardKpi.continents.${region}`)
        : `${countryCodeToFlag(region)} ${countryName(region)}`;
  return `${name}, ${period.startDate} – ${period.endDate}`;
}
