import { describe, expect, it } from "vitest";

import { COUNTRY_CODES } from "@blindfold-chess/types";

import { filterCountries } from "./country-search";
import { COUNTRY_NAMES } from "./generated/country-names";

const codes = (query: string, locale: keyof typeof COUNTRY_NAMES = "en") =>
  filterCountries(COUNTRY_NAMES[locale], query).map(([code]) => code);

describe("filterCountries", () => {
  it("keeps every country for an empty or blank query", () => {
    expect(codes("  ")).toHaveLength(COUNTRY_NAMES.en.length);
  });

  it("matches a part of the name in the app's language", () => {
    expect(codes("日本", "ja")).toEqual(["JP"]);
    expect(codes("zealand")).toEqual(["NZ"]);
  });

  it("ignores accents and case", () => {
    expect(codes("japon", "es")).toContain("JP");
  });

  it("matches a whole code", () => {
    expect(codes("jp")).toEqual(["JP"]);
    expect(codes("gb")).toContain("GB");
  });
});

describe("COUNTRY_NAMES", () => {
  it("names every code of COUNTRY_CODES in every locale (re-run `pnpm bundle-country-names` if not)", () => {
    for (const entries of Object.values(COUNTRY_NAMES)) {
      expect(entries.map(([code]) => code).sort()).toEqual(
        [...COUNTRY_CODES].sort(),
      );
    }
  });
});
