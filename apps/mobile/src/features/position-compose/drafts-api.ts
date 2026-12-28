import { isStringArray } from "@blindfold-chess/features/common";
import type {
  MobilePositionDraft,
  MobilePositionDraftCreateRequest,
  MobilePositionDraftPublishRequest,
  MobilePositionDraftSaveRequest,
  MobilePositionDraftSaveResponse,
} from "@blindfold-chess/features/mobile-api";
import {
  isPositionDraftKind,
  type PositionDraftKind,
  type PositionDraftPayload,
  type PositionDraftReferenceReport,
  type PositionDraftSummary,
} from "@blindfold-chess/features/position-draft";

import { callMobileApi, type MobileApiInit } from "../../auth/api-client";
import { isRecord } from "../../auth/json-guards";

/**
 * The position-draft calls of the mobile API (`/position-drafts`), as the
 * composer uses them.
 *
 * None of them rejects: a failure comes back as an error name, either the one
 * the server put in the body or, when there was no response, why
 * (`signedOut`, `offline`, `unavailable`). A non-2xx without a name, and a
 * 2xx whose body is not the shape this API sends (a captive portal answers
 * 200 too), are `serverError`.
 */

type Failure = { readonly error: string };

/** A write refused because the draft was saved elsewhere since the base revision. */
type DraftConflict = {
  readonly error: "draftConflict";
  /** The server's copy, for the author to choose between the two. */
  readonly current: MobilePositionDraft;
};

export type DraftWriteResult =
  MobilePositionDraftSaveResponse | DraftConflict | Failure;

export type DraftPublishResult =
  { readonly positionId: string } | DraftConflict | Failure;

const SERVER_ERROR: Failure = { error: "serverError" };

type Answer =
  | { readonly ok: true; readonly body: unknown }
  | {
      readonly ok: false;
      readonly status: number | null;
      readonly error: string;
      readonly body: unknown;
    };

/**
 * One call and its body. The refusal's body is kept beside its name, which
 * the shared readers in `auth/read-mobile-json.ts` drop, because a conflict
 * carries the server's copy in it.
 */
async function request(path: string, init?: MobileApiInit): Promise<Answer> {
  try {
    const response = await callMobileApi(`/position-drafts${path}`, init);
    if (typeof response === "string") {
      return { ok: false, status: null, error: response, body: undefined };
    }
    const body: unknown = await response.json().catch(() => undefined);
    if (response.ok) return { ok: true, body };
    const named = isRecord(body) && typeof body.error === "string";
    return {
      ok: false,
      status: response.status,
      error: named ? (body.error as string) : SERVER_ERROR.error,
      body,
    };
  } catch {
    return { ok: false, status: null, ...SERVER_ERROR, body: undefined };
  }
}

const draftPath = (id: string) => `/${encodeURIComponent(id)}`;

const isRevision = (v: unknown): v is number =>
  typeof v === "number" && Number.isInteger(v);

const isNullableString = (v: unknown): v is string | null =>
  v === null || typeof v === "string";

function isDraftSummary(v: unknown): v is PositionDraftSummary {
  return (
    isRecord(v) &&
    typeof v.id === "string" &&
    isPositionDraftKind(v.kind) &&
    isNullableString(v.title) &&
    isNullableString(v.fen) &&
    isRevision(v.revision) &&
    typeof v.updatedAt === "string" &&
    typeof v.readable === "boolean" &&
    (v.unreadableReason === null ||
      v.unreadableReason === "newerVersion" ||
      v.unreadableReason === "invalid")
  );
}

function isReferenceReport(v: unknown): v is PositionDraftReferenceReport {
  return (
    isRecord(v) &&
    isStringArray(v.droppedThemeIds) &&
    isStringArray(v.droppedChunkIds) &&
    (v.forkSource === "none" ||
      v.forkSource === "ok" ||
      v.forkSource === "unavailable")
  );
}

/**
 * Checks everything but `payload`, which stays `unknown`: reading it is
 * `readPositionDraftPayload`'s job, which tells a draft of a newer app from a
 * broken one.
 */
function isDraft(v: unknown): v is MobilePositionDraft {
  return (
    isRecord(v) &&
    typeof v.id === "string" &&
    isPositionDraftKind(v.kind) &&
    isRevision(v.revision) &&
    isRevision(v.payloadVersion) &&
    "payload" in v &&
    typeof v.updatedAt === "string" &&
    (v.references === null || isReferenceReport(v.references))
  );
}

/**
 * The conflict or the plain failure in a refused write. A `draftConflict`
 * without a usable copy is a `serverError`: there would be nothing to choose
 * from, while a later retry gets a full answer.
 */
function refusalOf(answer: Extract<Answer, { ok: false }>) {
  if (answer.error !== "draftConflict") return { error: answer.error };
  const current = isRecord(answer.body) ? answer.body.current : undefined;
  return isDraft(current)
    ? { error: "draftConflict" as const, current }
    : SERVER_ERROR;
}

/**
 * The member's drafts of every kind, newest first, and how many they may
 * keep. A row this build cannot draw (a kind it does not know) is left out
 * without failing the list.
 */
export async function fetchDrafts(): Promise<
  { drafts: PositionDraftSummary[]; limit: number } | Failure
> {
  const answer = await request("");
  if (!answer.ok) return { error: answer.error };
  const { body } = answer;
  if (
    !isRecord(body) ||
    !Array.isArray(body.drafts) ||
    typeof body.limit !== "number"
  ) {
    return SERVER_ERROR;
  }
  return { drafts: body.drafts.filter(isDraftSummary), limit: body.limit };
}

/** One draft; `notFound` when it is gone or not the member's. */
export async function fetchDraft(
  id: string,
): Promise<MobilePositionDraft | Failure> {
  const answer = await request(draftPath(id));
  if (!answer.ok) {
    return { error: answer.status === 404 ? "notFound" : answer.error };
  }
  return isDraft(answer.body) ? answer.body : SERVER_ERROR;
}

async function write(
  path: string,
  init: MobileApiInit,
): Promise<DraftWriteResult> {
  const answer = await request(path, init);
  if (!answer.ok) return refusalOf(answer);
  const { body } = answer;
  return isRecord(body) &&
    typeof body.id === "string" &&
    isRevision(body.revision) &&
    typeof body.updatedAt === "string"
    ? { id: body.id, revision: body.revision, updatedAt: body.updatedAt }
    : SERVER_ERROR;
}

/**
 * Creates a draft of `kind` on the server under `id`, a UUID the app chose.
 * `draftExists` when an earlier try got through without its answer.
 */
export function createDraft(
  kind: PositionDraftKind,
  payload: PositionDraftPayload,
  id: string,
): Promise<DraftWriteResult> {
  const body: MobilePositionDraftCreateRequest = { id, kind, payload };
  return write("", { method: "POST", body });
}

/** Saves over the draft, on top of the revision the edit started from. */
export function saveDraft(
  id: string,
  baseRevision: number,
  payload: PositionDraftPayload,
): Promise<DraftWriteResult> {
  const body: MobilePositionDraftSaveRequest = { baseRevision, payload };
  return write(draftPath(id), { method: "PUT", body });
}

/**
 * Deletes the draft: `null` once it is gone, otherwise the error name. A 404
 * is a success, since a draft deleted or published on another device is just
 * as gone. With `revision`, a draft at any other is left alone, which is a
 * success too.
 */
export async function deleteDraft(
  id: string,
  revision?: number,
): Promise<string | null> {
  const query = revision === undefined ? "" : `?revision=${revision}`;
  const answer = await request(`${draftPath(id)}${query}`, {
    method: "DELETE",
  });
  return answer.ok || answer.status === 404 ? null : answer.error;
}

/**
 * Publishes the server's copy of the draft as a problem of `kind`, provided it
 * is of that kind and still at `baseRevision`; the draft is gone once this
 * succeeds.
 */
export async function publishDraft(
  kind: PositionDraftKind,
  id: string,
  baseRevision: number,
): Promise<DraftPublishResult> {
  const body: MobilePositionDraftPublishRequest = { kind, baseRevision };
  const answer = await request(`${draftPath(id)}/publish`, {
    method: "POST",
    body,
  });
  if (!answer.ok) return refusalOf(answer);
  return isRecord(answer.body) && typeof answer.body.positionId === "string"
    ? { positionId: answer.body.positionId }
    : SERVER_ERROR;
}
