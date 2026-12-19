import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";
import { executeMove } from "@blindfold-chess/features/chess-core";
import {
  ANNOTATION_BUTTONS,
  CASTLING_BUTTONS,
  MAX_NOTATION_INPUT_LENGTH,
  PIECE_BUTTONS,
} from "@blindfold-chess/features/ai-game/notation-input";
import type { Locale } from "@blindfold-chess/types";

import { VOICE_HELP_PAGES } from "../../voice-input/help-examples";
import {
  KEYBOARD_HELP_PAGES,
  KEYBOARD_PRACTICE_START,
  KEYBOARD_PRACTICE_TARGETS,
  typedKeys,
} from "./examples";

const LOCALES: readonly Locale[] = ["en", "ja", "es", "pt-BR"];

const EXAMPLES = KEYBOARD_HELP_PAGES.flatMap((page) => page.examples);

/** Every key the SAN keypad draws, as `typedKeys` names it. */
const KEYPAD_KEYS = new Set<string>([
  ...PIECE_BUTTONS.map((button) => button.char),
  ..."abcdefgh",
  ..."12345678",
  "x",
  ...ANNOTATION_BUTTONS.map((button) => button.char),
  ...CASTLING_BUTTONS.map((button) => button.move),
]);

function keyboardHelp(locale: Locale): {
  pages: Record<string, unknown>;
  examples: Record<string, unknown>;
  tasks: Record<string, unknown>;
} {
  const file = join(
    __dirname,
    "..",
    "..",
    "..",
    "i18n",
    "resources",
    `${locale}.json`,
  );
  return JSON.parse(readFileSync(file, "utf8")).keyboardHelp;
}

describe("the keyboard help's examples", () => {
  it.each(EXAMPLES)(
    "$key: typing $typed plays $san in the game",
    ({ fen, typed, san }) => {
      expect(executeMove(fen, typed)?.moveResult.san).toBe(san);
    },
  );

  it.each(EXAMPLES)(
    "$key: $typed is typed with keypad keys only and fits in the field",
    ({ typed }) => {
      for (const key of typedKeys(typed)) {
        expect(KEYPAD_KEYS).toContain(key);
      }
      expect(typed.length).toBeLessThanOrEqual(MAX_NOTATION_INPUT_LENGTH);
    },
  );

  it("teaches every move the voice help teaches", () => {
    const taught = new Set(EXAMPLES.map((example) => example.san));
    for (const page of VOICE_HELP_PAGES) {
      for (const { san } of page.examples) {
        expect(taught).toContain(san);
      }
    }
  });
});

describe("typedKeys", () => {
  it("makes castling one key, as the keypad does", () => {
    expect(typedKeys("O-O")).toEqual(["O-O"]);
    expect(typedKeys("O-O-O")).toEqual(["O-O-O"]);
  });

  it("makes every other character a key of its own", () => {
    expect(typedKeys("e8=Q")).toEqual(["e", "8", "=", "Q"]);
  });
});

it("asks each move the help shows once, in page order, ending with the disambiguations", () => {
  expect(KEYBOARD_PRACTICE_TARGETS.map((target) => target.key)).toEqual([
    "piece",
    "pawn",
    "pieceTakes",
    "pawnTakes",
    "checkOmitted",
    "castleShort",
    "castleLong",
    "promotion",
    "byFile",
    "byRank",
    "bySquare",
  ]);
  expect(KEYBOARD_PRACTICE_TARGETS.slice(-3).map((t) => t.san)).toEqual([
    "Nbd2",
    "R1a3",
    "Nd2e4",
  ]);
});

it.each(KEYBOARD_HELP_PAGES)(
  "opens the practice from the $key page on a move that page shows",
  ({ key, examples }) => {
    const start = KEYBOARD_PRACTICE_START[key];
    expect(start).toBeGreaterThanOrEqual(0);
    expect(start).toBeLessThan(KEYBOARD_PRACTICE_TARGETS.length);
    if (examples.length === 0) {
      expect(start).toBe(0);
      return;
    }
    const target = KEYBOARD_PRACTICE_TARGETS[start];
    expect(
      examples.some((e) => e.fen === target.fen && e.san === target.san),
    ).toBe(true);
  },
);

describe.each(LOCALES)("the %s dictionary", (locale) => {
  const strings = keyboardHelp(locale);

  it("has a title and text for each page and no other", () => {
    expect(Object.keys(strings.pages).sort()).toEqual(
      KEYBOARD_HELP_PAGES.map((page) => page.key).sort(),
    );
  });

  it("describes each example a page shows and no other", () => {
    expect(Object.keys(strings.examples).sort()).toEqual(
      EXAMPLES.map((example) => example.key).sort(),
    );
  });

  it("words each practice task and no other", () => {
    expect(Object.keys(strings.tasks).sort()).toEqual(
      KEYBOARD_PRACTICE_TARGETS.map((target) => target.key).sort(),
    );
  });
});
