import type { MedalRank } from "../data/awards";
import type { PieceType } from "../data/chess-pieces";
import type { SideMarkerSide } from "../data/marks";
import type { PracticeIconName } from "../data/practice";
import type { SupporterBadgeShape } from "../data/supporter-badge";
import type { PieceColor, RatingFaceLevel } from "../data/types";

export type SpinnerIconProps = {
  size?: number;
  color?: string;
};

export type ChessPieceIconProps = {
  type: PieceType;
  color: PieceColor;
  /** Width and height. Defaults to 45 (the artwork's native size), not the 24 the other icons use. */
  size?: number;
};

export type StrokeIconProps = {
  size?: number;
  color?: string;
};

export type StreakIconProps = {
  size?: number;
  /** The outer flame. Defaults to the text colour. */
  color?: string;
  /**
   * The inner flame, lighter than `color` so the drawing reads as fire.
   * Omitted, the core takes `color` and the flame is one silhouette.
   *
   * Set as the `<svg>`'s `fill`, which the core inherits: on the web a
   * `fill-*` class on the icon sets it from a CSS variable instead, since a
   * `var()` in an SVG attribute is not honoured by every browser.
   */
  coreColor?: string;
};

export type RatingFaceIconProps = {
  level: RatingFaceLevel;
  size?: number;
  /** Replaces the head's fill only; the eyes, brows and mouth keep their fixed colour. */
  faceColor?: string;
};

export type BeltIconProps = {
  size?: number;
  /** The belt's line colour. Defaults to the text colour. */
  color?: string;
};

export type PracticeIconProps = StrokeIconProps & {
  /** The practice module's registry id (`route_planner`). */
  name: PracticeIconName;
};

/**
 * An icon whose colours carry its meaning (`TonedIconSvgData`). Each icon's
 * data says which part each colour paints and which theme colour it is.
 *
 * On the web, leave `secondaryColor` / `tertiaryColor` out and set them with
 * `fill-*` / `stroke-*` classes (and `color` with `text-*`), since a `var()`
 * in an SVG attribute is not honoured by every browser. In the app, pass all
 * three from `useTheme().colors`.
 */
export type TonedIconProps = {
  size?: number;
  /** The `main` layers. Defaults to the text colour. */
  color?: string;
  /** The `second` layers, set as the `<svg>`'s `fill`. */
  secondaryColor?: string;
  /** The `third` layers, set as the `<svg>`'s `stroke`. */
  tertiaryColor?: string;
};

export type MedalIconProps = TonedIconProps & {
  /** 1 gold, 2 silver, 3 bronze: the numeral on the disc. */
  rank: MedalRank;
};

export type SideMarkerIconProps = TonedIconProps & {
  side: SideMarkerSide;
};

export type SupporterBadgeIconProps = Omit<
  TonedIconProps,
  "secondaryColor" | "tertiaryColor"
> & {
  shape: SupporterBadgeShape;
};
