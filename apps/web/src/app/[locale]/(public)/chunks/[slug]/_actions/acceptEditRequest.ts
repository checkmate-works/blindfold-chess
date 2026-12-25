'use server';

import { after } from 'next/server';

import type { ResolveEditRequestResult } from '@/lib/chunk-edit-requests/mutations';
import { acceptEditRequestEntry } from '@/lib/chunk-edit-requests/mutations';
import { checkChunkTextOfEditRequestNow } from '@/lib/content/check-unchecked-chunk-texts';

/**
 * Accept a pending edit request. Chunk owner only; the underlying entry
 * applies the proposed fields to the chunk in the same transaction
 * (draft chunks only).
 *
 * Accepting changes the chunk's title or description, so the chunk's text is
 * judged again by the text check in the after-response work. The request's
 * own verdict does not carry over: it was given for the request's three
 * fields together, which is a different text from the chunk's.
 */
export async function acceptEditRequest(requestId: string): Promise<ResolveEditRequestResult> {
  const result = await acceptEditRequestEntry(requestId);
  if ('success' in result) {
    after(() => checkChunkTextOfEditRequestNow(requestId));
  }
  return result;
}
