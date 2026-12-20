import {
  BELT_COLOR_HEX,
  BELT_TINTS,
  MUKYU_SLUG,
  type RankSlug,
} from "@blindfold-chess/features/dojo-ranks";

import type { ThemeColors } from "../../theme";

/** The colours one belt is drawn in. */
export type BeltColors = {
  /** The belt itself: the badge, an earned segment of the ladder. */
  readonly fill: string;
  /**
   * A faint, opaque wash of the belt colour: the goal's segment of the
   * ladder, the face of a belt button, the cell of the stage in progress.
   */
  readonly tint: string;
  /** Text and glyphs drawn on `tint` (and on `tintPressed`). */
  readonly tintText: string;
  /** `tint` while a belt button is held down. */
  readonly tintPressed: string;
  /** What text or a glyph on `fill` is drawn in. */
  readonly onFill: string;
  /**
   * The outline the badge needs to stay visible: mukyu is white on a light
   * card, and 1dan is near-black on a dark one.
   */
  readonly outline: string;
};

/** WCAG relative luminance of a `#rrggbb` colour. */
export function relativeLuminance(hex: string): number {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!match) throw new Error(`Not a #rrggbb colour: ${hex}`);
  const [r, g, b] = match.slice(1).map((part) => {
    const c = parseInt(part, 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

/** WCAG contrast ratio between two `#rrggbb` colours (1 to 21). */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort(
    (x, y) => y - x,
  );
  return (hi! + 0.05) / (lo! + 0.05);
}

/**
 * Whether a theme is the dark one, read from its card colour, so callers
 * keep passing only the theme's colours.
 */
function isDarkTheme(colors: ThemeColors): boolean {
  return relativeLuminance(colors.card) < 0.5;
}

export function beltColors(slug: RankSlug, colors: ThemeColors): BeltColors {
  const fill = BELT_COLOR_HEX[slug];
  const tints = BELT_TINTS[slug][isDarkTheme(colors) ? "dark" : "light"];
  return {
    fill,
    ...tints,
    onFill: slug === MUKYU_SLUG ? colors.mutedForeground : "#ffffff",
    outline: colors.border,
  };
}
