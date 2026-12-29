'use server';

import { after } from 'next/server';

import { checkPositionEditRequestTextNow } from '@/lib/content/check-unchecked-position-edit-request-texts';
import type { SubmitPositionEditRequestResult } from '@/lib/position-edit-requests/mutations';
import { submitPositionEditRequestEntry } from '@/lib/position-edit-requests/mutations';

/**
 * Submit a Qiita-style tag-link edit request against a position (memory /
 * puzzle), proposing themes and/or chunks to ADD. Authenticated non-owner
 * only; the underlying entry enforces the non-deleted-position, one-pending,
 * adds-something, and valid-tag semantics.
 *
 * The comment, when there is one, is sent to the text check once the response
 * is out. The web shows the request at once either way; the app shows it to
 * the position's owner only after the comment has passed.
 */
export async function submitPositionEditRequest(input: {
  positionId: string;
  proposedThemeIds: string[];
  proposedChunkIds: string[];
  comment?: string | null;
}): Promise<SubmitPositionEditRequestResult> {
  const result = await submitPositionEditRequestEntry({
    positionId: input.positionId,
    payload: {
      proposedThemeIds: input.proposedThemeIds,
      proposedChunkIds: input.proposedChunkIds,
      comment: input.comment,
    },
  });
  if ('success' in result) {
    const { id } = result;
    after(() => checkPositionEditRequestTextNow(id));
  }
  return result;
}
