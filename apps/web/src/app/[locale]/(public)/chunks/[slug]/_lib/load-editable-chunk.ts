import { notFound } from 'next/navigation';

import { getAuthenticatedUser } from '@/lib/auth';
import { getChunkBySlug } from '@/lib/chunks/queries';

/**
 * Loads the chunk behind an owner-only edit surface (the edit form and its
 * preview step), or 404s.
 *
 * Guests are redirected to sign-in by `getAuthenticatedUser`. Missing and
 * not-owned chunks both 404 so existence is not leaked. Published chunks are
 * locked at the application layer — the owner must move them back to draft
 * (via the detail page's Unpublish action) before further field edits are
 * accepted — so a stale edit or preview URL after a publish 404s instead of
 * rendering, mirroring the server-side guard on `updateChunkEntry`.
 */
export async function loadEditableChunk(slug: string) {
  const [user, chunk] = await Promise.all([getAuthenticatedUser(), getChunkBySlug(slug)]);

  if (!chunk || chunk.userId !== user.id) {
    notFound();
  }
  if (chunk.status === 'published') {
    notFound();
  }

  return chunk;
}
