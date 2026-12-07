import type { StreakSvgData } from "./types";

/**
 * The streak (連続練習日数): a flame, the sign most apps give a run of days,
 * so a player reads it without a label.
 *
 * Drawn here rather than taken from the 🔥 emoji for the same reasons as the
 * practice icons: an emoji is drawn by the operating system, so it looked
 * different on iOS, Android and each desktop browser, and it could take
 * neither the theme's colour nor a size between text sizes. It shares their
 * 24-unit grid, and its outline the same 1.5 stroke with round joins.
 *
 * Unlike them it is filled and drawn in two colours, a flame with a lighter
 * core. A flame outlined in the text's grey at 14px read as a small doodle
 * rather than as fire; filled in warm colours it reads as fire at a glance,
 * the way the emoji it replaces did. The colours are the theme's
 * (`streakFlame`, `streakFlameCore` in `@blindfold-chess/ui`), passed in by
 * the app.
 */
export const streakData: StreakSvgData = {
  viewBox: "0 0 24 24",
  strokeWidth: "1.5",
  strokeLinejoin: "round",
  // The outer flame, its tip leaning right, with a smaller lick on the left.
  // Stroked as well as filled in the same colour, so its corners are as
  // round as the line icons'.
  flame:
    "M12 21.5C8.4 21.5 5.5 19 5.5 15.2C5.5 12.5 7 10.5 8.6 8.8C8.8 10.6 9.6 11.8 10.8 12.3C10.6 8.4 12 5 14.6 2.5C15 5.6 16.4 7.6 17.4 9.3C18.2 10.7 18.5 12.4 18.5 14.8C18.5 18.8 15.8 21.5 12 21.5Z",
  // The inner flame, sitting on the same base: filled only.
  core: "M12 21.5C10.3 21.5 9.2 20.2 9.2 18.6C9.2 16.8 10.6 15.6 12.3 14C12.6 15.4 13.3 16.2 14.2 16.6C14.6 17.1 14.8 17.7 14.8 18.5C14.8 20.2 13.6 21.5 12 21.5Z",
};
