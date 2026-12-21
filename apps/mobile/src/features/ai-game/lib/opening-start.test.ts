import {
  getFenAfterMoves,
  getStartingFen,
  isBlackToMoveFromFen,
} from "@blindfold-chess/features/chess-core";
import {
  CHESS_OPENINGS,
  type ChessOpeningSeed,
  openingDisplayName,
} from "@blindfold-chess/features/openings";
import { describe, expect, it } from "vitest";

import { openingSetupParams, searchOpenings } from "./opening-start";
import { decodeStartParams } from "./start-params";

const opening = (overrides: Partial<ChessOpeningSeed>): ChessOpeningSeed => ({
  slug: "test",
  name: "Test",
  ecoCode: "A00",
  pgn: "1. e4",
  firstMoveSquare: "e4",
  sortOrder: 0,
  ...overrides,
});

describe("openingSetupParams", () => {
  it("gives the line's moves and the side that played its last move", () => {
    expect(openingSetupParams({ pgn: "1. e4 e5 2. Nf3" })).toEqual({
      moves: '["e4","e5","Nf3"]',
      color: "white",
    });
    expect(openingSetupParams({ pgn: "1. d4 Nf6 2. c4 e6" })).toEqual({
      moves: '["d4","Nf6","c4","e6"]',
      color: "black",
    });
  });

  it("gives nothing for a line that does not parse or has no moves", () => {
    expect(openingSetupParams({ pgn: "1. e5" })).toBeNull();
    expect(openingSetupParams({ pgn: "" })).toBeNull();
  });

  describe.each(CHESS_OPENINGS.map((o) => [o.slug, o] as const))(
    "%s",
    (_slug, seed) => {
      it("starts a game the setup screen reads, as the side that played last", () => {
        const params = openingSetupParams(seed);
        expect(params).not.toBeNull();
        const decoded = decodeStartParams(params!);
        expect(decoded.ok).toBe(true);
        if (!decoded.ok) return;
        expect(decoded.value.moves.length).toBeGreaterThan(0);
        const after = getFenAfterMoves(getStartingFen(), decoded.value.moves);
        expect(params!.color).toBe(
          isBlackToMoveFromFen(after) ? "white" : "black",
        );
      });
    },
  );
});

describe("searchOpenings", () => {
  const openings = [
    opening({
      slug: "sicilian-defense",
      name: "Sicilian Defense",
      ecoCode: "B20",
      sortOrder: 2,
    }),
    opening({
      slug: "french-defense",
      name: "French Defense",
      ecoCode: "C00",
      sortOrder: 1,
    }),
  ];
  const japanese = (o: ChessOpeningSeed) =>
    o.slug === "sicilian-defense"
      ? "シシリアン・ディフェンス"
      : "フレンチ・ディフェンス";

  it("keeps every opening, in sortOrder, for a blank query", () => {
    expect(searchOpenings(openings, "  ", japanese).map((o) => o.slug)).toEqual(
      ["french-defense", "sicilian-defense"],
    );
  });

  it("matches the shown name, the English name, the ECO code and the slug, ignoring case", () => {
    const slugs = (query: string) =>
      searchOpenings(openings, query, japanese).map((o) => o.slug);
    expect(slugs("シシリアン")).toEqual(["sicilian-defense"]);
    expect(slugs("SICILIAN")).toEqual(["sicilian-defense"]);
    expect(slugs("c00")).toEqual(["french-defense"]);
    expect(slugs("french-def")).toEqual(["french-defense"]);
    expect(slugs("najdorf")).toEqual([]);
  });

  it("finds every opening by its name in each app language", () => {
    for (const locale of ["en", "ja", "es", "pt-BR"]) {
      const shown = (o: ChessOpeningSeed) => openingDisplayName(o.slug, locale);
      for (const seed of CHESS_OPENINGS) {
        expect(searchOpenings(CHESS_OPENINGS, shown(seed), shown)).toContain(
          seed,
        );
      }
    }
  });
});
