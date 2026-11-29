import { describe, expect, it } from "vitest";
import { LEGAL_MOVES_PIECE_SELECTIONS } from "@blindfold-chess/features/legal-moves";

import { LEARN_ARTICLES } from "../../learn/generated/articles";
import { relatedArticlesFor } from "./related-articles";

describe("relatedArticlesFor", () => {
  it.each([
    ["king", ["king-movement"]],
    ["rook", ["rook-movement"]],
    ["bishop", ["bishop-movement"]],
    ["knight", ["knight-movement"]],
    ["queen", ["rook-movement", "bishop-movement"]],
  ] as const)("lists only the %s's movement", (piece, slugs) => {
    expect(relatedArticlesFor(piece)).toEqual(slugs);
  });

  it("keeps all four for a random mix", () => {
    expect(relatedArticlesFor("random")).toEqual([
      "king-movement",
      "knight-movement",
      "rook-movement",
      "bishop-movement",
    ]);
  });

  it("names only articles the app ships", () => {
    const shipped = new Set(LEARN_ARTICLES.map((a) => a.slug));
    for (const selection of LEGAL_MOVES_PIECE_SELECTIONS) {
      for (const slug of relatedArticlesFor(selection)) {
        expect(shipped).toContain(slug);
      }
    }
  });
});
