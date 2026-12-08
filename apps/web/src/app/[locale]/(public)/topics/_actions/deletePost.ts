'use server';

import { assertSupportedLocale } from '@/i18n/assertSupportedLocale';

import type { ActionResult } from '@/lib/action-types';
import { authenticateAndGuard } from '@/lib/auth';
import { RATE_LIMITS } from '@/lib/security/rate-limit';
import { createAdminClient } from '@/lib/supabase/admin';
import { loadAuthoredPost } from '@/lib/topic-posts';
import {
  deletePostCore,
  purgePostImageAttachmentsFromStorage,
} from '@/lib/topic-posts/delete-core';

export type DeletePostResult = ActionResult;

export async function deletePost(postId: string, locale: string): Promise<DeletePostResult> {
  assertSupportedLocale(locale);

  const guardResult = await authenticateAndGuard(RATE_LIMITS.deletePost);
  if ('error' in guardResult) {
    return { error: guardResult.error };
  }
  const { user } = guardResult;

  const lookup = await loadAuthoredPost(postId, user.id);
  if ('error' in lookup) {
    return { error: lookup.error };
  }

  // The service-role client, not the author's session: no client role may
  // delete from the post-images bucket, so that an author cannot remove the
  // bytes of a live post directly through the Storage API, skipping the ban
  // and rate-limit guard above and leaving attachment rows that point at
  // nothing. The paths come from the attachment rows of a post this action
  // has just confirmed the caller wrote, so the authorization the policy used
  // to give is done here.
  await purgePostImageAttachmentsFromStorage(postId, createAdminClient(), 'deletePost');

  // `requireNotDeleted: true` makes the soft-delete idempotent: a stale
  // tab that re-submits the action lands on a no-op write rather than
  // re-stamping `deletedAt`.
  await deletePostCore(postId, user.id, { requireNotDeleted: true });

  return { success: true };
}
