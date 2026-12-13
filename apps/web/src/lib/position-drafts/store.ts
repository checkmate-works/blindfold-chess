import {
  POSITION_DRAFTS_MAX_PER_USER,
  type PositionDraftKind,
  type PositionDraftSummary,
  type PositionDraftWriteError,
  isPositionDraftKind,
  summarizePositionDraft,
  validatePositionDraftPayloadForWrite,
} from '@blindfold-chess/features/position-draft';
import { and, desc, eq, lte, sql } from 'drizzle-orm';
import 'server-only';

import { userHasProfile } from '@/lib/auth';
import { db, positionDrafts } from '@/lib/db';
import { UUID_RE } from '@/lib/validations/uuid';

/**
 * Reading and writing a member's position drafts (puzzle / position-memory
 * work saved on the server before it is published).
 *
 * Every function takes the user id instead of reading a session, so the web's
 * Server Actions and the mobile API share them; authentication, the ban check
 * and the rate limit are the caller's.
 *
 * A draft belongs to its author alone and its existence is not revealed to
 * anyone else. The table has row-level security forced on with no policy, so
 * no client role reaches it, and every statement here filters on both `id`
 * and `user_id`: another member's draft id answers exactly like a missing one
 * (`notFound` / `null`). An id that is not a UUID answers the same way
 * without a query, since a uuid column would reject it with an error.
 *
 * Concurrent edits are detected with an integer `revision`, not by comparing
 * `updated_at`: Postgres keeps microseconds and a JS `Date` milliseconds, so
 * a timestamp read and sent back never compares equal, and letting the last
 * write win would silently discard work done on another device. A stale
 * write is reported as `draftConflict` with the current row, and the member
 * chooses which version to keep.
 */

/** A stored draft as the server reads it; `payload` still has to go through the payload reader. */
export type PositionDraftRow = {
  id: string;
  kind: PositionDraftKind;
  revision: number;
  payloadVersion: number;
  payload: unknown;
  updatedAt: Date;
};

const rowColumns = {
  id: positionDrafts.id,
  kind: positionDrafts.kind,
  revision: positionDrafts.revision,
  payloadVersion: positionDrafts.payloadVersion,
  payload: positionDrafts.payload,
  updatedAt: positionDrafts.updatedAt,
};

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

/**
 * The member's drafts, most recently edited first, as list rows. Every row is
 * read in one query with no paging: the per-user cap keeps the list short, and
 * a row the payload reader cannot open is still listed (as unreadable) so the
 * member never loses sight of their work.
 */
export async function listPositionDraftsForUser(userId: string): Promise<PositionDraftSummary[]> {
  const rows = await db
    .select({
      id: positionDrafts.id,
      kind: positionDrafts.kind,
      revision: positionDrafts.revision,
      payload: positionDrafts.payload,
      updatedAt: positionDrafts.updatedAt,
    })
    .from(positionDrafts)
    .where(eq(positionDrafts.userId, userId))
    .orderBy(desc(positionDrafts.updatedAt));
  return rows.map((row) => summarizePositionDraft(row));
}

/** The member's draft `id`, or `null` when it is missing, someone else's, or `id` is not a UUID. */
export async function getPositionDraftForUser(
  userId: string,
  id: string
): Promise<PositionDraftRow | null> {
  if (!UUID_RE.test(id)) return null;
  const [row] = await db
    .select(rowColumns)
    .from(positionDrafts)
    .where(and(eq(positionDrafts.id, id), eq(positionDrafts.userId, userId)))
    .limit(1);
  return row ?? null;
}

/**
 * Start a draft. The checks run in this order: the kind, the payload (see
 * `validatePositionDraftPayloadForWrite`; it is stored under the version it
 * was sent as), the profile, then the per-user cap.
 *
 * A profile is required although the draft is private: the draft list sits
 * under the pages that require a profile, so a member without one could save
 * a draft and never see it again. The terms acceptance is not required here
 * but on publishing: a draft is visible to its author alone, and the terms
 * gate writes other members can see.
 *
 * The cap is enforced by the insert itself (`INSERT … SELECT … WHERE (SELECT
 * count(*) …) < cap`), so no row is written when the member is at the cap.
 * Two creates racing at the cap can each see the count below it and both
 * insert, ending a few rows over. That is accepted: the create rate limit
 * bounds how far over it can go, and an extra private draft harms nobody,
 * whereas a lock or a serializable transaction would cost every save.
 */
export async function createPositionDraftForUser(
  userId: string,
  input: { kind: unknown; payload: unknown }
): Promise<
  | { ok: true; draft: PositionDraftRow }
  | { ok: false; error: PositionDraftWriteError | 'draftLimitReached' | 'profileRequired' }
> {
  if (!isPositionDraftKind(input.kind)) {
    return { ok: false, error: 'draftInvalid' };
  }
  const kind = input.kind;
  const checked = validatePositionDraftPayloadForWrite(kind, input.payload);
  if (!checked.ok) {
    return { ok: false, error: checked.error };
  }
  if (!(await userHasProfile(userId))) {
    return { ok: false, error: 'profileRequired' };
  }

  const inserted = await db.execute<{ id: string; revision: number; updated_at: string }>(sql`
    INSERT INTO ${positionDrafts} (user_id, kind, payload_version, payload)
    SELECT ${userId}::uuid, ${kind}, ${checked.version}, ${JSON.stringify(input.payload)}::jsonb
    WHERE (SELECT count(*) FROM ${positionDrafts} WHERE user_id = ${userId}::uuid)
      < ${POSITION_DRAFTS_MAX_PER_USER}
    RETURNING id, revision, updated_at
  `);
  const [row] = inserted;
  if (!row) {
    return { ok: false, error: 'draftLimitReached' };
  }
  return {
    ok: true,
    draft: {
      id: row.id,
      kind,
      revision: row.revision,
      payloadVersion: checked.version,
      payload: input.payload,
      // A raw statement bypasses Drizzle's column mapping, so the driver's
      // timestamptz text is turned into a Date here, the way Drizzle's
      // timestamp column does it for a typed select.
      updatedAt: new Date(row.updated_at),
    },
  };
}

/**
 * Save a draft's payload over revision `baseRevision`.
 *
 * Optimistic lock: the update matches only `revision = baseRevision` and
 * bumps the revision, so a save from a device that has not seen the latest
 * save matches nothing and is reported as `draftConflict` with the current
 * row instead of overwriting it.
 *
 * Version guard: the payload is checked against the current shape and limits
 * after migrating it, but stored under the version it was sent as, and only
 * when that version is at least the row's stored `payload_version`. An older
 * app overwriting a draft a newer app wrote would drop the content only the
 * newer version has, so that save is refused as `draftNewerVersion`. Storing
 * an older app's payload under its own version, rather than migrating it
 * first, keeps the draft readable by that older app, which is the one still
 * editing it.
 *
 * Both guards are in the update's WHERE clause, so they hold against a save
 * racing this one. When nothing matched, the row is read again to tell the
 * three causes apart: gone (`notFound`), newer version, or another save.
 */
export async function savePositionDraftForUser(
  userId: string,
  id: string,
  input: { baseRevision: unknown; payload: unknown }
): Promise<
  | { ok: true; revision: number; updatedAt: Date }
  | { ok: false; error: PositionDraftWriteError | 'notFound' | 'draftNewerVersion' }
  | { ok: false; error: 'draftConflict'; current: PositionDraftRow }
> {
  if (!UUID_RE.test(id)) {
    return { ok: false, error: 'notFound' };
  }
  if (!isPositiveInteger(input.baseRevision)) {
    return { ok: false, error: 'draftInvalid' };
  }
  const baseRevision = input.baseRevision;

  // The payload's shape depends on the draft's kind, which only the row knows.
  const existing = await getPositionDraftForUser(userId, id);
  if (!existing) {
    return { ok: false, error: 'notFound' };
  }
  const checked = validatePositionDraftPayloadForWrite(existing.kind, input.payload);
  if (!checked.ok) {
    return { ok: false, error: checked.error };
  }

  const [updated] = await db
    .update(positionDrafts)
    .set({
      payload: input.payload,
      payloadVersion: checked.version,
      revision: sql`${positionDrafts.revision} + 1`,
    })
    .where(
      and(
        eq(positionDrafts.id, id),
        eq(positionDrafts.userId, userId),
        eq(positionDrafts.revision, baseRevision),
        lte(positionDrafts.payloadVersion, checked.version)
      )
    )
    .returning({ revision: positionDrafts.revision, updatedAt: positionDrafts.updatedAt });
  if (updated) {
    return { ok: true, revision: updated.revision, updatedAt: updated.updatedAt };
  }

  const current = await getPositionDraftForUser(userId, id);
  if (!current) {
    return { ok: false, error: 'notFound' };
  }
  if (current.payloadVersion > checked.version) {
    return { ok: false, error: 'draftNewerVersion' };
  }
  return { ok: false, error: 'draftConflict', current };
}

/**
 * Discard a draft. Unconditional on the revision: discarding is an explicit
 * choice about the draft as a whole, not an edit that could overwrite
 * another device's.
 */
export async function deletePositionDraftForUser(
  userId: string,
  id: string
): Promise<{ ok: true } | { ok: false; error: 'notFound' }> {
  if (!UUID_RE.test(id)) {
    return { ok: false, error: 'notFound' };
  }
  const deleted = await db
    .delete(positionDrafts)
    .where(and(eq(positionDrafts.id, id), eq(positionDrafts.userId, userId)))
    .returning({ id: positionDrafts.id });
  return deleted.length > 0 ? { ok: true } : { ok: false, error: 'notFound' };
}
