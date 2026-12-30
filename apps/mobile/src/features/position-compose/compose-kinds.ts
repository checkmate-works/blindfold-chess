import type { MobileProblemKind } from "@blindfold-chess/features/mobile-api";
import type { PositionDraftKind } from "@blindfold-chess/features/position-draft";

import { PROBLEM_API_PATHS } from "../../lib/problem-api-path";

type ComposeKind = {
  /**
   * Whether the problem is solved by playing moves, which the author then has
   * to enter. Everything else that differs in writing one follows from it:
   *
   * - The solution is a step of its own, between the position and the details.
   * - The position has to be one a move can be made in, by the right side; a
   *   position to remember may be a checkmate.
   * - Whose move it is, the castling rights and the en-passant square are
   *   asked for. In a position to remember the FEN's side to move says only
   *   from which side the board is seen, there and everywhere it is shown
   *   afterwards, so turning the board is what sets it (as on the web).
   */
  readonly hasSolution: boolean;
  /**
   * The dictionary namespace of the words that name the problem. The words
   * that fit both kinds are in `positionCompose`.
   */
  readonly words: "puzzleCompose" | "memoryCompose";
  /** Where the mobile API has the published problems of the kind. */
  readonly api: (typeof PROBLEM_API_PATHS)[MobileProblemKind];
  readonly routes: {
    /** The list whose "+" leads to the composer. */
    readonly list: string;
    /** A published problem's page. */
    readonly detail: string;
    readonly drafts: string;
    /** The directory of the composer's own routes, `position` the first. */
    readonly compose: string;
  };
};

const routesUnder = <const Base extends string>(base: Base) => ({
  list: base,
  detail: `${base}/[id]` as const,
  drafts: `${base}/drafts` as const,
  compose: `${base}/compose` as const,
});

/**
 * Compose Kinds (作成できる問題の種類): what differs between the two kinds of
 * problem the app writes. The session, the drafts and the screens are the
 * same code for both and take the kind; whatever depends on it is read from
 * here, so that neither kind has a copy of its own to fall behind.
 */
export const COMPOSE_KINDS = {
  puzzle: {
    hasSolution: true,
    words: "puzzleCompose",
    api: PROBLEM_API_PATHS.puzzle,
    routes: routesUnder("/practice/puzzle"),
  },
  memory: {
    hasSolution: false,
    words: "memoryCompose",
    api: PROBLEM_API_PATHS.memoryPosition,
    routes: routesUnder("/practice/position-memory"),
  },
} as const satisfies Record<PositionDraftKind, ComposeKind>;

/** The kind whose drafts count against the same limit. */
export const otherKind = (kind: PositionDraftKind): PositionDraftKind =>
  kind === "puzzle" ? "memory" : "puzzle";

/**
 * What the composer calls the kind of a published problem. The pages and
 * lists of problems say `memoryPosition` where the composer and the drafts
 * say `memory`.
 */
export const composeKindOf = (kind: MobileProblemKind): PositionDraftKind =>
  kind === "puzzle" ? "puzzle" : "memory";
