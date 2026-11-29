import {
  RANK_SLUGS,
  isRankSlug,
  type EarnedRankSlug,
} from "@blindfold-chess/features/dojo-ranks";

/**
 * The one rank a rank-up announces out of everything a run granted, or
 * undefined when it granted nothing the app knows.
 *
 * @description
 * One run can clear several ranks at once (a rank skipped on the way is
 * granted with the one above it), and the server lists them lowest first.
 * The announcement names only the highest, as the web's achievement modal
 * does: the ranks below it are held too, and the dojo tab shows them all.
 * Slugs the app does not know (a rank added on the server before the app
 * learns it) and the unranked state are left out rather than shown raw.
 */
export function rankUpHeadline(
  granted: readonly string[],
): EarnedRankSlug | undefined {
  let highest: EarnedRankSlug | undefined;
  for (const slug of granted) {
    if (!isRankSlug(slug) || slug === "mukyu") continue;
    if (
      highest === undefined ||
      RANK_SLUGS.indexOf(slug) > RANK_SLUGS.indexOf(highest)
    ) {
      highest = slug;
    }
  }
  return highest;
}
