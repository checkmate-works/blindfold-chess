'use server';

import { after } from 'next/server';

import type { SubmitEditRequestResult } from '@/lib/chunk-edit-requests/mutations';
import { submitEditRequestEntry } from '@/lib/chunk-edit-requests/mutations';
import { checkChunkEditRequestTextNow } from '@/lib/content/check-unchecked-chunk-edit-request-texts';

/**
 * Submit a Qiita-style edit request against a draft chunk. Authenticated
 * non-owner only; the underlying entry enforces draft-only + at-least-one-
 * changed-field semantics.
 *
 * After a successful submit the request's proposed title, proposed
 * description and comment are judged by the text check in the after-response
 * work, so the proposer never waits for it and never sees it fail.
 */
export async function submitEditRequest(input: {
  chunkId: string;
  proposedTitle?: string | null;
  proposedDescription?: string | null;
  comment?: string | null;
}): Promise<SubmitEditRequestResult> {
  const result = await submitEditRequestEntry({
    chunkId: input.chunkId,
    payload: {
      proposedTitle: input.proposedTitle,
      proposedDescription: input.proposedDescription,
      comment: input.comment,
    },
  });
  if ('success' in result) {
    const { id } = result;
    after(() => checkChunkEditRequestTextNow(id));
  }
  return result;
}
