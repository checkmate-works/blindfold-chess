import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";
import {
  matchSpokenMove,
  spokenMovePhrases,
} from "@blindfold-chess/features/ai-game/spoken-move";
import type { Locale } from "@blindfold-chess/types";

import {
  VOICE_HELP_PAGES,
  VOICE_PRACTICE_START,
  VOICE_PRACTICE_TARGETS,
} from "./help-examples";

const LOCALES: readonly Locale[] = ["en", "ja", "es", "pt-BR"];

function phrases(locale: Locale): Record<string, string> {
  const file = join(
    __dirname,
    "..",
    "..",
    "i18n",
    "resources",
    `${locale}.json`,
  );
  return JSON.parse(readFileSync(file, "utf8")).voiceHelp.examples;
}

describe("the voice help's examples", () => {
  const cases = LOCALES.flatMap((locale) =>
    VOICE_HELP_PAGES.flatMap((page) =>
      page.examples.map((example) => ({
        locale,
        ...example,
        said: phrases(locale)[example.key],
      })),
    ),
  );

  it.each(cases)(
    "$locale: $said is read as $san, sure enough to play at once",
    ({ locale, fen, san, said }) => {
      expect(matchSpokenMove(fen, [said], locale)).toEqual({
        kind: "move",
        san,
      });
    },
  );

  it.each(LOCALES)("has no phrase in %s that no page shows", (locale) => {
    const shown = VOICE_HELP_PAGES.flatMap((p) => p.examples.map((e) => e.key));
    expect(Object.keys(phrases(locale)).sort()).toEqual([...shown].sort());
  });
});

it.each(LOCALES)(
  "hints each disambiguation exactly as shown in %s",
  (locale) => {
    const examples = VOICE_HELP_PAGES.flatMap((page) => page.examples);
    const moves = [...new Set(examples.map((example) => example.san))];
    expect(moves).toHaveLength(10);
    expect(moves.slice(-3)).toEqual(["Nbd2", "R1a3", "Nd2e4"]);
    for (const { key, fen } of examples.filter((example) =>
      example.key.startsWith("by"),
    )) {
      expect(spokenMovePhrases(fen, locale)).toContain(phrases(locale)[key]);
    }
  },
);

describe("the voice practice", () => {
  it("asks ten moves, none twice", () => {
    expect(VOICE_PRACTICE_TARGETS).toHaveLength(10);
    const pairs = VOICE_PRACTICE_TARGETS.map((e) => `${e.fen} ${e.san}`);
    expect(new Set(pairs).size).toBe(pairs.length);
  });

  it.each(VOICE_HELP_PAGES)(
    "opened from the $key page, starts on a move that page shows",
    ({ key, examples }) => {
      const start = VOICE_PRACTICE_START[key];
      expect(start).toBeGreaterThanOrEqual(0);
      expect(start).toBeLessThan(VOICE_PRACTICE_TARGETS.length);
      const target = VOICE_PRACTICE_TARGETS[start];
      expect(
        examples.some((e) => e.fen === target.fen && e.san === target.san),
      ).toBe(true);
    },
  );

  it("opens on the e4 card from the trouble page", () => {
    expect(VOICE_PRACTICE_TARGETS[VOICE_PRACTICE_START.trouble].san).toBe("e4");
  });
});
