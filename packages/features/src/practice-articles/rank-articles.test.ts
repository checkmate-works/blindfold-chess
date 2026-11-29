import { describe, expect, it } from "vitest";

import { RANK_SLUGS } from "../dojo-ranks/ranks";
import { articlesForRank, learnTableOfContents } from "./rank-articles";

const MOVEMENT_ARTICLES = [
  "king-movement",
  "knight-movement",
  "rook-movement",
  "bishop-movement",
];

/** The articles the mobile app publishes, in its (alphabetical) order. */
const MOBILE_ARTICLES = [
  "algebraic-notation",
  "anchor-squares",
  "bishop-movement",
  "board-symmetry",
  "coordinate-confusion",
  "de-groot-experiment",
  "diagonals",
  "fen-notation",
  "king-movement",
  "knight-movement",
  "knight-tour",
  "position-memory",
  "rook-movement",
  "square-colors",
];

describe("articlesForRank", () => {
  it("lists the articles of the introductory practices for mukyu", () => {
    expect(articlesForRank("mukyu")).toEqual([
      "algebraic-notation",
      "anchor-squares",
    ]);
  });

  it("follows requirement order, then table order, listing a shared article once", () => {
    expect(articlesForRank("5kyu")).toEqual([
      "square-colors",
      "coordinate-confusion",
      "anchor-squares",
    ]);
  });

  it("lists every article of the practice, not only the leaderboards the rank asks for", () => {
    expect(articlesForRank("4kyu")).toEqual(MOVEMENT_ARTICLES);
  });

  it("keeps articles an earlier rank already lists", () => {
    expect(articlesForRank("3kyu")).toEqual([
      "knight-movement",
      "bishop-movement",
    ]);
  });

  it("lists the articles of the exam problems' practices, skipping one without articles", () => {
    expect(articlesForRank("2kyu")).toEqual([
      "position-memory",
      "de-groot-experiment",
    ]);
  });

  it("lists nothing for the ranks earned by playing games", () => {
    expect(articlesForRank("1kyu")).toEqual([]);
    expect(articlesForRank("1dan")).toEqual([]);
  });
});

describe("learnTableOfContents", () => {
  const toc = learnTableOfContents(MOBILE_ARTICLES);

  it("places each article under the first rank that lists it", () => {
    expect(toc.byRank).toEqual({
      mukyu: ["algebraic-notation", "anchor-squares"],
      "5kyu": ["square-colors", "coordinate-confusion"],
      "4kyu": MOVEMENT_ARTICLES,
      "3kyu": [],
      "2kyu": ["position-memory", "de-groot-experiment"],
      "1kyu": [],
      "1dan": [],
    });
  });

  it("puts the articles no rank lists in the columns, in input order", () => {
    expect(toc.columns).toEqual([
      "board-symmetry",
      "diagonals",
      "fen-notation",
      "knight-tour",
    ]);
  });

  it("covers every article exactly once", () => {
    const placed = [
      ...RANK_SLUGS.flatMap((rank) => toc.byRank[rank]),
      ...toc.columns,
    ];
    expect(placed).toHaveLength(MOBILE_ARTICLES.length);
    expect([...placed].sort()).toEqual([...MOBILE_ARTICLES].sort());
  });

  it("keeps the input order of the columns however the input is ordered", () => {
    const reversed = [...MOBILE_ARTICLES].reverse();
    expect(learnTableOfContents(reversed).columns).toEqual([
      "knight-tour",
      "fen-notation",
      "diagonals",
      "board-symmetry",
    ]);
  });

  it("drops the articles a rank lists but the platform does not publish", () => {
    const withoutAnchors = MOBILE_ARTICLES.filter(
      (slug) => slug !== "anchor-squares" && slug !== "rook-movement",
    );
    const partial = learnTableOfContents(withoutAnchors);
    expect(partial.byRank.mukyu).toEqual(["algebraic-notation"]);
    expect(partial.byRank["5kyu"]).toEqual([
      "square-colors",
      "coordinate-confusion",
    ]);
    expect(partial.byRank["4kyu"]).toEqual([
      "king-movement",
      "knight-movement",
      "bishop-movement",
    ]);
  });
});
