import { describe, expect, it } from "vitest";

import type { RankSlug } from "../dojo-ranks/ranks";
import { adjacentLearnArticles, learnContents } from "./learn-contents";

/** The guides both apps have today: mukyu to 1kyu. */
const GUIDE_RANKS: RankSlug[] = [
  "mukyu",
  "5kyu",
  "4kyu",
  "3kyu",
  "2kyu",
  "1kyu",
];

/** The published articles with their categories, alphabetically. */
const ARTICLES = [
  { slug: "algebraic-notation", category: "notation" },
  { slug: "anchor-squares", category: "coordinates" },
  { slug: "bishop-movement", category: "moves" },
  { slug: "board-symmetry", category: "coordinates" },
  { slug: "coordinate-confusion", category: "coordinates" },
  { slug: "de-groot-experiment", category: "memory" },
  { slug: "diagonals", category: "coordinates" },
  { slug: "fen-notation", category: "notation" },
  { slug: "king-movement", category: "moves" },
  { slug: "knight-movement", category: "moves" },
  { slug: "knight-tour", category: "practice" },
  { slug: "position-memory", category: "memory" },
  { slug: "rook-movement", category: "moves" },
  { slug: "square-colors", category: "coordinates" },
];

describe("learnContents", () => {
  const contents = learnContents(GUIDE_RANKS, ARTICLES);
  const listed = [
    ...contents.sections.flatMap((s) => s.articles.map((a) => a.slug)),
    ...contents.columns.map((a) => a.slug),
  ];
  const slugsOf = (rank: string) =>
    contents.sections.find((s) => s.rank === rank)?.articles.map((a) => a.slug);

  it("lists every article exactly once across the ranks and the columns", () => {
    expect([...listed].sort()).toEqual(ARTICLES.map((a) => a.slug).sort());
    expect(new Set(listed).size).toBe(listed.length);
  });

  it("orders the sections by the ladder and gives each rank with a guide its guide row", () => {
    expect(contents.sections.map((s) => s.rank)).toEqual(GUIDE_RANKS);
    for (const section of contents.sections) {
      expect(section.hasGuide).toBe(true);
    }
  });

  it("keeps a rank with only its guide as a section with no articles (1kyu)", () => {
    expect(contents.sections.find((s) => s.rank === "1kyu")).toEqual({
      rank: "1kyu",
      hasGuide: true,
      articles: [],
    });
  });

  it("drops a rank with neither a guide nor an article (1dan)", () => {
    expect(contents.sections.some((s) => s.rank === "1dan")).toBe(false);
  });

  it("drops a guideless rank whose articles all appeared earlier (3kyu without its guide)", () => {
    const withoutThreeKyu = learnContents(
      GUIDE_RANKS.filter((rank) => rank !== "3kyu"),
      ARTICLES,
    );
    expect(withoutThreeKyu.sections.some((s) => s.rank === "3kyu")).toBe(false);
  });

  it("places an article under the first rank that asks for it, not again later", () => {
    expect(slugsOf("mukyu")).toEqual(["algebraic-notation", "anchor-squares"]);
    expect(slugsOf("5kyu")).toEqual(["square-colors", "coordinate-confusion"]);
    expect(slugsOf("3kyu")).toEqual([]);
  });

  it("orders the columns by category, then as given", () => {
    expect(contents.columns.map((a) => a.slug)).toEqual([
      "board-symmetry",
      "diagonals",
      "fen-notation",
      "knight-tour",
    ]);
  });

  it("returns the records it was given", () => {
    expect(contents.columns[0]).toBe(
      ARTICLES.find((a) => a.slug === "board-symmetry"),
    );
  });
});

describe("adjacentLearnArticles", () => {
  const contents = learnContents(GUIDE_RANKS, ARTICLES);

  it("follows the contents order without crossing a section's ends", () => {
    for (const group of [
      ...contents.sections.map((s) => s.articles),
      contents.columns,
    ]) {
      group.forEach((article, index) => {
        expect(adjacentLearnArticles(contents, article.slug)).toEqual({
          previous: group[index - 1],
          next: group[index + 1],
        });
      });
    }
  });

  it("offers no neighbours for an unknown article", () => {
    expect(adjacentLearnArticles(contents, "missing")).toEqual({
      previous: undefined,
      next: undefined,
    });
  });
});
