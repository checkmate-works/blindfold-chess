import {
  getLegalMoves,
  validateFen,
} from "@blindfold-chess/features/chess-core";
import { isBoardEmpty } from "@blindfold-chess/features/chess-core/fen";
import {
  POSITION_DESCRIPTION_MAX_LENGTH,
  POSITION_TITLE_MAX_LENGTH,
} from "@blindfold-chess/features/position-draft";

import type { ComposeState } from "./compose-session";
import { isSolutionPlayable } from "./solution-line";

export type ComposePositionProblem =
  "positionEmpty" | "positionInvalid" | "positionNoMoves";

/**
 * Why a puzzle cannot start from `fen`, or `null` when it can: the board is
 * empty, chess.js refuses the position, or the side to move has no legal
 * move.
 *
 * The last is stricter than the server, whose publish check only asks
 * whether the FEN is valid. A position that is already checkmate or
 * stalemate passes that, but no solution can be entered on it, so the author
 * would be let into the next step with nothing to do there.
 */
export function composePositionProblem(
  fen: string,
): null | ComposePositionProblem {
  if (isBoardEmpty(fen)) return "positionEmpty";
  if (!validateFen(fen)) return "positionInvalid";
  return getLegalMoves(fen).length === 0 ? "positionNoMoves" : null;
}

export type PublishProblem = {
  /** The input to point at; `null` for a problem of the draft as a whole. */
  readonly field: "title" | "description" | "solution" | "position" | null;
  readonly code: string;
};

/**
 * The first thing that keeps the puzzle from being published, in the order of
 * the steps it is made in, or `null` when it can be sent.
 *
 * The app never sets the source a puzzle was copied from (`forkedFromId`),
 * but a draft started on the web may carry one. It is kept as it is, and when
 * the source is no longer usable the publish stops here and says why.
 * Dropping the value instead would publish a copy of another member's puzzle
 * as an original.
 */
export function publishProblem(state: ComposeState): null | PublishProblem {
  const { fen, solution, title, description } = state.payload;
  const position = composePositionProblem(fen);
  if (position !== null) return { field: "position", code: position };
  if (solution.length === 0) {
    return { field: "solution", code: "solutionRequired" };
  }
  if (!isSolutionPlayable(fen, solution)) {
    return { field: "solution", code: "solutionInvalid" };
  }
  if (title.trim() === "") return { field: "title", code: "titleRequired" };
  if (title.length > POSITION_TITLE_MAX_LENGTH) {
    return { field: "title", code: "titleTooLong" };
  }
  if (description.length > POSITION_DESCRIPTION_MAX_LENGTH) {
    return { field: "description", code: "descriptionTooLong" };
  }
  if (state.references?.forkSource === "unavailable") {
    return { field: null, code: "forkSourceUnavailable" };
  }
  return state.sync === "conflict"
    ? { field: null, code: "draftConflict" }
    : null;
}

/** The codes with words of their own under `puzzleCompose.errors`. */
const OWN_WORDS: ReadonlySet<string> = new Set([
  "positionEmpty",
  "positionInvalid",
  "positionNoMoves",
  "solutionRequired",
  "solutionInvalid",
  "titleRequired",
  "titleTooLong",
  "descriptionTooLong",
  "forkSourceUnavailable",
  "draftConflict",
  "draftLimitReached",
  "draftNewerVersion",
  "draftTagsChanged",
  "draftUnreadable",
  "profileRequired",
  "rateLimited",
  "signedOut",
  "offline",
  "notFound",
]);

/** The refusals over the terms of service, of a publish and of accepting them. */
const TERMS_CODES: ReadonlySet<string> = new Set([
  "moderation.termsAcceptanceRequired",
  "termsAcceptanceRequired",
  "termsVersionMismatch",
]);

function errorWord(code: string): string {
  if (OWN_WORDS.has(code)) return code;
  if (TERMS_CODES.has(code)) return "termsRequired";
  if (code.startsWith("fork_source_")) return "forkSourceUnavailable";
  return "generic";
}

/**
 * The dictionary key of the words for an error of the composer. Anything
 * unknown reads as `generic` and is never shown itself: the server's 422
 * answers can carry an English sentence where a code is expected.
 *
 * Produces one of puzzleCompose.errors.{positionEmpty,positionInvalid,
 * positionNoMoves,solutionRequired,solutionInvalid,titleRequired,
 * titleTooLong,descriptionTooLong,forkSourceUnavailable,draftConflict,
 * draftLimitReached,draftNewerVersion,draftTagsChanged,draftUnreadable,
 * profileRequired,termsRequired,rateLimited,signedOut,offline,notFound,
 * generic}.
 */
export function composeErrorKey(code: string): string {
  return `puzzleCompose.errors.${errorWord(code)}`;
}
