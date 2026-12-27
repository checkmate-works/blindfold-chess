import { and, eq, sql } from 'drizzle-orm';
import 'server-only';

import type { ActionResult } from '@/lib/action-types';
import { authenticateAndGuard, authenticateGuardAndRequireProfile } from '@/lib/auth';
import { chunkEditRequests, chunks, db } from '@/lib/db';
import { isUniqueViolation } from '@/lib/db/extract-pg-error-code';
import { canActOnEditRequest } from '@/lib/edit-requests/authorize-action';
import {
  EDIT_REQUEST_TERMINAL_STATUS,
  type ResolveEditRequestParams,
} from '@/lib/edit-requests/shared';
import { requireCurrentTermsAcceptance } from '@/lib/legal/terms-acceptance';
import { assertNotBlocked } from '@/lib/moderation/block';
import { createNotification } from '@/lib/notifications/notification';
import { RATE_LIMITS } from '@/lib/security/rate-limit';
import { UUID_RE } from '@/lib/validations/uuid';

import { applyAcceptedProposal } from './apply-edit-proposal';
import { getEditRequestById, getViewerPendingEditRequestForChunk } from './queries';
import type { SubmitEditRequestPayload } from './validation';
import { validateSubmitEditRequest } from './validation';

/**
 * Server-side core for the Qiita-style "suggest an edit" flow on a
 * draft chunk. Each public Server Action under
 * `/chunks/[slug]/_actions/` is a thin async wrapper around one of the
 * four transitions below.
 *
 * @design "draft only" applies to new submissions and to accept/reject
 * Submitting against a published chunk is rejected, and so is
 * accepting / rejecting a pending request whose chunk is currently
 * published. Withdrawals stay legal in either state because the
 * proposer is dropping their own suggestion — that does not mutate
 * the chunk and should not be gated on its current lifecycle.
 *
 * @design owner cannot self-propose
 * The owner edits their draft directly via `updateChunkEntry`. An
 * edit request from the owner would be redundant and would clutter
 * the review queue, so it is rejected at submit time even though
 * the underlying RLS policy already forbids it.
 */

export type SubmitEditRequestResult = ActionResult<{ id: string }>;

export type ResolveEditRequestResult = ActionResult;

async function loadChunkForRequest(id: string) {
  const [chunk] = await db
    .select({
      id: chunks.id,
      userId: chunks.userId,
      slug: chunks.slug,
      title: chunks.title,
      description: chunks.description,
      status: chunks.status,
      deletedAt: chunks.deletedAt,
    })
    .from(chunks)
    .where(eq(chunks.id, id))
    .limit(1);
  return chunk ?? null;
}

/**
 * Record a suggestion from the signed-in viewer against someone else's draft
 * chunk. Requires a profile and spends one `submitChunkEditRequest`
 * rate-limit slot before any check, so a refused submit still costs a slot.
 * At most one pending request per (chunk, proposer): a second is
 * `alreadyHasPending`, including when two submits race. On success the owner
 * is notified fire-and-forget; nothing is revalidated.
 */
export async function submitEditRequestEntry(params: {
  chunkId: string;
  payload: SubmitEditRequestPayload;
}): Promise<SubmitEditRequestResult> {
  // A suggestion is rendered to the chunk's owner (and to anyone reading the
  // chunk's suggestion list) with the proposer's avatar and name, falling back
  // to the "deleted proposer" label when no profile row backs it — see
  // `EditRequestHeader`. So the profile has to exist before the row lands.
  // Accept / reject / withdraw below stay on the plain guard: they resolve a
  // suggestion that already exists rather than attributing a new one.
  const guardResult = await authenticateGuardAndRequireProfile(RATE_LIMITS.submitChunkEditRequest);
  if ('error' in guardResult) {
    return { error: guardResult.error };
  }
  return submitEditRequestForUser(guardResult.user.id, params);
}

/**
 * {@link submitEditRequestEntry} once the proposer is known: `userId` is a
 * member the caller has authenticated (not suspended, with a profile) and
 * charged `RATE_LIMITS.submitChunkEditRequest` for. The web's Server Action
 * reaches it through `submitEditRequestEntry` (cookie session), the app's
 * route directly (bearer token); every rule from the terms on is here only,
 * so the two cannot differ in what a request may be.
 */
export async function submitEditRequestForUser(
  userId: string,
  params: { chunkId: string; payload: SubmitEditRequestPayload }
): Promise<SubmitEditRequestResult> {
  const user = { id: userId };

  // The suggested text is shown to the chunk's owner, so it needs the current terms.
  const termsError = await requireCurrentTermsAcceptance(user.id);
  if (termsError) return termsError;

  // A Server Action takes whatever the network sends, and Postgres throws on
  // an id that is not a UUID.
  if (!UUID_RE.test(params.chunkId)) {
    return { error: 'notFound' };
  }

  const chunk = await loadChunkForRequest(params.chunkId);
  if (!chunk || chunk.deletedAt) {
    return { error: 'notFound' };
  }
  if (chunk.userId === user.id) {
    return { error: 'ownerCannotPropose' };
  }
  // Once either party has blocked the other, the proposer may not submit an
  // edit request against the owner's chunk.
  const blocked = await assertNotBlocked(user.id, chunk.userId);
  if (blocked) {
    return blocked;
  }
  if (chunk.status !== 'draft') {
    // The owner has already locked the chunk; suggestions are
    // pointless until they un-publish.
    return { error: 'chunkNotDraft' };
  }

  // One pending suggestion per (chunk, proposer). The DB schema does
  // not enforce this — keeping the constraint at the application
  // layer leaves room for a future "edit your pending suggestion"
  // flow that would temporarily relax the check during in-place
  // updates. Until then, the visitor is expected to withdraw and
  // resubmit, which the UI surfaces on the dedicated edit-requests
  // page.
  const existingPendingId = await getViewerPendingEditRequestForChunk(chunk.id, user.id);
  if (existingPendingId) {
    return { error: 'alreadyHasPending' };
  }

  const validated = validateSubmitEditRequest(params.payload, {
    title: chunk.title,
    description: chunk.description,
  });
  if (typeof validated === 'string') {
    return { error: validated };
  }

  let inserted: { id: string };
  try {
    const rows = await db
      .insert(chunkEditRequests)
      .values({
        chunkId: chunk.id,
        proposerId: user.id,
        proposedTitle: validated.hasTitleProposal ? validated.proposedTitle : null,
        proposedDescription: validated.hasDescriptionProposal
          ? validated.proposedDescription
          : null,
        comment: validated.comment,
      })
      .returning({ id: chunkEditRequests.id });
    inserted = rows[0];
  } catch (err) {
    // Race-window backstop: the application-layer check above and
    // the partial unique index `uq_chunk_edit_requests_one_pending`
    // both guard one-pending-per-(chunk, proposer), but two
    // simultaneous submits can pass the check before either INSERT
    // commits. The index then fires 23505 on the second insert.
    if (isUniqueViolation(err)) {
      return { error: 'alreadyHasPending' };
    }
    throw err;
  }

  // Fire-and-forget notification to the chunk owner. The application-
  // and RLS-level "owner exists" check at submit time means we only
  // reach this line when the owner is a live account.
  if (chunk.userId) {
    createNotification({
      userId: chunk.userId,
      actorId: user.id,
      type: 'chunk_edit_request_submitted',
      targetType: 'chunk_edit_request',
      targetId: inserted.id,
      metadata: { chunkId: chunk.id, slug: chunk.slug },
    });
  }

  // No revalidatePath: the chunk page is dynamic, and `EditRequestForm`
  // `router.push`es back to it on success. (See the note on
  // `dispatchChunkEvent` in `@/lib/chunks/chunk-event-handlers`.)
  return { success: true, id: inserted.id };
}

async function resolveEditRequest(
  params: ResolveEditRequestParams
): Promise<ResolveEditRequestResult> {
  const guardResult = await authenticateAndGuard(RATE_LIMITS.resolveChunkEditRequest);
  if ('error' in guardResult) {
    return { error: guardResult.error };
  }
  return resolveEditRequestForUser(guardResult.user.id, params);
}

/**
 * Accept, reject or withdraw a request as `userId`, a member the caller has
 * authenticated (not suspended) and charged
 * `RATE_LIMITS.resolveChunkEditRequest` for. Shared by the web's three Server
 * Actions (through `resolveEditRequest`) and the app's routes, like
 * {@link submitEditRequestForUser}.
 */
export async function resolveEditRequestForUser(
  userId: string,
  params: ResolveEditRequestParams
): Promise<ResolveEditRequestResult> {
  const user = { id: userId };

  if (!params.requestId) {
    return { error: 'notFound' };
  }

  const request = await getEditRequestById(params.requestId);
  if (!request) {
    return { error: 'notFound' };
  }
  if (request.status !== 'pending') {
    return { error: 'alreadyResolved' };
  }

  const chunk = await loadChunkForRequest(request.chunkId);
  if (!chunk || chunk.deletedAt) {
    // The parent chunk got hard-deleted between request fetch and now,
    // or was never readable — surface as notFound so the UI cleans up.
    return { error: 'notFound' };
  }

  // Per-action authorization: proposer withdraws, chunk owner accepts / rejects.
  if (
    !canActOnEditRequest({
      action: params.action,
      proposerId: request.proposerId,
      ownerId: chunk.userId,
      userId: user.id,
    })
  ) {
    return { error: 'unauthorized' };
  }
  // Accept / reject only meaningful while the chunk is still in the
  // workshop state. Withdrawals stay legal regardless.
  if (params.action !== 'withdraw' && chunk.status !== 'draft') {
    return { error: 'chunkNotDraft' };
  }

  if (params.action === 'accept') {
    const termsError = await requireCurrentTermsAcceptance(user.id);
    if (termsError) return termsError;
  }

  const now = new Date();
  const terminal = EDIT_REQUEST_TERMINAL_STATUS[params.action];

  const resolved = await db.transaction(async (tx) => {
    // Serialize concurrent accepts on the same chunk by locking the
    // chunk row first. Two browser tabs accepting different pending
    // suggestions simultaneously would otherwise both succeed at the
    // request-row UPDATE but race on the chunks UPDATE, leaving one
    // accepted-but-not-applied. The lock is taken before either UPDATE
    // so an interleaved second transaction waits here until the first
    // commits. Reject / withdraw paths technically don't need the
    // lock, but taking it uniformly keeps the transaction shape
    // simple and the contention scope is per-chunk (low-frequency).
    await tx.execute(sql`SELECT 1 FROM chunks WHERE id = ${chunk.id} FOR UPDATE`);

    // The status was read before the transaction: a request withdrawn,
    // resolved or removed by a moderator since then matches no row, and its
    // text must not reach the chunk.
    const claimed = await tx
      .update(chunkEditRequests)
      .set({
        status: terminal,
        resolvedAt: now,
        resolverId: user.id,
      })
      .where(and(eq(chunkEditRequests.id, request.id), eq(chunkEditRequests.status, 'pending')))
      .returning({ id: chunkEditRequests.id });
    if (claimed.length === 0) return false;

    if (params.action === 'accept') {
      // Apply the proposed fields to the chunk in the same transaction
      // so the acceptance and the content change commit together. See
      // `applyAcceptedProposal` for the partial-proposal contract.
      await applyAcceptedProposal(tx, request, chunk.id);
    }
    return true;
  });
  if (!resolved) {
    return { error: 'alreadyResolved' };
  }

  // No activity-log row: the chunk_edit_requests row is itself the durable,
  // immutable record of the resolution (terminal `status`, `resolvedAt`,
  // `resolverId`, plus the proposed values), so logging would duplicate it.

  // Fire-and-forget notification to the proposer on accept only.
  //
  // Reject is intentionally silent: when multiple suggestions queue up,
  // accepting one effectively rejects the others, and notifying only
  // the explicitly-rejected proposers (not the implicitly-superseded
  // ones) would create an asymmetric experience that depends on
  // owner-internal scheduling rather than the proposer's action.
  //
  // Withdraw is also silent: the owner has nothing to act on once the
  // suggestion is gone, and the pending-count badge on the chunk page
  // already reflects the reduction the next time they visit. A trailing
  // notification would chase down a dead target — see how reply
  // notifications behave when the parent post is later deleted.
  if (params.action === 'accept' && request.proposerId && request.proposerId !== user.id) {
    createNotification({
      userId: request.proposerId,
      actorId: user.id,
      type: 'chunk_edit_request_accepted',
      targetType: 'chunk_edit_request',
      targetId: request.id,
      metadata: { chunkId: chunk.id, slug: chunk.slug },
    });
  }

  // No revalidatePath: `EditRequestItem` calls `router.refresh()` after
  // accepting / rejecting, which re-fetches the (dynamic) chunk page.
  return { success: true };
}

/**
 * Owner-only, draft-only: mark the request `accepted` and apply its proposed
 * fields to the chunk in one transaction, then notify the proposer
 * (fire-and-forget). Shares one `resolveChunkEditRequest` rate limit with
 * reject and withdraw.
 */
export function acceptEditRequestEntry(requestId: string): Promise<ResolveEditRequestResult> {
  return resolveEditRequest({ requestId, action: 'accept' });
}

/** Owner-only, draft-only: mark the request `rejected`. The proposer is not notified. */
export function rejectEditRequestEntry(requestId: string): Promise<ResolveEditRequestResult> {
  return resolveEditRequest({ requestId, action: 'reject' });
}

/** Proposer-only: mark the request `withdrawn`. Allowed whatever the chunk's status; nobody is notified. */
export function withdrawEditRequestEntry(requestId: string): Promise<ResolveEditRequestResult> {
  return resolveEditRequest({ requestId, action: 'withdraw' });
}
