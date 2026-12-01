import { describe, expect, it } from "vitest";

import { PRACTICE_MENU_TYPES } from "../practice-registry/registry";
import {
  PRACTICE_ARTICLES,
  practiceArticles,
  practicesForArticle,
} from "./articles";

describe("practiceArticles", () => {
  it("returns the practice's kind and every article when no variant is given", () => {
    expect(practiceArticles("position_memory")).toEqual({
      kind: "prerequisite",
      slugs: ["position-memory", "de-groot-experiment"],
    });
    expect(practiceArticles("coordinate_quiz")).toEqual({
      kind: "related",
      slugs: ["coordinate-confusion", "anchor-squares"],
    });
  });

  it("narrows to the articles of the selected piece", () => {
    expect(practiceArticles("legal_moves", "rook")?.slugs).toEqual([
      "rook-movement",
    ]);
    expect(practiceArticles("legal_moves", "queen")?.slugs).toEqual([
      "rook-movement",
      "bishop-movement",
    ]);
    expect(practiceArticles("route_planner", "knight")?.slugs).toEqual([
      "knight-movement",
    ]);
    expect(practiceArticles("route_planner", "bishop")?.slugs).toEqual([
      "bishop-movement",
    ]);
  });

  it("keeps the kind when narrowing by variant", () => {
    expect(practiceArticles("legal_moves", "king")?.kind).toBe("related");
  });

  it("gives every article for a variant the practice does not narrow by", () => {
    const all = [
      "king-movement",
      "knight-movement",
      "rook-movement",
      "bishop-movement",
    ];
    expect(practiceArticles("legal_moves", "random")?.slugs).toEqual(all);
    expect(practiceArticles("legal_moves")?.slugs).toEqual(all);
    expect(practiceArticles("fen", "anything")?.slugs).toEqual([
      "fen-notation",
    ]);
  });

  it("returns undefined for a practice that links to no article", () => {
    expect(practiceArticles("puzzle")).toBeUndefined();
    expect(practiceArticles("recall")).toBeUndefined();
    expect(practiceArticles("no_such_practice")).toBeUndefined();
  });
});

describe("PRACTICE_ARTICLES", () => {
  it("is keyed only by practices in the registry", () => {
    for (const menuType of Object.keys(PRACTICE_ARTICLES)) {
      expect(PRACTICE_MENU_TYPES as readonly string[]).toContain(menuType);
    }
  });

  it("narrows each variant to articles the practice already lists", () => {
    for (const entry of Object.values(PRACTICE_ARTICLES)) {
      for (const narrowed of Object.values(entry?.byVariant ?? {})) {
        for (const slug of narrowed) expect(entry?.slugs).toContain(slug);
      }
    }
  });
});

describe("practicesForArticle", () => {
  it("lists every practice that links to the article, in table order", () => {
    expect(practicesForArticle("algebraic-notation")).toEqual([
      "algebraic_notation",
    ]);
    expect(practicesForArticle("knight-movement")).toEqual([
      "legal_moves",
      "route_planner",
      "knight_tour",
    ]);
  });

  it("is empty for an article no practice links to", () => {
    expect(practicesForArticle("no-such-article")).toEqual([]);
  });
});
