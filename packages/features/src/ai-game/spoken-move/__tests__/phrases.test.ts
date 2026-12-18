import { describe, expect, it } from "vitest";

import { getStartingFen } from "../../../chess-core/fen";
import { SPOKEN_MOVE_VOCABULARY } from "../lexicon";
import { matchSpokenMove } from "../match";
import { spokenMovePhrases } from "../phrases";

const START = getStartingFen();
const LOCALES = ["en", "ja", "es", "pt-BR"] as const;

describe("spokenMovePhrases", () => {
  it("lists the chess words and then the moves of the position", () => {
    const phrases = spokenMovePhrases(START, "en");
    expect(phrases.slice(0, SPOKEN_MOVE_VOCABULARY.en.length)).toEqual(
      SPOKEN_MOVE_VOCABULARY.en,
    );
    expect(phrases).toContain("knight f3");
    expect(phrases).toContain("e4");
    expect(phrases).not.toContain("knight e4");
  });

  it.each([
    ["ja", "ナイト f3"],
    ["es", "caballo f3"],
    ["pt-BR", "cavalo f3"],
  ] as const)("names the pieces in %s", (locale, phrase) => {
    expect(spokenMovePhrases(START, locale)).toContain(phrase);
  });

  it.each(LOCALES)(
    "hands out only phrases the matcher reads as a legal move, in %s",
    (locale) => {
      const moves = spokenMovePhrases(START, locale).slice(
        SPOKEN_MOVE_VOCABULARY[locale].length,
      );
      expect(moves.length).toBeGreaterThan(20);
      expect(new Set(moves).size).toBe(moves.length);
      for (const phrase of moves) {
        expect(matchSpokenMove(START, [phrase], locale)).toMatchObject({
          kind: "move",
        });
      }
    },
  );

  it("adds spoken squares and the English playback name", () => {
    expect(spokenMovePhrases(START, "ja")).toEqual(
      expect.arrayContaining([
        "ナイト エフ スリー",
        "ナイト エフ サン",
        "knight f3",
      ]),
    );
    expect(spokenMovePhrases(START, "en")).toContain("knight f three");
    expect(spokenMovePhrases(START, "ja")).not.toContain("ナイト テイク f3");
  });

  it("hints only actual captures and distinguishes a b-pawn from a bishop", () => {
    const fen = "4k3/8/8/8/2p5/1P6/8/4KB2 w - - 0 1";
    expect(spokenMovePhrases(fen, "ja")).toEqual(
      expect.arrayContaining(["ビショップ テイク c4", "b3 テイク c4"]),
    );
    expect(matchSpokenMove(fen, ["b3 テイク c4"], "ja")).toEqual({
      kind: "move",
      san: "bxc4",
    });
  });

  it("says a move two pieces can make once", () => {
    // Knights on b1 and f3 can both reach d2.
    const phrases = spokenMovePhrases(
      "4k3/8/8/8/8/5N2/8/RN3RK1 w - - 0 1",
      "en",
    );
    expect(phrases).toEqual(
      expect.arrayContaining(["knight b1 d2", "knight f3 d2"]),
    );
    expect(phrases.filter((p) => p === "knight d2")).toHaveLength(1);
  });

  it("hints complete promotions including the Japanese practice phrase", () => {
    const fen = "7k/4P3/8/8/8/8/8/4K3 w - - 0 1";
    expect(spokenMovePhrases(fen, "ja")).toEqual(
      expect.arrayContaining([
        "e8 クイーン",
        "e8 ルーク",
        "e8 ビショップ",
        "e8 ナイト",
        "イー エイト クイーン",
        "イー ハチ クイーン",
      ]),
    );
    expect(spokenMovePhrases(fen, "en")).toContain("e eight knight");
  });

  it("leaves castling to the vocabulary", () => {
    const phrases = spokenMovePhrases("4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1", "en");
    expect(phrases).not.toContain("king g1");
    expect(phrases).toContain("castle");
  });

  it("gives the vocabulary alone for a position it cannot read", () => {
    expect(spokenMovePhrases("not a fen", "ja")).toEqual(
      SPOKEN_MOVE_VOCABULARY.ja,
    );
  });
});
