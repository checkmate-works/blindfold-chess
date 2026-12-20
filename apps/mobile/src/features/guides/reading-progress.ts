import type { Href } from "expo-router";
import type { RankSlug } from "@blindfold-chess/features/dojo-ranks";

/**
 * The guide screen opened at `page` (1-based). The first page is the plain
 * path, the same one every other link to the guide uses.
 */
export function guidePageHref(rank: RankSlug, page: number): Href {
  return (
    page > 1 ? `/dojo/guides/${rank}?page=${page}` : `/dojo/guides/${rank}`
  ) as Href;
}

/**
 * The page (1-based) the guide screen opens at, from its `page` route
 * param. Anything but a whole number from 1 to `pageCount` — no param, a
 * word, "2.5", a page the guide does not have — opens the first page: a
 * stale or mistyped link still opens the guide rather than nothing.
 */
export function guideStartPage(
  param: string | string[] | undefined,
  pageCount: number,
): number {
  if (typeof param !== "string" || !/^\d+$/.test(param)) return 1;
  const page = Number(param);
  return page >= 1 && page <= pageCount ? page : 1;
}
