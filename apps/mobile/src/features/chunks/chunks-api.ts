import { ANNOTATION_COLORS } from "@blindfold-chess/features/board-annotations";
import {
  isNonNegativeInteger,
  isSquare,
} from "@blindfold-chess/features/common";
import {
  CHUNK_DESCRIPTION_MAX_LENGTH,
  EDIT_REQUEST_COMMENT_MAX_LENGTH,
  CHUNK_SLUG_MAX_LENGTH,
  CHUNK_SLUG_PATTERN,
  CHUNK_TITLE_MAX_LENGTH,
  MOBILE_CHUNK_FEEDBACK_TOPICS,
  MOBILE_CHUNK_FILTERS,
  MOBILE_CHUNK_STATUSES,
  isMobileProblemKind,
  type MobileBoardAnnotations,
  type MobileChunkDetail,
  type MobileChunkEditRequest,
  type MobileChunkEditRequestAction,
  type MobileChunkEditRequestSubmit,
  type MobileChunkEditRequestsResponse,
  type MobileChunkFeedbackTopic,
  type MobileChunkFilter,
  type MobileChunkProblem,
  type MobileChunkSummary,
  type MobileChunkWriteRequest,
  type MobileChunkWritten,
} from "@blindfold-chess/features/mobile-api";

import {
  isPageWithMore,
  isRecord,
  parseMobilePlayer,
} from "../../auth/json-guards";
import {
  createMobileRecord,
  readMobileJson,
  readMobileRecordOrNotFound,
  requestMobileJson,
  writeMobileRecord,
} from "../../auth/read-mobile-json";
import type { LoadResult } from "../../lib/use-fetched-record";
import { mismatchAsTermsRefusal } from "../account/terms-errors";
import { asSharedGameSummary } from "../shared-games/shared-games-api";
import type { CommentTopic } from "../topic-comments/topic-comments-api";

/**
 * Chunks (チャンク): reading and writing the catalogue of piece-coordination
 * patterns members write, and the edit requests sent on one while it is
 * still open to suggestions (`/api/mobile/v1/chunks/*`).
 *
 * A chunk's title and description, and an edit request's fields, are text a
 * member wrote. The server answers only a signed-in member with a username,
 * and sends another member's chunk only once the text check has passed its
 * current text, only by an author the app can name, never across a block
 * and never one the viewer has an open report on. The viewer's own comes at
 * once, `checked: false` until the check has passed it (shown "In review").
 * Of another member's edit requests only the chunk's author is sent any,
 * under the same rules for its proposer; everyone else gets their own.
 *
 * Every answer is rebuilt from the fields the app draws, so a field the
 * server adds later does not reach a component, and is read again on each
 * look, never kept on the device: each reading must reflect the blocks,
 * reports and removals made since. Every call resolves, never rejects.
 */

export type ChunkSummary = MobileChunkSummary;
export type ChunkDetail = MobileChunkDetail;
export type ChunkProblem = MobileChunkProblem;
export type ChunkFilter = MobileChunkFilter;
export type ChunkFeedbackTopic = MobileChunkFeedbackTopic;
export type ChunkEditRequest = MobileChunkEditRequest;
export type ChunkEditRequests = MobileChunkEditRequestsResponse;
export type BoardAnnotations = MobileBoardAnnotations;
export const CHUNK_FILTERS = MOBILE_CHUNK_FILTERS;
export const CHUNK_FEEDBACK_TOPICS = MOBILE_CHUNK_FEEDBACK_TOPICS;

const NO_ANNOTATIONS: BoardAnnotations = { arrows: [], circles: [] };

const isColor = (v: unknown) => ANNOTATION_COLORS.find((color) => color === v);

/**
 * The marks of an answer's board. One that is not of the expected shape (a
 * square off the board, a colour of a later version) is left out rather
 * than failing the chunk: the board is still the position.
 */
export function asBoardAnnotations(value: unknown): BoardAnnotations {
  if (!isRecord(value)) return NO_ANNOTATIONS;
  const arrows = Array.isArray(value.arrows) ? value.arrows : [];
  const circles = Array.isArray(value.circles) ? value.circles : [];
  return {
    arrows: arrows.flatMap((arrow: unknown) => {
      if (!isRecord(arrow)) return [];
      const color = isColor(arrow.color);
      return isSquare(arrow.from) && isSquare(arrow.to) && color
        ? [{ from: arrow.from, to: arrow.to, color }]
        : [];
    }),
    circles: circles.flatMap((circle: unknown) => {
      if (!isRecord(circle)) return [];
      const color = isColor(circle.color);
      return isSquare(circle.square) && color
        ? [{ square: circle.square, color }]
        : [];
    }),
  };
}

/**
 * One chunk of an answer, or `null` when it is not of the expected shape.
 * Another member's chunk needs an author the page can name (and Block); the
 * viewer's own carries none, and one sent anyway is dropped.
 */
export function asChunkSummary(value: unknown): ChunkSummary | null {
  if (!isRecord(value)) return null;
  const v = value;
  const status = MOBILE_CHUNK_STATUSES.find((known) => known === v.status);
  if (
    typeof v.id !== "string" ||
    typeof v.slug !== "string" ||
    typeof v.title !== "string" ||
    (v.description !== null && typeof v.description !== "string") ||
    typeof v.representativeFen !== "string" ||
    status === undefined ||
    typeof v.createdAt !== "string" ||
    !isNonNegativeInteger(v.likeCount) ||
    typeof v.liked !== "boolean" ||
    typeof v.self !== "boolean" ||
    typeof v.checked !== "boolean"
  ) {
    return null;
  }
  const author = v.self ? null : (parseMobilePlayer(v.author) ?? null);
  if (!v.self && author === null) return null;
  return {
    id: v.id,
    slug: v.slug,
    title: v.title,
    description: v.description,
    representativeFen: v.representativeFen,
    annotations: asBoardAnnotations(v.annotations),
    status,
    createdAt: v.createdAt,
    likeCount: v.likeCount,
    liked: v.liked,
    author,
    self: v.self,
    // Another member's is sent only once checked, whatever the field says.
    checked: v.self ? v.checked : true,
  };
}

function asChunkProblem(value: unknown): ChunkProblem | null {
  if (!isRecord(value)) return null;
  const { id, kind, title, fen } = value;
  if (
    typeof id !== "string" ||
    !isMobileProblemKind(kind) ||
    typeof title !== "string" ||
    typeof fen !== "string"
  ) {
    return null;
  }
  return { id, kind, title, fen };
}

/**
 * A chunk's page, or `null` when the chunk itself is not of the expected
 * shape. A linked problem or game missing a field is dropped rather than
 * failing the page, and a count that is not one reads as none.
 */
export function asChunkDetail(value: unknown): ChunkDetail | null {
  const summary = asChunkSummary(value);
  if (!summary || !isRecord(value)) return null;
  const topics = Array.isArray(value.feedbackTopics)
    ? value.feedbackTopics
    : [];
  const problems = Array.isArray(value.problems) ? value.problems : [];
  const games = Array.isArray(value.games) ? value.games : [];
  return {
    ...summary,
    feedbackTopics: CHUNK_FEEDBACK_TOPICS.filter((topic) =>
      topics.includes(topic),
    ),
    problems: problems.flatMap((p: unknown) => asChunkProblem(p) ?? []),
    games: games.flatMap((g: unknown) => asSharedGameSummary(g) ?? []),
    pendingEditRequestCount: isNonNegativeInteger(value.pendingEditRequestCount)
      ? value.pendingEditRequestCount
      : 0,
  };
}

/** One page of a list of chunks, in the shape the paged lists read. */
export type ChunksPage = {
  readonly problems: readonly ChunkSummary[];
  readonly page: number;
  readonly hasMore: boolean;
};

async function readPage(path: string): Promise<ChunksPage | "failed"> {
  const result = await readMobileJson(path);
  if ("error" in result) return "failed";
  const body = result.body;
  if (!isPageWithMore(body, "chunks")) {
    return "failed";
  }
  return {
    // A chunk missing a field is dropped rather than failing the page.
    problems: body.chunks.flatMap((c: unknown) => asChunkSummary(c) ?? []),
    page: body.page,
    hasMore: body.hasMore,
  };
}

/**
 * One page of the chunks the viewer may see, newest first (`GET /chunks`):
 * every one, or those of one status. The viewer's own are among them before
 * their text is checked too.
 */
export const fetchChunks = (filter: ChunkFilter, page: number) =>
  readPage(`/chunks?status=${filter}&page=${page}`);

/** One page of the viewer's own chunks, newest first (`GET /chunks/mine`). */
export const fetchOwnChunks = (page: number) =>
  readPage(`/chunks/mine?page=${page}`);

/**
 * One page of the chunks the viewer liked, the latest like first
 * (`GET /chunks/liked`), less those they may no longer be shown.
 */
export const fetchLikedChunks = (page: number) =>
  readPage(`/chunks/liked?page=${page}`);

/**
 * One chunk's page (`GET /chunks/<slug>`), the linked games' opening names
 * in `locale`. `notFound` (404) when the server will not show it to this
 * viewer: deleted, its author blocked either way or gone, reported by the
 * viewer, or its text not checked yet and not the viewer's.
 */
export function fetchChunk(
  slug: string,
  locale: string,
): Promise<LoadResult<ChunkDetail>> {
  return readMobileRecordOrNotFound(
    asChunkDetail,
    `${chunkPath(slug)}?locale=${encodeURIComponent(locale)}`,
  );
}

/** The chunk's path under `/api/mobile/v1`. */
export function chunkPath(slug: string): string {
  return `/chunks/${encodeURIComponent(slug)}`;
}

/**
 * The chunk's comments (`TopicComments`): its thread under
 * `/chunks/<slug>/comments`, in the language the app is in, which is the
 * locale a new comment's notification links are written with.
 */
export function chunkCommentTopic(slug: string, locale: string): CommentTopic {
  return {
    path: `${chunkPath(slug)}/comments`,
    query: `locale=${encodeURIComponent(locale)}`,
  };
}

/**
 * Where the chunks renamed in this run now are, by the slug they had. An
 * edit that changes the slug closes onto the chunk's page, which was opened
 * under the old one and would read "not found" from it.
 */
const renamed = new Map<string, string>();

/** The slug a chunk opened as `slug` has now. */
export function currentChunkSlug(slug: string): string {
  let current = slug;
  // A chunk renamed twice is followed through; a rename back ends the walk.
  for (let hops = 0; hops < 8; hops++) {
    const next = renamed.get(current);
    if (next === undefined || next === slug) break;
    current = next;
  }
  return current;
}

/** Forgets the renames. Tests only. */
export function resetChunkRenamesForTests(): void {
  renamed.clear();
}

/** A write the server refused, with its code, or the call's own failure. */
export type ChunkFailure = { readonly error: string };

/** What the chunk form holds. */
export type ChunkDraft = {
  readonly title: string;
  readonly slug: string;
  readonly description: string;
  readonly representativeFen: string;
  readonly annotations: BoardAnnotations;
  readonly feedbackTopics: readonly ChunkFeedbackTopic[];
};

/**
 * What is wrong with a draft before it is sent, or `null`: the checks the
 * server makes too, so the member is told without a round trip. A chunk
 * that asks for suggestions on its description needs none; publishing one
 * (`publishing`) needs a description.
 *
 * Produces one of titleRequired, titleTooLong, slugRequired, slugTooLong,
 * slugInvalid, descriptionTooLong, descriptionRequired.
 */
export function chunkDraftProblem(
  draft: ChunkDraft,
  publishing: boolean,
): string | null {
  const title = draft.title.trim();
  const slug = draft.slug.trim();
  const description = draft.description.trim();
  if (title === "") return "titleRequired";
  if (title.length > CHUNK_TITLE_MAX_LENGTH) return "titleTooLong";
  if (slug === "") return "slugRequired";
  if (slug.length > CHUNK_SLUG_MAX_LENGTH) return "slugTooLong";
  if (!CHUNK_SLUG_PATTERN.test(slug)) return "slugInvalid";
  if (description.length > CHUNK_DESCRIPTION_MAX_LENGTH) {
    return "descriptionTooLong";
  }
  if (description === "" && publishing) return "descriptionRequired";
  return null;
}

function writeRequestOf(draft: ChunkDraft): MobileChunkWriteRequest {
  const description = draft.description.trim();
  return {
    title: draft.title.trim(),
    slug: draft.slug.trim(),
    description: description === "" ? null : description,
    representativeFen: draft.representativeFen,
    feedbackTopics: [...draft.feedbackTopics],
  };
}

function asWritten(
  result: { readonly body: Record<string, unknown> } | ChunkFailure,
): MobileChunkWritten | ChunkFailure {
  if ("error" in result) return result;
  const { id, slug } = result.body;
  return typeof id === "string" && typeof slug === "string"
    ? { id, slug }
    : { error: "serverError" };
}

/**
 * Creates a chunk (`POST /chunks`): open to suggestions, or with
 * `publish` settled at once. Resolves to where it is, or to `{ error }`
 * with the server's code (`slugTaken`, `descriptionRequired`,
 * `termsAcceptanceRequired`, `rateLimited`, …) or the call's own failure.
 *
 * Never retried here: a write that failed after it was stored would be
 * refused the second time for its slug, which would read as a failure of a
 * chunk that exists.
 */
export async function createChunk(
  draft: ChunkDraft,
  publish: boolean,
): Promise<MobileChunkWritten | ChunkFailure> {
  const body: MobileChunkWriteRequest = {
    ...writeRequestOf(draft),
    annotations: draft.annotations,
    status: publish ? "published" : "draft",
  };
  return asWritten(
    await writeMobileRecord("/chunks", { method: "POST", body }),
  );
}

/**
 * Saves the viewer's own chunk while it is open to suggestions
 * (`PATCH /chunks/<slug>`); a different slug in the draft renames it, and
 * the answer says where it now is. `cannotEditPublished` once it is
 * settled.
 *
 * `loadedAnnotations` are the marks the draft started from. While the draft
 * still holds that very object nobody touched them, and they are left out,
 * which keeps the stored ones: a mark this version could not read
 * (`asBoardAnnotations`) is then not lost to an edit of the title.
 */
export async function updateChunk(
  slug: string,
  draft: ChunkDraft,
  loadedAnnotations: BoardAnnotations,
): Promise<MobileChunkWritten | ChunkFailure> {
  const body = writeRequestOf(draft);
  const written = asWritten(
    await writeMobileRecord(chunkPath(slug), {
      method: "PATCH",
      body:
        draft.annotations === loadedAnnotations
          ? body
          : { ...body, annotations: draft.annotations },
    }),
  );
  if (!("error" in written) && written.slug !== slug) {
    renamed.delete(written.slug);
    renamed.set(slug, written.slug);
  }
  return written;
}

/**
 * Settles the viewer's own chunk (`POST /chunks/<slug>/publish`): it is
 * locked from then on, and its pending edit requests are closed.
 * `descriptionRequired` when it has no description yet.
 */
export async function publishChunk(
  slug: string,
): Promise<{ readonly ok: true } | ChunkFailure> {
  const result = await requestMobileJson(`${chunkPath(slug)}/publish`, {
    method: "POST",
  });
  return "error" in result ? result : { ok: true };
}

/**
 * Deletes the viewer's own chunk (`DELETE /chunks/<slug>`). One already
 * gone (`notFound`) counts as deleted: the lists only have to lose it.
 */
export async function deleteChunk(
  slug: string,
): Promise<{ readonly ok: true } | ChunkFailure> {
  const result = await requestMobileJson(chunkPath(slug), { method: "DELETE" });
  if ("error" in result && result.error !== "notFound") return result;
  return { ok: true };
}

/**
 * Whether `slug` is free (`GET /chunks/slug-availability`), or `null` when
 * that cannot be told (offline, a server error): the form then leaves the
 * verdict to the save itself.
 */
export async function fetchChunkSlugAvailable(
  slug: string,
): Promise<boolean | null> {
  const result = await readMobileJson(
    `/chunks/slug-availability?slug=${encodeURIComponent(slug)}`,
  );
  if ("error" in result || !isRecord(result.body)) return null;
  return typeof result.body.available === "boolean"
    ? result.body.available
    : null;
}

/**
 * One edit request of an answer, or `null` when it is not of the expected
 * shape. Another member's needs a proposer the row can name (and Block).
 */
export function asChunkEditRequest(value: unknown): ChunkEditRequest | null {
  if (!isRecord(value)) return null;
  const v = value;
  const textOrNull = (field: unknown) =>
    field === null || typeof field === "string";
  if (
    typeof v.id !== "string" ||
    !textOrNull(v.proposedTitle) ||
    !textOrNull(v.proposedDescription) ||
    !textOrNull(v.comment) ||
    typeof v.createdAt !== "string" ||
    typeof v.self !== "boolean" ||
    typeof v.checked !== "boolean"
  ) {
    return null;
  }
  const proposer = v.self ? null : (parseMobilePlayer(v.proposer) ?? null);
  if (!v.self && proposer === null) return null;
  return {
    id: v.id,
    proposedTitle: v.proposedTitle as string | null,
    proposedDescription: v.proposedDescription as string | null,
    comment: v.comment as string | null,
    createdAt: v.createdAt,
    proposer,
    self: v.self,
    checked: v.self ? v.checked : true,
  };
}

/**
 * The pending edit requests of a chunk the viewer is shown
 * (`GET /chunks/<slug>/edit-requests`): for its author (`owner`), those of
 * other members; for anyone else, their own. `notFound` when the chunk
 * itself is not shown to the viewer.
 */
export async function fetchChunkEditRequests(
  slug: string,
): Promise<LoadResult<ChunkEditRequests>> {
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
        requests: body.requests.flatMap(
          (r: unknown) => asChunkEditRequest(r) ?? [],
        ),
      };
    },
    `${chunkPath(slug)}/edit-requests`,
  );
}

/** What the edit request form holds, beside the chunk's current text. */
export type EditRequestDraft = {
  readonly title: string;
  readonly description: string;
  readonly comment: string;
};

/**
 * What a draft proposes for a chunk whose text is `current`: a field left
 * as it is proposes nothing (`null`), as the web's form sends it.
 */
export function editRequestSubmitOf(
  draft: EditRequestDraft,
  current: { readonly title: string; readonly description: string | null },
): MobileChunkEditRequestSubmit {
  const title = draft.title.trim();
  const description = draft.description.trim();
  const comment = draft.comment.trim();
  return {
    proposedTitle: title === current.title.trim() ? null : title,
    proposedDescription:
      description === (current.description ?? "").trim() ? null : description,
    comment: comment === "" ? null : comment,
  };
}

/**
 * What is wrong with an edit request before it is sent, or `null`.
 *
 * Produces one of nothingProposed, titleRequired, titleTooLong,
 * descriptionTooLong, commentTooLong.
 */
export function editRequestProblem(
  submit: MobileChunkEditRequestSubmit,
): string | null {
  const { proposedTitle, proposedDescription, comment } = submit;
  if (proposedTitle == null && proposedDescription == null) {
    return "nothingProposed";
  }
  if (proposedTitle === "") return "titleRequired";
  if ((proposedTitle ?? "").length > CHUNK_TITLE_MAX_LENGTH) {
    return "titleTooLong";
  }
  if ((proposedDescription ?? "").length > CHUNK_DESCRIPTION_MAX_LENGTH) {
    return "descriptionTooLong";
  }
  if ((comment ?? "").length > EDIT_REQUEST_COMMENT_MAX_LENGTH) {
    return "commentTooLong";
  }
  return null;
}

/**
 * Sends an edit request on another member's chunk
 * (`POST /chunks/<slug>/edit-requests`). The server's refusals come as
 * codes: `alreadyHasPending` (one request at a time per member),
 * `chunkNotDraft`, `ownerCannotPropose`, `blocked`,
 * `termsAcceptanceRequired`, `rateLimited`, …
 */
export async function submitChunkEditRequest(
  slug: string,
  submit: MobileChunkEditRequestSubmit,
): Promise<{ readonly id: string } | ChunkFailure> {
  return createMobileRecord(`${chunkPath(slug)}/edit-requests`, submit);
}

/**
 * Accepts or rejects a request on the viewer's own chunk, or withdraws the
 * viewer's own request (`POST /chunks/<slug>/edit-requests/<id>/<action>`).
 * Accepting writes the proposed text into the chunk. `alreadyResolved` when
 * someone got there first.
 */
export async function resolveChunkEditRequest(
  slug: string,
  requestId: string,
  action: MobileChunkEditRequestAction,
): Promise<{ readonly ok: true } | ChunkFailure> {
  const result = await requestMobileJson(
    `${chunkPath(slug)}/edit-requests/${encodeURIComponent(requestId)}/${action}`,
    { method: "POST" },
  );
  return "error" in result ? result : { ok: true };
}

/**
 * The codes that have words of their own under `chunks.errors.*`: the
 * server's, the device's own checks, and the call's failures. Anything else
 * (`serverError`, `invalidInput`, `banned`, …) reads as `generic`.
 */
const CHUNK_ERRORS_WITH_WORDS = [
  "titleRequired",
  "titleTooLong",
  "slugRequired",
  "slugTooLong",
  "slugInvalid",
  "slugTaken",
  "descriptionTooLong",
  "descriptionRequired",
  "cannotEditPublished",
  "nothingProposed",
  "commentTooLong",
  "alreadyHasPending",
  "alreadyResolved",
  "chunkNotDraft",
  "ownerCannotPropose",
  "blocked",
  "termsAcceptanceRequired",
  "rateLimited",
  "notFound",
  "signedOut",
  "offline",
] as const;

type ChunkErrorWord = (typeof CHUNK_ERRORS_WITH_WORDS)[number] | "generic";
export type ChunkErrorKey = `chunks.errors.${ChunkErrorWord}`;

/** The server's codes that say the same as one of the device's own. */
const SAME_AS: Readonly<Record<string, ChunkErrorWord>> = {
  titleUnchanged: "nothingProposed",
  descriptionUnchanged: "nothingProposed",
  profileRequired: "signedOut",
};

/**
 * The dictionary key of the words for a failed chunk or edit request write.
 *
 * Produces one of chunks.errors.{titleRequired,titleTooLong,slugRequired,
 * slugTooLong,slugInvalid,slugTaken,descriptionTooLong,descriptionRequired,
 * cannotEditPublished,nothingProposed,commentTooLong,alreadyHasPending,
 * alreadyResolved,chunkNotDraft,ownerCannotPropose,blocked,
 * termsAcceptanceRequired,rateLimited,notFound,signedOut,offline,generic}.
 */
export function chunkErrorKey(code: string): ChunkErrorKey {
  const said = mismatchAsTermsRefusal(code);
  const known = CHUNK_ERRORS_WITH_WORDS.find((c) => c === said);
  return `chunks.errors.${known ?? SAME_AS[code] ?? "generic"}`;
}

/** The form field a code is about, or `null` when no one field owns it. */
export function chunkErrorField(
  code: string,
): "title" | "slug" | "description" | "comment" | null {
  if (code.startsWith("title")) return "title";
  if (code.startsWith("slug")) return "slug";
  if (code.startsWith("description")) return "description";
  if (code.startsWith("comment")) return "comment";
  return null;
}
