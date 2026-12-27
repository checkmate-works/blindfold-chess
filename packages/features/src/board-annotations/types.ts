import type { Square } from "@blindfold-chess/types";

/**
 * The four colours of a mark: the lichess defaults, which are also the ones
 * the `%cal` / `%csl` PGN comments can name.
 */
export const ANNOTATION_COLORS = ["green", "red", "yellow", "blue"] as const;
export type AnnotationColor = (typeof ANNOTATION_COLORS)[number];

export type Arrow = {
  from: Square;
  to: Square;
  color: AnnotationColor;
};

export type Circle = {
  square: Square;
  color: AnnotationColor;
};

/**
 * The arrows and circles drawn over a board. A value object: a mark has no
 * identity of its own, and an edit replaces the whole object. The marks
 * belong to squares, not to the pieces on them, so moving a piece leaves
 * them where they are.
 */
export type BoardAnnotations = {
  arrows: Arrow[];
  circles: Circle[];
};
