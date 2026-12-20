import type { TonedIconSvgData } from "./types";

/**
 * The podium medals (1st, 2nd, 3rd) and the trophy, drawn rather than taken
 * from the 🥇🥈🥉🏆 emoji: an emoji is drawn by the operating system, so it
 * looked different on iOS, Android and each browser and could not take the
 * theme's colours. They share the line icons' 24-unit grid and round joins.
 *
 * The metal is what tells the medals apart, so it is the main colour (the
 * theme's `podiumGold` / `podiumSilver` / `podiumBronze`, the colours of
 * the leaderboard's top three rows). The rank's numeral is cut into the
 * disc in the metal's deeper tone (`…Deep`) so the three still differ to a
 * player who cannot tell the metals apart, as the emoji's numerals did.
 */

const RIBBON = "M7 2.5H10.4L12 6L13.6 2.5H17L14.2 8.6H9.8Z";
const DISC =
  "M12 7.4C16 7.4 19.3 10.7 19.3 14.7C19.3 18.7 16 22 12 22C8 22 4.7 18.7 4.7 14.7C4.7 10.7 8 7.4 12 7.4Z";

const NUMERALS = {
  1: "M10.6 12.7L12.6 11.5V17.9",
  2: "M9.8 13C10.1 12 11 11.5 12.1 11.5C13.4 11.5 14.3 12.3 14.3 13.4C14.3 14.4 13.7 15.1 12.9 15.8L9.8 17.9H14.4",
  3: "M9.9 11.6H14.2L12 14.2C13.5 14.2 14.5 15 14.5 16.1C14.5 17.2 13.5 18 12.1 18C11.1 18 10.3 17.6 9.8 16.9",
} as const;

export type MedalRank = keyof typeof NUMERALS;

/**
 * Whether a 1-based rank has a medal (the podium: 1st, 2nd, 3rd). Both apps
 * draw a leaderboard's top three rows with the medal in place of the number.
 */
export function isMedalRank(rank: number): rank is MedalRank {
  return rank === 1 || rank === 2 || rank === 3;
}

/**
 * A medal on a short V-shaped ribbon, the disc as large as the grid allows:
 * with a longer ribbon the disc was too small at 16px for its numeral to
 * read. Tones: `main` the disc (the metal),
 * `second` the ribbon (`medalRibbon`), `third` the numeral (the metal's
 * deep tone).
 */
export function getMedalData(rank: MedalRank): TonedIconSvgData {
  return {
    viewBox: "0 0 24 24",
    strokeWidth: "1.8",
    layers: [
      { d: RIBBON, tone: "second", paint: "fill" },
      { d: DISC, tone: "main", paint: "fill" },
      { d: NUMERALS[rank], tone: "third", paint: "stroke" },
    ],
  };
}

/**
 * A cup with two handles on a stepped foot. Tones: `main` the cup and its
 * handles (`podiumGold`), `second` the stem and foot (`podiumGoldDeep`), so
 * the cup stands out from its base as it does on a real one.
 */
export const trophyData: TonedIconSvgData = {
  viewBox: "0 0 24 24",
  strokeWidth: "1.5",
  layers: [
    {
      d: "M7 3.5H17V8.9C17 11.9 14.8 14.2 12 14.2C9.2 14.2 7 11.9 7 8.9Z",
      tone: "main",
      paint: "both",
    },
    {
      d: "M7 5.4H4.7C4.7 8.4 5.8 10.1 7.7 10.9M17 5.4H19.3C19.3 8.4 18.2 10.1 16.3 10.9",
      tone: "main",
      paint: "stroke",
    },
    {
      d: "M10.9 13.9H13.1V17.3H15.1C15.6 17.3 16 17.7 16 18.2V20.7H8V18.2C8 17.7 8.4 17.3 8.9 17.3H10.9Z",
      tone: "second",
      paint: "fill",
    },
  ],
};
