import type { BoardThemeColors } from "@blindfold-chess/types";

/** `a` with `t` (0–1) of `b` mixed in, both `#rrggbb`. */
export function mixHex(a: string, b: string, t: number): string {
  const channel = (hex: string, i: number) =>
    parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2]
    .map((i) =>
      Math.round(channel(a, i) * (1 - t) + channel(b, i) * t)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

/**
 * Share of the board's light square mixed into the white card for the band
 * on the light scheme: enough that the band reads as the board's colour,
 * little enough that it stays paler than the board's own light squares, so
 * a preview board stands out from it without a heavy frame.
 */
const LIGHT_GROUND_SHARE = 0.4;

/**
 * Share of the board's dark square left in the band on the dark scheme, the
 * rest being black: enough to read as the board's colour, little enough that
 * the band stays a dark surface the white tiles and pieces stand out on.
 */
const DARK_GROUND_SHARE = 0.35;

/**
 * The band a practice card's example sits on: a pale wash of the player's
 * board, the way a mahjong card lays its tiles on the table's felt.
 *
 * @description
 * On the light scheme the band is the white card with some of the board
 * theme's light square mixed in, so every card's example is laid on a pale
 * version of the boards the practices are played on, and changing the board
 * theme changes the cards with it. A neutral grey was tried before and read
 * as a sunken field — the meaning `colors.background` has everywhere else in
 * the app.
 *
 * The band used to be the light square itself. A preview board's light
 * squares then melted into it, so the board needed a 2pt frame in the dark
 * square, and on the Lichess and monotone themes that dark outline stood out
 * against the app's flat, hairline-bordered panels. Kept paler than the
 * board, the band lets the board's edge be the same hairline as a panel's.
 *
 * The light square would glare on the dark scheme, so there the band is a
 * deep shade of the dark square. It is mixed with black and not with the
 * card: the card is navy, and a brown board mixed into navy comes out grey.
 */
export function cardGround(
  board: BoardThemeColors,
  isDark: boolean,
  card: string,
): string {
  return isDark
    ? mixHex("#000000", board.dark, DARK_GROUND_SHARE)
    : mixHex(card, board.light, LIGHT_GROUND_SHARE);
}
