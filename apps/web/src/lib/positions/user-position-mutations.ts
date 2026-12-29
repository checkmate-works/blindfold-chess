import { after } from 'next/server';

import { and, eq, isNull } from 'drizzle-orm';
import 'server-only';

import type { ActionResult } from '@/lib/action-types';
import { authenticateAndGuard, userHasProfile } from '@/lib/auth';
import { expireDailyPuzzle, expireGlossaryTermPositions } from '@/lib/cache-expire';
import { checkProblemRevisionTextsNow } from '@/lib/content/check-unchecked-problem-revision-texts';
import { checkProblemTextNow } from '@/lib/content/check-unchecked-problem-texts';
import { db, feedItems, positionContentRevisions, positions } from '@/lib/db';
import type { GrantedRank } from '@/lib/db/data/ranks';
import { diffFields } from '@/lib/db/diff-fields';
import { evaluateRanksAfterCreate } from '@/lib/db/rank-evaluation';
import type { DbTx } from '@/lib/db/types';
import { listTermSlugsOfPosition } from '@/lib/glossary/position-term-slugs';
import { requireCurrentTermsAcceptance } from '@/lib/legal/terms-acceptance';
import {
  notifyFollowersOfNewPosition,
  notifyPositionForked,
} from '@/lib/notifications/notification';
import { guardOwnership } from '@/lib/ownership-guard';
import {
  POSITION_FORK_SOURCE_TYPES,
  PUZZLE_FORK_SOURCE_TYPES,
  validateForkSource,
} from '@/lib/positions/fork';
import { validateAndDedupeTagIds } from '@/lib/positions/tag-validation';
import { insertPositionTags, replacePositionTags } from '@/lib/positions/tag-writes';
import type { PositionType } from '@/lib/positions/types';
import { logActivityEvent } from '@/lib/users/activity-log';

import type { PositionKind } from './kind';

/**
 * Shared core for the user-facing `positions` CRUD Server Actions. The
 * position-memory and puzzle entry points are structurally identical —
 * same auth guard, ownership / soft-delete checks, transaction shape,
 * activity log and revalidation — differing only
 * in the `positions.type` discriminator and a few derived labels. These
 * base functions own that shared body; each route's `_actions/` file is a
 * thin async wrapper supplying its `kind`, rate limit, validation and any
 * extra writes (puzzles also persist a `puzzle_solutions` row).
 */

/** Rate-limit rule shape accepted by `authenticateAndGuard`. */
type RateLimitRule = Parameters<typeof authenticateAndGuard>[0];

export type { PositionKind } from './kind';

type PositionKindConfig = {
  /** The `positions.type` discriminator value. */
  type: PositionKind;
  /**
   * `positions.type` values a `forkedFromId` source may have — mirrors
   * `PUZZLE_FORK_SOURCE_TYPES` / `POSITION_FORK_SOURCE_TYPES` in
   * `@/lib/positions/fork` (puzzles additionally accept a position-memory
   * source; see that module's `@design Cross-type sourcing` note).
   */
  allowedForkSourceTypes: readonly PositionType[];
  /**
   * activity-log action verb for the update path. Create and delete are not
   * logged (the positions row — live, or soft-deleted with `deletedAt` — is
   * itself the durable record); only an in-place edit, which overwrites
   * fields with no revision history, warrants an activity-log row.
   */
  activityActions: { update: string };
};

const POSITION_KINDS: Record<PositionKind, PositionKindConfig> = {
  memory: {
    type: 'memory',
    allowedForkSourceTypes: POSITION_FORK_SOURCE_TYPES,
    activityActions: {
      update: 'update_position',
    },
  },
  puzzle: {
    type: 'puzzle',
    allowedForkSourceTypes: PUZZLE_FORK_SOURCE_TYPES,
    activityActions: {
      update: 'update_puzzle',
    },
  },
};

export type CreatePositionEntryResult =
  | {
      success: true;
      id: string;
      /**
       * Belt ranks unlocked by this submission. Surfaced via sessionStorage
       * by the caller so {@link RankAchievementModal} can pick them up on
       * the next navigation. Mirrors the challenge-completion flow.
       */
      grantedRanks?: GrantedRank[];
    }
  | { error: string };

export type UpdatePositionEntryResult = ActionResult;

/**
 * Columns fetched for every owner-scoped position mutation — a single
 * superset shape rather than per-mutation column lists. `fen` / `title` /
 * `description` are the pre-update values the update path diffs into the
 * activity log (positions keep no revision history); the rest feed the
 * shared not-found / kind / ownership / soft-delete checks.
 */
const ownedPositionColumns = {
  id: positions.id,
  userId: positions.userId,
  type: positions.type,
  deletedAt: positions.deletedAt,
  fen: positions.fen,
  title: positions.title,
  description: positions.description,
};

function selectPositionById(id: string) {
  return db.select(ownedPositionColumns).from(positions).where(eq(positions.id, id)).limit(1);
}

type OwnedPosition = Awaited<ReturnType<typeof selectPositionById>>[number];

/**
 * Shared preamble of the update / delete position mutations: load the row
 * by id, reject with `notFound` when it doesn't exist or is of a different
 * kind (an id of the wrong kind must look nonexistent, not forbidden), then
 * apply the ownership / soft-delete guard. Mirrors `loadOwnedChunk` in
 * `lib/chunks/chunk-mutation-guards.ts`.
 */
async function loadOwnedPosition(
  id: string,
  userId: string,
  type: PositionKind
): Promise<{ position: OwnedPosition } | { error: string }> {
  const [position] = await selectPositionById(id);

  if (!position || position.type !== type) {
    return { error: 'notFound' };
  }
  const ownershipError = guardOwnership(position, userId);
  if (ownershipError) {
    return { error: ownershipError };
  }
  return { position };
}

/**
 * Expire the cached reads that show the problem just written: the pages of the
 * glossary terms it is, or was, tagged with, and, when a puzzle that already
 * existed was edited or deleted, the Daily Puzzle, which may be that puzzle.
 * Whether it is in the featured pool is not checked: picking the day's puzzle
 * again is one small query. A new puzzle is never in the pool.
 *
 * Runs after the response. An immediate expiry inside a Server Action makes
 * Next.js re-render the caller's current page into the action's response, and
 * after a delete that page is the deleted problem's own: it would turn into a
 * 404 before the client navigates to the listing.
 */
function expirePagesShowingPosition(
  write: 'create' | 'change',
  kind: PositionKind,
  termSlugs: readonly string[]
): void {
  after(() => {
    expireGlossaryTermPositions(termSlugs);
    if (write === 'change' && kind === 'puzzle') expireDailyPuzzle();
  });
}

/**
 * Have the text check read a problem that was just written, once the response
 * is sent: the app shows it to other members only after it passed, and the
 * cron behind this may be ten minutes away. The write neither waits for the
 * check nor fails with it.
 *
 * The problem's edit history is read next, for the same reason: an edit adds
 * a row holding the words it replaced, which the check of the current text
 * does not cover. One after the other, the current text first, because that
 * is what decides whether the problem is shown at all. A new problem has no
 * history, and nothing is judged for it.
 */
function checkTextAfterWrite(positionId: string): void {
  after(async () => {
    await checkProblemTextNow(positionId);
    await checkProblemRevisionTextsNow(positionId);
  });
}

/** The fields of a new `positions` row a caller supplies. */
export type CreatePositionEntryData = {
  fen: string;
  title: string;
  description?: string | null;
  /**
   * Theme tags to attach: ids of glossary terms with `is_theme = true`.
   * Checked against the database before the insert transaction begins, so a
   * bad id rejects the whole create up front and not partway in.
   */
  themeIds?: string[];
  /** Chunk tags to attach: ids of chunks that are not soft-deleted. */
  chunkIds?: string[];
  /**
   * When forking, the id of the source row. Checked against the database
   * before the insert begins: it must exist, be of a type this kind may fork
   * from, not be soft-deleted, not be owned by the current user, and not
   * have `forks_disabled_at` set.
   */
  forkedFromId?: string | null;
};

/** The fields of an existing `positions` row an edit supplies. */
export type UpdatePositionEntryData = {
  id: string;
  fen: string;
  title: string;
  description?: string | null;
  /**
   * When provided (even as `[]`), replaces the position's theme tags; the
   * ids must be glossary terms with `is_theme = true`. Omit to leave the
   * existing tags untouched.
   */
  themeIds?: string[];
  /**
   * When provided (even as `[]`), replaces the position's chunk tags; the
   * ids must be chunks that are not soft-deleted. Omit to leave the existing
   * tags untouched.
   */
  chunkIds?: string[];
};

/**
 * Create a `positions` row of the given kind from the web: authenticate,
 * check the ban and charge `rateLimit` from the request's session, then hand
 * over to {@link createPositionEntryForUser}.
 *
 * This entry point is deliberately thin. Everything a new position needs
 * besides the cookie session — the profile requirement, the terms acceptance,
 * validation, fork and tag checks, the transaction and the post-commit side
 * effects — lives in the core, so a caller that authenticates differently
 * (the mobile API's bearer token, the draft publisher) gets the same checks
 * without restating them. A check kept here would be missed by every entry
 * point added later.
 */
export async function createPositionEntry(params: {
  kind: PositionKind;
  rateLimit: RateLimitRule;
  data: CreatePositionEntryData;
  /** Returns an error key, or `null` when the input is valid. */
  validate: (userId: string) => string | null;
  /** Extra in-transaction writes keyed by the new position id. */
  applyExtraWrites?: (tx: DbTx, positionId: string) => Promise<void>;
}): Promise<CreatePositionEntryResult> {
  const guardResult = await authenticateAndGuard(params.rateLimit);
  if ('error' in guardResult) {
    return { error: guardResult.error };
  }
  return createPositionEntryForUser({
    userId: guardResult.user.id,
    kind: params.kind,
    data: params.data,
    validate: params.validate,
    applyExtraWrites: params.applyExtraWrites,
  });
}

/**
 * Create a `positions` row of the given kind for an already authenticated
 * user: require a profile and the current terms, validate, resolve an
 * optional fork source, validate tags, then in one transaction insert the
 * position, run `applyExtraWrites`, attach tags and emit a feed item. After
 * the commit, notify followers (and the fork source's owner) and evaluate
 * belt ranks.
 *
 * The caller owns authentication, the ban check and the rate limit: this core
 * takes a user id instead of reading the cookie session, so the web entry
 * ({@link createPositionEntry}), the mobile API and draft publishing all
 * share it. The profile and terms checks are here rather than in each entry
 * point so that no entry point can leave them out.
 *
 * `applyExtraWrites` runs inside the transaction, before the tags and the
 * feed item. Throwing from it rolls the whole creation back, including the
 * `positions` row, and since notifications and rank evaluation run only after
 * the commit, a rolled-back creation triggers neither. Puzzles use it to
 * insert `puzzle_solutions`; draft publishing also deletes the draft there,
 * so the position and the draft's removal commit or fail together.
 */
export async function createPositionEntryForUser(params: {
  userId: string;
  kind: PositionKind;
  data: CreatePositionEntryData;
  /** Returns an error key, or `null` when the input is valid. */
  validate: (userId: string) => string | null;
  /** Extra in-transaction writes keyed by the new position id. */
  applyExtraWrites?: (tx: DbTx, positionId: string) => Promise<void>;
}): Promise<CreatePositionEntryResult> {
  const config = POSITION_KINDS[params.kind];
  const { data } = params;
  const user = { id: params.userId };

  // A problem (puzzle / position-memory entry) is browsable by everyone and
  // shows its author, so the profile row that supplies that name has to exist
  // before the row lands — a provisional user (session, no `profiles` row)
  // would author a problem attributed to "(deleted user)". The update and
  // delete cores below ask for no profile; their TSDoc says why.
  if (!(await userHasProfile(user.id))) {
    return { error: 'profileRequired' };
  }

  // Positions are shown to other members, so writing one needs the current terms.
  const termsError = await requireCurrentTermsAcceptance(user.id);
  if (termsError) return termsError;

  const validationError = params.validate(user.id);
  if (validationError) {
    return { error: validationError };
  }

  let resolvedForkedFromId: string | null = null;
  // Captured so the post-commit notification (puzzles only, see below) knows
  // who to notify and how to word the message — without a second DB read.
  let forkSource: { ownerId: string | null; type: PositionType } | null = null;
  if (data.forkedFromId) {
    const forkCheck = await validateForkSource({
      forkedFromId: data.forkedFromId,
      currentUserId: user.id,
      sourceTypes: config.allowedForkSourceTypes,
    });
    if (!forkCheck.ok) {
      return { error: `fork_source_${forkCheck.reason}` };
    }
    resolvedForkedFromId = forkCheck.source.id;
    forkSource = { ownerId: forkCheck.source.userId, type: forkCheck.source.type };
  }

  const tagValidation = await validateAndDedupeTagIds({
    themeIds: data.themeIds,
    chunkIds: data.chunkIds,
  });
  if (!tagValidation.ok) {
    return { error: tagValidation.error };
  }
  const { themeIds: dedupedThemeIds, chunkIds: dedupedChunkIds } = tagValidation.deduped;
  const termSlugs = await listTermSlugsOfPosition({ themeIds: dedupedThemeIds });

  const txResult = await db.transaction(async (tx) => {
    const [position] = await tx
      .insert(positions)
      .values({
        fen: data.fen.trim(),
        title: data.title.trim(),
        description: data.description?.trim() || null,
        userId: user.id,
        type: config.type,
        forkedFromId: resolvedForkedFromId,
      })
      .returning({ id: positions.id });

    await params.applyExtraWrites?.(tx, position.id);

    await insertPositionTags(tx, position.id, user.id, dedupedThemeIds, dedupedChunkIds);

    await tx.insert(feedItems).values({
      entityType: 'position',
      entityId: position.id,
      actorId: user.id,
      metadata: { type: config.type },
    });

    return { position };
  });

  expirePagesShowingPosition('create', config.type, termSlugs);
  checkTextAfterWrite(txResult.position.id);

  notifyFollowersOfNewPosition({
    actorId: user.id,
    positionId: txResult.position.id,
    positionType: config.type,
  });

  // Notify the fork source's owner — a same-type fork (puzzle or memory) or
  // the cross-type "Create Puzzle" action from a position-memory entry.
  // Self-forks are excluded, mirroring the self-like guard in
  // performEntityToggleLike; an anonymised owner (userId null) is a no-op
  // inside createNotification itself.
  if (forkSource?.ownerId && forkSource.ownerId !== user.id) {
    notifyPositionForked({
      actorId: user.id,
      ownerId: forkSource.ownerId,
      newPositionId: txResult.position.id,
      outputType: config.type,
      sourceType: forkSource.type === 'memory' ? 'memory' : 'puzzle',
    });
  }

  // No activity-log row: the positions row itself is the durable record of
  // a creation, so logging here would only duplicate it.

  // Evaluate belt ranks AFTER the transaction commits. No rank requirement
  // counts posts any more (2kyu asks for its exam problems instead), so this
  // rarely grants anything here; it stays because the evaluation is
  // idempotent and harmless, and removing it would mean reworking how the
  // post screens receive `grantedRanks`. Best-effort by design — see
  // evaluateRanksAfterCreate.
  const grantedRanks: GrantedRank[] = await evaluateRanksAfterCreate(user.id, 'position create');

  return {
    success: true,
    id: txResult.position.id,
    ...(grantedRanks.length > 0 ? { grantedRanks } : {}),
  };
}

/** Old → new pairs for any field an update's `applyExtraWrites` diffed on its own (e.g. puzzle solution moves). */
export type ExtraRevisionChanges = Record<string, { from: unknown; to: unknown }>;

/**
 * Update a `positions` row of the given kind from the web: authenticate,
 * check the ban and charge `rateLimit` from the request's session, then hand
 * over to {@link updatePositionEntryForUser}.
 *
 * Deliberately thin, like {@link createPositionEntry}: the terms, validation,
 * ownership, kind and soft-delete checks, the revision row and the
 * post-commit side effects live in the core, so the mobile API's bearer-token
 * entry gets them without restating them, and an entry point added later
 * cannot miss one.
 */
export async function updatePositionEntry(params: {
  kind: PositionKind;
  rateLimit: RateLimitRule;
  data: UpdatePositionEntryData;
  /** Returns an error key, or `null` when the input is valid. */
  validate: (userId: string) => string | null;
  /** See {@link updatePositionEntryForUser}. */
  applyExtraWrites?: (tx: DbTx, positionId: string) => Promise<ExtraRevisionChanges | void>;
}): Promise<UpdatePositionEntryResult> {
  const guardResult = await authenticateAndGuard(params.rateLimit);
  if ('error' in guardResult) {
    return { error: guardResult.error };
  }
  return updatePositionEntryForUser({
    userId: guardResult.user.id,
    kind: params.kind,
    data: params.data,
    validate: params.validate,
    applyExtraWrites: params.applyExtraWrites,
  });
}

/**
 * Update a `positions` row of the given kind in place for an already
 * authenticated user: require the current terms, validate, assert
 * existence + ownership + not soft-deleted, then in one transaction write
 * the new fields, run `applyExtraWrites` (puzzles replace their
 * `puzzle_solutions` row and diff the old vs. new solution moves), replace
 * the theme / chunk tags, and — when anything actually changed — insert a
 * `position_content_revisions` row. The revision insert lives in the same
 * transaction as the rest so the user-facing edit history can never record
 * an edit that didn't actually commit, or vice versa.
 *
 * The caller owns authentication, the ban check and the rate limit: this core
 * takes a user id instead of reading the cookie session, so the web entry
 * ({@link updatePositionEntry}) and the mobile API share it.
 *
 * Unlike {@link createPositionEntryForUser} it asks for no profile: it acts
 * on a row the author already owns, and refusing an author without a profile
 * row would strand them with content they cannot correct.
 */
export async function updatePositionEntryForUser(params: {
  userId: string;
  kind: PositionKind;
  data: UpdatePositionEntryData;
  /** Returns an error key, or `null` when the input is valid. */
  validate: (userId: string) => string | null;
  /**
   * Extra in-transaction writes keyed by the position id. May return the
   * old → new changes it diffed on its own (fields outside `fen` / `title` /
   * `description`, e.g. puzzle solution moves) so they're folded into the
   * same revision row as the rest of the edit.
   */
  applyExtraWrites?: (tx: DbTx, positionId: string) => Promise<ExtraRevisionChanges | void>;
}): Promise<UpdatePositionEntryResult> {
  const config = POSITION_KINDS[params.kind];
  const { data } = params;
  const user = { id: params.userId };

  // Positions are shown to other members, so writing one needs the current terms.
  const termsError = await requireCurrentTermsAcceptance(user.id);
  if (termsError) return termsError;

  const validationError = params.validate(user.id);
  if (validationError) {
    return { error: validationError };
  }

  const loaded = await loadOwnedPosition(data.id, user.id, config.type);
  if ('error' in loaded) {
    return loaded;
  }
  const { position } = loaded;

  const tagValidation = await validateAndDedupeTagIds({
    themeIds: data.themeIds,
    chunkIds: data.chunkIds,
  });
  if (!tagValidation.ok) {
    return { error: tagValidation.error };
  }
  const { themeIds: dedupedThemeIds, chunkIds: dedupedChunkIds } = tagValidation.deduped;

  const termSlugs = await listTermSlugsOfPosition({
    positionId: data.id,
    themeIds: dedupedThemeIds,
  });

  const nextValues = {
    fen: data.fen.trim(),
    title: data.title.trim(),
    description: data.description?.trim() || null,
  };

  // Preserve the overwritten values for the activity log and the revision
  // row (a position row has no revision history of its own). Nothing
  // changed → nothing worth recording.
  const scalarChanges = diffFields(position, nextValues, ['fen', 'title', 'description']);

  await db.transaction(async (tx) => {
    await tx
      .update(positions)
      .set(nextValues)
      .where(
        and(eq(positions.id, data.id), eq(positions.userId, user.id), isNull(positions.deletedAt))
      );

    const extraChanges = (await params.applyExtraWrites?.(tx, data.id)) ?? {};

    await replacePositionTags(tx, data.id, user.id, dedupedThemeIds, dedupedChunkIds);

    const changes: ExtraRevisionChanges = { ...scalarChanges, ...extraChanges };
    if (Object.keys(changes).length > 0) {
      await tx.insert(positionContentRevisions).values({
        positionId: data.id,
        editorId: user.id,
        changes,
      });
    }
  });

  expirePagesShowingPosition('change', config.type, termSlugs);
  checkTextAfterWrite(data.id);

  if (Object.keys(scalarChanges).length > 0) {
    logActivityEvent({
      userId: user.id,
      action: config.activityActions.update,
      targetType: 'position',
      targetId: data.id,
      metadata: { type: config.type, changes: scalarChanges },
    });
  }

  return { success: true };
}

/**
 * Soft-delete a `positions` row of the given kind from the web: authenticate,
 * check the ban and charge `rateLimit` from the request's session, then hand
 * over to {@link deletePositionEntryForUser}. Thin for the same reason as
 * {@link updatePositionEntry}.
 */
export async function deletePositionEntry(params: {
  positionId: string;
  kind: PositionKind;
  rateLimit: RateLimitRule;
}): Promise<ActionResult> {
  const guardResult = await authenticateAndGuard(params.rateLimit);
  if ('error' in guardResult) {
    return { error: guardResult.error };
  }
  return deletePositionEntryForUser({
    userId: guardResult.user.id,
    positionId: params.positionId,
    kind: params.kind,
  });
}

/**
 * Soft-delete a `positions` row of the given kind for an already
 * authenticated user: assert existence (the `type` guard rejects an id of the
 * wrong kind) + ownership + not already deleted, then stamp `deletedAt`.
 *
 * The caller owns authentication, the ban check and the rate limit, as for
 * {@link updatePositionEntryForUser}. It asks for neither a profile nor the
 * current terms: deleting publishes nothing, and refusing it would strand
 * authors with content they cannot remove.
 */
export async function deletePositionEntryForUser(params: {
  userId: string;
  positionId: string;
  kind: PositionKind;
}): Promise<ActionResult> {
  const config = POSITION_KINDS[params.kind];
  const { positionId } = params;
  const user = { id: params.userId };

  const loaded = await loadOwnedPosition(positionId, user.id, config.type);
  if ('error' in loaded) {
    return loaded;
  }

  const termSlugs = await listTermSlugsOfPosition({ positionId });

  await db
    .update(positions)
    .set({ deletedAt: new Date() })
    .where(
      and(eq(positions.id, positionId), eq(positions.userId, user.id), isNull(positions.deletedAt))
    );

  expirePagesShowingPosition('change', config.type, termSlugs);

  // No activity-log row: deletion is a soft-delete, so the positions row
  // (with `deletedAt`) survives as the durable record.

  return { success: true };
}
