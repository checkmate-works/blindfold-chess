/**
 * Position Draft (局面の下書き)
 *
 * A position draft is the server-side row that holds an unpublished puzzle or
 * position-memory problem while its author is still writing it. Web, mobile
 * and the server all read and write it through the types, guards and limits
 * of this module, so that the three agree on one shape.
 */

/** What a draft will become when it is published. */
export const POSITION_DRAFT_KINDS = ["memory", "puzzle"] as const;

export type PositionDraftKind = (typeof POSITION_DRAFT_KINDS)[number];

export function isPositionDraftKind(v: unknown): v is PositionDraftKind {
  return (
    typeof v === "string" &&
    (POSITION_DRAFT_KINDS as readonly string[]).includes(v)
  );
}

/**
 * The payload version this build writes. Raise it together with an entry in
 * the migration chain of `payload.ts` whenever the payload shape changes.
 */
export const POSITION_DRAFT_PAYLOAD_VERSION = 1;

/**
 * One move of a puzzle's solution line together with the author's note on it.
 * An empty `note` means "no note"; the publishing step turns it into `null`.
 */
export type PositionDraftSolutionMove = { san: string; note: string };

/**
 * Version 1 of a draft's payload. It holds the content of the draft and
 * nothing else:
 *
 * - No view state (the active tab, whether the board is flipped, whether the
 *   user flipped it). Those belong to the device the draft is open on; a
 *   second device opening the same draft keeps its own.
 * - No side to move. The board editor always writes the side to move into the
 *   FEN's active-colour field, so it is derived from `fen` (position-memory
 *   problems already work this way). Storing it twice would let the two
 *   disagree.
 * - The solution is one array of `{ san, note }` rather than parallel `moves`
 *   and `notes` arrays, which can drift to different lengths. It is always
 *   empty for a position-memory draft.
 *
 * Every field is present even when empty, so two payloads with the same
 * content compare equal (`positionDraftPayloadKey`). `fen` may be empty or an
 * illegal position: a draft is work in progress, and only publishing demands
 * a legal one.
 */
export type PositionDraftPayloadV1 = {
  version: 1;
  fen: string;
  title: string;
  description: string;
  themeIds: string[];
  chunkIds: string[];
  /** The published position this draft was copied from, if any. */
  forkedFromId: string | null;
  solution: PositionDraftSolutionMove[];
};

/** The payload shape of the current version (`POSITION_DRAFT_PAYLOAD_VERSION`). */
export type PositionDraftPayload = PositionDraftPayloadV1;

/**
 * Why a stored payload cannot be opened: `newerVersion` when a newer build of
 * the app wrote it (updating the app opens it), `invalid` when its shape is
 * wrong for every known version.
 */
export type PositionDraftUnreadableReason = "newerVersion" | "invalid";

/** Why a payload sent for saving is refused. */
export type PositionDraftWriteError =
  "draftInvalid" | "draftTooLarge" | "draftVersionUnsupported";

/**
 * A draft as a list row draws it. A row whose payload cannot be read is still
 * listed (`readable: false`) rather than hidden, so the user sees that the
 * work exists.
 */
export type PositionDraftSummary = {
  id: string;
  kind: PositionDraftKind;
  /** `null` when unreadable or when the title is still empty. */
  title: string | null;
  /** `null` when unreadable or when no position has been set up yet. */
  fen: string | null;
  revision: number;
  /** ISO 8601. */
  updatedAt: string;
  readable: boolean;
  unreadableReason: PositionDraftUnreadableReason | null;
};

/**
 * What opening a draft found about the rows it refers to. Tags deleted since
 * the draft was saved are dropped from it and listed here so the editor can
 * say so; `forkSource` is `unavailable` when the position it was copied from
 * is gone or no longer visible to the user.
 */
export type PositionDraftReferenceReport = {
  droppedThemeIds: string[];
  droppedChunkIds: string[];
  forkSource: "none" | "ok" | "unavailable";
};

/**
 * Content kept on the device because saving it to the server failed. See
 * `pending.ts` for when it is written, read and cleared.
 */
export type PendingPositionDraft = {
  v: 1;
  kind: PositionDraftKind;
  /** `null` while the draft is not known to exist on the server. */
  draftId: string | null;
  /**
   * With `draftId: null`: the id the draft was, or is being, sent to the
   * server under. It may exist there without this device having heard so, and
   * is sent under the same id again so that it is not created twice.
   */
  newDraftId?: string;
  /** The server revision the content was edited on top of; `null` when new. */
  baseRevision: number | null;
  payload: PositionDraftPayload;
  /**
   * The `positionDraftPayloadKey` of each content sent for the draft without
   * an answer so far, oldest first; absent when there is none. The server may
   * have stored any of them, and its copy is then this device's own work.
   */
  unansweredKeys?: string[];
  /** ISO 8601. */
  savedAt: string;
};

/**
 * Where the automatic saving of the draft being written stands:
 *
 * - `idle`: nothing has been saved since the draft was opened;
 * - `saving`: a save is under way;
 * - `saved`: the last save went through;
 * - `pendingLocal`: the last save failed in passing, and the content is kept
 *   on the device until one goes through;
 * - `conflict`: the server has moved past the revision edited here, and the
 *   author has to choose a version;
 * - `error`: the last request failed, and repeating it as it is would again.
 */
export type PositionDraftSyncStatus =
  "idle" | "saving" | "saved" | "pendingLocal" | "conflict" | "error";
