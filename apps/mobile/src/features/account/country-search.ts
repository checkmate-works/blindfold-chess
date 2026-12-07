import type { CountryCode } from "@blindfold-chess/types";

type CountryEntry = readonly [CountryCode, string];

/**
 * The countries whose name contains `query`, or whose code is it, ignoring
 * case and accents (so "japon" finds "Japón" and "jp" finds Japan), as the
 * web's `CountrySelect` matches name or code. An empty query keeps them all.
 */
export function filterCountries(
  countries: readonly CountryEntry[],
  query: string,
): readonly CountryEntry[] {
  const needle = fold(query.trim());
  if (needle === "") return countries;
  return countries.filter(
    ([code, name]) => fold(name).includes(needle) || fold(code) === needle,
  );
}

/** Lower case without combining marks: "Japón" → "japon". */
function fold(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}
