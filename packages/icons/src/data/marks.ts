import type { PieceColor } from "@blindfold-chess/types";

import type { TonedIconSvgData } from "./types";

/**
 * Marks whose colour is their meaning: right and wrong, a warning, a
 * celebration, and the two sides of a chess game. Drawn rather than taken
 * from ✅❌⚠🎉⚪⚫ / ○●: an emoji is drawn by the operating system, so it
 * looked different on iOS, Android and each browser and could not take the
 * theme's colours, and the "white" circle was often an outline whose
 * transparent middle took whatever lay behind it. They share the line
 * icons' 24-unit grid and round caps and joins.
 */

const BADGE =
  "M12 2.5C17.2 2.5 21.5 6.8 21.5 12C21.5 17.2 17.2 21.5 12 21.5C6.8 21.5 2.5 17.2 2.5 12C2.5 6.8 6.8 2.5 12 2.5Z";

/**
 * A tick knocked out of a filled disc: right, legal, done. Tones: `main`
 * the disc (`success`), `third` the tick (`successForeground`, white
 * unless given).
 */
export const correctData: TonedIconSvgData = {
  viewBox: "0 0 24 24",
  strokeWidth: "2.4",
  layers: [
    { d: BADGE, tone: "main", paint: "fill" },
    { d: "M7.4 12.4L10.5 15.4L16.6 9", tone: "third", paint: "stroke" },
  ],
  defaults: { third: "#ffffff" },
};

/**
 * A cross knocked out of a filled disc: wrong, illegal. Tones: `main` the
 * disc (`destructive`), `third` the cross (`destructiveForeground`, white
 * unless given).
 */
export const incorrectData: TonedIconSvgData = {
  viewBox: "0 0 24 24",
  strokeWidth: "2.4",
  layers: [
    { d: BADGE, tone: "main", paint: "fill" },
    {
      d: "M8.6 8.6L15.4 15.4M15.4 8.6L8.6 15.4",
      tone: "third",
      paint: "stroke",
    },
  ],
  defaults: { third: "#ffffff" },
};

/**
 * An exclamation mark in a filled triangle, its corners rounded by a
 * stroke of the same colour. Tones: `main` the triangle (`warning`),
 * `third` the mark (`warningMark`, white unless given): white on light
 * mode's deeper amber, near-black on dark mode's brighter one, where a
 * white mark all but vanished at text size.
 */
export const warningData: TonedIconSvgData = {
  viewBox: "0 0 24 24",
  strokeWidth: "2.2",
  layers: [
    {
      d: "M12 3.6L21.3 19.8H2.7Z",
      tone: "main",
      paint: "both",
      strokeWidth: "2",
    },
    // The bar, then the dot: a short stroke rather than a filled circle, so
    // it takes the `<svg>`'s stroke like the bar does.
    { d: "M12 9.6V14.1M12 17.3V17.4", tone: "third", paint: "stroke" },
  ],
  defaults: { third: "#ffffff" },
};

/**
 * A party popper, the 🎉 it replaces: a cone bursting toward the upper
 * right, a band across the cone, confetti dots and streamers. Tones:
 * `main` the cone (`celebrationCone`), `second` the band and the dots
 * (`celebrationConfetti`), `third` the streamers (`celebrationStreamer`).
 */
export const celebrationData: TonedIconSvgData = {
  viewBox: "0 0 24 24",
  strokeWidth: "1.6",
  layers: [
    {
      d: "M3.2 20.8L8.4 8.9L15.1 15.6Z",
      tone: "main",
      paint: "both",
      strokeWidth: "1.5",
    },
    {
      d: "M5.4 15.7L6.4 13.5L10.5 17.6L8.3 18.6Z",
      tone: "second",
      paint: "fill",
    },
    {
      // Three dots of confetti, each a circle of radius 1.1.
      d: "M16.3 2.1A1.1 1.1 0 1 1 16.3 4.3A1.1 1.1 0 1 1 16.3 2.1ZM20.9 7.6A1.1 1.1 0 1 1 20.9 9.8A1.1 1.1 0 1 1 20.9 7.6ZM8.6 3.1A1.1 1.1 0 1 1 8.6 5.3A1.1 1.1 0 1 1 8.6 3.1Z",
      tone: "second",
      paint: "fill",
    },
    {
      d: "M11.4 6.6C11 5 11.7 3.6 13 2.9M17.4 12.6C19 12.2 20.4 12.8 21.1 14.1M13.7 10.3L18.6 5.4",
      tone: "third",
      paint: "stroke",
    },
  ],
};

/** The side a side marker shows, as a piece colour. */
export type SideMarkerSide = PieceColor;

const SIDE_DISC =
  "M12 4.5C16.1 4.5 19.5 7.9 19.5 12C19.5 16.1 16.1 19.5 12 19.5C7.9 19.5 4.5 16.1 4.5 12C4.5 7.9 7.9 4.5 12 4.5Z";

/**
 * The side of a chess game, as a disc: White light and Black dark in both
 * themes, each with an outline so the light disc keeps its edge on a light
 * panel and the dark one on a dark panel. Tones: `main` the outline
 * (`foreground`), `second` the disc (`sideWhite` / `sideBlack`), never
 * transparent.
 *
 * The disc is not the text colour: in dark mode that is a light grey, so
 * Black drawn in it was the lighter of the two discs.
 */
export function getSideMarkerData(side: SideMarkerSide): TonedIconSvgData {
  return {
    viewBox: "0 0 24 24",
    strokeWidth: "1.6",
    layers: [
      { d: SIDE_DISC, tone: "second", paint: "fill" },
      { d: SIDE_DISC, tone: "main", paint: "stroke" },
    ],
    defaults: { second: side === "w" ? "#ffffff" : "#000000" },
  };
}
