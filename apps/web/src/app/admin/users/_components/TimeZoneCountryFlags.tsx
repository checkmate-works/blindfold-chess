import { countryName } from '@/app/admin/_lib/country-name';
import type { TimeZoneCountrySummary } from '@blindfold-chess/features/streak';

import { countryCodeToFlag } from '@/lib/countries';

type Props = {
  summary: TimeZoneCountrySummary | undefined;
  /** Hover text for the second flag, with `{country}` filled in, e.g. "Now in Japan". */
  nowLabel: (country: string) => string;
  /** Write the country names beside the flags (the detail page), not only on hover. */
  withNames?: boolean;
};

/**
 * The country a member's device clock places them in, and, when they last
 * practised somewhere else, an arrow to that country: `🇯🇵 → 🇺🇸` reads as
 * "lives in Japan, practising in the US now". Renders nothing for a member
 * with no country (never practised, or only in zones such as `Etc/UTC`).
 */
/** Whether {@link TimeZoneCountryFlags} draws anything for this summary. */
export function hasTimeZoneCountry(
  summary: TimeZoneCountrySummary | undefined
): summary is TimeZoneCountrySummary {
  return Boolean(summary && (summary.primary || summary.latest));
}

export function TimeZoneCountryFlags({ summary, nowLabel, withNames = false }: Props) {
  if (!hasTimeZoneCountry(summary)) return null;
  const { primary, latest } = summary;
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap">
      {primary && <Flag code={primary} title={countryName(primary)} withName={withNames} />}
      {latest && (
        <>
          {primary && <span className="text-muted-foreground">→</span>}
          <Flag code={latest} title={nowLabel(countryName(latest))} withName={withNames} />
        </>
      )}
    </span>
  );
}

function Flag({ code, title, withName }: { code: string; title: string; withName: boolean }) {
  return (
    <span title={title} className="inline-flex items-center gap-1">
      <span role="img" aria-label={title}>
        {countryCodeToFlag(code)}
      </span>
      {withName && <span className="text-sm">{title}</span>}
    </span>
  );
}
