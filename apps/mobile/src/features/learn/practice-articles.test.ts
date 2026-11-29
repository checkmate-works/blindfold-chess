import { describe, expect, it } from "vitest";
import { PRACTICE_ARTICLES } from "@blindfold-chess/features/practice-articles";

import { ARTICLE_PIECES } from "./article-pieces";
import { LEARN_ARTICLES } from "./generated/articles";

const BUNDLED = new Set(LEARN_ARTICLES.map((article) => article.slug));

/**
 * The article rows leave out a slug the app does not bundle, so a typo or an
 * article the web renamed would quietly drop a row instead of failing; these
 * pin every slug the app links from a practice or draws a piece for to the
 * bundled articles.
 */
describe("practice article slugs", () => {
  it("are all bundled learn articles, in every practice's list and variant", () => {
    const linked = Object.entries(PRACTICE_ARTICLES).flatMap(
      ([menuType, entry]) =>
        [
          ...(entry?.slugs ?? []),
          ...Object.values(entry?.byVariant ?? {}).flat(),
        ].map((slug) => ({ menuType, slug })),
    );
    expect(linked.length).toBeGreaterThan(0);
    expect(linked.filter(({ slug }) => !BUNDLED.has(slug))).toEqual([]);
  });

  it("draw a piece only for bundled learn articles", () => {
    expect(
      Object.keys(ARTICLE_PIECES).filter((slug) => !BUNDLED.has(slug)),
    ).toEqual([]);
  });
});
