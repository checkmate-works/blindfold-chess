import type { ServerTranslator } from '@/i18n/translator';

import { countryCodeToFlag } from '@/lib/countries';

import {
  ALL_REGIONS,
  type ActiveRegion,
  NO_COUNTRY,
  isContinent,
  parseActiveMembersFilter,
} from '../../_lib/active-region';
import { countryName } from '../../_lib/country-name';

/** Region and period of an active members filter, for its badge. */
export function buildActiveMembersFilterName(value: string, t: ServerTranslator): string {
  const filter = parseActiveMembersFilter(value);
  if (!filter) return value;
  const { period, region } = filter;
  return `${regionName(region, t)}, ${period.startDate} – ${period.endDate}`;
}

function regionName(region: ActiveRegion, t: ServerTranslator): string {
  if (region === ALL_REGIONS) return t('filters.allRegions');
  if (region === NO_COUNTRY) return t('filters.noCountry');
  if (isContinent(region)) return t(`dashboardKpi.continents.${region}`);
  return `${countryCodeToFlag(region)} ${countryName(region)}`;
}
