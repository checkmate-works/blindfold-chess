import { isStringArray } from "@blindfold-chess/features/common";
import type {
  MobileProblemEditSource,
  MobileProblemUpdated,
  MobileProblemUpdateRequest,
} from "@blindfold-chess/features/mobile-api";
import type {
  PositionDraftKind,
  PositionDraftSolutionMove,
} from "@blindfold-chess/features/position-draft";

import type { MobileApiInit } from "../../auth/api-client";
import { isRecord } from "../../auth/json-guards";
import { requestMobileJson } from "../../auth/read-mobile-json";
import { COMPOSE_KINDS } from "./compose-kinds";

/**
 * The mobile API's calls on a published problem of the member's own: what an
 * edit starts from, the update and the deletion.
 *
 * None of them rejects: a failure comes back as an error name, either the one
 * the server put in the body or, when there was no response, why
 * (`signedOut`, `offline`, `unavailable`). A non-2xx without a name, and a
 * 2xx whose body is not the shape this API sends (a captive portal answers
 * 200 too), are `serverError`.
 */

type Failure = { readonly error: string };

const SERVER_ERROR: Failure = { error: "serverError" };

const problemPath = (kind: PositionDraftKind, id: string) =>
  `${COMPOSE_KINDS[kind].api}/${encodeURIComponent(id)}`;

/** One call whose 2xx body has to pass `isExpected`. */
async function request<T>(
  isExpected: (body: unknown) => body is T,
  path: string,
  init?: MobileApiInit,
): Promise<{ readonly body: T } | Failure> {
  try {
    const result = await requestMobileJson(path, init);
    if ("error" in result) return result;
    return isExpected(result.body) ? { body: result.body } : SERVER_ERROR;
  } catch {
    return SERVER_ERROR;
  }
}

const isSolutionMove = (v: unknown): v is PositionDraftSolutionMove =>
  isRecord(v) && typeof v.san === "string" && typeof v.note === "string";

const isEditSource = (v: unknown): v is MobileProblemEditSource =>
  isRecord(v) &&
  typeof v.id === "string" &&
  typeof v.fen === "string" &&
  typeof v.title === "string" &&
  typeof v.description === "string" &&
  Array.isArray(v.solution) &&
  v.solution.every(isSolutionMove) &&
  isStringArray(v.themeIds) &&
  isStringArray(v.chunkIds);

const isUpdated = (v: unknown): v is MobileProblemUpdated =>
  isRecord(v) && typeof v.id === "string";

const isSuccess = (v: unknown): v is { success: true } =>
  isRecord(v) && v.success === true;

/**
 * The content of a published problem, for its author to edit; `notFound` when
 * it is gone or not the member's.
 */
export async function fetchProblemEditSource(
  kind: PositionDraftKind,
  id: string,
): Promise<MobileProblemEditSource | Failure> {
  const result = await request(isEditSource, `${problemPath(kind, id)}/edit`);
  return "error" in result ? result : result.body;
}

/** Changes a published problem; a tag list left out stays as it is. */
export async function updateProblem(
  kind: PositionDraftKind,
  id: string,
  body: MobileProblemUpdateRequest,
): Promise<{ id: string } | Failure> {
  const result = await request(isUpdated, problemPath(kind, id), {
    method: "PATCH",
    body,
  });
  return "error" in result ? result : { id: result.body.id };
}

/**
 * Deletes a published problem: `null` once it is gone, otherwise the error
 * name. The server's `notFound` is a success, since a problem deleted on
 * another device is just as gone. A 404 that does not carry that name did not
 * come from the problem's route, so nothing is known to be deleted.
 */
export async function deleteProblem(
  kind: PositionDraftKind,
  id: string,
): Promise<string | null> {
  const result = await request(isSuccess, problemPath(kind, id), {
    method: "DELETE",
  });
  return "error" in result && result.error !== "notFound" ? result.error : null;
}
