export type SvgPathData = {
  d: string;
  fill?: string;
  stroke?: string;
  strokeWidth?: string;
  strokeLinecap?: "butt" | "round" | "square";
  strokeLinejoin?: "miter" | "round" | "bevel";
  fillRule?: "nonzero" | "evenodd";
};

export type SvgCircleData = {
  cx: string;
  cy: string;
  r: string;
  fill?: string;
  stroke?: string;
  strokeWidth?: string;
};

export type SvgGroupData = {
  fill?: string;
  fillRule?: "nonzero" | "evenodd";
  stroke?: string;
  strokeLinecap?: "butt" | "round" | "square";
  strokeLinejoin?: "miter" | "round" | "bevel";
  strokeWidth?: string;
};

export type SvgElement =
  | ({ type: "path" } & SvgPathData)
  | ({ type: "circle" } & SvgCircleData)
  | ({ type: "group"; children: SvgElement[] } & SvgGroupData);

// Re-exported so existing importers keep working; the canonical `"w" | "b"`
// union lives in `@blindfold-chess/types`.
export type { PieceColor } from "@blindfold-chess/types";

export type PieceSvgData = {
  viewBox: string;
  elements: SvgElement[];
};

export type SpinnerSvgData = {
  viewBox: string;
  circle: SvgCircleData & { opacity: number };
  path: SvgPathData & { opacity: number };
};

export type StrokeIconSvgData = {
  viewBox: string;
  strokeWidth: string;
  strokeLinecap: "butt" | "round" | "square";
  strokeLinejoin: "miter" | "round" | "bevel";
  paths: string[];
};

export type StreakSvgData = {
  viewBox: string;
  /** The flame's outline, drawn in the flame's own colour. */
  strokeWidth: string;
  strokeLinejoin: "miter" | "round" | "bevel";
  /** The outer flame: filled and stroked. */
  flame: string;
  /** The inner flame: filled only. */
  core: string;
};

/**
 * Which of a toned icon's three colours paints a layer.
 *
 * - `main`: the icon's `color` (the text colour unless given), painted on
 *   the layer itself, as fill, stroke or both.
 * - `second`: the `<svg>`'s `fill`, which a fill-only layer inherits.
 * - `third`: the `<svg>`'s `stroke`, which a stroke-only layer inherits.
 *
 * `second` and `third` are inherited rather than set on the layer so a web
 * `fill-*` / `stroke-*` class on the icon can paint them from the theme's
 * CSS variables: a `var()` inside an SVG attribute is not honoured by every
 * browser (Safari). Hence `second` only fills and `third` only strokes.
 */
export type TonedLayer =
  | {
      d: string;
      tone: "main";
      paint: "fill" | "stroke" | "both";
      strokeWidth?: string;
      /**
       * `evenodd` cuts an inner subpath out of the outer one (the heart in
       * the supporter badge's shield), so a hole needs no second colour.
       */
      fillRule?: "nonzero" | "evenodd";
    }
  | { d: string; tone: "second"; paint: "fill" }
  | { d: string; tone: "third"; paint: "stroke"; strokeWidth?: string };

/**
 * An icon drawn in up to three colours that carry meaning (a medal's metal,
 * a verdict's green or red). Layers are painted in order, so a later layer
 * lies over an earlier one.
 */
export type TonedIconSvgData = {
  viewBox: string;
  /** The default stroke width of stroked layers. */
  strokeWidth: string;
  layers: readonly TonedLayer[];
  /**
   * What `second` / `third` are painted in when the app gives no colour.
   * Omitted, they take `main`'s colour.
   */
  defaults?: { second?: string; third?: string };
};

/** 1 = unhappiest face (frown and brows) … 5 = happiest (broad smile). */
export type RatingFaceLevel = 1 | 2 | 3 | 4 | 5;

export type RatingFaceSvgData = {
  viewBox: string;
  elements: SvgElement[];
};
