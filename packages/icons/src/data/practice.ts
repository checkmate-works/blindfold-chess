import type { StrokeIconSvgData } from "./types";

/**
 * The practice modules that have an icon, by the registry's module id
 * (`PRACTICE_MENU_TYPES` in `@blindfold-chess/features/practice-registry`).
 *
 * The list is written out here rather than derived from the registry so that
 * this package keeps depending on nothing but `@blindfold-chess/types`. A
 * test in the web app compares the two lists, so a module added to the
 * registry without an icon fails there.
 */
export const PRACTICE_ICON_NAMES = [
  "coordinate_quiz",
  "legal_moves",
  "square_colors",
  "diagonal_quiz",
  "board_symmetry",
  "route_planner",
  "position_memory",
  "knight_tour",
  "algebraic_notation",
  "fen",
  "quadrant_anchors",
  "puzzle",
  "recall",
] as const;

export type PracticeIconName = (typeof PRACTICE_ICON_NAMES)[number];

/** Narrows a stored or routed module id, which may be one this build does not know. */
export function isPracticeIconName(value: string): value is PracticeIconName {
  return (PRACTICE_ICON_NAMES as readonly string[]).includes(value);
}

/**
 * One line drawing per practice module, all on the same 24-unit grid with
 * the same 1.5 stroke and round caps and joins, so that a column of them
 * reads as one set. Each is drawn from what the player does in the module,
 * not from a general symbol for it.
 *
 * They replace emoji where the two apps name a module: an emoji is drawn by
 * the operating system, so the same module looked different on iOS, Android
 * and each desktop browser, and it could take neither the theme's colour
 * nor a size between text sizes.
 */
const stroke = {
  viewBox: "0 0 24 24",
  strokeWidth: "1.5",
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

export const practiceIconData: Record<PracticeIconName, StrokeIconSvgData> = {
  // Two axes and one square read off against both.
  coordinate_quiz: {
    ...stroke,
    paths: ["M4 3v17h17", "M13 7h4v4h-4z", "M7 9h3", "M15 14v3"],
  },
  // The four directions a piece may leave its square in.
  legal_moves: {
    ...stroke,
    paths: [
      "M12 3v18",
      "M3 12h18",
      "M9 6l3-3 3 3",
      "M9 18l3 3 3-3",
      "M6 9l-3 3 3 3",
      "M18 9l3 3-3 3",
    ],
  },
  // Four squares, the two dark ones hatched.
  square_colors: {
    ...stroke,
    paths: [
      "M4 4h16v16H4z",
      "M12 4v16",
      "M4 12h16",
      "M4 8l4-4",
      "M4 12l8-8",
      "M8 12l4-4",
      "M12 16l4-4",
      "M12 20l8-8",
      "M16 20l4-4",
    ],
  },
  // A board with one diagonal run through it.
  diagonal_quiz: {
    ...stroke,
    paths: ["M4 4h16v16H4z", "M7 17L17 7", "M12 7h5v5"],
  },
  // A shape and its reflection across a dashed axis.
  board_symmetry: {
    ...stroke,
    paths: [
      "M9 6L3 18h6z",
      "M15 6l6 12h-6z",
      "M12 3v3",
      "M12 10.5v3",
      "M12 18v3",
    ],
  },
  // A start point and a winding route to its destination.
  route_planner: {
    ...stroke,
    paths: [
      "M7 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0z",
      "M7 18h6a3 3 0 0 0 0-6h-2a3 3 0 0 1 0-6h7",
      "M16 3l3 3-3 3",
    ],
  },
  // An eye: the position is looked at, then hidden.
  position_memory: {
    ...stroke,
    paths: [
      "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z",
      "M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z",
    ],
  },
  // Knight moves chained end to end, with the squares visited marked.
  knight_tour: {
    ...stroke,
    paths: [
      "M5 17v-6h6V5h6",
      "M6.5 19a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0z",
      "M20 5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0z",
      "M11 11h.01",
    ],
  },
  // A scoresheet: move numbers and the moves beside them.
  algebraic_notation: {
    ...stroke,
    paths: [
      "M6 3h12v18H6z",
      "M9 8h1",
      "M12 8h3",
      "M9 12h1",
      "M12 12h3",
      "M9 16h1",
      "M12 16h2",
    ],
  },
  // The slash that separates a FEN string's ranks, in brackets.
  fen: {
    ...stroke,
    paths: ["M7 4H4v16h3", "M17 4h3v16h-3", "M14 7l-4 10"],
  },
  // A board cut into quarters, with one of them marked.
  quadrant_anchors: {
    ...stroke,
    paths: [
      "M5 5h14v14H5z",
      "M12 2v20",
      "M2 12h20",
      "M17 8.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0z",
    ],
  },
  // A jigsaw piece.
  puzzle: {
    ...stroke,
    paths: ["M4 9h4a2.5 2.5 0 1 1 5 0h4v4a2.5 2.5 0 1 1 0 5v3H4z"],
  },
  // A clock run backwards: going back over what was played.
  recall: {
    ...stroke,
    paths: ["M3 12a9 9 0 1 0 3-6.7", "M3 4v5h5", "M12 7v5l3 2"],
  },
};
