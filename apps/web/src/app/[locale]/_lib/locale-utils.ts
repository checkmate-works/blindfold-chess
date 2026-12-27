import { DEFAULT_LOCALE } from '@/config';

/**
 * Pick the best locale variant from a group of rows sharing the same slug.
 * Priority: requested locale > default locale (en) > first available.
 */
export function pickByLocale<T extends { locale: string }>(
  rows: T[],
  locale: string,
  defaultLocale: string = DEFAULT_LOCALE
): T {
  return (
    rows.find((r) => r.locale === locale) ?? rows.find((r) => r.locale === defaultLocale) ?? rows[0]
  );
}

/**
 * One row per slug, in the best locale variant ({@link pickByLocale}). A slug
 * keeps the place of its first row, so rows that arrive in a listing's order
 * stay in it.
 */
export function pickOnePerSlug<T extends { slug: string; locale: string }>(
  rows: readonly T[],
  locale: string
): T[] {
  return [...Map.groupBy(rows, (row) => row.slug).values()].map((group) =>
    pickByLocale(group, locale)
  );
}
