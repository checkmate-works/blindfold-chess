'use server';

import type {
  PositionDraftKind,
  PositionDraftPayload,
} from '@blindfold-chess/features/position-draft';
import {
  positionDraftPayloadKey,
  readPositionDraftPayload,
} from '@blindfold-chess/features/position-draft';

import { authenticateAndGuard } from '@/lib/auth';
import { savePositionDraftForUser } from '@/lib/position-drafts/store';
import { RATE_LIMITS } from '@/lib/security/rate-limit';
import { handleServerActionError } from '@/lib/server-action-error';

import type { DraftConflictResult } from '../_lib/draft-conflict-result';

/** The key two payloads share when their content is equal; `null` when this one cannot be read. */
function contentKey(kind: PositionDraftKind, payload: unknown): string | null {
  const read = readPositionDraftPayload(kind, payload);
  return read.status === 'ok' ? positionDraftPayloadKey(read.payload) : null;
}

/**
 * Server Action: save new content into the member's draft `id`, on top of the
 * revision the editor last saw (`baseRevision`).
 *
 * A draft saved by another device since then is answered with
 * `draftConflict` and only the current revision and its `updatedAt` (ISO
 * 8601): the editor needs the revision to overwrite it on purpose and the
 * time to show the member which version is which, and the row's payload
 * stays on the server until the member chooses to load it. Every other
 * failure is an error code from the store or the guard.
 *
 * A save can be stored and its answer lost on the way. The editor then sends
 * again on the old revision, and what it runs into is its own content, not
 * another device's: the same content counts as saved, and newer content is
 * saved on top. The comparison is made here because the editor is not sent
 * the row's payload.
 *
 * @param input.unansweredKeys - The `positionDraftPayloadKey` of each content
 *   this editor sent for the draft without getting an answer.
 */
export async function savePositionDraft(input: {
  id: string;
  baseRevision: number;
  payload: PositionDraftPayload;
  unansweredKeys?: string[];
}): Promise<{ success: true; revision: number } | { error: string } | DraftConflictResult> {
  try {
    const guardResult = await authenticateAndGuard(RATE_LIMITS.savePositionDraft);
    if ('error' in guardResult) {
      return { error: guardResult.error };
    }
    if (typeof input?.id !== 'string') {
      return { error: 'notFound' };
    }
    const saveOnTopOf = (baseRevision: number) =>
      savePositionDraftForUser(guardResult.user.id, input.id, {
        baseRevision,
        payload: input.payload,
      });
    let result = await saveOnTopOf(input.baseRevision);
    if (!result.ok && 'current' in result) {
      const { kind, payload, revision } = result.current;
      const stored = contentKey(kind, payload);
      if (stored !== null && stored === contentKey(kind, input.payload)) {
        return { success: true, revision };
      }
      if (
        stored !== null &&
        Array.isArray(input.unansweredKeys) &&
        input.unansweredKeys.includes(stored)
      ) {
        result = await saveOnTopOf(revision);
      }
    }
    if (result.ok) {
      return { success: true, revision: result.revision };
    }
    if (result.error === 'draftConflict' && 'current' in result) {
      return {
        error: 'draftConflict',
        currentRevision: result.current.revision,
        currentUpdatedAt: result.current.updatedAt.toISOString(),
      };
    }
    return { error: result.error };
  } catch (error) {
    return handleServerActionError(error, '[savePositionDraft]');
  }
}
