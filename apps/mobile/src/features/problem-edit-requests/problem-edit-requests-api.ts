import {
  EDIT_REQUEST_COMMENT_MAX_LENGTH,
  type MobileChunkSummary,
  type MobilePositionEditRequest,
  type MobilePositionEditRequestAction,
  type MobilePositionEditRequestSubmit,
  type MobilePositionEditRequestsResponse,
  type MobilePositionTheme,
} from "@blindfold-chess/features/mobile-api";
import { isNonNegativeInteger } from "@blindfold-chess/features/common";

import { isRecord, parseMobilePlayer } from "../../auth/json-guards";
import {
  createMobileRecord,
  readMobileRecordOrNotFound,
  requestMobileJson,
} from "../../auth/read-mobile-json";
import type { LoadResult } from "../../lib/use-fetched-record";
import { mismatchAsTermsRefusal } from "../account/terms-errors";
import { asChunkSummary } from "../chunks/chunks-api";
import { asTheme } from "../position-compose/position-tags-api";
import {
  problemAuthorPath,
  type AuthoredProblem,
} from "../problem-author/problem-author-api";

/**
 * Pattern Suggestions (パターンの提案): the edit requests on a puzzle or a
 * position-memory problem, each proposing themes and chunks to add to it
 * (`/api/mobile/v1/puzzles/<id>/edit-requests`,
 * `/api/mobile/v1/position-memory/<id>/edit-requests`).
 *
 * A request's reason is text a member wrote, and a chunk's title is too. The
 * server answers only a signed-in member with a username. Of other members'
 * requests only the problem's author is sent any, and only once the text
 * check has passed the reason, by a proposer the app can name, never across
 * a block and never one the author has an open report on; everyone else gets
 * their own, `checked: false` until the check has passed it (shown "In
 * review"). A chunk, on the problem or in a request, is sent under the chunk
 * list's rules, and one that is not is only counted (`hiddenTagCount`).
 *
 * Every answer is rebuilt from the fields the app draws and read again on
 * each look, never kept on the device. Every call resolves, never rejects.
 */

export type ProblemEditRequest = MobilePositionEditRequest;
export type ProblemEditRequests = MobilePositionEditRequestsResponse;
export type ProblemEditRequestFailure = { readonly error: string };

function editRequestsPath(problem: AuthoredProblem): string {
  // `/puzzles/<id>/author` and `/position-memory/<id>/author` name the same
  // problem this path is under.
  return problemAuthorPath(problem).replace(/\/author$/, "/edit-requests");
}

const themesOf = (value: unknown): MobilePositionTheme[] =>
  Array.isArray(value)
    ? value.flatMap((theme: unknown) => asTheme(theme) ?? [])
    : [];
const chunksOf = (value: unknown): MobileChunkSummary[] =>
  Array.isArray(value)
    ? value.flatMap((chunk: unknown) => asChunkSummary(chunk) ?? [])
    : [];

/**
 * One request of an answer, or `null` when it is not of the expected shape.
 * Another member's needs a proposer the card can name (and Block). A tag of
 * the wrong shape is dropped and counted with those the server held back,
 * so the card still says that the request proposes more than it shows.
 */
export function asProblemEditRequest(
  value: unknown,
): ProblemEditRequest | null {
  if (!isRecord(value)) return null;
  const v = value;
  if (
    typeof v.id !== "string" ||
    (v.comment !== null && typeof v.comment !== "string") ||
    typeof v.createdAt !== "string" ||
    typeof v.self !== "boolean" ||
    typeof v.checked !== "boolean"
  ) {
    return null;
  }
  const proposer = v.self ? null : (parseMobilePlayer(v.proposer) ?? null);
  if (!v.self && proposer === null) return null;
  const themes = themesOf(v.themes);
  const chunks = chunksOf(v.chunks);
  const sent =
    (Array.isArray(v.themes) ? v.themes.length : 0) +
    (Array.isArray(v.chunks) ? v.chunks.length : 0);
  return {
    id: v.id,
    themes,
    chunks,
    hiddenTagCount:
      (isNonNegativeInteger(v.hiddenTagCount) ? v.hiddenTagCount : 0) +
      (sent - themes.length - chunks.length),
    comment: v.comment,
    createdAt: v.createdAt,
    proposer,
    self: v.self,
    // Another member's is sent only once checked, whatever the field says.
    checked: v.self ? v.checked : true,
  };
}

/**
 * The tags a problem has and its pending requests
 * (`GET …/edit-requests?locale=`): for its author (`owner`), those of other
 * members; for anyone else, their own. The themes are named in `locale`.
 * `notFound` when the problem itself is not shown to the viewer.
 */
export async function fetchProblemEditRequests(
  problem: AuthoredProblem,
  locale: string,
): Promise<LoadResult<ProblemEditRequests>> {
  return readMobileRecordOrNotFound(
    (body) => {
      if (
        !isRecord(body) ||
        typeof body.owner !== "boolean" ||
        !Array.isArray(body.requests)
      ) {
        return null;
      }
      return {
        owner: body.owner,
        currentThemes: themesOf(body.currentThemes),
        currentChunks: chunksOf(body.currentChunks),
        requests: body.requests.flatMap(
          (r: unknown) => asProblemEditRequest(r) ?? [],
        ),
      };
    },
    `${editRequestsPath(problem)}?locale=${encodeURIComponent(locale)}`,
  );
}

/**
 * What the form sends: the chosen tags, and the reason trimmed (`null` when
 * left empty).
 */
export function problemEditRequestSubmitOf(form: {
  themeIds: readonly string[];
  chunkIds: readonly string[];
  comment: string;
}): MobilePositionEditRequestSubmit {
  const comment = form.comment.trim();
  return {
    proposedThemeIds: [...form.themeIds],
    proposedChunkIds: [...form.chunkIds],
    comment: comment === "" ? null : comment,
  };
}

/**
 * The code of what is wrong with a request before it is sent, or `null`:
 * the checks the server makes that the device can make first.
 */
export function problemEditRequestProblem(
  submit: MobilePositionEditRequestSubmit,
): "nothingToAdd" | "commentTooLong" | null {
  if (
    submit.proposedThemeIds.length === 0 &&
    submit.proposedChunkIds.length === 0
  ) {
    return "nothingToAdd";
  }
  return (submit.comment?.length ?? 0) > EDIT_REQUEST_COMMENT_MAX_LENGTH
    ? "commentTooLong"
    : null;
}

/**
 * Sends a request on another member's problem (`POST …/edit-requests`).
 * `{ error }` carries the server's codes: `alreadyHasPending` (one request
 * at a time per member and problem), `nothingToAdd` (every tag chosen is on
 * the problem already), `invalidTheme`, `invalidChunk`,
 * `ownerCannotPropose`, `blocked`, `termsAcceptanceRequired`, `rateLimited`…
 */
export async function submitProblemEditRequest(
  problem: AuthoredProblem,
  submit: MobilePositionEditRequestSubmit,
): Promise<{ readonly id: string } | ProblemEditRequestFailure> {
  return createMobileRecord(editRequestsPath(problem), submit);
}

/**
 * Accepts or rejects a request on the viewer's own problem, or withdraws
 * the viewer's own request (`POST …/edit-requests/<id>/<action>`). Accepting
 * adds the proposed tags to the problem. `alreadyResolved` when someone got
 * there first.
 */
export async function resolveProblemEditRequest(
  problem: AuthoredProblem,
  requestId: string,
  action: MobilePositionEditRequestAction,
): Promise<{ readonly ok: true } | ProblemEditRequestFailure> {
  const result = await requestMobileJson(
    `${editRequestsPath(problem)}/${encodeURIComponent(requestId)}/${action}`,
    { method: "POST" },
  );
  return "error" in result ? result : { ok: true };
}

/**
 * The codes that have words of their own under `problemEditRequests.errors.*`:
 * the server's, the device's own checks, and the call's failures. Anything
 * else (`serverError`, `invalidInput`, `banned`, …) reads as `generic`.
 */
const ERRORS_WITH_WORDS = [
  "nothingToAdd",
  "commentTooLong",
  "invalidTheme",
  "invalidChunk",
  "alreadyHasPending",
  "alreadyResolved",
  "ownerCannotPropose",
  "blocked",
  "termsAcceptanceRequired",
  "rateLimited",
  "notFound",
  "signedOut",
  "offline",
] as const;

type ErrorWord = (typeof ERRORS_WITH_WORDS)[number] | "generic";
export type ProblemEditRequestErrorKey =
  `problemEditRequests.errors.${ErrorWord}`;

/** The server's codes that say the same as one of the device's own. */
const SAME_AS: Readonly<Record<string, ErrorWord>> = {
  profileRequired: "signedOut",
};

/**
 * The dictionary key of the words for a failed request, send or answer.
 *
 * Produces one of problemEditRequests.errors.{nothingToAdd,commentTooLong,
 * invalidTheme,invalidChunk,alreadyHasPending,alreadyResolved,
 * ownerCannotPropose,blocked,termsAcceptanceRequired,rateLimited,notFound,
 * signedOut,offline,generic}.
 */
export function problemEditRequestErrorKey(
  code: string,
): ProblemEditRequestErrorKey {
  const said = mismatchAsTermsRefusal(code);
  const known = ERRORS_WITH_WORDS.find((c) => c === said);
  return `problemEditRequests.errors.${known ?? SAME_AS[code] ?? "generic"}`;
}
