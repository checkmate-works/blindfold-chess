import { and, eq, sql } from 'drizzle-orm';
import 'server-only';

import type { ActionResult } from '@/lib/action-types';
import { authenticateAndGuard, authenticateGuardAndRequireProfile } from '@/lib/auth';
import { expireGlossaryTermPositions } from '@/lib/cache-expire';
import { db, positionChunks, positionEditRequests, positionThemes, positions } from '@/lib/db';
import { isUniqueViolation } from '@/lib/db/extract-pg-error-code';
import { canActOnEditRequest } from '@/lib/edit-requests/authorize-action';
import {
  EDIT_REQUEST_TERMINAL_STATUS,
  type ResolveEditRequestParams,
} from '@/lib/edit-requests/shared';
import { listTermSlugsOfPosition } from '@/lib/glossary/position-term-slugs';
import { requireCurrentTermsAcceptance } from '@/lib/legal/terms-acceptance';
import { assertNotBlocked } from '@/lib/moderation/block';
import { createNotification } from '@/lib/notifications/notification';
import { validateAndDedupeTagIds } from '@/lib/positions/tag-validation';
import { RATE_LIMITS } from '@/lib/security/rate-limit';
import { UUID_RE } from '@/lib/validations/uuid';

import { applyAcceptedPositionProposal } from './apply-position-edit-proposal';
import {
  getLinkedChunkIdsForPosition,
  getLinkedThemeIdsForPosition,
  getPositionEditRequestById,
  getViewerPendingEditRequestForPosition,
} from './queries';
import type { SubmitPositionEditRequestPayload } from './validation';
import { validateSubmitPositionEditRequest } from './validation';

/**
 * Server-side core for the Qiita-style "suggest which tags link here"
 * flow on a position (curated glossary themes + UGC chunks). Each public
 * Server Action under the practice detail pages' `_actions/` is a thin
 * async wrapper around one of the four transitions below.
 *
 * @design no draft gating
 * Positions have no draft / published lifecycle, so — unlike the chunk
 * variant — submit and accept / reject are allowed against any non-deleted
 * position. The only gate is `positions.deleted_at`.
 *
 * @design owner cannot self-propose
 * The owner edits their own links directly via the position editor. An
 * edit request from the owner would be redundant, so it is rejected at
 * submit time even though the RLS policy already forbids it.
 */

export type SubmitPositionEditRequestResult = ActionResult<{ id: string }>;

export type ResolvePositionEditRequestResult = ActionResult;

async function loadPositionForRequest(id: string) {
  const [position] = await db
    .select({
      id: positions.id,
      userId: positions.userId,
      type: positions.type,
      deletedAt: positions.deletedAt,
    })
    .from(positions)
    .where(eq(positions.id, id))
    .limit(1);
  return position ?? null;
}

/**
 * Record a tag-link suggestion from the signed-in viewer against someone
 * else's position. Requires a profile and spends one
 * `submitPositionEditRequest` rate-limit slot before any check. At most one
 * pending request per (position, proposer). On success the owner is notified
 * fire-and-forget; nothing is revalidated.
 */
export async function submitPositionEditRequestEntry(params: {
  positionId: string;
  payload: SubmitPositionEditRequestPayload;
}): Promise<SubmitPositionEditRequestResult> {
  // A suggestion is rendered to the position's owner (and to anyone reading
  // the position's suggestion list) with the proposer's avatar and name,
  // falling back to the "deleted proposer" label when no profile row backs
  // it — see `EditRequestHeader`. So the profile has to exist before the row
  // lands. Accept / reject / withdraw below stay on the plain guard: they
  // resolve a suggestion that already exists rather than attributing a new one.
  const guardResult = await authenticateGuardAndRequireProfile(
    RATE_LIMITS.submitPositionEditRequest
  );
  if ('error' in guardResult) {
    return { error: guardResult.error };
  }
  return submitPositionEditRequestForUser(guardResult.user.id, params);
}

/**
 * {@link submitPositionEditRequestEntry} once the proposer is known: `userId`
 * is a member the caller has authenticated (not suspended, with a profile) and
 * charged `RATE_LIMITS.submitPositionEditRequest` for. The web's Server Action
 * reaches it through `submitPositionEditRequestEntry` (cookie session), the
 * app's route directly (bearer token); every rule from the terms on is here
 * only, so the two cannot differ in what a request may be.
 */
export async function submitPositionEditRequestForUser(
  userId: string,
  params: { positionId: string; payload: SubmitPositionEditRequestPayload }
): Promise<SubmitPositionEditRequestResult> {
  const user = { id: userId };

  // The suggestion is shown to the position's owner, so it needs the current terms.
  const termsError = await requireCurrentTermsAcceptance(user.id);
  if (termsError) return termsError;

  if (!params.positionId || !UUID_RE.test(params.positionId)) {
    return { error: 'notFound' };
  }

  const position = await loadPositionForRequest(params.positionId);
  if (!position || position.deletedAt) {
    return { error: 'notFound' };
  }
  if (position.userId === user.id) {
    return { error: 'ownerCannotPropose' };
  }
  // Once either party has blocked the other, the proposer may not submit an
  // edit request against the owner's position. `createNotification` suppresses
  // the owner's notification on its own, but without this the row is still
  // inserted and shows up in their suggestion list for the position.
  const blocked = await assertNotBlocked(user.id, position.userId);
  if (blocked) {
    return blocked;
  }

  // One pending suggestion per (position, proposer). Enforced both here and
  // by the partial unique index (caught below as a tab-race backstop).
  const existingPendingId = await getViewerPendingEditRequestForPosition(position.id, user.id);
  if (existingPendingId) {
    return { error: 'alreadyHasPending' };
  }

  const [currentThemeIds, currentChunkIds] = await Promise.all([
    getLinkedThemeIdsForPosition(position.id),
    getLinkedChunkIdsForPosition(position.id),
  ]);
  const validated = validateSubmitPositionEditRequest(params.payload, {
    currentThemeIds,
    currentChunkIds,
  });
  if (typeof validated === 'string') {
    return { error: validated };
  }

  // Re-assert the proposed IDs against the live catalogs: themes must be
  // `is_theme = true`, chunks must be published / non-deleted (the picker
  // is published-only). The pure validator above only checks shape; this is
  // the DB-backed existence gate.
  const tagCheck = await validateAndDedupeTagIds(
    { themeIds: validated.proposedThemeIds, chunkIds: validated.proposedChunkIds },
    { requirePublishedChunks: true }
  );
  if (!tagCheck.ok) {
    return { error: tagCheck.error };
  }

  let inserted: { id: string };
  try {
    const rows = await db
      .insert(positionEditRequests)
      .values({
        positionId: position.id,
        proposerId: user.id,
        proposedThemeIds: validated.proposedThemeIds,
        proposedChunkIds: validated.proposedChunkIds,
        comment: validated.comment,
      })
      .returning({ id: positionEditRequests.id });
    inserted = rows[0];
  } catch (err) {
    if (isUniqueViolation(err)) {
      return { error: 'alreadyHasPending' };
    }
    throw err;
  }

  // Fire-and-forget notification to the position owner. `positionType` is
  // carried in metadata so the notification link can route memory vs.
  // puzzle (unlike chunks, which have a single route). `createNotification`
  // no-ops when the owner was anonymised (account purged → user_id NULL).
  createNotification({
    userId: position.userId,
    actorId: user.id,
    type: 'position_edit_request_submitted',
    targetType: 'position_edit_request',
    targetId: inserted.id,
    metadata: { positionId: position.id, positionType: position.type },
  });

  return { success: true, id: inserted.id };
}

async function resolvePositionEditRequest(
  params: ResolveEditRequestParams
): Promise<ResolvePositionEditRequestResult> {
  const guardResult = await authenticateAndGuard(RATE_LIMITS.resolvePositionEditRequest);
  if ('error' in guardResult) {
    return { error: guardResult.error };
  }
  return resolvePositionEditRequestForUser(guardResult.user.id, params);
}

/**
 * Accept, reject or withdraw a request as `userId`, a member the caller has
 * authenticated (not suspended) and charged
 * `RATE_LIMITS.resolvePositionEditRequest` for. Shared by the web's three
 * Server Actions (through `resolvePositionEditRequest`) and the app's routes,
 * like {@link submitPositionEditRequestForUser}.
 */
export async function resolvePositionEditRequestForUser(
  userId: string,
  params: ResolveEditRequestParams
): Promise<ResolvePositionEditRequestResult> {
  const user = { id: userId };

  if (!params.requestId || !UUID_RE.test(params.requestId)) {
    return { error: 'notFound' };
  }

  const request = await getPositionEditRequestById(params.requestId);
  if (!request) {
    return { error: 'notFound' };
  }
  if (request.status !== 'pending') {
    return { error: 'alreadyResolved' };
  }

  const position = await loadPositionForRequest(request.positionId);
  if (!position || position.deletedAt) {
    return { error: 'notFound' };
  }

  // Per-action authorization: proposer withdraws, position owner accepts / rejects.
  if (
    !canActOnEditRequest({
      action: params.action,
      proposerId: request.proposerId,
      ownerId: position.userId,
      userId: user.id,
    })
  ) {
    return { error: 'unauthorized' };
  }

  if (params.action === 'accept') {
    const termsError = await requireCurrentTermsAcceptance(user.id);
    if (termsError) return termsError;
  }

  // Only an accept changes what the glossary lists, and only by adding links.
  const termSlugs =
    params.action === 'accept'
      ? await listTermSlugsOfPosition({ themeIds: request.proposedThemeIds })
      : [];

  const now = new Date();
  const terminal = EDIT_REQUEST_TERMINAL_STATUS[params.action];

  const resolved = await db.transaction(async (tx) => {
    // Serialize concurrent accepts on the same position by locking the
    // position row first (mirrors the chunk_edit_requests accept path).
    await tx.execute(sql`SELECT 1 FROM positions WHERE id = ${position.id} FOR UPDATE`);

    // Snapshot the live linked-tag sets at resolution time, before any
    // apply, so the history can render a stable proposed-minus-base list
    // for this now-resolved row (a live diff would collapse to "nothing"
    // once an accept makes the live set contain the proposed IDs). The
    // same sets are handed to the apply helper as its "already linked"
    // filter, so this read serves both purposes.
    const [themeRows, chunkRows] = await Promise.all([
      tx
        .select({ termId: positionThemes.termId })
        .from(positionThemes)
        .where(eq(positionThemes.positionId, position.id)),
      tx
        .select({ chunkId: positionChunks.chunkId })
        .from(positionChunks)
        .where(eq(positionChunks.positionId, position.id)),
    ]);
    const resolvedBaseThemeIds = themeRows.map((row) => row.termId);
    const resolvedBaseChunkIds = chunkRows.map((row) => row.chunkId);

    // The status was read before the transaction: a request withdrawn or
    // resolved since then matches no row, and its tags must not reach the
    // position.
    const claimed = await tx
      .update(positionEditRequests)
      .set({
        status: terminal,
        resolvedAt: now,
        resolverId: user.id,
        resolvedBaseThemeIds,
        resolvedBaseChunkIds,
      })
      .where(
        and(eq(positionEditRequests.id, request.id), eq(positionEditRequests.status, 'pending'))
      )
      .returning({ id: positionEditRequests.id });
    if (claimed.length === 0) return false;

    if (params.action === 'accept') {
      await applyAcceptedPositionProposal(
        tx,
        request,
        { baseThemeIds: resolvedBaseThemeIds, baseChunkIds: resolvedBaseChunkIds },
        position.id,
        user.id
      );
    }
    return true;
  });
  if (!resolved) {
    return { error: 'alreadyResolved' };
  }

  expireGlossaryTermPositions(termSlugs);

  // Fire-and-forget notification to the proposer on accept only. Reject and
  // withdraw are intentionally silent (mirrors the chunk variant).
  if (params.action === 'accept' && request.proposerId && request.proposerId !== user.id) {
    createNotification({
      userId: request.proposerId,
      actorId: user.id,
      type: 'position_edit_request_accepted',
      targetType: 'position_edit_request',
      targetId: request.id,
      metadata: { positionId: position.id, positionType: position.type },
    });
  }

  return { success: true };
}

/**
 * Owner-only: mark the request `accepted`, snapshot the position's current
 * theme / chunk links onto the row, and insert the proposed links that are
 * still valid and not yet present (additive — nothing is unlinked), all in
 * one transaction; then notify the proposer (fire-and-forget). Shares one
 * `resolvePositionEditRequest` rate limit with reject and withdraw.
 */
export function acceptPositionEditRequestEntry(
  requestId: string
): Promise<ResolvePositionEditRequestResult> {
  return resolvePositionEditRequest({ requestId, action: 'accept' });
}

/** Owner-only: mark the request `rejected`, snapshotting the current links. The proposer is not notified. */
export function rejectPositionEditRequestEntry(
  requestId: string
): Promise<ResolvePositionEditRequestResult> {
  return resolvePositionEditRequest({ requestId, action: 'reject' });
}

/** Proposer-only: mark the request `withdrawn`, snapshotting the current links. Nobody is notified. */
export function withdrawPositionEditRequestEntry(
  requestId: string
): Promise<ResolvePositionEditRequestResult> {
  return resolvePositionEditRequest({ requestId, action: 'withdraw' });
}
