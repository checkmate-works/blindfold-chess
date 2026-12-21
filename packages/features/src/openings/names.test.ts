import { describe, expect, it } from "vitest";
import { CHESS_OPENINGS, OPENING_NAMES, openingDisplayName } from "./index";

const slugs = CHESS_OPENINGS.map((o) => o.slug).sort();

describe("OPENING_NAMES", () => {
  it.each(["en", "ja", "es", "pt-BR"] as const)(
    "%s has a name for every opening and no extra keys",
    (locale) => {
      expect(Object.keys(OPENING_NAMES[locale]).sort()).toEqual(slugs);
      for (const name of Object.values(OPENING_NAMES[locale])) {
        expect(name).not.toBe("");
      }
    },
  );
});

describe("openingDisplayName", () => {
  const first = CHESS_OPENINGS[0];

  it("returns the name in the requested language", () => {
    expect(openingDisplayName(first.slug, "ja")).toBe(
      OPENING_NAMES.ja[first.slug],
    );
    expect(openingDisplayName(first.slug, "pt-BR")).toBe(
      OPENING_NAMES["pt-BR"][first.slug],
    );
  });

  it("reads an unknown locale as English", () => {
    expect(openingDisplayName(first.slug, "fr")).toBe(
      OPENING_NAMES.en[first.slug],
    );
    expect(openingDisplayName(first.slug, "constructor")).toBe(
      OPENING_NAMES.en[first.slug],
    );
  });

  it("falls back to the slug when no language knows the opening", () => {
    expect(openingDisplayName("no-such-opening", "ja")).toBe("no-such-opening");
  });
});
