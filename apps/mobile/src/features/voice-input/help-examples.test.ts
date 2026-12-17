import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";
import { matchSpokenMove } from "@blindfold-chess/features/ai-game/spoken-move";
import type { Locale } from "@blindfold-chess/types";

import { VOICE_HELP_PAGES } from "./help-examples";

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
