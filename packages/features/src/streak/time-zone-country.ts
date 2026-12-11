import type { CountryCode } from "@blindfold-chess/types";

import { TIME_ZONE_COUNTRIES } from "./time-zone-country.data";
import type { LocalDate } from "./streak";

/**
 * The country an IANA time zone belongs to (`Asia/Tokyo` → `JP`), or null for
 * a zone with no country (`Etc/UTC`, `Etc/GMT+9`) or one the table does not
 * know.
 *
 * Old names devices still report (`Asia/Calcutta`, `US/Pacific`) resolve like
 * the zone they alias. A zone names the place whose clock a device follows,
 * not where it is: a member who set their phone to another zone by hand shows
 * that zone's country.
 */
export function timeZoneCountry(zone: string): CountryCode | null {
  return Object.hasOwn(TIME_ZONE_COUNTRIES, zone)
    ? TIME_ZONE_COUNTRIES[zone]
    : null;
}

/**
 * The practice days a member recorded in one time zone, as
 * {@link summarizeTimeZoneCountries} reads them.
 */
export type TimeZoneDays = {
  timeZone: string;
  /** All practice days recorded in this zone. */
  days: number;
  /** Of {@link TimeZoneDays.days}, those among the member's latest {@link RECENT_PRACTICE_DAYS}. */
  recentDays: number;
  firstDate: LocalDate;
  lastDate: LocalDate;
};

/** One country a member practised in, with the zones that placed them there. */
export type CountryDays = {
  country: CountryCode;
  timeZones: string[];
  days: number;
  recentDays: number;
  firstDate: LocalDate;
  lastDate: LocalDate;
};

/** Where a member's practice days place them. */
export type TimeZoneCountrySummary = {
  /**
   * The country of most of the member's latest {@link RECENT_PRACTICE_DAYS}
   * practice days; on a tie, the one practised in more recently. Null when
   * none of those days is in a zone with a country.
   */
  primary: CountryCode | null;
  /**
   * The country of the latest practice day, when it is not
   * {@link TimeZoneCountrySummary.primary}: the member is travelling, or has
   * just moved. Null otherwise, or when that day's zone has no country.
   */
  latest: CountryCode | null;
  /** Every country practised in, most days first. */
  countries: CountryDays[];
};

/**
 * How many of a member's latest practice days decide their primary country.
 *
 * @design A window of practice days, not all of them or a calendar window
 *
 * All days would keep a member who moved abroad in their old country for as
 * long as they had practised there. A calendar window (the last 90 days)
 * would leave a member who stopped practising with no country at all, and
 * would hand a two-week trip the majority for a member who practised only on
 * the trip. Counting the latest 60 practice days follows a move within two
 * months of daily practice and outvotes a trip of up to 29 days.
 */
export const RECENT_PRACTICE_DAYS = 60;

/**
 * Groups a member's practice days by the country of their zone and picks the
 * member's primary country and, when it differs, where they practised last.
 * Days in a zone with no country are left out of `countries`.
 */
export function summarizeTimeZoneCountries(
  zones: readonly TimeZoneDays[],
): TimeZoneCountrySummary {
  const byCountry = new Map<CountryCode, CountryDays>();
  let latestDate: LocalDate | null = null;
  let latestCountry: CountryCode | null = null;

  for (const zone of zones) {
    const country = timeZoneCountry(zone.timeZone);
    if (latestDate === null || zone.lastDate > latestDate) {
      latestDate = zone.lastDate;
      latestCountry = country;
    }
    if (country === null) continue;
    const entry = byCountry.get(country);
    if (entry) {
      entry.timeZones.push(zone.timeZone);
      entry.days += zone.days;
      entry.recentDays += zone.recentDays;
      if (zone.firstDate < entry.firstDate) entry.firstDate = zone.firstDate;
      if (zone.lastDate > entry.lastDate) entry.lastDate = zone.lastDate;
    } else {
      byCountry.set(country, {
        country,
        timeZones: [zone.timeZone],
        days: zone.days,
        recentDays: zone.recentDays,
        firstDate: zone.firstDate,
        lastDate: zone.lastDate,
      });
    }
  }

  const byRecent = [...byCountry.values()]
    .filter((c) => c.recentDays > 0)
    .sort(
      (a, b) =>
        b.recentDays - a.recentDays || (a.lastDate < b.lastDate ? 1 : -1),
    );
  const primary = byRecent[0]?.country ?? null;

  const countries = [...byCountry.values()].sort(
    (a, b) => b.days - a.days || (a.lastDate < b.lastDate ? 1 : -1),
  );
  for (const c of countries) c.timeZones.sort();

  return {
    primary,
    latest: latestCountry !== primary ? latestCountry : null,
    countries,
  };
}

/**
 * True when a member declared a country they have never practised in: no
 * practice day of theirs is in a zone of that country.
 *
 * @design Never practised there, not "differs from the primary country"
 *
 * The profile field reads as nationality, and a member living abroad
 * legitimately declares a country other than the one they live in. Most such
 * members practise at least once while visiting home, so comparing against
 * the primary country would flag them all, while a joke (North Korea, the
 * Arctic) never matches any day. False when there is nothing to compare: no
 * declared country, or no practice day in a zone with a country.
 */
export function isDeclaredCountryUnseen(
  declared: string | null | undefined,
  summary: TimeZoneCountrySummary | null | undefined,
): boolean {
  if (!declared || !summary || summary.countries.length === 0) return false;
  return !summary.countries.some((c) => c.country === declared);
}
