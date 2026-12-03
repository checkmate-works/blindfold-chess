import type { StrokeIconSvgData } from "./types";

/**
 * Arrows that show which way a chessboard diagonal runs, drawn as paths so
 * they look the same on the web, iOS and Android. The arrow characters
 * (U+2197, U+2198) are not used because each platform draws them with its
 * own font, and some draw them as colour emoji.
 *
 * Each arrow points the way the diagonal-quiz answer is written, lower file
 * first: the diagonal climbs from the a-file side (b1-h7), the anti-diagonal
 * descends from it (a7-g1).
 *
 * The stroke is 2 rather than the 1.5 of the other stroke icons because
 * these sit beside small label text, at about 16px.
 */
export const diagonalArrowData: StrokeIconSvgData = {
  viewBox: "0 0 24 24",
  strokeWidth: "2",
  strokeLinecap: "round",
  strokeLinejoin: "round",
  paths: ["M5 19 19 5", "M9 5h10v10"],
};

export const antiDiagonalArrowData: StrokeIconSvgData = {
  viewBox: "0 0 24 24",
  strokeWidth: "2",
  strokeLinecap: "round",
  strokeLinejoin: "round",
  paths: ["M5 5l14 14", "M19 9v10H9"],
};
