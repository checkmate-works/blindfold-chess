import { DEFAULT_LOCALE } from '@/config';

import type { Locale } from '@/app/[locale]/_lib/types';

import { findSupportedLocale } from './supported-locale';

/**
 * The supported locale named by the first segment of `pathname`, or
 * `undefined` when that segment is not one — for callers that treat "no
 * locale in the path" differently from the default locale.
 */
export function supportedLocaleFromPathname(pathname: string): Locale | undefined {
  const segment = pathname.split('/')[1] ?? '';
  return findSupportedLocale(segment);
}

/**
 * The locale a pathname is in, taken from its first segment, falling back to
 * the default locale. Error boundaries, the HMR fallback of `useSafeLocale`
 * and `getLocaleFromPathnameHeader` all read the locale this way.
 *
 * Matching goes through `findSupportedLocale`, the same `SUPPORTED_LOCALES`
 * lookup the rest of the locale plumbing uses, rather than a prefix test:
 * `startsWith('/ja')` also claims a hypothetical `/japanese-openings`, and
 * there is no prefix form that distinguishes `pt-BR` from a segment that
 * merely begins with it.
 *
 * `findSupportedLocale` compares case-insensitively and returns the canonical
 * identifier, which only matters for `pt-BR` — the one locale whose casing can
 * be written wrong. In practice the segment reaching a boundary is already
 * canonical: `[locale]/layout.tsx` declares `dynamicParams = false`, so
 * `/PT-BR/...` is a framework 404 that never renders this tree, and `proxy.ts`
 * deliberately leaves a mis-cased prefix alone rather than redirecting it.
 * Normalizing anyway costs one `toLowerCase()` and means the value handed to
 * `ERROR_MESSAGES` is a key it actually has.
 *
 * An empty `pathname` — what the hook sees during SSR — has no first segment
 * and resolves to the default locale.
 */
export function localeFromPathname(pathname: string): Locale {
  return supportedLocaleFromPathname(pathname) ?? DEFAULT_LOCALE;
}
