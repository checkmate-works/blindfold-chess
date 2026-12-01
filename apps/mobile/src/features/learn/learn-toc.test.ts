import { describe, expect, it } from "vitest";

import { GUIDE_RANKS } from "../guides/content";
import { LEARN_ARTICLES } from "./generated/articles";
import { adjacentLearnArticles, learnToc } from "./learn-toc";

describe("learnToc over the app's guides and articles", () => {
  const toc = learnToc(GUIDE_RANKS, LEARN_ARTICLES);
  const listed = [
    ...toc.sections.flatMap((s) => s.articles.map((a) => a.slug)),
    ...toc.columns.map((a) => a.slug),
  ];

  it("lists every bundled article exactly once across the ranks and the columns", () => {
    expect([...listed].sort()).toEqual(
      LEARN_ARTICLES.map((a) => a.slug).sort(),
    );
    expect(new Set(listed).size).toBe(listed.length);
  });

  it("orders the sections by the ladder and gives each rank with a guide its guide row", () => {
    expect(toc.sections.map((s) => s.rank)).toEqual([
      "mukyu",
      "5kyu",
      "4kyu",
      "3kyu",
      "2kyu",
      "1kyu",
    ]);
    for (const section of toc.sections) {
      expect(section.hasGuide).toBe(GUIDE_RANKS.includes(section.rank));
    }
  });

  it("keeps a rank with only its guide as a section with no articles (1kyu)", () => {
    const oneKyu = toc.sections.find((s) => s.rank === "1kyu");
    expect(oneKyu).toEqual({ rank: "1kyu", hasGuide: true, articles: [] });
  });

  it("drops a rank with neither a guide nor an article (1dan)", () => {
    expect(toc.sections.some((s) => s.rank === "1dan")).toBe(false);
  });

  it("places an article under the first rank that asks for it, not again later", () => {
    const slugsOf = (rank: string) =>
      toc.sections.find((s) => s.rank === rank)?.articles.map((a) => a.slug);
    expect(slugsOf("mukyu")).toEqual(["algebraic-notation", "anchor-squares"]);
    expect(slugsOf("5kyu")).toEqual(["square-colors", "coordinate-confusion"]);
    expect(slugsOf("3kyu")).toEqual([]);
  });

  it("puts the articles no rank asks for, such as fen-notation, in the columns by category", () => {
    const columns = toc.columns.map((a) => a.slug);
    expect(columns).toContain("fen-notation");
    expect([...columns].sort()).toEqual(
      ["board-symmetry", "diagonals", "fen-notation", "knight-tour"].sort(),
    );
  });
});

describe("adjacentLearnArticles", () => {
  const toc = learnToc(GUIDE_RANKS, LEARN_ARTICLES);

  it("follows the contents order without crossing rank boundaries", () => {
    for (const group of [...toc.sections.map((s) => s.articles), toc.columns]) {
      group.forEach((article, index) => {
        expect(adjacentLearnArticles(toc, article.slug)).toEqual({
          previous: group[index - 1],
          next: group[index + 1],
        });
      });
    }
  });

  it("offers no neighbours for an unknown article", () => {
    expect(adjacentLearnArticles(toc, "missing")).toEqual({
      previous: undefined,
      next: undefined,
    });
  });

  it("does not link a single article to another group", () => {
    expect(
      adjacentLearnArticles(
        { sections: [], columns: [LEARN_ARTICLES[0]] },
        LEARN_ARTICLES[0].slug,
      ),
    ).toEqual({
      previous: undefined,
      next: undefined,
    });
  });
});
