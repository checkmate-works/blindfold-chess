import type { ServerTranslator } from '@/i18n/translator';
import type { CountryCode } from '@blindfold-chess/types';

import { countryCodeToFlag } from '@/lib/countries';

import type { Continent } from '../_lib/continents';
import { countryName } from '../_lib/country-name';
import type { MemberLocations } from '../_lib/member-locations';
import { MemberMap } from './MemberMap';
import { RankedCountList } from './RankedCountList';

type Props = {
  t: ServerTranslator;
  locations: MemberLocations;
  /** The users list showing the members counted in a country. */
  countryHref: (country: CountryCode) => string;
  /** The same for a continent; omit where the list has no such filter. */
  continentHref?: (continent: Continent) => string;
  /** Describes the map to assistive technology. */
  mapLabel: string;
  /** Follows the count in the map's hover card, e.g. "active in this period". */
  membersLabel: string;
  noDataLabel: string;
  /** Adds each place's share of the members who have a country. */
  showShares?: boolean;
  /** Level of the two lists' headings, one below the section they are in. */
  headingLevel?: 'h3' | 'h4';
};

/**
 * Where members are: on a world map, by continent and by country.
 *
 * Not a bar per country: members are in a hundred countries or more, most of
 * them in a handful, so a chart is a few long bars over a tail of slivers.
 * The map shows how far the members spread, the continents sum up the tail,
 * and the country list gives every number while scrolling within its own
 * height.
 */
export function MembersByPlace({
  t,
  locations: { countries, continents },
  countryHref,
  continentHref,
  mapLabel,
  membersLabel,
  noDataLabel,
  showShares = false,
  headingLevel: Heading = 'h3',
}: Props) {
  const shareOf = showShares ? countries.reduce((sum, { count }) => sum + count, 0) : undefined;

  return (
    <>
      <MemberMap
        countries={countries.map((entry) => ({ ...entry, href: countryHref(entry.country) }))}
        label={mapLabel}
        membersLabel={membersLabel}
      />
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="min-w-0">
          <Heading className="mb-3 text-sm font-semibold">{t('dashboardKpi.byContinent')}</Heading>
          <RankedCountList
            shareOf={shareOf}
            rows={continents.map(({ continent, count }) => ({
              key: continent,
              label: t(`dashboardKpi.continents.${continent}`),
              count,
              href: count > 0 ? continentHref?.(continent) : undefined,
            }))}
          />
        </div>
        <div className="min-w-0">
          <Heading className="mb-3 text-sm font-semibold">{t('dashboardKpi.byCountry')}</Heading>
          {countries.length === 0 ? (
            <p className="text-sm text-muted-foreground">{noDataLabel}</p>
          ) : (
            // Cuts the eleventh row in half, which shows that the list goes on.
            <div
              className="max-h-[21rem] overflow-y-auto pr-2"
              tabIndex={0}
              role="region"
              aria-label={t('dashboardKpi.byCountry')}
            >
              <RankedCountList
                shareOf={shareOf}
                rows={countries.map(({ country, count }) => ({
                  key: country,
                  label: `${countryCodeToFlag(country)} ${countryName(country)}`,
                  count,
                  href: countryHref(country),
                }))}
              />
            </div>
          )}
        </div>
      </div>
    </>
  );
}
