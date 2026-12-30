import {
  getLegalMoves,
  validateFen,
} from "@blindfold-chess/features/chess-core";
import { isBoardEmpty } from "@blindfold-chess/features/chess-core/fen";
import {
  POSITION_DESCRIPTION_MAX_LENGTH,
  POSITION_TITLE_MAX_LENGTH,
  type PositionDraftKind,
} from "@blindfold-chess/features/position-draft";

import { isTermsError } from "../account/terms-errors";
import { COMPOSE_KINDS } from "./compose-kinds";
import type { ComposeOpenResult, ComposeState } from "./compose-session";
import { isSolutionPlayable } from "../puzzle-compose/solution-line";

export type ComposePositionProblem =
  "positionEmpty" | "positionInvalid" | "positionNoMoves";

/**
 * Why a problem of `kind` cannot have the position `fen`, or `null` when it
 * can: the board is empty, chess.js refuses the position, or, for a puzzle,
 * the side to move has no legal move.
 *
 * The first two are what the server and the web's forms ask of either kind.
 * The last is stricter than the server. A position that is already checkmate
 * or stalemate passes its check, but no solution can be entered on it, so a
 * puzzle's author would be let into the next step with nothing to do there.
 * A position to remember has no solution, and a mate is as good as any.
 */
export function composePositionProblem(
  kind: PositionDraftKind,
  fen: string,
): null | ComposePositionProblem {
  if (isBoardEmpty(fen)) return "positionEmpty";
  if (!validateFen(fen)) return "positionInvalid";
  return COMPOSE_KINDS[kind].hasSolution && getLegalMoves(fen).length === 0
    ? "positionNoMoves"
    : null;
}

export type PublishProblem = {
  /** The input to point at; `null` for a problem of the draft as a whole. */
  readonly field: "title" | "description" | "solution" | "position" | null;
  readonly code: string;
};

/**
 * The first thing that keeps the problem from being published, in the order of
 * the steps it is made in, or `null` when it can be sent.
 *
 * The app never sets the source a problem was copied from (`forkedFromId`),
 * but a draft started on the web may carry one. It is kept as it is, and when
 * the source is no longer usable the publish stops here and says why.
 * Dropping the value instead would publish a copy of another member's problem
 * as an original.
 */
export function publishProblem(state: ComposeState): null | PublishProblem {
  const { fen, solution, title, description } = state.payload;
  const position = composePositionProblem(state.kind, fen);
  if (position !== null) return { field: "position", code: position };
  if (COMPOSE_KINDS[state.kind].hasSolution) {
    if (solution.length === 0) {
      return { field: "solution", code: "solutionRequired" };
    }
    if (!isSolutionPlayable(fen, solution)) {
      return { field: "solution", code: "solutionInvalid" };
    }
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

/** The codes with words of their own under `positionCompose.errors`. */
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
  "problemNotFound",
]);

function errorWord(code: string): string {
  if (OWN_WORDS.has(code)) return code;
  if (isTermsError(code)) return "termsRequired";
  if (code.startsWith("fork_source_")) return "forkSourceUnavailable";
  return "generic";
}

/**
 * The dictionary key of the words for an error of the composer. Anything
 * unknown reads as `generic` and is never shown itself: the server's 422
 * answers can carry an English sentence where a code is expected.
 *
 * Produces one of positionCompose.errors.{positionEmpty,positionInvalid,
 * positionNoMoves,solutionRequired,solutionInvalid,titleRequired,
 * titleTooLong,descriptionTooLong,forkSourceUnavailable,draftConflict,
 * draftLimitReached,draftNewerVersion,draftTagsChanged,draftUnreadable,
 * profileRequired,termsRequired,rateLimited,signedOut,offline,notFound,
 * problemNotFound,generic}.
 */
export function composeErrorKey(code: string): string {
  return `positionCompose.errors.${errorWord(code)}`;
}

/**
 * The code to give {@link composeErrorKey} for an error met while editing a
 * published problem. The sessions answer `notFound` for a draft and for a
 * published problem alike, and its words speak of a draft; an author whose
 * problem was deleted on another device never had one.
 */
export function publishedProblemError(code: string): string {
  return code === "notFound" ? "problemNotFound" : code;
}

const OPEN_FAILURES: Record<Exclude<ComposeOpenResult, "ok">, string> = {
  notFound: "notFound",
  unreadable: "draftUnreadable",
  newerVersion: "draftNewerVersion",
  // A draft of another kind of problem: nothing here can show it.
  wrongKind: "draftUnreadable",
  signedOut: "signedOut",
  offline: "offline",
  failed: "generic",
};

/** Why a session opened nothing, as a code {@link composeErrorKey} has words for. */
export const openFailureCode = (
  result: Exclude<ComposeOpenResult, "ok">,
): string => OPEN_FAILURES[result];
