import { MAX_SOLUTION_MOVES } from "../puzzle/limits";

import {
  POSITION_DESCRIPTION_MAX_LENGTH,
  POSITION_DRAFT_MAX_TAG_IDS,
  POSITION_DRAFT_PAYLOAD_MAX_BYTES,
  POSITION_FEN_MAX_LENGTH,
  POSITION_TITLE_MAX_LENGTH,
  PUZZLE_NOTE_MAX_LENGTH,
  PUZZLE_SAN_MAX_LENGTH,
} from "./limits";
import {
  POSITION_DRAFT_PAYLOAD_VERSION,
  type PositionDraftKind,
  type PositionDraftPayload,
  type PositionDraftSolutionMove,
  type PositionDraftUnreadableReason,
  type PositionDraftWriteError,
} from "./types";

/**
 * Upgrades a payload of version `v` (the key) to version `v + 1`. The input is
 * whatever was stored under version `v`, unchecked; the output is checked only
 * after the whole chain has run, against the current shape.
 */
export type PositionDraftMigration = (raw: Record<string, unknown>) => unknown;

/**
 * The migration chain, keyed by the version each step upgrades from. Empty
 * while version 1 is the only one. When the payload shape changes: raise
 * `POSITION_DRAFT_PAYLOAD_VERSION`, add the step from the previous version
 * here, and change `PositionDraftPayload` and the shape check below. Steps are
 * never removed, since rows written by any old build stay on the server.
 */
const MIGRATIONS: Readonly<Record<number, PositionDraftMigration>> = {};

/** The parts of the reader that tests substitute to exercise a migration. */
export type PositionDraftMigrationConfig = {
  migrations: Readonly<Record<number, PositionDraftMigration>>;
  currentVersion: number;
};

const DEFAULT_MIGRATION_CONFIG: PositionDraftMigrationConfig = {
  migrations: MIGRATIONS,
  currentVersion: POSITION_DRAFT_PAYLOAD_VERSION,
};

type ReadResult =
  | { status: "ok"; payload: PositionDraftPayload }
  | { status: "unreadable"; reason: PositionDraftUnreadableReason };

type MigrateResult =
  | { status: "ok"; version: number; payload: PositionDraftPayload }
  | { status: "unreadable"; reason: PositionDraftUnreadableReason };

const PAYLOAD_KEYS = [
  "version",
  "fen",
  "title",
  "description",
  "themeIds",
  "chunkIds",
  "forkedFromId",
  "solution",
] as const;

const SOLUTION_MOVE_KEYS = ["san", "note"] as const;

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function hasExactlyKeys(
  obj: Record<string, unknown>,
  keys: readonly string[],
): boolean {
  const own = Object.keys(obj);
  return own.length === keys.length && keys.every((k) => Object.hasOwn(obj, k));
}

function isBoundedString(v: unknown, maxLength: number): v is string {
  return typeof v === "string" && v.length <= maxLength;
}

function isTagIdList(v: unknown): v is string[] {
  return (
    Array.isArray(v) &&
    v.length <= POSITION_DRAFT_MAX_TAG_IDS &&
    v.every((id) => typeof id === "string")
  );
}

function readSolutionMove(v: unknown): PositionDraftSolutionMove | null {
  if (!isPlainObject(v) || !hasExactlyKeys(v, SOLUTION_MOVE_KEYS)) return null;
  if (!isBoundedString(v.san, PUZZLE_SAN_MAX_LENGTH)) return null;
  if (!isBoundedString(v.note, PUZZLE_NOTE_MAX_LENGTH)) return null;
  return { san: v.san, note: v.note };
}

/**
 * Checks `v` against the current payload shape and returns a fresh copy, or
 * `null`. The check is deliberately loose about chess content, since a draft
 * is work in progress: `fen` may be empty or an illegal position and the
 * solution need not be playable. It is strict about everything else — each
 * field's type, every length limit, no unknown keys, and no solution on a
 * position-memory draft — so a stored payload is always one this build can
 * show and publish-check without further guards.
 */
function readCurrentShape(
  kind: PositionDraftKind,
  v: unknown,
): PositionDraftPayload | null {
  if (!isPlainObject(v) || !hasExactlyKeys(v, PAYLOAD_KEYS)) return null;
  if (v.version !== POSITION_DRAFT_PAYLOAD_VERSION) return null;
  if (!isBoundedString(v.fen, POSITION_FEN_MAX_LENGTH)) return null;
  if (!isBoundedString(v.title, POSITION_TITLE_MAX_LENGTH)) return null;
  if (!isBoundedString(v.description, POSITION_DESCRIPTION_MAX_LENGTH))
    return null;
  if (!isTagIdList(v.themeIds) || !isTagIdList(v.chunkIds)) return null;
  if (v.forkedFromId !== null && typeof v.forkedFromId !== "string")
    return null;
  if (!Array.isArray(v.solution) || v.solution.length > MAX_SOLUTION_MOVES)
    return null;
  if (kind === "memory" && v.solution.length > 0) return null;
  const solution: PositionDraftSolutionMove[] = [];
  for (const move of v.solution) {
    const read = readSolutionMove(move);
    if (read === null) return null;
    solution.push(read);
  }
  return {
    version: POSITION_DRAFT_PAYLOAD_VERSION,
    fen: v.fen,
    title: v.title,
    description: v.description,
    themeIds: [...v.themeIds],
    chunkIds: [...v.chunkIds],
    forkedFromId: v.forkedFromId,
    solution,
  };
}

/**
 * Reads the version, runs the migration chain from it up to the current
 * version, and checks the result. The order of the checks is the contract:
 * a version that is not an integer is `invalid`; one above the current
 * version is `newerVersion` (its shape is unknown to this build, so it is not
 * inspected further); one below is migrated, and a missing step is
 * `invalid`; the result must then have the current shape or it is `invalid`.
 */
function migrate(
  kind: PositionDraftKind,
  raw: unknown,
  config: PositionDraftMigrationConfig,
): MigrateResult {
  if (!isPlainObject(raw)) return { status: "unreadable", reason: "invalid" };
  const version = raw.version;
  if (typeof version !== "number" || !Number.isInteger(version)) {
    return { status: "unreadable", reason: "invalid" };
  }
  if (version > config.currentVersion) {
    return { status: "unreadable", reason: "newerVersion" };
  }
  let current: unknown = raw;
  for (let v = version; v < config.currentVersion; v++) {
    const step = config.migrations[v];
    if (step === undefined || !isPlainObject(current)) {
      return { status: "unreadable", reason: "invalid" };
    }
    current = step(current);
  }
  const payload = readCurrentShape(kind, current);
  if (payload === null) return { status: "unreadable", reason: "invalid" };
  return { status: "ok", version, payload };
}

/**
 * `readPositionDraftPayload` with the migration chain and current version
 * supplied by the caller. Exported for tests, which check the chain with a
 * made-up step; production code calls `readPositionDraftPayload`.
 */
export function readPositionDraftPayloadWithConfig(
  kind: PositionDraftKind,
  raw: unknown,
  config: PositionDraftMigrationConfig,
): ReadResult {
  const result = migrate(kind, raw, config);
  return result.status === "ok"
    ? { status: "ok", payload: result.payload }
    : result;
}

/**
 * The one way to read a stored payload. The payload column is typed `unknown`
 * because rows outlive the build that wrote them: an older payload version is
 * migrated to the current shape here, and a row this build cannot read — one
 * written by a newer app (`newerVersion`) or one whose shape is wrong
 * (`invalid`) — comes back as unreadable rather than thrown away. A draft is
 * the user's unfinished work, so the caller keeps such a row and lists it as
 * a draft that cannot be opened (updating the app opens a newer one); it is
 * never deleted or overwritten for being unreadable, unlike a malformed
 * hand-off slot in session storage, which is simply discarded.
 */
export function readPositionDraftPayload(
  kind: PositionDraftKind,
  raw: unknown,
): ReadResult {
  return readPositionDraftPayloadWithConfig(
    kind,
    raw,
    DEFAULT_MIGRATION_CONFIG,
  );
}

/**
 * Bytes of `text` in UTF-8, counted from its code points. `TextEncoder` is a
 * platform API this package does not use. A lone surrogate counts as three
 * bytes, the size of the replacement character an encoder writes for it.
 */
export function utf8ByteLength(text: string): number {
  let bytes = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0;
    if (cp <= 0x7f) bytes += 1;
    else if (cp <= 0x7ff) bytes += 2;
    else if (cp <= 0xffff) bytes += 3;
    else bytes += 4;
  }
  return bytes;
}

/**
 * Checks a payload sent for saving. Returns the version it was sent as, which
 * is the version it is stored under — not the current one. The server accepts
 * a write only when that version is at least the row's stored version, so an
 * old app cannot overwrite a newer-version draft and lose the content only
 * the newer version has. Storing an old app's payload under its own version
 * (instead of migrating it before saving) keeps the draft readable by that
 * old app, which is the one still editing it.
 *
 * The checks run in this order: a version above this build's is
 * `draftVersionUnsupported`; a payload that does not migrate to the current
 * shape and limits is `draftInvalid`; JSON text over
 * `POSITION_DRAFT_PAYLOAD_MAX_BYTES` UTF-8 bytes is `draftTooLarge`.
 */
export function validatePositionDraftPayloadForWrite(
  kind: PositionDraftKind,
  raw: unknown,
):
  | { ok: true; version: number }
  | { ok: false; error: PositionDraftWriteError } {
  return validatePositionDraftPayloadForWriteWithConfig(
    kind,
    raw,
    DEFAULT_MIGRATION_CONFIG,
  );
}

/**
 * `validatePositionDraftPayloadForWrite` with a substituted migration chain;
 * exported for tests only.
 */
export function validatePositionDraftPayloadForWriteWithConfig(
  kind: PositionDraftKind,
  raw: unknown,
  config: PositionDraftMigrationConfig,
):
  | { ok: true; version: number }
  | { ok: false; error: PositionDraftWriteError } {
  const result = migrate(kind, raw, config);
  if (result.status === "unreadable") {
    return {
      ok: false,
      error:
        result.reason === "newerVersion"
          ? "draftVersionUnsupported"
          : "draftInvalid",
    };
  }
  if (utf8ByteLength(JSON.stringify(raw)) > POSITION_DRAFT_PAYLOAD_MAX_BYTES) {
    return { ok: false, error: "draftTooLarge" };
  }
  return { ok: true, version: result.version };
}

/** A draft with nothing in it yet, as a new draft starts. */
export function emptyPositionDraftPayload(): PositionDraftPayload {
  return {
    version: POSITION_DRAFT_PAYLOAD_VERSION,
    fen: "",
    title: "",
    description: "",
    themeIds: [],
    chunkIds: [],
    forkedFromId: null,
    solution: [],
  };
}

/**
 * A string equal for two payloads exactly when their content is equal, for
 * telling whether an edit changed anything. The field order is fixed here
 * rather than taken from the object, so two payloads built in different
 * orders compare equal. Tag order is treated as content: tags are kept in
 * the order the payload lists them, not sorted, so reordering them counts
 * as a change.
 */
export function positionDraftPayloadKey(payload: PositionDraftPayload): string {
  return JSON.stringify([
    payload.version,
    payload.fen,
    payload.title,
    payload.description,
    payload.themeIds,
    payload.chunkIds,
    payload.forkedFromId,
    payload.solution.map((m) => [m.san, m.note]),
  ]);
}
