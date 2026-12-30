import { POSITION_DRAFT_MAX_TAG_IDS } from '@blindfold-chess/features/position-draft';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import type { SQL } from 'drizzle-orm';

import { chunks, db, glossaryTerms } from '@/lib/db';
import type { DbTxOrDb } from '@/lib/db/types';
import { UUID_RE } from '@/lib/validations/uuid';

export type TagValidationError = 'tooManyTags' | 'invalidTheme' | 'invalidChunk';

export type DedupedTagIds = {
  themeIds: string[] | undefined;
  chunkIds: string[] | undefined;
};

export type TagValidationResult =
  { ok: true; deduped: DedupedTagIds } | { ok: false; error: TagValidationError };

/**
 * The ids among `ids` that can be attached as a theme tag: glossary terms
 * with `is_theme = true`, the predicate of the RLS policy on
 * `position_themes`. Shared by {@link validateAndDedupeTagIds},
 * {@link filterLiveTagIds} and the accept of an edit request, so the check
 * that rejects a tag on publish and the ones that drop it later can never
 * disagree. Pass the transaction the ids will be written in, if there is one.
 */
export async function selectLiveThemeIds(executor: DbTxOrDb, ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const rows = await executor
    .select({ id: glossaryTerms.id })
    .from(glossaryTerms)
    .where(and(inArray(glossaryTerms.id, ids), eq(glossaryTerms.isTheme, true)));
  return new Set(rows.map((row) => row.id));
}

/**
 * The ids among `ids` that can be attached as a chunk tag: chunks not
 * soft-deleted (`deleted_at IS NULL`, the predicate of the RLS policy on
 * `position_chunks`), and additionally published when `requirePublished`.
 * Shared like {@link selectLiveThemeIds}.
 */
export async function selectLiveChunkIds(
  executor: DbTxOrDb,
  ids: string[],
  requirePublished = false
): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const predicates: SQL[] = [inArray(chunks.id, ids), isNull(chunks.deletedAt)];
  if (requirePublished) {
    predicates.push(eq(chunks.status, 'published'));
  }
  const rows = await executor
    .select({ id: chunks.id })
    .from(chunks)
    .where(and(...predicates));
  return new Set(rows.map((row) => row.id));
}

/**
 * Dedupe and re-assert user-supplied theme/chunk IDs against the
 * database. The application connects with service-role-equivalent
 * privileges so the RLS predicates on position_themes / position_chunks
 * (`glossary_terms.is_theme = true`, `chunks.deleted_at IS NULL`) do
 * not fire on writes — this helper re-asserts the same predicates at
 * the app layer for create + update flows. Returns deduped ID arrays
 * preserving `undefined` semantics (caller distinguishes "omitted" from
 * "explicit empty replacement").
 *
 * More than `POSITION_DRAFT_MAX_TAG_IDS` of either kind is refused: a draft
 * cannot hold more and the app's form sends no more, so a problem that had
 * more could be neither drafted nor edited there.
 *
 * @param options.requirePublishedChunks When true, chunk IDs must also be
 *   `status = 'published'` (not just non-deleted). The create / update
 *   position flows leave this false so an owner can attach their own draft
 *   chunks; the position edit-request flow sets it true because a non-owner
 *   proposer may only reference chunks that are publicly available in the
 *   picker catalog (`getAllAvailableChunkOptions`, which is published-only).
 */
export async function validateAndDedupeTagIds(
  input: {
    themeIds?: string[];
    chunkIds?: string[];
  },
  options?: { requirePublishedChunks?: boolean }
): Promise<TagValidationResult> {
  const themeIds = input.themeIds ? Array.from(new Set(input.themeIds)) : undefined;
  const chunkIds = input.chunkIds ? Array.from(new Set(input.chunkIds)) : undefined;

  if ([themeIds, chunkIds].some((ids) => ids && ids.length > POSITION_DRAFT_MAX_TAG_IDS)) {
    return { ok: false, error: 'tooManyTags' };
  }

  if (themeIds) {
    const valid = await selectLiveThemeIds(db, themeIds);
    if (valid.size !== themeIds.length) {
      return { ok: false, error: 'invalidTheme' };
    }
  }

  if (chunkIds) {
    const valid = await selectLiveChunkIds(db, chunkIds, options?.requirePublishedChunks);
    if (valid.size !== chunkIds.length) {
      return { ok: false, error: 'invalidChunk' };
    }
  }

  return { ok: true, deduped: { themeIds, chunkIds } };
}

/**
 * Keep only the theme / chunk ids that could still be attached to a new
 * position, in their input order and without duplicates. Where
 * {@link validateAndDedupeTagIds} rejects the whole input over one dead id,
 * this drops the dead ones — for a saved draft, whose tags may have been
 * deleted (or the theme flag cleared) since the draft was written; the caller
 * reports what was dropped to the author.
 *
 * The liveness predicates are the same functions the validation uses. An id
 * that is not a UUID is dropped without a query: a draft payload may hold any
 * string, and passing one to a uuid column would fail the whole statement.
 */
export async function filterLiveTagIds(input: {
  themeIds: string[];
  chunkIds: string[];
}): Promise<{ themeIds: string[]; chunkIds: string[] }> {
  const themeIds = Array.from(new Set(input.themeIds)).filter((id) => UUID_RE.test(id));
  const chunkIds = Array.from(new Set(input.chunkIds)).filter((id) => UUID_RE.test(id));

  const liveThemes = await selectLiveThemeIds(db, themeIds);
  const liveChunks = await selectLiveChunkIds(db, chunkIds);

  // Postgres returns uuids in lower case; the regex accepts either case.
  return {
    themeIds: themeIds.filter((id) => liveThemes.has(id.toLowerCase())),
    chunkIds: chunkIds.filter((id) => liveChunks.has(id.toLowerCase())),
  };
}
